/**
 * Action executors for the `core.mock-tests` tool.
 *
 * Action handlers wiring the assessment engine in
 * `prisma/schema.prisma` to the tool pipeline. Question/Attempt rows are
 * standalone; only an Assessment creates a real Block row. Write handlers
 * follow the reserve → serializable-transaction → complete/fail pattern from
 * exam-prep (scoped `mt1_` idempotency namespace); read handlers create a
 * fresh, non-replayed ToolRun and return the queried data.
 *
 * The tool is free-only: no AI call anywhere. External agents reach these via
 * `executeToolAction` through the future MCP server.
 */
import { runActionTransaction } from "./action-transaction"
import crypto from "node:crypto"
import { z } from "zod"
import { manageAssessment } from "./mock-tests/assessment-management"
import { assertAssessmentStudyContext } from "./exam-prep/assessment-study-validation"
import {
  createAndAttachQuestion,
  type QuestionDestination,
} from "./mock-tests/assessment-question-authoring"

import { prisma } from "@/lib/prisma"
import { getConfiguredSiteOrigin } from "@/lib/auth/urls"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import type { ExecuteToolActionInput } from "@/lib/tools/execute-tool-action"
import type {
  JsonValue,
  ToolActionResult,
  ToolExecutionPrincipal,
} from "@/lib/tools/contracts"
import {
  BlockStatus,
  BlockVisibility,
  Prisma,
  ToolRunStatus,
} from "../../generated/prisma/client"

import {
  sharedPaperAgentBlockWhere,
  sharedPaperWhere,
} from "./mock-tests/community-access"
import {
  publicationAllowsCloning,
  publishAssessmentVersion,
  readPublishedQuestion,
} from "./mock-tests/publication"
import { readQuestionMetadata } from "./mock-tests/question-metadata"
import {
  createPracticeSession,
  getPracticeInsights,
  getPracticeSessionDetail,
  listPracticeSessions,
  type CreatePracticeSessionInput,
} from "./mock-tests/practice-service"
import type { PracticeFilterInput } from "./mock-tests/practice-selection"
import { getRecentStudyActivity } from "@/lib/workspaces/study-timeline"
import { freezeAttempts } from "./mock-tests/submission"
import { scheduleAssessmentWorkerWakeUp } from "./mock-tests/worker-wakeup"
import {
  lockAssessmentPaper,
  requireUnusedPaper,
} from "./mock-tests/paper-lock"
import { getWeakTopics } from "./definitions/mock-tests/repository"
import { equivalentQuestionRevision } from "./mock-tests/question-revision"
import { REVISION_CONFLICT_MESSAGE } from "./mock-tests/revision-conflict"
import {
  getAttemptDeadline,
  requireAnswerRevision,
  requireOpenAnswerWindow,
} from "./mock-tests/attempt-state"
import {
  applyAssessmentPaperChangesService,
  assertNoAgentGovernanceFields,
  assertSafeAssessmentConfigInput,
  bumpAssessmentRevision as bumpAuthoringAssessmentRevision,
  createAssessmentWithQuestionsService,
  createBankQuestion,
  createQuestionBatchService,
  decimalToNumber,
  pickAuthoringBlueprintFields,
  replaceQuestionContent,
  requireDecimal,
  requireNonNegative,
  requireNonPositive,
  requireOptionalPositiveInt,
  updateAssessmentConfigService,
  updateBankQuestion,
  validateApplyPaperChangesInput,
  validateAssessmentReadinessService,
  validateCreateWithQuestionsInput,
  validateQuestionBatchInput,
  validateQuestionPayload,
  type BatchQuestionItemInput,
  type CompositeAssessmentItemInput,
  type PaperChangeOperationInput,
  type QuestionPayload,
  type SafeAssessmentConfigInput,
} from "./mock-tests/authoring-services"
import {
  completeMockTestsRun,
  failMockTestsRunAndThrow,
  hashInput,
  reserveMockTestsRun,
  withMockTestsSerializableTransaction,
  type ReservedToolRun,
} from "./mock-tests-runtime"

const QUESTION_KIND = {
  SINGLE_CHOICE: "SINGLE_CHOICE",
  MULTIPLE_CHOICE: "MULTIPLE_CHOICE",
  TRUE_FALSE: "TRUE_FALSE",
  NUMERIC: "NUMERIC",
  SHORT_ANSWER: "SHORT_ANSWER",
} as const
type QuestionKind = keyof typeof QUESTION_KIND
const ASSESSMENT_TRANSACTION_MAX_WAIT_MS = 15_000

/** Prisma Decimal → number without crashing on undefined. */
const num = decimalToNumber

function toISO(value: Date | null): string | null {
  return value ? value.toISOString() : null
}

/** Loads the assessment block + verifies expectedRevision (optimistic lock). */
async function requireAssessmentRevision(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    assessmentId: string
    expectedRevision: number
  }
): Promise<number> {
  const { workspaceId, assessmentId, expectedRevision } = args
  const assessment = await tx.assessment.findFirst({
    where: { blockId: assessmentId, workspaceId },
    select: {
      blockId: true,
      status: true,
      block: { select: { revision: true } },
    },
  })
  if (!assessment) {
    throw new ToolActionExecutionError(
      "The mock test is not available in this workspace.",
      "NOT_AVAILABLE"
    )
  }
  const actualRevision = Number(assessment.block.revision)
  if (actualRevision !== expectedRevision) {
    throw new ToolActionExecutionError(
      REVISION_CONFLICT_MESSAGE,
      "REVISION_CONFLICT"
    )
  }
  return actualRevision
}

const bumpAssessmentRevision = bumpAuthoringAssessmentRevision

/**
 * Shared wrapper for mutating handlers: validate → reserve (idempotent,
 * replayable) → serializable transaction → complete/fail. Hoists the
 * reservation so a domain error inside the transaction is audited as a FAILED
 * run. Mirrors the exam-prep write-handler skeleton.
 */
async function runWriteAction(args: {
  input: ExecuteToolActionInput
  principal: ToolExecutionPrincipal
  handlerVersion: string
  actionKey: string
  actionInput: object
  fallback: string
  validate?: () => void
  atomicReservation?: boolean
  onReplay?: () => void
  execute: (
    tx: Prisma.TransactionClient,
    reservation: ReservedToolRun,
    actorId: string
  ) => Promise<ToolActionResult>
}): Promise<ToolActionResult> {
  let reservation: ReservedToolRun | undefined
  try {
    args.validate?.()
    if (args.atomicReservation) {
      const accept = () =>
        withMockTestsSerializableTransaction(args.input, async (tx) => {
          const reserved = await reserveMockTestsRun(
            args.input,
            args.principal,
            args.handlerVersion,
            args.actionKey,
            args.actionInput,
            tx
          )
          if (reserved.replay) {
            args.onReplay?.()
            return reserved.replay
          }
          return args.execute(tx, reserved, args.principal.actorId as string)
        }, ASSESSMENT_TRANSACTION_MAX_WAIT_MS)
      try {
        return await accept()
      } catch (error) {
        // Parallel requests using the same key can race while inserting the
        // audit row. Once the winner commits, replay its durable receipt.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
          return await accept()
        throw error
      }
    }
    reservation = await reserveMockTestsRun(
      args.input,
      args.principal,
      args.handlerVersion,
      args.actionKey,
      args.actionInput
    )
    if (reservation.replay) {
      args.onReplay?.()
      return reservation.replay
    }
    return await withMockTestsSerializableTransaction(args.input, (tx) =>
      args.execute(tx, reservation!, args.principal.actorId as string)
    )
  } catch (error) {
    return failMockTestsRunAndThrow(
      reservation?.runId ?? "no-run",
      error,
      args.fallback
    )
  }
}

// ---------------------------------------------------------------------------
// Question bank
// ---------------------------------------------------------------------------

export const executeMockTestsAssessmentCreateQuestion = {
  handlerVersion: "mock-tests.assessment.create-question.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.create-question",
      actionInput: input.input as object,
      fallback:
        "Could not create and add the question. Your content is retained.",
      validate: () => {
        const payload = input.input as QuestionPayload & QuestionDestination
        validateQuestionPayload(payload)
        requireNonNegative(requireDecimal(payload.marks, "marks"), "marks")
        if (!payload.marks)
          throw new ToolActionExecutionError(
            "Marks must be greater than zero.",
            "INVALID_INPUT"
          )
        requireNonPositive(
          requireDecimal(payload.negativeMarks, "negativeMarks"),
          "negativeMarks"
        )
      },
      execute: async (tx, reservation, actorId) => {
        const payload = input.input as QuestionPayload & QuestionDestination
        const data = await createAndAttachQuestion(
          tx,
          {
            ...payload,
            workspaceId: input.workspaceId,
            installationId: input.installationId,
          },
          principal,
          (transaction) =>
            createBankQuestion(transaction, input.workspaceId, actorId, payload)
        )
        const result = {
          rootBlockId: payload.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
        await completeMockTestsRun(tx, reservation.runId, result)
        return { status: "succeeded", runId: reservation.runId, ...result }
      },
    }),
}

export const executeMockTestsQuestionCreate = {
  handlerVersion: "mock-tests.question.create.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "question.create",
      actionInput: input.input as object,
      fallback: "Failed to create the question.",
      validate: () => validateQuestionPayload(input.input as QuestionPayload),
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as QuestionPayload
        const question = await createBankQuestion(
          tx,
          input.workspaceId,
          actorId,
          actionInput
        )
        const questionId = question.id
        const data = { question }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: questionId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: questionId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsQuestionUpdate = {
  handlerVersion: "mock-tests.question.update.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "question.update",
      actionInput: input.input as object,
      fallback: "Failed to update the question.",
      validate: () => validateQuestionPayload(input.input as QuestionPayload),
      execute: async (tx, reservation) => {
        const actionInput = input.input as QuestionPayload & {
          questionId: string
        }
        const question = await updateBankQuestion(tx, {
          workspaceId: input.workspaceId,
          questionId: actionInput.questionId,
          payload: actionInput,
          requireAgentVisibleTargets: principal.invocationSource !== "web",
        })
        const data = { question }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.questionId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.questionId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsQuestionCreateBatch = {
  handlerVersion: "mock-tests.question.create-batch.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "question.create-batch",
      actionInput: input.input as object,
      fallback: "Failed to create questions batch.",
      validate: () => {
        const actionInput = input.input as {
          items?: BatchQuestionItemInput[]
        }
        validateQuestionBatchInput(actionInput.items ?? [])
      },
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as {
          items: BatchQuestionItemInput[]
        }
        const data = await createQuestionBatchService(
          tx,
          {
            workspaceId: input.workspaceId,
            actorId,
            items: actionInput.items,
          },
          principal
        )
        await completeMockTestsRun(tx, reservation.runId, {
          createdBlockIds: [],
          evidenceIds: [],
          data: data as unknown as Record<string, JsonValue>,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          createdBlockIds: [],
          evidenceIds: [],
          data: data as unknown as Record<string, JsonValue>,
        }
      },
    }),
}

export const executeMockTestsQuestionDelete = {
  handlerVersion: "mock-tests.question.delete.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "question.delete",
      actionInput: input.input as object,
      fallback: "Failed to delete the question.",
      execute: async (tx, reservation) => {
        const actionInput = input.input as { questionId: string }
        const existing = await tx.question.findFirst({
          where: {
            id: actionInput.questionId,
            workspaceId: input.workspaceId,
          },
          select: { id: true },
        })
        if (!existing) {
          throw new ToolActionExecutionError(
            "The question is not available in this workspace.",
            "NOT_AVAILABLE"
          )
        }
        await tx.question.update({
          where: { id: actionInput.questionId },
          data: { status: "ARCHIVED" },
        })

        const data = { question: { id: actionInput.questionId, deleted: true } }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.questionId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.questionId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsAssessmentGetDetail = {
  handlerVersion: "mock-tests.assessment.get-detail.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> => {
    const actionInput = input.input as { assessmentId: string }
    requireActorFor(principal)

    try {
      const { result, runId } = await runReadAction(
        input,
        principal,
        handlerVersion,
        async (tx) => {
          const assessment = await tx.assessment.findFirst({
            where: {
              blockId: actionInput.assessmentId,
              workspaceId: input.workspaceId,
            },
            select: {
              blockId: true,
              status: true,
              durationMinutes: true,
              totalMarks: true,
              instructions: true,
              examBlockId: true,
              blueprint: true,
              block: {
                select: {
                  title: true,
                  revision: true,
                  updatedAt: true,
                  allowAgentAccess: true,
                  properties: true,
                },
              },
              _count: {
                select: { questions: true },
              },
            },
          })
          if (!assessment) {
            throw new ToolActionExecutionError(
              "The mock test is not available in this workspace.",
              "NOT_AVAILABLE"
            )
          }
          if (
            principal.invocationSource !== "web" &&
            !assessment.block.allowAgentAccess
          ) {
            throw new ToolActionExecutionError(
              "This test is not exposed to external agents.",
              "FORBIDDEN"
            )
          }

          const props =
            assessment.block.properties &&
            typeof assessment.block.properties === "object" &&
            !Array.isArray(assessment.block.properties)
              ? (assessment.block.properties as Record<string, unknown>)
              : {}
          const passingBenchmark =
            typeof props.passingBenchmark === "number"
              ? props.passingBenchmark
              : 33
          const distinctionBenchmark =
            typeof props.distinctionBenchmark === "number"
              ? props.distinctionBenchmark
              : 70
          const rawBlueprint =
            assessment.blueprint &&
            typeof assessment.blueprint === "object" &&
            !Array.isArray(assessment.blueprint)
              ? (assessment.blueprint as Record<string, unknown>)
              : {}
          const blueprint: Record<string, JsonValue> = {
            sections: Array.isArray(rawBlueprint.sections)
              ? (rawBlueprint.sections as JsonValue)
              : [],
            calculatorAllowed: rawBlueprint.calculatorAllowed === true,
            shuffleQuestions: rawBlueprint.shuffleQuestions !== false,
            ...(rawBlueprint.taxonomy !== undefined
              ? { taxonomy: rawBlueprint.taxonomy as JsonValue }
              : {}),
          }

          return {
            rootBlockId: assessment.blockId,
            data: {
              id: assessment.blockId,
              title: assessment.block.title,
              revision: Number(assessment.block.revision),
              status: assessment.status,
              updatedAt: assessment.block.updatedAt.toISOString(),
              durationMinutes: assessment.durationMinutes,
              totalMarks: num(assessment.totalMarks),
              instructions: assessment.instructions,
              examBlockId: assessment.examBlockId,
              passingBenchmark,
              distinctionBenchmark,
              blueprint,
              questionCount: assessment._count.questions,
            },
          }
        }
      )
      return {
        status: "succeeded",
        runId,
        rootBlockId: result.rootBlockId,
        createdBlockIds: [],
        evidenceIds: [],
        data: result.data,
      }
    } catch (error) {
      throw rethrowReadError(error, "Failed to load the test details.")
    }
  },
}

export const executeMockTestsAssessmentGetQuestions = {
  handlerVersion: "mock-tests.assessment.get-questions.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> => {
    const actionInput = input.input as { assessmentId: string }
    requireActorFor(principal)

    try {
      const { result, runId } = await runReadAction(input, principal, handlerVersion, async (tx) => {
        const assessment = await tx.assessment.findFirst({
          where: {
            blockId: actionInput.assessmentId,
            workspaceId: input.workspaceId,
          },
          select: {
            blockId: true,
            block: { select: { title: true, allowAgentAccess: true } },
          },
        })
        if (!assessment) {
          throw new ToolActionExecutionError(
            "The mock test is not available in this workspace.",
            "NOT_AVAILABLE"
          )
        }
        if (
          principal.invocationSource !== "web" &&
          !assessment.block.allowAgentAccess
        ) {
          throw new ToolActionExecutionError(
            "This test is not exposed to external agents.",
            "FORBIDDEN"
          )
        }

        const configs = await tx.assessmentQuestion.findMany({
          where: {
            assessmentId: actionInput.assessmentId,
            workspaceId: input.workspaceId,
          },
          orderBy: { position: "asc" },
          select: {
            questionId: true,
            section: true,
            position: true,
            marks: true,
            negativeMarks: true,
            question: {
              select: {
                id: true,
                kind: true,
                stem: true,
                difficulty: true,
                metadata: true,
                options: {
                  orderBy: { position: "asc" },
                  select: { key: true, content: true },
                },
                targets: {
                  where: {
                    workspaceId: input.workspaceId,
                    ...(principal.invocationSource !== "web"
                      ? {
                          block: {
                            allowAgentAccess: true,
                            status: BlockStatus.ACTIVE,
                            archivedAt: null,
                          },
                        }
                      : {}),
                  },
                  select: {
                    blockId: true,
                    weight: true,
                    isPrimary: true,
                  },
                  orderBy: [{ isPrimary: "desc" }, { blockId: "asc" }],
                },
              },
            },
          },
        })

        return {
          rootBlockId: assessment.blockId,
          data: {
            assessmentId: actionInput.assessmentId,
            title: assessment.block.title,
            questions: configs.map((config) => {
              const metadata = readQuestionMetadata(config.question.metadata)
              return {
                questionId: config.questionId,
                kind: config.question.kind,
                stem: config.question.stem,
                difficulty: config.question.difficulty,
                source: (metadata.source ?? null) as JsonValue,
                tags: (metadata.tags ?? []) as JsonValue,
                section: config.section,
                position: config.position,
                marks: num(config.marks),
                negativeMarks: num(config.negativeMarks),
                options: config.question.options.map((option) => ({
                  key: option.key,
                  content: option.content,
                })),
                targets: (config.question.targets ?? []).map((target) => ({
                  blockId: target.blockId,
                  weight: num(target.weight),
                  isPrimary: target.isPrimary,
                })),
              }
            }),
          },
        }
      })
      return {
        status: "succeeded",
        runId,
        rootBlockId: result.rootBlockId,
        createdBlockIds: [],
        evidenceIds: [],
        data: result.data,
      }
    } catch (error) {
      throw rethrowReadError(error, "Failed to load the test questions.")
    }
  },
}

// ---------------------------------------------------------------------------
// Test builder
// ---------------------------------------------------------------------------

export const executeMockTestsAssessmentCreate = {
  handlerVersion: "mock-tests.assessment.create.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.create",
      actionInput: input.input as object,
      fallback: "Failed to create the mock test.",
      validate: () => {
        const actionInput = input.input as {
          title?: string
          durationMinutes?: number | null
          totalMarks?: number | null
          allowAgentAccess?: unknown
          visibility?: unknown
        }
        assertNoAgentGovernanceFields(actionInput, principal.invocationSource)
        if (!actionInput.title?.trim()) {
          throw new ToolActionExecutionError(
            "A test title is required.",
            "INVALID_INPUT"
          )
        }
        requireOptionalPositiveInt(
          actionInput.durationMinutes,
          "durationMinutes"
        )
        if (
          actionInput.totalMarks !== null &&
          actionInput.totalMarks !== undefined
        ) {
          requireDecimal(actionInput.totalMarks, "totalMarks")
        }
      },
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as {
          title: string
          instructions?: string | null
          durationMinutes?: number | null
          totalMarks?: number | null
          examBlockId?: string | null
          blueprint?: Record<string, unknown>
          passingBenchmark?: number | null
          distinctionBenchmark?: number | null
        }
        if (actionInput.examBlockId) {
          await assertAssessmentStudyContext(
            tx,
            input.workspaceId,
            actionInput.examBlockId,
            principal.invocationSource !== "web"
          )
        }

        const blockId = crypto.randomUUID()
        const installation = await tx.toolInstallation.findFirstOrThrow({
          where: {
            id: input.installationId,
            workspaceId: input.workspaceId,
            status: "ACTIVE",
          },
          include: { toolRelease: true },
        })
        const blockType = await tx.blockType.findFirstOrThrow({
          where: {
            key: "mock-tests.assessment",
            toolDefinitionId: installation.toolDefinitionId,
          },
        })
        await tx.block.create({
          data: {
            id: blockId,
            workspaceId: input.workspaceId,
            originToolInstallationId: input.installationId,
            originToolRunId: reservation.runId,
            createdById: actorId,
            blockTypeId: blockType.id,
            status: BlockStatus.ACTIVE,
            visibility: BlockVisibility.WORKSPACE,
            allowAgentAccess: true,
            title: actionInput.title.trim(),
            slug: `test-${blockId.replace(/-/g, "")}`,
            summary: null,
            properties: {
              passingBenchmark: actionInput.passingBenchmark ?? 33,
              distinctionBenchmark: actionInput.distinctionBenchmark ?? 70,
            },
            schemaVersion: 1,
            revision: 1,
          },
        })
        const blueprint =
          principal.invocationSource === "web"
            ? (actionInput.blueprint ?? {})
            : pickAuthoringBlueprintFields(
                actionInput.blueprint,
                principal.invocationSource
              )

        await tx.assessment.create({
          data: {
            blockId,
            workspaceId: input.workspaceId,
            examBlockId: actionInput.examBlockId ?? null,
            status: "DRAFT",
            durationMinutes: actionInput.durationMinutes ?? null,
            totalMarks: actionInput.totalMarks ?? null,
            instructions: actionInput.instructions ?? null,
            blueprint: blueprint as Prisma.InputJsonValue,
            publishedAt: null,
          },
        })

        const data = {
          assessment: {
            id: blockId,
            title: actionInput.title.trim(),
            status: "draft",
          },
        }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: blockId,
          createdBlockIds: [blockId],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: blockId,
          createdBlockIds: [blockId],
          evidenceIds: [],
          data,
        }
      },
    }),
}

function createAssessmentManagementExecutor(operation: "rename" | "delete") {
  const actionKey = `assessment.${operation}`
  return {
    handlerVersion: `mock-tests.${actionKey}.v1`,
    execute: async (
      input: ExecuteToolActionInput,
      principal: ToolExecutionPrincipal,
      handlerVersion: string
    ): Promise<ToolActionResult> =>
      runWriteAction({
        input,
        principal,
        handlerVersion,
        actionKey,
        actionInput: input.input as object,
        fallback:
          operation === "rename"
            ? "Failed to rename the assessment."
            : "Failed to delete the assessment.",
        execute: async (tx, reservation) => {
          const payload = input.input as {
            assessmentId: string
            expectedRevision: number
            title?: string
          }
          const assessment = await manageAssessment(
            tx,
            {
              workspaceId: input.workspaceId,
              installationId: input.installationId,
              ...payload,
              operation,
            },
            principal
          )
          const data = { assessment }
          await completeMockTestsRun(tx, reservation.runId, {
            rootBlockId: assessment.id,
            createdBlockIds: [],
            evidenceIds: [],
            data,
          })
          return {
            status: "succeeded",
            runId: reservation.runId,
            rootBlockId: assessment.id,
            createdBlockIds: [],
            evidenceIds: [],
            data,
          }
        },
      }),
  }
}

export const executeMockTestsAssessmentRename =
  createAssessmentManagementExecutor("rename")
export const executeMockTestsAssessmentDelete =
  createAssessmentManagementExecutor("delete")

export const executeMockTestsAssessmentUpdate = {
  handlerVersion: "mock-tests.assessment.update.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.update",
      actionInput: input.input as object,
      fallback: "Failed to update the mock test.",
      validate: () => {
        const actionInput = input.input as {
          title?: string
          durationMinutes?: number | null
          totalMarks?: number | null
          allowAgentAccess?: unknown
          visibility?: unknown
        }
        assertNoAgentGovernanceFields(actionInput, principal.invocationSource)
        if (!actionInput.title?.trim()) {
          throw new ToolActionExecutionError(
            "A test title is required.",
            "INVALID_INPUT"
          )
        }
        requireOptionalPositiveInt(
          actionInput.durationMinutes,
          "durationMinutes"
        )
        if (
          actionInput.totalMarks !== null &&
          actionInput.totalMarks !== undefined
        ) {
          requireDecimal(actionInput.totalMarks, "totalMarks")
        }
      },
      execute: async (tx, reservation) => {
        const actionInput = input.input as {
          assessmentId: string
          expectedRevision: number
          title: string
          instructions?: string | null
          durationMinutes?: number | null
          totalMarks?: number | null
          examBlockId?: string | null
          blueprint?: Record<string, unknown>
          passingBenchmark?: number | null
          distinctionBenchmark?: number | null
        }
        await lockAssessmentPaper(
          tx,
          input.workspaceId,
          actionInput.assessmentId,
          true
        )
        const actualRevision = await requireAssessmentRevision(tx, {
          workspaceId: input.workspaceId,
          assessmentId: actionInput.assessmentId,
          expectedRevision: actionInput.expectedRevision,
        })
        if (actionInput.examBlockId) {
          await assertAssessmentStudyContext(
            tx,
            input.workspaceId,
            actionInput.examBlockId,
            principal.invocationSource !== "web"
          )
        }

        const existingBlock = await tx.block.findUnique({
          where: { id: actionInput.assessmentId },
          select: { properties: true },
        })
        const currentProps =
          (existingBlock?.properties as Record<string, unknown>) ?? {}
        const updatedProps = {
          ...currentProps,
          ...(actionInput.passingBenchmark !== undefined
            ? { passingBenchmark: actionInput.passingBenchmark ?? 33 }
            : {}),
          ...(actionInput.distinctionBenchmark !== undefined
            ? { distinctionBenchmark: actionInput.distinctionBenchmark ?? 70 }
            : {}),
        }

        await tx.block.update({
          where: { id: actionInput.assessmentId },
          data: {
            title: actionInput.title.trim(),
            properties: updatedProps,
          },
        })
        const existingAssessment = await tx.assessment.findUnique({
          where: { blockId: actionInput.assessmentId },
          select: { blueprint: true },
        })
        const currentBlueprint =
          existingAssessment?.blueprint &&
          typeof existingAssessment.blueprint === "object" &&
          !Array.isArray(existingAssessment.blueprint)
            ? (existingAssessment.blueprint as Record<string, unknown>)
            : {}
        const incomingBlueprint =
          principal.invocationSource === "web"
            ? ((actionInput.blueprint ?? {}) as Record<string, unknown>)
            : pickAuthoringBlueprintFields(
                actionInput.blueprint,
                principal.invocationSource
              )
        const mergedBlueprint = {
          ...currentBlueprint,
          ...incomingBlueprint,
        }

        await tx.assessment.update({
          where: { blockId: actionInput.assessmentId },
          data: {
            ...(actionInput.examBlockId !== undefined
              ? { examBlockId: actionInput.examBlockId }
              : {}),
            durationMinutes: actionInput.durationMinutes ?? null,
            totalMarks: actionInput.totalMarks ?? null,
            instructions: actionInput.instructions ?? null,
            blueprint: mergedBlueprint as Prisma.InputJsonValue,
          },
        })
        await bumpAssessmentRevision(
          tx,
          actionInput.assessmentId,
          actualRevision
        )

        const data = {
          assessment: {
            id: actionInput.assessmentId,
            title: actionInput.title.trim(),
            revision: actualRevision + 1,
          },
        }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsAssessmentCreateV2 = {
  handlerVersion: "mock-tests.assessment.create.v2",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.create",
      actionInput: input.input as object,
      fallback: "Failed to create the mock test.",
      validate: () =>
        assertSafeAssessmentConfigInput(
          input.input as SafeAssessmentConfigInput,
          principal.invocationSource,
          { deferPartialBenchmarkOrdering: true, requireTitle: false }
        ),
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as SafeAssessmentConfigInput
        const data = await createAssessmentWithQuestionsService(
          tx,
          {
            workspaceId: input.workspaceId,
            installationId: input.installationId,
            runId: reservation.runId,
            actorId,
            input: { ...actionInput, items: [] },
          },
          principal
        )
        const payload = { assessment: data.assessment }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: data.assessment.id,
          createdBlockIds: [data.assessment.id],
          evidenceIds: [],
          data: payload,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: data.assessment.id,
          createdBlockIds: [data.assessment.id],
          evidenceIds: [],
          data: payload,
        }
      },
    }),
}

export const executeMockTestsAssessmentUpdateV2 = {
  handlerVersion: "mock-tests.assessment.update.v2",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.update",
      actionInput: input.input as object,
      fallback: "Failed to update the mock test.",
      validate: () =>
        assertSafeAssessmentConfigInput(
          input.input as SafeAssessmentConfigInput,
          principal.invocationSource,
          { deferPartialBenchmarkOrdering: true, requireTitle: false }
        ),
      execute: async (tx, reservation) => {
        const actionInput = input.input as SafeAssessmentConfigInput & {
          assessmentId: string
          expectedRevision: number
        }
        const updated = await updateAssessmentConfigService(
          tx,
          {
            workspaceId: input.workspaceId,
            installationId: input.installationId,
            assessmentId: actionInput.assessmentId,
            expectedRevision: actionInput.expectedRevision,
            input: actionInput,
          },
          principal
        )
        const data = { assessment: updated }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsAssessmentCreateWithQuestions = {
  handlerVersion: "mock-tests.assessment.create-with-questions.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.create-with-questions",
      actionInput: input.input as object,
      fallback: "Failed to create assessment with questions.",
      validate: () =>
        validateCreateWithQuestionsInput(
          input.input as SafeAssessmentConfigInput & {
            items?: CompositeAssessmentItemInput[]
          },
          principal.invocationSource
        ),
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as SafeAssessmentConfigInput & {
          items?: CompositeAssessmentItemInput[]
        }
        const data = await createAssessmentWithQuestionsService(
          tx,
          {
            workspaceId: input.workspaceId,
            installationId: input.installationId,
            runId: reservation.runId,
            actorId,
            input: actionInput,
          },
          principal
        )
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: data.assessment.id,
          createdBlockIds: [data.assessment.id],
          evidenceIds: [],
          data: data as unknown as Record<string, JsonValue>,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: data.assessment.id,
          createdBlockIds: [data.assessment.id],
          evidenceIds: [],
          data: data as unknown as Record<string, JsonValue>,
        }
      },
    }),
}

export const executeMockTestsAssessmentApplyPaperChanges = {
  handlerVersion: "mock-tests.assessment.apply-paper-changes.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.apply-paper-changes",
      actionInput: input.input as object,
      fallback: "Failed to apply paper changes.",
      validate: () => {
        const actionInput = input.input as {
          sections?: unknown
          operations?: PaperChangeOperationInput[]
        }
        validateApplyPaperChangesInput(actionInput)
      },
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as {
          assessmentId: string
          expectedRevision: number
          sections?: Array<{
            key: string
            title: string
            description?: string | null
          }>
          operations: PaperChangeOperationInput[]
        }
        const data = await applyAssessmentPaperChangesService(
          tx,
          {
            workspaceId: input.workspaceId,
            installationId: input.installationId,
            actorId,
            assessmentId: actionInput.assessmentId,
            expectedRevision: actionInput.expectedRevision,
            sections: actionInput.sections,
            operations: actionInput.operations,
          },
          principal
        )
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data: data as unknown as Record<string, JsonValue>,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data: data as unknown as Record<string, JsonValue>,
        }
      },
    }),
}

export const executeMockTestsAssessmentValidate = {
  handlerVersion: "mock-tests.assessment.validate.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> => {
    const actionInput = input.input as {
      assessmentId: string
      expectedRevision?: number
    }
    requireActorFor(principal)
    try {
      const { result, runId } = await runReadAction(
        input,
        principal,
        handlerVersion,
        async (tx) => {
          const data = await validateAssessmentReadinessService(
            tx,
            {
              workspaceId: input.workspaceId,
              installationId: input.installationId,
              assessmentId: actionInput.assessmentId,
              expectedRevision: actionInput.expectedRevision,
            },
            principal
          )
          return {
            rootBlockId: actionInput.assessmentId,
            data: data as unknown as Record<string, JsonValue>,
          }
        }
      )
      return {
        status: "succeeded",
        runId,
        rootBlockId: result.rootBlockId,
        createdBlockIds: [],
        evidenceIds: [],
        data: result.data,
      }
    } catch (error) {
      throw rethrowReadError(error, "Failed to validate the mock test.")
    }
  },
}

export const executeMockTestsAssessmentClone = {
  handlerVersion: "mock-tests.assessment.clone.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.clone",
      actionInput: input.input as object,
      fallback: "Failed to clone the mock test.",
      validate: () => {
        const actionInput = input.input as {
          sourceAssessmentId?: string
          targetTitle?: string | null
        }
        if (!actionInput.sourceAssessmentId) {
          throw new ToolActionExecutionError(
            "Source assessment ID is required.",
            "INVALID_INPUT"
          )
        }
        if (
          actionInput.targetTitle &&
          actionInput.targetTitle.trim().length > 120
        ) {
          throw new ToolActionExecutionError(
            "Target title must be 120 characters or fewer.",
            "INVALID_INPUT"
          )
        }
      },
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as {
          sourceAssessmentId: string
          targetTitle?: string | null
        }

        const source = await tx.assessment.findUnique({
          where: { blockId: actionInput.sourceAssessmentId },
          include: {
            block: true,
            workspace: { select: { archivedAt: true } },
            versions: {
              take: 1,
              orderBy: { revision: "desc" },
              include: { questions: { orderBy: { position: "asc" } } },
            },
            questions: {
              orderBy: { position: "asc" },
              include: {
                question: {
                  include: {
                    options: { orderBy: { position: "asc" } },
                    solution: {
                      include: {
                        correctOptions: true,
                      },
                    },
                  },
                },
              },
            },
          },
        })

        if (
          !source ||
          source.block.status !== BlockStatus.ACTIVE ||
          source.block.archivedAt
        ) {
          throw new ToolActionExecutionError(
            "The source test paper is not available.",
            "NOT_AVAILABLE"
          )
        }

        const sourceBlueprint =
          source.blueprint &&
          typeof source.blueprint === "object" &&
          !Array.isArray(source.blueprint)
            ? (source.blueprint as Record<string, unknown>)
            : {}
        const isSameWorkspace = source.workspaceId === input.workspaceId
        const isPublicOrUnlisted =
          sourceBlueprint.visibility === "public" ||
          sourceBlueprint.visibility === "unlisted"
        const isCloningAllowed = sourceBlueprint.allowCloning !== false

        if (
          !isSameWorkspace &&
          (!isPublicOrUnlisted ||
            !isCloningAllowed ||
            !publicationAllowsCloning(source.versions[0]) ||
            source.status !== "PUBLISHED" ||
            source.workspace.archivedAt)
        ) {
          throw new ToolActionExecutionError(
            "This test paper does not permit cloning.",
            "FORBIDDEN"
          )
        }

        const published = isSameWorkspace ? null : source.versions[0]
        const questions = published
          ? published.questions.map(({ content, ...row }) => ({
              ...row,
              question: { ...readPublishedQuestion(content), metadata: {} },
            }))
          : source.questions
        const blockType = await tx.blockType.findUnique({
          where: { key: "mock-tests.assessment" },
          select: { id: true },
        })
        if (!blockType) {
          throw new ToolActionExecutionError(
            "Mock test block type is not registered.",
            "NOT_AVAILABLE"
          )
        }

        const newBlockId = crypto.randomUUID()
        const newTitle =
          actionInput.targetTitle?.trim() || `${source.block.title} (Clone)`

        const clonedBlueprint = {
          ...sourceBlueprint,
          ...(published?.blueprint as Prisma.InputJsonObject),
          visibility: "private",
        }

        await tx.block.create({
          data: {
            id: newBlockId,
            workspaceId: input.workspaceId,
            originToolInstallationId: input.installationId,
            originToolRunId: reservation.runId,
            createdById: actorId,
            blockTypeId: blockType.id,
            status: BlockStatus.ACTIVE,
            visibility: BlockVisibility.WORKSPACE,
            allowAgentAccess: true,
            title: newTitle,
            slug: `test-${newBlockId.replace(/-/g, "")}`,
            summary: source.block.summary,
            properties: (source.block.properties as Prisma.InputJsonValue) ?? {
              passingBenchmark: 33,
              distinctionBenchmark: 70,
            },
            schemaVersion: 1,
            revision: 1,
          },
        })

        await tx.assessment.create({
          data: {
            blockId: newBlockId,
            workspaceId: input.workspaceId,
            examBlockId: isSameWorkspace ? source.examBlockId : null,
            status: "DRAFT",
            durationMinutes: published
              ? published.durationMinutes
              : source.durationMinutes,
            totalMarks: source.totalMarks,
            instructions: published
              ? published.instructions
              : source.instructions,
            blueprint: clonedBlueprint as Prisma.InputJsonValue,
            publishedAt: null,
          },
        })

        for (const aq of questions) {
          const originalQ = aq.question
          const newQuestionId = crypto.randomUUID()

          await tx.question.create({
            data: {
              id: newQuestionId,
              workspaceId: input.workspaceId,
              authoredById: actorId,
              kind: originalQ.kind,
              status: "PUBLISHED",
              stem: originalQ.stem,
              difficulty: originalQ.difficulty,
              metadata: (originalQ.metadata as Prisma.InputJsonValue) ?? {},
              publishedAt: new Date(),
            },
          })

          const correctOptionIds = new Set(
            originalQ.solution?.correctOptions.map(
              (co) => co.questionOptionId
            ) ?? []
          )
          const answerKeys = originalQ.options
            .filter((opt) => correctOptionIds.has(opt.id))
            .map((opt) => opt.key)

          await replaceQuestionContent(tx, {
            workspaceId: input.workspaceId,
            questionId: newQuestionId,
            payload: {
              kind: originalQ.kind,
              stem: originalQ.stem,
              difficulty: originalQ.difficulty,
              options: originalQ.options.map((opt) => ({
                key: opt.key,
                content: opt.content,
                position: opt.position,
              })),
              answerKeys,
              explanation: originalQ.solution?.explanation ?? null,
              numericAnswer: num(originalQ.solution?.numericAnswer),
              textAnswer: originalQ.solution?.textAnswer ?? null,
            },
          })

          await tx.assessmentQuestion.create({
            data: {
              id: crypto.randomUUID(),
              workspaceId: input.workspaceId,
              assessmentId: newBlockId,
              questionId: newQuestionId,
              section: aq.section,
              position: aq.position,
              marks: aq.marks,
              negativeMarks: aq.negativeMarks,
              isRequired: aq.isRequired,
            },
          })
        }

        const data = {
          assessment: {
            id: newBlockId,
            title: newTitle,
            status: "draft",
            questionCount: questions.length,
          },
        }

        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: newBlockId,
          createdBlockIds: [newBlockId],
          evidenceIds: [],
          data,
        })

        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: newBlockId,
          createdBlockIds: [newBlockId],
          evidenceIds: [],
          data,
        }
      },
    }),
}

type AssessmentQuestionInput = {
  questionId: string
  section?: string | null
  position: number
  marks: number
  negativeMarks: number
}

/**
 * Sets the full question list for an assessment. The caller sends the complete
 * assembled list (existing + new) with positions, so the builder is a simple
 * upsert and position conflicts are impossible. Mirrors the exam-prep reorder
 * flow, but per-question marks/negative-marks/section are preserved.
 */
export const executeMockTestsAssessmentAddQuestions = {
  handlerVersion: "mock-tests.assessment.add-questions.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.add-questions",
      actionInput: input.input as object,
      fallback: "Failed to update the test questions.",
      validate: () => {
        const actionInput = input.input as {
          questions?: AssessmentQuestionInput[]
        }
        const questions = actionInput.questions ?? []
        if (questions.length > 200) {
          throw new ToolActionExecutionError(
            "A test can hold at most 200 questions.",
            "INVALID_INPUT"
          )
        }
        const seenQuestions = new Set<string>()
        const seenPositions = new Set<number>()
        for (const entry of questions) {
          if (seenQuestions.has(entry.questionId)) {
            throw new ToolActionExecutionError(
              `Question "${entry.questionId}" appears more than once.`,
              "INVALID_INPUT"
            )
          }
          if (seenPositions.has(entry.position)) {
            throw new ToolActionExecutionError(
              `Position "${entry.position}" is used more than once.`,
              "INVALID_INPUT"
            )
          }
          seenQuestions.add(entry.questionId)
          seenPositions.add(entry.position)
          requireDecimal(entry.marks, "marks")
          requireNonNegative(entry.marks, "marks")
          requireDecimal(entry.negativeMarks, "negativeMarks")
          requireNonPositive(entry.negativeMarks, "negativeMarks")
        }
      },
      execute: async (tx, reservation) => {
        const actionInput = input.input as {
          assessmentId: string
          expectedRevision: number
          questions: AssessmentQuestionInput[]
        }
        const actualRevision = await requireAssessmentRevision(tx, {
          workspaceId: input.workspaceId,
          assessmentId: actionInput.assessmentId,
          expectedRevision: actionInput.expectedRevision,
        })

        await requireUnusedPaper(
          tx,
          input.workspaceId,
          actionInput.assessmentId
        )
        // Validate every referenced question belongs to the workspace and is
        // not archived.
        const questionIds = actionInput.questions.map(
          (entry) => entry.questionId
        )
        if (questionIds.length)
          await tx.$queryRaw`
          SELECT id FROM questions
          WHERE workspace_id = ${input.workspaceId}::uuid
            AND id IN (${Prisma.join(questionIds.map((id) => Prisma.sql`${id}::uuid`))})
          ORDER BY id FOR SHARE
        `
        const questions = await tx.question.findMany({
          where: { id: { in: questionIds }, workspaceId: input.workspaceId },
          select: { id: true, status: true },
        })
        for (const entry of actionInput.questions) {
          const question = questions.find((q) => q.id === entry.questionId)
          if (!question || question.status === "ARCHIVED") {
            throw new ToolActionExecutionError(
              `Question "${entry.questionId}" is not available in this workspace.`,
              "INVALID_INPUT"
            )
          }
        }

        // Replace the paper wholesale so position swaps can never collide with
        // the unique [assessmentId, position] index. Nothing else references
        // AssessmentQuestion rows, so recreate is safe and idempotent.
        await tx.assessmentQuestion.deleteMany({
          where: {
            assessmentId: actionInput.assessmentId,
            workspaceId: input.workspaceId,
          },
        })
        if (actionInput.questions.length > 0) {
          await tx.assessmentQuestion.createMany({
            data: actionInput.questions.map((entry) => ({
              id: crypto.randomUUID(),
              workspaceId: input.workspaceId,
              assessmentId: actionInput.assessmentId,
              questionId: entry.questionId,
              section: entry.section ?? null,
              position: entry.position,
              marks: entry.marks,
              negativeMarks: entry.negativeMarks,
              isRequired: true,
            })),
          })
        }
        await bumpAssessmentRevision(
          tx,
          actionInput.assessmentId,
          actualRevision
        )

        const data = {
          assessment: {
            id: actionInput.assessmentId,
            questionCount: actionInput.questions.length,
            revision: actualRevision + 1,
          },
        }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsAssessmentRemoveQuestion = {
  handlerVersion: "mock-tests.assessment.remove-question.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.remove-question",
      actionInput: input.input as object,
      fallback: "Failed to remove the question.",
      execute: async (tx, reservation) => {
        const actionInput = input.input as {
          assessmentId: string
          expectedRevision: number
          questionId: string
        }
        await requireUnusedPaper(
          tx,
          input.workspaceId,
          actionInput.assessmentId
        )
        const actualRevision = await requireAssessmentRevision(tx, {
          workspaceId: input.workspaceId,
          assessmentId: actionInput.assessmentId,
          expectedRevision: actionInput.expectedRevision,
        })
        await tx.assessmentQuestion.deleteMany({
          where: {
            assessmentId: actionInput.assessmentId,
            workspaceId: input.workspaceId,
            questionId: actionInput.questionId,
          },
        })
        await bumpAssessmentRevision(
          tx,
          actionInput.assessmentId,
          actualRevision
        )

        const data = {
          assessment: {
            id: actionInput.assessmentId,
            removedQuestionId: actionInput.questionId,
            revision: actualRevision + 1,
          },
        }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsAssessmentReorderQuestions = {
  handlerVersion: "mock-tests.assessment.reorder-questions.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.reorder-questions",
      actionInput: input.input as object,
      fallback: "Failed to reorder the test questions.",
      validate: () => {
        const actionInput = input.input as { questionIds?: string[] }
        const questionIds = actionInput.questionIds ?? []
        if (new Set(questionIds).size !== questionIds.length) {
          throw new ToolActionExecutionError(
            "questionIds must not contain duplicates.",
            "INVALID_INPUT"
          )
        }
      },
      execute: async (tx, reservation) => {
        const actionInput = input.input as {
          assessmentId: string
          expectedRevision: number
          questionIds: string[]
        }
        await requireUnusedPaper(
          tx,
          input.workspaceId,
          actionInput.assessmentId
        )
        const [actualRevision, current] = await Promise.all([
          requireAssessmentRevision(tx, {
            workspaceId: input.workspaceId,
            assessmentId: actionInput.assessmentId,
            expectedRevision: actionInput.expectedRevision,
          }),
          tx.assessmentQuestion.findMany({
            where: {
              assessmentId: actionInput.assessmentId,
              workspaceId: input.workspaceId,
            },
            select: { questionId: true, position: true },
          }),
        ])
        const positionByQuestionId = new Map(
          current.map((row) => [row.questionId, row.position])
        )
        if (
          actionInput.questionIds.length !== positionByQuestionId.size ||
          actionInput.questionIds.some((id) => !positionByQuestionId.has(id))
        ) {
          throw new ToolActionExecutionError(
            "questionIds must match the test's current question set.",
            "INVALID_INPUT"
          )
        }

        const changed = actionInput.questionIds
          .map((questionId, position) => ({ questionId, position }))
          .filter(
            ({ questionId, position }) =>
              positionByQuestionId.get(questionId) !== position
          )

        if (changed.length > 0) {
          // Two-phase diff reorder so swaps among changed rows never collide with
          // the unique [assessmentId, position] index while unchanged rows stay untouched.
          await tx.assessmentQuestion.updateMany({
            where: {
              assessmentId: actionInput.assessmentId,
              workspaceId: input.workspaceId,
              questionId: { in: changed.map((item) => item.questionId) },
            },
            data: { position: { increment: 10000 } },
          })
          await Promise.all(
            changed.map(({ questionId, position }) =>
              tx.assessmentQuestion.update({
                where: {
                  assessmentId_questionId: {
                    assessmentId: actionInput.assessmentId,
                    questionId,
                  },
                },
                data: { position },
              })
            )
          )
          await bumpAssessmentRevision(
            tx,
            actionInput.assessmentId,
            actualRevision
          )
        }

        const nextRevision =
          changed.length > 0 ? actualRevision + 1 : actualRevision
        const data = {
          assessment: {
            id: actionInput.assessmentId,
            questionOrder: actionInput.questionIds,
            revision: nextRevision,
          },
        }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsAssessmentPublish = {
  handlerVersion: "mock-tests.assessment.publish.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.publish",
      actionInput: input.input as object,
      fallback: "Failed to publish the mock test.",
      execute: async (tx, reservation) => {
        const actionInput = input.input as {
          assessmentId: string
          expectedRevision: number
          resultReleaseAt?: string | null
          revealSolutions?: boolean
        }
        const release = z.iso
          .datetime()
          .nullable()
          .optional()
          .safeParse(actionInput.resultReleaseAt)
        if (!release.success)
          throw new ToolActionExecutionError(
            "Use a valid UTC result release date.",
            "INVALID_INPUT"
          )
        await lockAssessmentPaper(
          tx,
          input.workspaceId,
          actionInput.assessmentId,
          true
        )
        const actualRevision = await requireAssessmentRevision(tx, {
          workspaceId: input.workspaceId,
          assessmentId: actionInput.assessmentId,
          expectedRevision: actionInput.expectedRevision,
        })

        const assessment = await tx.assessment.findFirstOrThrow({
          where: {
            blockId: actionInput.assessmentId,
            workspaceId: input.workspaceId,
          },
          select: {
            status: true,
            versions: {
              select: {
                revision: true,
                resultReleaseAt: true,
                revealSolutions: true,
              },
              orderBy: { revision: "desc" },
              take: 1,
            },
          },
        })
        const previousVersion = assessment.versions[0]
        const policy = {
          resultReleaseAt:
            release.data === undefined
              ? (previousVersion?.resultReleaseAt ?? null)
              : release.data === null
                ? null
                : new Date(release.data),
          revealSolutions:
            actionInput.revealSolutions ??
            previousVersion?.revealSolutions ??
            true,
        }
        const questionCount = await tx.assessmentQuestion.count({
          where: {
            assessmentId: actionInput.assessmentId,
            workspaceId: input.workspaceId,
          },
        })
        if (questionCount < 1) {
          throw new ToolActionExecutionError(
            "Add at least one question before publishing.",
            "INVALID_INPUT"
          )
        }
        if (
          assessment.status === "ARCHIVED" ||
          (previousVersion?.revision === BigInt(actualRevision) &&
            (previousVersion.resultReleaseAt?.getTime() ?? null) ===
              (policy.resultReleaseAt?.getTime() ?? null) &&
            previousVersion.revealSolutions === policy.revealSolutions)
        ) {
          throw new ToolActionExecutionError(
            "There are no changes to publish for this assessment.",
            "INVALID_INPUT"
          )
        }
        await tx.$queryRaw`
          SELECT q.id FROM assessment_questions aq
          JOIN questions q ON q.id = aq.question_id
          WHERE aq.assessment_id = ${actionInput.assessmentId}::uuid
            AND aq.workspace_id = ${input.workspaceId}::uuid
          ORDER BY q.id FOR SHARE OF q
        `

        const versionId = await publishAssessmentVersion(
          tx,
          input.workspaceId,
          actionInput.assessmentId,
          actualRevision + 1,
          policy
        )

        await tx.assessment.update({
          where: { blockId: actionInput.assessmentId },
          data: { status: "PUBLISHED", publishedAt: new Date() },
        })
        await bumpAssessmentRevision(
          tx,
          actionInput.assessmentId,
          actualRevision
        )

        const data = {
          assessment: {
            id: actionInput.assessmentId,
            status: "published",
            questionCount,
            versionId,
            revision: actualRevision + 1,
          },
        }
        await completeMockTestsRun(tx, reservation.runId, {
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          rootBlockId: actionInput.assessmentId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

type SafePublishAudience = "private" | "workspace"

type SafePublishInput = {
  assessmentId: string
  expectedRevision: number
  resultReleaseAt?: string | null
  revealSolutions?: boolean
}

function isWriterRole(role: string): boolean {
  return role === "OWNER" || role === "EDITOR"
}

function readBlueprintVisibility(blueprint: unknown): unknown {
  if (!blueprint || typeof blueprint !== "object" || Array.isArray(blueprint)) {
    return undefined
  }
  return (blueprint as Record<string, unknown>).visibility
}

async function executeAudienceSafePublish(params: {
  input: ExecuteToolActionInput
  principal: ToolExecutionPrincipal
  handlerVersion: string
  actionKey: "assessment.publish-private" | "assessment.publish-workspace"
  audience: SafePublishAudience
  fallback: string
}): Promise<ToolActionResult> {
  const { input, principal, handlerVersion, actionKey, audience, fallback } =
    params
  return runWriteAction({
    input,
    principal,
    handlerVersion,
    actionKey,
    actionInput: input.input as object,
    fallback,
    execute: async (tx, reservation) => {
      const actionInput = input.input as SafePublishInput
      const actorId = requireActorFor(principal)
      const release = z.iso
        .datetime()
        .nullable()
        .optional()
        .safeParse(actionInput.resultReleaseAt)
      if (!release.success) {
        throw new ToolActionExecutionError(
          "Use a valid UTC result release date.",
          "INVALID_INPUT"
        )
      }

      const [workspace, membership] = await Promise.all([
        tx.workspace.findFirst({
          where: { id: input.workspaceId, archivedAt: null },
          select: { id: true, kind: true, slug: true },
        }),
        tx.workspaceMember.findUnique({
          where: {
            workspaceId_userId: {
              workspaceId: input.workspaceId,
              userId: actorId,
            },
          },
          select: { role: true },
        }),
      ])
      if (!workspace || !membership || !isWriterRole(membership.role)) {
        throw new ToolActionExecutionError(
          "Workspace write access is required.",
          "FORBIDDEN"
        )
      }
      if (audience === "private" && workspace.kind !== "PERSONAL") {
        throw new ToolActionExecutionError(
          "Private publication is only permitted in a personal workspace.",
          "FORBIDDEN"
        )
      }
      if (
        audience === "workspace" &&
        workspace.kind !== "PERSONAL" &&
        workspace.kind !== "SHARED"
      ) {
        throw new ToolActionExecutionError(
          "Workspace publication is not permitted in this workspace type.",
          "FORBIDDEN"
        )
      }

      await lockAssessmentPaper(
        tx,
        input.workspaceId,
        actionInput.assessmentId,
        true
      )

      const assessmentRecord = await tx.assessment.findFirst({
        where: {
          blockId: actionInput.assessmentId,
          workspaceId: input.workspaceId,
          block: {
            status: BlockStatus.ACTIVE,
            archivedAt: null,
            originToolInstallationId: input.installationId,
            blockType: { key: "mock-tests.assessment" },
          },
        },
        select: {
          status: true,
          blueprint: true,
          block: {
            select: {
              allowAgentAccess: true,
            },
          },
          versions: {
            select: {
              revision: true,
              resultReleaseAt: true,
              revealSolutions: true,
            },
            orderBy: { revision: "desc" },
            take: 1,
          },
        },
      })
      if (!assessmentRecord || assessmentRecord.status === "ARCHIVED") {
        throw new ToolActionExecutionError(
          "The mock test is not available in this workspace.",
          "NOT_AVAILABLE"
        )
      }
      if (
        principal.invocationSource !== "web" &&
        !assessmentRecord.block.allowAgentAccess
      ) {
        throw new ToolActionExecutionError(
          "This test is not exposed to external agents.",
          "FORBIDDEN"
        )
      }

      const visibility = readBlueprintVisibility(assessmentRecord.blueprint)
      if (
        visibility !== undefined &&
        visibility !== null &&
        visibility !== "private"
      ) {
        throw new ToolActionExecutionError(
          "Public, community, or link-shared assessments cannot be published through agent-safe audience publication.",
          "FORBIDDEN"
        )
      }

      const actualRevision = await requireAssessmentRevision(tx, {
        workspaceId: input.workspaceId,
        assessmentId: actionInput.assessmentId,
        expectedRevision: actionInput.expectedRevision,
      })

      const previousVersion = assessmentRecord.versions[0]
      const policy = {
        resultReleaseAt:
          release.data === undefined
            ? (previousVersion?.resultReleaseAt ?? null)
            : release.data === null
              ? null
              : new Date(release.data),
        revealSolutions:
          actionInput.revealSolutions ??
          previousVersion?.revealSolutions ??
          true,
      }

      if (previousVersion) {
        const now = new Date()
        if (
          previousVersion.resultReleaseAt !== null &&
          previousVersion.resultReleaseAt.getTime() > now.getTime()
        ) {
          if (
            policy.resultReleaseAt === null ||
            policy.resultReleaseAt.getTime() <
              previousVersion.resultReleaseAt.getTime()
          ) {
            throw new ToolActionExecutionError(
              "Cannot clear or advance an active future result release date when re-publishing.",
              "FORBIDDEN"
            )
          }
        }
        if (
          previousVersion.revealSolutions === false &&
          policy.revealSolutions === true
        ) {
          throw new ToolActionExecutionError(
            "Cannot reveal worked solutions on re-publish when solutions were previously withheld.",
            "FORBIDDEN"
          )
        }
        if (
          assessmentRecord.status === "PUBLISHED" &&
          previousVersion.revision === BigInt(actualRevision) &&
          (previousVersion.resultReleaseAt?.getTime() ?? null) ===
            (policy.resultReleaseAt?.getTime() ?? null) &&
          previousVersion.revealSolutions === policy.revealSolutions
        ) {
          throw new ToolActionExecutionError(
            "There are no changes to publish for this assessment.",
            "INVALID_INPUT"
          )
        }
      }

      const readiness = await validateAssessmentReadinessService(
        tx,
        {
          workspaceId: input.workspaceId,
          installationId: input.installationId,
          assessmentId: actionInput.assessmentId,
          expectedRevision: actualRevision,
        },
        principal
      )
      if (!readiness.assessment.valid || readiness.assessment.questionCount < 1) {
        const firstError = readiness.issues.find(
          (issue) => issue.severity === "error"
        )
        throw new ToolActionExecutionError(
          firstError?.message ??
            "Add at least one valid question before publishing.",
          "INVALID_INPUT"
        )
      }

      await tx.$queryRaw`
        SELECT q.id FROM assessment_questions aq
        JOIN questions q ON q.id = aq.question_id
        WHERE aq.assessment_id = ${actionInput.assessmentId}::uuid
          AND aq.workspace_id = ${input.workspaceId}::uuid
        ORDER BY q.id FOR SHARE OF q
      `

      const nextRevision = actualRevision + 1
      const versionId = await publishAssessmentVersion(
        tx,
        input.workspaceId,
        actionInput.assessmentId,
        nextRevision,
        policy
      )

      await tx.assessment.update({
        where: { blockId: actionInput.assessmentId },
        data: { status: "PUBLISHED", publishedAt: new Date() },
      })
      await bumpAssessmentRevision(
        tx,
        actionInput.assessmentId,
        actualRevision
      )

      const origin = getConfiguredSiteOrigin()
      const launchUrl = `${origin}${workspaceRoutes.mockTests.start(
        workspace.slug,
        actionInput.assessmentId
      )}`
      const detailUrl = `${origin}${workspaceRoutes.mockTests.detail(
        workspace.slug,
        actionInput.assessmentId
      )}`

      const data = {
        assessment: {
          id: actionInput.assessmentId,
          status: "published",
          questionCount: readiness.assessment.questionCount,
          versionId,
          revision: nextRevision,
          audience,
        },
        launchUrl,
        detailUrl,
      }
      await completeMockTestsRun(tx, reservation.runId, {
        rootBlockId: actionInput.assessmentId,
        createdBlockIds: [],
        evidenceIds: [],
        data,
      })
      return {
        status: "succeeded",
        runId: reservation.runId,
        rootBlockId: actionInput.assessmentId,
        createdBlockIds: [],
        evidenceIds: [],
        data,
      }
    },
  })
}

export const executeMockTestsAssessmentPublishPrivate = {
  handlerVersion: "mock-tests.assessment.publish-private.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    executeAudienceSafePublish({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.publish-private",
      audience: "private",
      fallback: "Failed to publish the private mock test.",
    }),
}

export const executeMockTestsAssessmentPublishWorkspace = {
  handlerVersion: "mock-tests.assessment.publish-workspace.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    executeAudienceSafePublish({
      input,
      principal,
      handlerVersion,
      actionKey: "assessment.publish-workspace",
      audience: "workspace",
      fallback: "Failed to publish the workspace mock test.",
    }),
}

export const executeMockTestsAssessmentGetLaunchUrl = {
  handlerVersion: "mock-tests.assessment.get-launch-url.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    _handlerVersion: string
  ): Promise<ToolActionResult> => {
    const actorId = requireActorFor(principal)
    const actionInput = input.input as { assessmentId: string }

    try {
      const result = await runActionTransaction(prisma, input, async (tx) => {
        const [membership, installation, block] = await Promise.all([
          tx.workspaceMember.findUnique({
            where: {
              workspaceId_userId: {
                workspaceId: input.workspaceId,
                userId: actorId,
              },
            },
            select: {
              role: true,
              workspace: {
                select: { slug: true, archivedAt: true },
              },
            },
          }),
          tx.toolInstallation.findFirst({
            where: {
              id: input.installationId,
              workspaceId: input.workspaceId,
              status: "ACTIVE",
            },
            select: { id: true },
          }),
          tx.block.findFirst({
            where: {
              id: actionInput.assessmentId,
              workspaceId: input.workspaceId,
              originToolInstallationId: input.installationId,
              status: BlockStatus.ACTIVE,
              archivedAt: null,
              blockType: { key: "mock-tests.assessment" },
            },
            select: {
              id: true,
              allowAgentAccess: true,
              assessmentDetails: {
                select: { status: true },
              },
            },
          }),
        ])

        if (!membership || membership.workspace.archivedAt !== null) {
          throw new ToolActionExecutionError(
            "Workspace access is required.",
            "FORBIDDEN"
          )
        }
        if (!installation) {
          throw new ToolActionExecutionError(
            "The active tool installation is unavailable.",
            "NOT_AVAILABLE"
          )
        }
        if (
          !block ||
          !block.assessmentDetails ||
          block.assessmentDetails.status === "ARCHIVED"
        ) {
          throw new ToolActionExecutionError(
            "The mock test is not available in this workspace.",
            "NOT_AVAILABLE"
          )
        }
        if (principal.invocationSource !== "web" && !block.allowAgentAccess) {
          throw new ToolActionExecutionError(
            "This test is not exposed to external agents.",
            "FORBIDDEN"
          )
        }

        const origin = getConfiguredSiteOrigin()
        const detailUrl = `${origin}${workspaceRoutes.mockTests.detail(
          membership.workspace.slug,
          block.id
        )}`

        if (block.assessmentDetails.status === "PUBLISHED") {
          const startUrl = `${origin}${workspaceRoutes.mockTests.start(
            membership.workspace.slug,
            block.id
          )}`
          return {
            assessmentId: block.id,
            data: {
              assessmentId: block.id,
              status: "published",
              playable: true,
              startUrl,
              detailUrl,
            } as Record<string, JsonValue>,
          }
        }

        const editUrl = isWriterRole(membership.role)
          ? `${origin}${workspaceRoutes.mockTests.edit(
              membership.workspace.slug,
              block.id
            )}`
          : null

        return {
          assessmentId: block.id,
          data: {
            assessmentId: block.id,
            status: "draft",
            playable: false,
            startUrl: null,
            detailUrl,
            editUrl,
          } as Record<string, JsonValue>,
        }
      })

      return {
        status: "succeeded",
        runId: crypto.randomUUID(),
        rootBlockId: result.assessmentId,
        createdBlockIds: [],
        evidenceIds: [],
        data: result.data,
      }
    } catch (error) {
      throw rethrowReadError(
        error,
        "Failed to resolve the assessment launch URL."
      )
    }
  },
}

// ---------------------------------------------------------------------------
// Attempt player
// ---------------------------------------------------------------------------

const attemptMutationSelect = {
  id: true,
  assessmentId: true,
  status: true,
  deadlineAt: true,
  submittedAt: true,
  answerRevision: true,
  versionId: true,
} satisfies Prisma.AttemptSelect

async function lockOwnAttempt(
  tx: Prisma.TransactionClient,
  {
    id,
    workspaceId,
    userId,
  }: { id: string; workspaceId: string; userId: string }
) {
  const scope = { id, workspaceId, userId }
  type OpenAttempt = Omit<
    Prisma.AttemptGetPayload<{ select: typeof attemptMutationSelect }>,
    "status"
  > & { paperWorkspaceId: string }
  // Recheck the predicate after competing saves and finalization release the row.
  const [open] = await tx.$queryRaw<OpenAttempt[]>`
    SELECT a.id, a.assessment_id AS "assessmentId", a.submitted_at AS "submittedAt",
      a.deadline_at AS "deadlineAt", a.answer_revision AS "answerRevision", a.version_id AS "versionId",
      p.workspace_id AS "paperWorkspaceId"
    FROM attempts a JOIN assessments p ON p.block_id = a.assessment_id
    WHERE a.id = ${id}::uuid AND a.workspace_id = ${workspaceId}::uuid
      AND a.user_id = ${userId}::uuid AND a.status = 'in_progress'
    FOR UPDATE OF a
  `
  if (open) return { ...open, status: "IN_PROGRESS" as const }
  const attempt = await tx.attempt.findFirst({
    where: scope,
    select: attemptMutationSelect,
  })
  if (!attempt)
    throw new ToolActionExecutionError(
      "The attempt is not available.",
      "NOT_AVAILABLE"
    )
  return { ...attempt, paperWorkspaceId: workspaceId }
}

export const executeMockTestsAttemptCreate = {
  handlerVersion: "mock-tests.attempt.create.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "attempt.create",
      atomicReservation: true,
      actionInput: input.input as object,
      fallback: "Failed to start the attempt.",
      execute: async (tx, reservation, actorId) => {
        const { assessmentId, community } = input.input as {
          assessmentId: string
          community?: boolean
        }
        const isAgent = principal.invocationSource !== "web"
        if (community) {
          const personal = await tx.workspace.findFirst({
            where: {
              id: input.workspaceId,
              kind: "PERSONAL",
              createdById: actorId,
              archivedAt: null,
            },
            select: { id: true },
          })
          if (!personal)
            throw new ToolActionExecutionError(
              "Start shared practice from your personal workspace.",
              "FORBIDDEN"
            )
          const participation = `shared-assessment:${assessmentId}:${actorId}`
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${participation}, 0))`
        }
        const scope: Prisma.AssessmentWhereInput = community
          ? {
              ...sharedPaperWhere,
              ...(isAgent ? { block: sharedPaperAgentBlockWhere } : {}),
            }
          : { workspaceId: input.workspaceId, status: "PUBLISHED" }
        const source = community
          ? await tx.assessment.findFirst({
              where: { ...scope, blockId: assessmentId },
              select: { workspaceId: true },
            })
          : { workspaceId: input.workspaceId }
        if (!source)
          throw new ToolActionExecutionError(
            "This assessment is not available to take.",
            "NOT_AVAILABLE"
          )
        await lockAssessmentPaper(tx, source.workspaceId, assessmentId, false)
        // Recheck distribution under the same lock used by publishing and author edits.
        const published = await tx.assessment.findFirst({
          where: {
            ...scope,
            blockId: assessmentId,
            workspaceId: source.workspaceId,
          },
          select: {
            durationMinutes: true,
            versions: {
              select: { id: true, durationMinutes: true },
              orderBy: { revision: "desc" },
              take: 1,
            },
          },
        })
        if (!published)
          throw new ToolActionExecutionError(
            "This assessment is not available to take.",
            "NOT_AVAILABLE"
          )
        const version = published.versions[0]
        const startedAt = new Date()
        const existing = community
          ? await tx.attempt.findFirst({
              where: {
                workspaceId: input.workspaceId,
                assessmentId,
                userId: actorId,
                status: "IN_PROGRESS",
                OR: [{ deadlineAt: null }, { deadlineAt: { gt: startedAt } }],
              },
              select: { id: true, deadlineAt: true, answerRevision: true },
            })
          : null
        const attemptId = existing?.id ?? crypto.randomUUID()
        const deadlineAt = existing
          ? existing.deadlineAt
          : getAttemptDeadline(
              startedAt,
              version ? version.durationMinutes : published.durationMinutes
            )
        if (!existing)
          await tx.attempt.create({
            data: {
              id: attemptId,
              workspaceId: input.workspaceId,
              assessmentId,
              versionId: version?.id,
              userId: actorId,
              status: "IN_PROGRESS",
              ...(community ? { showOnLeaderboard: false } : {}),
              deadlineAt,
              startedAt,
            },
          })

        const data = {
          attempt: {
            id: attemptId,
            assessmentId,
            status: "in_progress",
            answerRevision: existing?.answerRevision ?? 0,
            deadlineAt: deadlineAt?.toISOString() ?? null,
          },
        }
        await completeMockTestsRun(tx, reservation.runId, {
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

type AnswerEdit = {
  questionId: string
  selectedOptionKeys?: string[]
  answerText?: string | null
  timeSpentSeconds?: number | null
}

type AnswerActionInput =
  | (AnswerEdit & { attemptId: string; expectedRevision: number })
  | { attemptId: string; expectedRevision: number; answers: AnswerEdit[] }

function createRecordAnswersExecutor(
  actionKey: "attempt.record-answer" | "attempt.record-answers"
) {
  return async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> => {
    const actionInput = input.input as AnswerActionInput
    const edits = "answers" in actionInput ? actionInput.answers : [actionInput]

    return runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey,
      actionInput,
      fallback: "Failed to save the answers.",
      atomicReservation: true,
      execute: async (tx, reservation, actorId) => {
        const { workspaceId } = input
        const attempt = await lockOwnAttempt(tx, {
          id: actionInput.attemptId,
          workspaceId,
          userId: actorId,
        })
        if (attempt.status !== "IN_PROGRESS") {
          throw new ToolActionExecutionError(
            "This attempt is no longer in progress.",
            "ATTEMPT_CLOSED"
          )
        }

        const now = new Date()
        requireOpenAnswerWindow(attempt.deadlineAt, now)
        requireAnswerRevision(
          attempt.answerRevision,
          actionInput.expectedRevision
        )

        const questionIds = [...new Set(edits.map((edit) => edit.questionId))]
        if (questionIds.length !== edits.length) {
          throw new ToolActionExecutionError(
            "Each question can be saved once per batch.",
            "INVALID_INPUT"
          )
        }
        const configs = attempt.versionId
          ? (
              await tx.$queryRaw<
                Array<{
                  id: string
                  kind: QuestionKind
                  options: { id: string; key: string }[]
                }>
              >`
              SELECT question_id AS id, upper(kind::text) AS kind,
                COALESCE((SELECT jsonb_agg(jsonb_build_object('id', option.value->>'id', 'key', option.value->>'key'))
                  FROM jsonb_array_elements(content->'options') AS option(value)), '[]'::jsonb) AS options
              FROM assessment_version_questions
              WHERE version_id = ${attempt.versionId}::uuid
                AND question_id IN (${Prisma.join(questionIds.map((id) => Prisma.sql`${id}::uuid`))})
            `
            ).map((question) => ({ question }))
          : await tx.assessmentQuestion.findMany({
              where: {
                workspaceId: attempt.paperWorkspaceId,
                assessmentId: attempt.assessmentId,
                questionId: { in: questionIds },
              },
              select: {
                question: {
                  select: {
                    id: true,
                    kind: true,
                    options: { select: { id: true, key: true } },
                  },
                },
              },
            })
        if (configs.length !== questionIds.length) {
          throw new ToolActionExecutionError(
            "One or more questions are not part of this test.",
            "INVALID_INPUT"
          )
        }
        const questions = new Map(
          configs.map(({ question }) => [question.id, question])
        )
        const existingResponses = await tx.attemptResponse.findMany({
          where: {
            workspaceId,
            attemptId: attempt.id,
            questionId: { in: questionIds },
          },
          select: { id: true, questionId: true },
        })
        const existingIds = new Map(
          existingResponses.map((response) => [
            response.questionId,
            response.id,
          ])
        )
        const creates: Prisma.AttemptResponseCreateManyInput[] = []
        const updates: Array<{
          id: string
          data: {
            answerText: string | null
            timeSpentSeconds: number | null
            answeredAt: Date | null
          }
        }> = []
        const choiceResponseIds: string[] = []
        const selectedOptions: Prisma.AttemptResponseOptionCreateManyInput[] =
          []

        for (const edit of edits) {
          const question = questions.get(edit.questionId)!
          const isChoice =
            question.kind === "SINGLE_CHOICE" ||
            question.kind === "MULTIPLE_CHOICE" ||
            question.kind === "TRUE_FALSE"
          const keys = new Set(edit.selectedOptionKeys ?? [])
          const options = isChoice
            ? question.options.filter((option) => keys.has(option.key))
            : []
          if (
            isChoice &&
            (options.length !== keys.size ||
              (question.kind !== "MULTIPLE_CHOICE" && keys.size > 1))
          ) {
            throw new ToolActionExecutionError(
              "The selected choices are invalid for this question.",
              "INVALID_INPUT"
            )
          }

          const existingId = existingIds.get(question.id)
          const responseId = existingId ?? crypto.randomUUID()
          const answerText = isChoice ? null : (edit.answerText ?? null)
          const answered = isChoice
            ? options.length > 0
            : Boolean(answerText?.trim())
          const data = {
            answerText,
            timeSpentSeconds: edit.timeSpentSeconds ?? null,
            answeredAt: answered ? now : null,
          }
          if (existingId) updates.push({ id: responseId, data })
          else
            creates.push({
              id: responseId,
              workspaceId,
              attemptId: attempt.id,
              questionId: question.id,
              ...data,
            })

          if (isChoice) {
            if (existingId) choiceResponseIds.push(responseId)
            selectedOptions.push(
              ...options.map((option) => ({
                workspaceId,
                responseId,
                questionOptionId: option.id,
              }))
            )
          }
        }

        if (creates.length)
          await tx.attemptResponse.createMany({ data: creates })
        if (updates.length) {
          const values = updates.map(
            ({ id, data }) => Prisma.sql`(
            ${id}::uuid, ${data.answerText}::text,
            ${data.timeSpentSeconds}::integer, ${data.answeredAt}::timestamptz
          )`
          )
          const updated = await tx.$executeRaw`
            UPDATE attempt_responses AS response
            SET answer_text = edited.answer_text,
                time_spent_seconds = edited.seconds,
                answered_at = edited.answered_at
            FROM (VALUES ${Prisma.join(values)}) AS edited(id, answer_text, seconds, answered_at)
            WHERE response.id = edited.id AND response.attempt_id = ${attempt.id}::uuid
              AND response.workspace_id = ${workspaceId}::uuid
          `
          if (updated !== updates.length)
            throw new Error("Some accepted answers could not be updated.")
        }
        if (choiceResponseIds.length) {
          await tx.attemptResponseOption.deleteMany({
            where: { workspaceId, responseId: { in: choiceResponseIds } },
          })
        }
        if (selectedOptions.length)
          await tx.attemptResponseOption.createMany({ data: selectedOptions })

        const answerRevision = attempt.answerRevision + 1
        await tx.attempt.update({
          where: { id: attempt.id },
          data: { answerRevision },
        })
        const data: NonNullable<ToolActionResult["data"]> =
          "answers" in actionInput
            ? {
                answers: { attemptId: attempt.id, answerRevision, questionIds },
              }
            : {
                response: {
                  attemptId: attempt.id,
                  questionId: actionInput.questionId,
                  saved: true,
                  answerRevision,
                },
              }
        await completeMockTestsRun(tx, reservation.runId, {
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    })
  }
}

export const executeMockTestsAttemptRecordAnswer = {
  handlerVersion: "mock-tests.attempt.record-answer.v1",
  execute: createRecordAnswersExecutor("attempt.record-answer"),
}

export const executeMockTestsAttemptRecordAnswers = {
  handlerVersion: "mock-tests.attempt.record-answers.v1",
  execute: createRecordAnswersExecutor("attempt.record-answers"),
}

export function createAttemptSubmitExecutor(
  scheduleWakeUp: () => unknown = scheduleAssessmentWorkerWakeUp
) {
  return async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> => {
    let frozeAttemptOnCommit = false
    const result = await runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "attempt.submit",
      atomicReservation: true,
      actionInput: input.input as object,
      fallback: "Failed to submit the attempt.",
      onReplay: () => {
        frozeAttemptOnCommit = false
      },
      execute: async (tx, reservation, actorId) => {
        frozeAttemptOnCommit = false
        const actionInput = input.input as {
          attemptId: string
          expectedAnswerRevision?: number
        }
        const attempt = await lockOwnAttempt(tx, {
          id: actionInput.attemptId,
          workspaceId: input.workspaceId,
          userId: actorId,
        })
        const { answerRevision } = attempt
        let submittedAt = attempt.submittedAt
        if (attempt.status === "IN_PROGRESS") {
          submittedAt = new Date()
          // An expired attempt can only freeze the already accepted answers.
          if (
            actionInput.expectedAnswerRevision !== undefined ||
            !attempt.deadlineAt ||
            submittedAt < attempt.deadlineAt
          ) {
            requireAnswerRevision(
              answerRevision,
              actionInput.expectedAnswerRevision
            )
          }
          const frozen = await freezeAttempts(
            tx,
            [attempt.id],
            submittedAt,
            reservation.runId
          )
          frozeAttemptOnCommit = frozen > 0
        } else if (
          attempt.status !== "SUBMITTED" &&
          attempt.status !== "EVALUATED"
        ) {
          throw new ToolActionExecutionError(
            "This attempt can no longer be submitted.",
            "ATTEMPT_CLOSED"
          )
        }
        if (!submittedAt)
          throw new Error("The submission timestamp is missing.")
        const data = {
          attempt: {
            id: attempt.id,
            assessmentId: attempt.assessmentId,
            status: attempt.status === "EVALUATED" ? "evaluated" : "submitted",
            submittedAt: submittedAt.toISOString(),
            answerRevision,
          },
        }
        await completeMockTestsRun(tx, reservation.runId, {
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    })
    if (frozeAttemptOnCommit) {
      scheduleWakeUp()
    }
    return result
  }
}

export const executeMockTestsAttemptSubmit = {
  handlerVersion: "mock-tests.attempt.submit.v1",
  execute: createAttemptSubmitExecutor(),
}

export const executeMockTestsAttemptAbandon = {
  handlerVersion: "mock-tests.attempt.abandon.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "attempt.abandon",
      atomicReservation: true,
      actionInput: input.input as object,
      fallback: "Failed to abandon the attempt.",
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as { attemptId: string }
        const attempt = await lockOwnAttempt(tx, {
          id: actionInput.attemptId,
          workspaceId: input.workspaceId,
          userId: actorId,
        })
        if (attempt.status !== "IN_PROGRESS") {
          throw new ToolActionExecutionError(
            "Only an in-progress attempt can be abandoned.",
            "RUN_FAILED"
          )
        }
        await tx.attempt.update({
          where: { id: attempt.id },
          data: { status: "ABANDONED", submittedAt: new Date() },
        })

        const data = { attempt: { id: attempt.id, status: "abandoned" } }
        await completeMockTestsRun(tx, reservation.runId, {
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

// ---------------------------------------------------------------------------
// Analysis / agent reads
// ---------------------------------------------------------------------------

export const executeMockTestsAttemptGetAnalysis = {
  handlerVersion: "mock-tests.attempt.get-analysis.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> => {
    const actionInput = input.input as { attemptId: string }
    const actorId = requireActorFor(principal)

    try {
      const { result, runId } = await runReadAction(input, principal, handlerVersion, async (tx) => {
        const attempt = await tx.attempt.findFirst({
          where: {
            id: actionInput.attemptId,
            workspaceId: input.workspaceId,
            userId: actorId,
            // Answer keys are never loaded for live, abandoned or pending attempts.
            status: "EVALUATED",
          },
          select: {
            id: true,
            assessmentId: true,
            assessment: {
              select: {
                blockId: true,
                workspaceId: true,
                durationMinutes: true,
                block: {
                  select: { title: true, allowAgentAccess: true },
                },
              },
            },
            status: true,
            version: {
              select: {
                id: true,
                title: true,
                durationMinutes: true,
                revealSolutions: true,
              },
            },
            startedAt: true,
            submittedAt: true,
            timeSpentSeconds: true,
            responses: {
              orderBy: { answeredAt: "asc" },
              select: {
                questionId: true,
                answerText: true,
                isCorrect: true,
                awardedMarks: true,
                timeSpentSeconds: true,
                selectedOptions: {
                  select: { questionOption: { select: { key: true } } },
                },
                question: {
                  select: {
                    id: true,
                    kind: true,
                    stem: true,
                    difficulty: true,
                    metadata: true,
                    options: {
                      orderBy: { position: "asc" },
                      select: { id: true, key: true, content: true },
                    },
                    solution: {
                      select: {
                        explanation: true,
                        numericAnswer: true,
                        textAnswer: true,
                        correctOptions: {
                          select: { questionOptionId: true },
                        },
                      },
                    },
                    targets: { select: { blockId: true } },
                  },
                },
              },
            },
          },
        })
        if (!attempt) {
          throw new ToolActionExecutionError(
            "The attempt is not available.",
            "NOT_AVAILABLE"
          )
        }
        if (
          principal.invocationSource !== "web" &&
          !attempt.assessment.block.allowAgentAccess
        ) {
          throw new ToolActionExecutionError(
            "This attempt is not exposed to external agents.",
            "FORBIDDEN"
          )
        }

        const shared = attempt.assessment.workspaceId !== input.workspaceId
        const versionRows = attempt.version
          ? await tx.assessmentVersionQuestion.findMany({
              where: { versionId: attempt.version.id },
              select: {
                questionId: true,
                section: true,
                position: true,
                marks: true,
                negativeMarks: true,
                content: true,
              },
            })
          : null
        const versionQuestions = new Map(
          (versionRows ?? []).map(({ questionId, content }) => [
            questionId,
            readPublishedQuestion(content),
          ])
        )
        const configs =
          versionRows ??
          (await tx.assessmentQuestion.findMany({
            where: {
              assessmentId: attempt.assessmentId,
              workspaceId: attempt.assessment.workspaceId,
            },
            select: {
              questionId: true,
              section: true,
              position: true,
              marks: true,
              negativeMarks: true,
            },
          }))
        const configByQuestion = new Map(
          configs.map((config) => [config.questionId, config])
        )
        const hideSolutions =
          shared || attempt.version?.revealSolutions === false
        const questions = attempt.responses.map((response) => {
          const pub = versionQuestions.get(response.questionId)
          const question = pub ?? response.question
          const config = configByQuestion.get(response.questionId)
          const optionIdToKey = new Map(
            question.options.map((option) => [option.id, option.key])
          )
          const metadata =
            pub?.metadata !== undefined
              ? readQuestionMetadata(pub.metadata)
              : readQuestionMetadata(
                  (response.question as { metadata?: unknown }).metadata
                )
          return {
            questionId: question.id,
            position: config?.position ?? 0,
            section: config?.section ?? null,
            kind: question.kind,
            stem: question.stem,
            difficulty: question.difficulty,
            source: (metadata.source ?? null) as JsonValue,
            tags: (metadata.tags ?? []) as JsonValue,
            marks: num(config?.marks) ?? 0,
            negativeMarks: num(config?.negativeMarks) ?? 0,
            options: question.options.map((option) => ({
              key: option.key,
              content: option.content,
            })),
            selectedKeys: response.selectedOptions.map(
              (selected) => selected.questionOption.key
            ),
            answerText: response.answerText,
            timeSpentSeconds: response.timeSpentSeconds,
            isCorrect: response.isCorrect,
            awardedMarks: num(response.awardedMarks) ?? 0,
            correctKeys: (hideSolutions
              ? []
              : (question.solution?.correctOptions ?? [])
            ).map(
              (solutionOption) =>
                optionIdToKey.get(solutionOption.questionOptionId) ??
                solutionOption.questionOptionId
            ),
            explanation: hideSolutions
              ? null
              : (question.solution?.explanation ?? null),
          }
        })

        questions.sort((left, right) => left.position - right.position)

        const weakTopics = await getWeakTopics(
          input.workspaceId,
          actorId,
          10,
          principal.invocationSource !== "web",
          tx
        )

        return {
          rootBlockId: shared ? undefined : attempt.assessmentId,
          data: {
            analysis: {
              attemptId: attempt.id,
              assessmentId: attempt.assessmentId,
              assessmentTitle:
                attempt.version?.title ?? attempt.assessment.block.title,
              status: attempt.status,
              startedAt: toISO(attempt.startedAt),
              submittedAt: toISO(attempt.submittedAt),
              durationMinutes: attempt.version
                ? attempt.version.durationMinutes
                : attempt.assessment.durationMinutes,
              questions,
              weakTopics,
            },
          },
        }
      })

      return {
        status: "succeeded",
        runId,
        rootBlockId: result.rootBlockId,
        createdBlockIds: [],
        evidenceIds: [],
        data: result.data,
      }
    } catch (error) {
      throw rethrowReadError(error, "Failed to load the attempt analysis.")
    }
  },
}

export const executeMockTestsAssessmentGetWeakTopics = {
  handlerVersion: "mock-tests.assessment.get-weak-topics.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> => {
    const actionInput = input.input as { limit?: number | null }
    const actorId = requireActorFor(principal)
    const limit = actionInput.limit ?? 20

    try {
      const { result, runId } = await runReadAction(input, principal, handlerVersion, async (tx) => {
        const weakTopics = await getWeakTopics(
          input.workspaceId,
          actorId,
          limit,
          principal.invocationSource !== "web",
          tx
        )
        return { data: { weakTopics } }
      })
      return {
        status: "succeeded",
        runId,
        createdBlockIds: [],
        evidenceIds: [],
        data: result.data,
      }
    } catch (error) {
      throw rethrowReadError(error, "Failed to load the weak topics.")
    }
  },
}

// ---------------------------------------------------------------------------
// Practice Room (1.11.0)
// ---------------------------------------------------------------------------

export const executeMockTestsPracticeCreateSession = {
  handlerVersion: "mock-tests.practice.create-session.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> =>
    runWriteAction({
      input,
      principal,
      handlerVersion,
      actionKey: "practice.create-session",
      actionInput: input.input as object,
      fallback: "Failed to create the practice session.",
      validate: () => {
        const actionInput = input.input as {
          title?: string
          questionIds?: string[]
          filters?: PracticeFilterInput
        }
        if (
          typeof actionInput.title !== "string" ||
          !actionInput.title.trim()
        ) {
          throw new ToolActionExecutionError(
            "A practice session title is required.",
            "INVALID_INPUT"
          )
        }
        if (
          actionInput.questionIds &&
          actionInput.questionIds.length > 50
        ) {
          throw new ToolActionExecutionError(
            "A practice session can contain at most 50 questions.",
            "INVALID_INPUT"
          )
        }
      },
      execute: async (tx, reservation, actorId) => {
        const actionInput = input.input as {
          title: string
          note?: string | null
          questionIds?: string[]
          filters?: PracticeFilterInput
        }
        const workspace = await tx.workspace.findUniqueOrThrow({
          where: { id: input.workspaceId },
          select: { slug: true },
        })
        const created = await createPracticeSession(tx, {
          workspaceId: input.workspaceId,
          workspaceSlug: workspace.slug,
          userId: actorId,
          title: actionInput.title,
          note: actionInput.note ?? null,
          source:
            principal.invocationSource === "web"
              ? ("USER" as CreatePracticeSessionInput["source"])
              : "AGENT",
          questionIds: actionInput.questionIds,
          filters: actionInput.filters,
        })
        const data = created as unknown as Record<string, JsonValue>
        await completeMockTestsRun(tx, reservation.runId, {
          createdBlockIds: [],
          evidenceIds: [],
          data,
        })
        return {
          status: "succeeded",
          runId: reservation.runId,
          createdBlockIds: [],
          evidenceIds: [],
          data,
        }
      },
    }),
}

export const executeMockTestsPracticeQuery = {
  handlerVersion: "mock-tests.practice.query.v1",
  execute: async (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ): Promise<ToolActionResult> => {
    const actionInput = input.input as {
      view: "insights" | "session_list" | "session_detail" | "recent_activity"
      days?: number | null
      date?: string | null
      month?: string | null
      fromDate?: string | null
      toDate?: string | null
      kind?: "all" | "learning" | "revision" | "practice" | "test" | null
      blockIds?: string[]
      limit?: number | null
      status?: "ACTIVE" | "COMPLETED"
      sessionId?: string
    }
    const actorId = requireActorFor(principal)

    try {
      const { result, runId } = await runReadAction(
        input,
        principal,
        handlerVersion,
        async (tx) => {
          const agentOnly = principal.invocationSource !== "web"
          if (actionInput.view === "insights") {
            const insights = await getPracticeInsights(tx, {
              workspaceId: input.workspaceId,
              userId: actorId,
              days: actionInput.days ?? undefined,
              blockIds: actionInput.blockIds,
              limit: actionInput.limit ?? undefined,
              agentOnly,
            })
            return { data: insights as unknown as Record<string, JsonValue> }
          }
          const workspace = await tx.workspace.findUniqueOrThrow({
            where: { id: input.workspaceId },
            select: { slug: true },
          })
          if (actionInput.view === "recent_activity") {
            const profile = await tx.profile.findUnique({
              where: { id: actorId },
              select: { timezone: true },
            })
            let activity
            try {
              activity = await getRecentStudyActivity(tx, {
                workspaceId: input.workspaceId,
                workspaceSlug: workspace.slug,
                userId: actorId,
                timeZone: profile?.timezone ?? null,
                days: actionInput.days ?? 14,
                date: actionInput.date ?? null,
                month: actionInput.month ?? null,
                fromDate: actionInput.fromDate ?? null,
                toDate: actionInput.toDate ?? null,
                kind: actionInput.kind ?? "all",
                limit: actionInput.limit ?? 50,
                agentOnly,
              })
            } catch (err) {
              throw new ToolActionExecutionError(
                err instanceof Error ? err.message : "Invalid date parameters.",
                "INVALID_INPUT"
              )
            }
            return { data: activity as unknown as Record<string, JsonValue> }
          }
          if (actionInput.view === "session_list") {
            const sessions = await listPracticeSessions(tx, {
              workspaceId: input.workspaceId,
              workspaceSlug: workspace.slug,
              userId: actorId,
              status: actionInput.status,
              limit: actionInput.limit ?? undefined,
            })
            return {
              data: { sessions } as unknown as Record<string, JsonValue>,
            }
          }
          if (actionInput.view === "session_detail") {
            if (!actionInput.sessionId) {
              throw new ToolActionExecutionError(
                'sessionId is required when view is "session_detail".',
                "INVALID_INPUT"
              )
            }
            const detail = await getPracticeSessionDetail(tx, {
              workspaceId: input.workspaceId,
              workspaceSlug: workspace.slug,
              userId: actorId,
              sessionId: actionInput.sessionId,
              includeSolutionsForChecked: false,
              agentOnly,
            })
            if (!detail) {
              throw new ToolActionExecutionError(
                "The practice session is not available.",
                "NOT_AVAILABLE"
              )
            }
            return {
              data: { session: detail } as unknown as Record<string, JsonValue>,
            }
          }
          throw new ToolActionExecutionError(
            "Unsupported view for practice.query.",
            "INVALID_INPUT"
          )
        }
      )
      return {
        status: "succeeded",
        runId,
        createdBlockIds: [],
        evidenceIds: [],
        data: result.data,
      }
    } catch (error) {
      throw rethrowReadError(error, "Failed to load practice data.")
    }
  },
}

// ---------------------------------------------------------------------------
// Read-run helpers
// ---------------------------------------------------------------------------

/** Read actions create a fresh, non-replayed ToolRun (like exam.get-*). */
async function runReadAction<T extends { rootBlockId?: string; data: Record<string, JsonValue> }>(
  input: ExecuteToolActionInput,
  principal: ToolExecutionPrincipal,
  handlerVersion: string,
  read: (tx: Prisma.TransactionClient) => Promise<T>
) {
  const runId = crypto.randomUUID()
  return runActionTransaction(prisma, input, async (tx) => {
    const result = await read(tx)
    const output: Record<string, JsonValue> = { data: result.data }
    if (result.rootBlockId) output.rootBlockId = result.rootBlockId

    const installation = await tx.toolInstallation.findFirstOrThrow({
      where: {
        id: input.installationId,
        workspaceId: input.workspaceId,
        status: "ACTIVE",
      },
      include: { toolRelease: true },
    })
    await tx.toolRun.create({
      data: {
        id: runId,
        workspaceId: input.workspaceId,
        installationId: input.installationId,
        toolReleaseId: installation.toolReleaseId,
        actorId: principal.actorId,
        actionKey: input.actionKey,
        handlerVersion,
        invocationSource: principal.invocationSource,
        credentialId: principal.credential?.id,
        credentialSource: principal.credential?.source,
        idempotencyKey: input.idempotencyKey,
        inputHash: hashInput(input.input as object),
        manifestHash: hashInput(installation.toolRelease.manifest),
        status: ToolRunStatus.SUCCEEDED,
        startedAt: new Date(),
        completedAt: new Date(),
        payload: {
          create: {
            input: input.input as Prisma.InputJsonValue,
            output: output as Prisma.InputJsonValue,
          },
        },
      },
    })
    return { result, runId }
  })
}

function requireActorFor(principal: ToolExecutionPrincipal): string {
  if (!principal.actorId) {
    throw new ToolActionExecutionError(
      "Workspace membership is required.",
      "FORBIDDEN"
    )
  }
  return principal.actorId
}

function rethrowReadError(
  error: unknown,
  fallback: string
): ToolActionExecutionError {
  if (error instanceof ToolActionExecutionError) return error
  const message =
    error instanceof Error ? error.message : String(error ?? fallback)
  console.error(`[mock-tests] ${fallback}`, error)
  return new ToolActionExecutionError(message || fallback, "RUN_FAILED")
}
