import crypto from "node:crypto"
import { z } from "zod"

import {
  BlockStatus,
  BlockVisibility,
  type Prisma,
} from "@/generated/prisma/client"
import type { JsonValue, ToolExecutionPrincipal } from "@/lib/tools/contracts"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import type { ExecuteToolActionInput } from "@/lib/tools/execute-tool-action"

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const nonEmptyTitleSchema = z
  .string()
  .min(1, "Title cannot be empty.")
  .max(120, "Title must be 120 characters or fewer.")
  .refine((value) => value.trim().length >= 1, "Title cannot be empty.")

const nonUuidKeySchema = z
  .string()
  .min(1, "Key cannot be empty.")
  .max(64, "Key must be 64 characters or fewer.")
  .refine(
    (value) => !UUID_REGEX.test(value),
    "Temporary keys must not use UUID format."
  )

const summarySchema = z
  .string()
  .max(4000, "Summary must be 4000 characters or fewer.")
  .nullable()
  .optional()

const expectedRevisionSchema = z
  .object({
    blockId: z.string().uuid(),
    revision: z.number().int().min(1),
  })
  .strict()

const createChapterOpSchema = z
  .object({
    op: z.literal("create-chapter"),
    clientKey: nonUuidKeySchema.optional(),
    subjectId: z.string().uuid().optional(),
    title: nonEmptyTitleSchema,
    summary: summarySchema,
    important: z.boolean().optional(),
  })
  .strict()

const updateChapterOpSchema = z
  .object({
    op: z.literal("update-chapter"),
    chapterId: z.string().uuid(),
    title: nonEmptyTitleSchema.optional(),
    summary: summarySchema,
    important: z.boolean().optional(),
  })
  .strict()

const createTopicOpSchema = z
  .object({
    op: z.literal("create-topic"),
    clientKey: nonUuidKeySchema.optional(),
    chapterId: z.string().uuid().optional(),
    chapterKey: nonUuidKeySchema.optional(),
    title: nonEmptyTitleSchema,
    summary: summarySchema,
    important: z.boolean().optional(),
  })
  .strict()

const updateTopicOpSchema = z
  .object({
    op: z.literal("update-topic"),
    topicId: z.string().uuid(),
    title: nonEmptyTitleSchema.optional(),
    summary: summarySchema,
    important: z.boolean().optional(),
  })
  .strict()

const reorderChaptersOpSchema = z
  .object({
    op: z.literal("reorder-chapters"),
    subjectId: z.string().uuid().optional(),
    chapterRefs: z.array(z.string().min(1).max(64)).min(1).max(500),
  })
  .strict()

const reorderTopicsOpSchema = z
  .object({
    op: z.literal("reorder-topics"),
    chapterId: z.string().uuid().optional(),
    chapterKey: nonUuidKeySchema.optional(),
    topicRefs: z.array(z.string().min(1).max(64)).min(1).max(500),
  })
  .strict()

const attachSubjectOpSchema = z
  .object({
    op: z.literal("attach-subject"),
    subjectId: z.string().uuid(),
    weightage: z.number().finite().min(0).max(100).optional(),
  })
  .strict()

const reorderSubjectsOpSchema = z
  .object({
    op: z.literal("reorder-subjects"),
    subjectIds: z.array(z.string().uuid()).min(1).max(500),
  })
  .strict()

const syllabusOperationSchema = z.discriminatedUnion("op", [
  createChapterOpSchema,
  updateChapterOpSchema,
  createTopicOpSchema,
  updateTopicOpSchema,
  reorderChaptersOpSchema,
  reorderTopicsOpSchema,
  attachSubjectOpSchema,
  reorderSubjectsOpSchema,
])

const syllabusApplyInputSchema = z
  .object({
    examId: z.string().uuid().nullable().optional(),
    subjectId: z.string().uuid().nullable().optional(),
    expectedRevisions: z.array(expectedRevisionSchema).max(50).optional(),
    operations: z.array(syllabusOperationSchema).min(1).max(50),
  })
  .strict()

export type SyllabusApplyInput = z.infer<typeof syllabusApplyInputSchema>
export type SyllabusOperation = z.infer<typeof syllabusOperationSchema>

type CreatedSyllabusItem = {
  clientKey: string | null
  blockId: string
  kind: "chapter" | "topic"
  parentId: string
  title: string
  summary: string | null
  important: boolean
  revision: number
}

type UpdatedSyllabusItem = {
  id: string
  type: "chapter" | "topic"
  title: string
  summary: string | null
  important: boolean
  revision: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function normalizeSummary(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function invalidInput(message: string): never {
  throw new ToolActionExecutionError(message, "INVALID_INPUT")
}

async function applyDiffChildOrder(
  tx: Prisma.TransactionClient,
  args: {
    relations: Array<{
      id: string
      toBlockId: string
      position?: number
      toBlock: { allowAgentAccess: boolean }
    }>
    orderedTargetIds: string[]
    isAgent: boolean
    hiddenErrorMessage: string
    mismatchErrorMessage: string
  }
) {
  if (
    args.isAgent &&
    args.relations.some((rel) => !rel.toBlock.allowAgentAccess)
  ) {
    throw new ToolActionExecutionError(args.hiddenErrorMessage, "FORBIDDEN")
  }

  const relationByTargetId = new Map(
    args.relations.map((rel) => [rel.toBlockId, rel])
  )
  if (
    new Set(args.orderedTargetIds).size !== args.orderedTargetIds.length ||
    relationByTargetId.size !== args.orderedTargetIds.length ||
    args.orderedTargetIds.some((id) => !relationByTargetId.has(id))
  ) {
    invalidInput(args.mismatchErrorMessage)
  }

  const updates: Array<{ id: string; position: number }> = []
  for (let position = 0; position < args.orderedTargetIds.length; position += 1) {
    const rel = relationByTargetId.get(args.orderedTargetIds[position])!
    if (rel.position !== position) {
      updates.push({ id: rel.id, position })
    }
  }

  if (updates.length > 0) {
    await Promise.all(
      updates.map((update) =>
        tx.blockRelation.update({
          where: { id: update.id },
          data: { position: update.position },
        })
      )
    )
  }
}

export function parseSyllabusApplyInput(rawInput: unknown): {
  examId: string | null
  subjectId: string | null
  expectedRevisions: Array<{ blockId: string; revision: number }>
  operations: SyllabusOperation[]
} {
  const parsed = syllabusApplyInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    invalidInput(
      parsed.error.issues[0]?.message ?? "Invalid syllabus.apply input."
    )
  }

  const examId = parsed.data.examId ?? null
  const subjectId = parsed.data.subjectId ?? null
  if (!examId && !subjectId) {
    invalidInput("At least one of examId or subjectId is required.")
  }

  const expectedRevisions = parsed.data.expectedRevisions ?? []
  const expectedBlockIds = new Set<string>()
  for (const entry of expectedRevisions) {
    if (expectedBlockIds.has(entry.blockId)) {
      invalidInput("expectedRevisions cannot contain duplicate blockId values.")
    }
    expectedBlockIds.add(entry.blockId)
  }

  const clientKeys = new Set<string>()
  const chapterKeys = new Set<string>()
  const topicKeys = new Set<string>()

  for (const op of parsed.data.operations) {
    if ("clientKey" in op && op.clientKey !== undefined) {
      if (clientKeys.has(op.clientKey)) {
        invalidInput(`Duplicate clientKey "${op.clientKey}" in operations.`)
      }
      clientKeys.add(op.clientKey)
    }

    switch (op.op) {
      case "create-chapter": {
        const targetSubjectId = op.subjectId ?? subjectId
        if (!targetSubjectId) {
          invalidInput(
            "create-chapter requires subjectId when top-level subjectId is not set."
          )
        }
        if (subjectId && op.subjectId && op.subjectId !== subjectId) {
          invalidInput(
            "create-chapter subjectId must match top-level subjectId scope."
          )
        }
        if (op.clientKey) {
          chapterKeys.add(op.clientKey)
        }
        break
      }
      case "create-topic": {
        const hasId = op.chapterId !== undefined
        const hasKey = op.chapterKey !== undefined
        if (hasId === hasKey) {
          invalidInput(
            "create-topic requires exactly one of chapterId or chapterKey."
          )
        }
        if (op.chapterKey !== undefined && !chapterKeys.has(op.chapterKey)) {
          invalidInput(
            `Unknown chapterKey "${op.chapterKey}" in create-topic.`
          )
        }
        if (op.clientKey) {
          topicKeys.add(op.clientKey)
        }
        break
      }
      case "reorder-chapters": {
        const targetSubjectId = op.subjectId ?? subjectId
        if (!targetSubjectId) {
          invalidInput(
            "reorder-chapters requires subjectId when top-level subjectId is not set."
          )
        }
        if (subjectId && op.subjectId && op.subjectId !== subjectId) {
          invalidInput(
            "reorder-chapters subjectId must match top-level subjectId scope."
          )
        }
        if (new Set(op.chapterRefs).size !== op.chapterRefs.length) {
          invalidInput("reorder-chapters chapterRefs must be unique.")
        }
        for (const ref of op.chapterRefs) {
          if (!UUID_REGEX.test(ref) && !chapterKeys.has(ref)) {
            invalidInput(
              `Invalid chapter reference "${ref}" in reorder-chapters.`
            )
          }
        }
        break
      }
      case "reorder-topics": {
        const hasId = op.chapterId !== undefined
        const hasKey = op.chapterKey !== undefined
        if (hasId === hasKey) {
          invalidInput(
            "reorder-topics requires exactly one of chapterId or chapterKey."
          )
        }
        if (op.chapterKey !== undefined && !chapterKeys.has(op.chapterKey)) {
          invalidInput(
            `Unknown chapterKey "${op.chapterKey}" in reorder-topics.`
          )
        }
        if (new Set(op.topicRefs).size !== op.topicRefs.length) {
          invalidInput("reorder-topics topicRefs must be unique.")
        }
        for (const ref of op.topicRefs) {
          if (!UUID_REGEX.test(ref) && !topicKeys.has(ref)) {
            invalidInput(`Invalid topic reference "${ref}" in reorder-topics.`)
          }
        }
        break
      }
      case "attach-subject": {
        if (!examId) {
          invalidInput("attach-subject requires top-level examId.")
        }
        if (subjectId) {
          invalidInput(
            "attach-subject cannot be used when top-level subjectId is fixed."
          )
        }
        break
      }
      case "reorder-subjects": {
        if (!examId) {
          invalidInput("reorder-subjects requires top-level examId.")
        }
        if (subjectId) {
          invalidInput(
            "reorder-subjects cannot be used when top-level subjectId is fixed."
          )
        }
        if (new Set(op.subjectIds).size !== op.subjectIds.length) {
          invalidInput("reorder-subjects subjectIds must be unique.")
        }
        break
      }
      case "update-chapter":
      case "update-topic":
        break
    }
  }

  return { examId, subjectId, expectedRevisions, operations: parsed.data.operations }
}

type ParsedSyllabusApply = ReturnType<typeof parseSyllabusApplyInput>

export async function applyExamPrepSyllabusInTransaction(
  tx: Prisma.TransactionClient,
  input: ExecuteToolActionInput,
  principal: ToolExecutionPrincipal,
  runId: string,
  parsed: ParsedSyllabusApply
): Promise<{
  rootBlockId: string
  createdBlockIds: string[]
  evidenceIds: string[]
  data: Record<string, JsonValue>
}> {
  const actorId = principal.actorId
  if (!actorId) {
    throw new ToolActionExecutionError(
      "Workspace write access is required.",
      "FORBIDDEN"
    )
  }

  const isAgent = principal.invocationSource !== "web"
  const { workspaceId, installationId } = input
  const { examId, subjectId, expectedRevisions, operations } = parsed

  const installation = await tx.toolInstallation.findFirst({
    where: {
      id: installationId,
      workspaceId,
      status: "ACTIVE",
      toolDefinition: { key: "core.exam-prep", enabled: true },
      toolRelease: { status: "PUBLISHED" },
      ...(input.authorizedReleaseId
        ? { toolReleaseId: input.authorizedReleaseId }
        : {}),
    },
    select: { id: true, toolDefinitionId: true },
  })
  if (!installation) {
    throw new ToolActionExecutionError(
      "The active Exam Prep installation is unavailable.",
      "NOT_AVAILABLE"
    )
  }

  const [
    chapterBlockType,
    topicBlockType,
    examSubjectRelType,
    subjectChapterRelType,
    chapterTopicRelType,
  ] = await Promise.all([
    tx.blockType.findUniqueOrThrow({
      where: {
        key: "exam-prep.chapter",
        toolDefinitionId: installation.toolDefinitionId,
      },
      select: { id: true },
    }),
    tx.blockType.findUniqueOrThrow({
      where: {
        key: "exam-prep.topic",
        toolDefinitionId: installation.toolDefinitionId,
      },
      select: { id: true },
    }),
    tx.blockRelationType.findUniqueOrThrow({
      where: { key: "exam-prep.exam-has-subject" },
      select: { id: true },
    }),
    tx.blockRelationType.findUniqueOrThrow({
      where: { key: "exam-prep.subject-has-chapter" },
      select: { id: true },
    }),
    tx.blockRelationType.findUniqueOrThrow({
      where: { key: "exam-prep.chapter-has-topic" },
      select: { id: true },
    }),
  ])

  const revisionByBlockId = new Map<string, number>()

  if (examId) {
    const exam = await tx.block.findFirst({
      where: {
        id: examId,
        workspaceId,
        originToolInstallationId: installationId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: { key: "exam-prep.exam" },
        examDetails: { isNot: null },
      },
      select: { id: true, allowAgentAccess: true, revision: true },
    })
    if (!exam) {
      throw new ToolActionExecutionError(
        "The selected exam is unavailable.",
        "NOT_AVAILABLE"
      )
    }
    if (isAgent && !exam.allowAgentAccess) {
      throw new ToolActionExecutionError(
        "Agent access is not enabled for this exam.",
        "FORBIDDEN"
      )
    }
    revisionByBlockId.set(exam.id, Number(exam.revision))
  }

  if (subjectId) {
    const subject = await tx.block.findFirst({
      where: {
        id: subjectId,
        workspaceId,
        originToolInstallationId: installationId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: { key: "exam-prep.subject" },
        subjectDetails: { isNot: null },
      },
      select: { id: true, allowAgentAccess: true, revision: true },
    })
    if (!subject) {
      throw new ToolActionExecutionError(
        "The selected subject is unavailable.",
        "NOT_AVAILABLE"
      )
    }
    if (isAgent && !subject.allowAgentAccess) {
      throw new ToolActionExecutionError(
        "Agent access is not enabled for this subject.",
        "FORBIDDEN"
      )
    }
    if (isAgent && !examId) {
      const visibleExamLink = await tx.blockRelation.findFirst({
        where: {
          workspaceId,
          toBlockId: subjectId,
          relationTypeId: examSubjectRelType.id,
          fromBlock: {
            workspaceId,
            originToolInstallationId: installationId,
            status: BlockStatus.ACTIVE,
            archivedAt: null,
            allowAgentAccess: true,
            blockType: { key: "exam-prep.exam" },
            examDetails: { isNot: null },
          },
        },
        select: { id: true },
      })
      if (!visibleExamLink) {
        throw new ToolActionExecutionError(
          "The requested study content is not available to this agent.",
          "FORBIDDEN"
        )
      }
    }
    revisionByBlockId.set(subject.id, Number(subject.revision))
  }

  if (examId && subjectId) {
    const link = await tx.blockRelation.findFirst({
      where: {
        workspaceId,
        fromBlockId: examId,
        toBlockId: subjectId,
        relationTypeId: examSubjectRelType.id,
      },
      select: { id: true },
    })
    if (!link) {
      invalidInput("The selected subject does not belong to this exam.")
    }
  }

  const attachedSubjectIdsInBatch = new Set<string>()

  async function requireSubjectInScope(
    targetSubjectId: string
  ): Promise<{ id: string; revision: number }> {
    if (subjectId && targetSubjectId !== subjectId) {
      invalidInput("Target subject is outside the requested subject scope.")
    }
    const subject = await tx.block.findFirst({
      where: {
        id: targetSubjectId,
        workspaceId,
        originToolInstallationId: installationId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: { key: "exam-prep.subject" },
        subjectDetails: { isNot: null },
      },
      select: { id: true, allowAgentAccess: true, revision: true },
    })
    if (!subject) {
      throw new ToolActionExecutionError(
        "The selected subject is unavailable.",
        "NOT_AVAILABLE"
      )
    }
    if (isAgent && !subject.allowAgentAccess) {
      throw new ToolActionExecutionError(
        "Agent access is not enabled for this subject.",
        "FORBIDDEN"
      )
    }
    if (examId && !attachedSubjectIdsInBatch.has(targetSubjectId)) {
      const link = await tx.blockRelation.findFirst({
        where: {
          workspaceId,
          fromBlockId: examId,
          toBlockId: targetSubjectId,
          relationTypeId: examSubjectRelType.id,
        },
        select: { id: true },
      })
      if (!link) {
        invalidInput("Target subject does not belong to the specified exam.")
      }
    }
    if (!revisionByBlockId.has(subject.id)) {
      revisionByBlockId.set(subject.id, Number(subject.revision))
    }
    return { id: subject.id, revision: Number(subject.revision) }
  }

  async function requireChapterInScope(targetChapterId: string) {
    const chapter = await tx.block.findFirst({
      where: {
        id: targetChapterId,
        workspaceId,
        originToolInstallationId: installationId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: { key: "exam-prep.chapter" },
        chapterDetails: { isNot: null },
      },
      select: {
        id: true,
        title: true,
        summary: true,
        allowAgentAccess: true,
        properties: true,
        revision: true,
        chapterDetails: { select: { isImportant: true } },
      },
    })
    if (!chapter) {
      throw new ToolActionExecutionError(
        "The selected chapter is unavailable.",
        "NOT_AVAILABLE"
      )
    }
    if (isAgent && !chapter.allowAgentAccess) {
      throw new ToolActionExecutionError(
        "Agent access is not enabled for this chapter.",
        "FORBIDDEN"
      )
    }

    const parentRel = await tx.blockRelation.findFirst({
      where: {
        workspaceId,
        toBlockId: chapter.id,
        relationTypeId: subjectChapterRelType.id,
      },
      select: { fromBlockId: true },
    })
    if (!parentRel) {
      invalidInput("Chapter has no active parent subject.")
    }
    const parentSubject = await requireSubjectInScope(parentRel.fromBlockId)
    return { chapter, parentSubjectId: parentSubject.id }
  }

  async function requireTopicInScope(targetTopicId: string) {
    const topic = await tx.block.findFirst({
      where: {
        id: targetTopicId,
        workspaceId,
        originToolInstallationId: installationId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: { key: "exam-prep.topic" },
        topicDetails: { isNot: null },
      },
      select: {
        id: true,
        title: true,
        summary: true,
        allowAgentAccess: true,
        properties: true,
        revision: true,
        topicDetails: { select: { isImportant: true } },
      },
    })
    if (!topic) {
      throw new ToolActionExecutionError(
        "The selected topic is unavailable.",
        "NOT_AVAILABLE"
      )
    }
    if (isAgent && !topic.allowAgentAccess) {
      throw new ToolActionExecutionError(
        "Agent access is not enabled for this topic.",
        "FORBIDDEN"
      )
    }

    const parentRel = await tx.blockRelation.findFirst({
      where: {
        workspaceId,
        toBlockId: topic.id,
        relationTypeId: chapterTopicRelType.id,
      },
      select: { fromBlockId: true },
    })
    if (!parentRel) {
      invalidInput("Topic has no active parent chapter.")
    }
    const { chapter, parentSubjectId } = await requireChapterInScope(
      parentRel.fromBlockId
    )
    return { topic, parentChapterId: chapter.id, parentSubjectId }
  }

  for (const expected of expectedRevisions) {
    const block = await tx.block.findFirst({
      where: {
        id: expected.blockId,
        workspaceId,
        originToolInstallationId: installationId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
      },
      select: {
        id: true,
        revision: true,
        allowAgentAccess: true,
        blockType: { select: { key: true } },
        examDetails: { select: { blockId: true } },
        subjectDetails: { select: { blockId: true } },
        chapterDetails: { select: { blockId: true } },
        topicDetails: { select: { blockId: true } },
      },
    })
    if (!block) {
      throw new ToolActionExecutionError(
        "A block referenced in expectedRevisions is unavailable.",
        "NOT_AVAILABLE"
      )
    }
    if (isAgent && !block.allowAgentAccess) {
      throw new ToolActionExecutionError(
        "Agent access is not enabled for a block in expectedRevisions.",
        "FORBIDDEN"
      )
    }

    if (block.blockType.key === "exam-prep.exam" && block.examDetails) {
      if (!examId || block.id !== examId) {
        invalidInput("expectedRevisions exam block is outside the scope.")
      }
    } else if (
      block.blockType.key === "exam-prep.subject" &&
      block.subjectDetails
    ) {
      await requireSubjectInScope(block.id)
    } else if (
      block.blockType.key === "exam-prep.chapter" &&
      block.chapterDetails
    ) {
      await requireChapterInScope(block.id)
    } else if (
      block.blockType.key === "exam-prep.topic" &&
      block.topicDetails
    ) {
      await requireTopicInScope(block.id)
    } else {
      invalidInput("expectedRevisions block is not a valid syllabus block.")
    }

    if (Number(block.revision) !== expected.revision) {
      throw new ToolActionExecutionError(
        "One or more syllabus items changed in another session. Refresh and try again.",
        "REVISION_CONFLICT"
      )
    }
  }

  const clientKeyMap = new Map<
    string,
    {
      id: string
      kind: "chapter" | "topic"
      parentSubjectId: string
      parentChapterId?: string
    }
  >()
  const created: CreatedSyllabusItem[] = []
  const updated: UpdatedSyllabusItem[] = []
  const createdBlockIds: string[] = []
  const touchedBlockIds = new Set<string>()

  for (const op of operations) {
    switch (op.op) {
      case "attach-subject": {
        const subject = await tx.block.findFirst({
          where: {
            id: op.subjectId,
            workspaceId,
            originToolInstallationId: installationId,
            status: BlockStatus.ACTIVE,
            archivedAt: null,
            blockType: { key: "exam-prep.subject" },
            subjectDetails: { isNot: null },
          },
          select: { id: true, allowAgentAccess: true, revision: true },
        })
        if (!subject) {
          throw new ToolActionExecutionError(
            "The selected subject is unavailable.",
            "NOT_AVAILABLE"
          )
        }
        if (isAgent && !subject.allowAgentAccess) {
          throw new ToolActionExecutionError(
            "Agent access is not enabled for this subject.",
            "FORBIDDEN"
          )
        }

        const existingRelation = await tx.blockRelation.findFirst({
          where: {
            workspaceId,
            relationTypeId: examSubjectRelType.id,
            fromBlockId: examId!,
            toBlockId: subject.id,
          },
          select: { id: true },
        })
        if (existingRelation) {
          invalidInput("This subject is already attached to the exam.")
        }

        const lastRelation = await tx.blockRelation.findFirst({
          where: {
            workspaceId,
            relationTypeId: examSubjectRelType.id,
            fromBlockId: examId!,
          },
          orderBy: { position: "desc" },
          select: { position: true },
        })

        const relation = await tx.blockRelation.create({
          data: {
            workspaceId,
            relationTypeId: examSubjectRelType.id,
            fromBlockId: examId!,
            toBlockId: subject.id,
            position: (lastRelation?.position ?? -1) + 1,
          },
        })
        await tx.examSubjectConfig.create({
          data: {
            relationId: relation.id,
            workspaceId,
            weightage: op.weightage ?? 0,
          },
        })

        attachedSubjectIdsInBatch.add(subject.id)
        revisionByBlockId.set(subject.id, Number(subject.revision))
        touchedBlockIds.add(examId!)
        touchedBlockIds.add(subject.id)
        break
      }

      case "create-chapter": {
        const targetSubjectId = op.subjectId ?? subjectId!
        await requireSubjectInScope(targetSubjectId)

        const title = op.title.trim()
        const summary = normalizeSummary(op.summary)
        const important = op.important ?? false

        const lastRelation = await tx.blockRelation.findFirst({
          where: {
            workspaceId,
            fromBlockId: targetSubjectId,
            relationTypeId: subjectChapterRelType.id,
          },
          orderBy: { position: "desc" },
          select: { position: true },
        })

        const chapterId = crypto.randomUUID()
        await tx.block.create({
          data: {
            id: chapterId,
            workspaceId,
            originToolInstallationId: installationId,
            originToolRunId: runId,
            createdById: actorId,
            blockTypeId: chapterBlockType.id,
            status: BlockStatus.ACTIVE,
            visibility: BlockVisibility.WORKSPACE,
            allowAgentAccess: true,
            title,
            slug: `chapter-${chapterId.replace(/-/g, "")}`,
            summary,
            properties: {},
            schemaVersion: 1,
            revision: 1,
          },
        })
        await tx.chapterBlock.create({
          data: {
            blockId: chapterId,
            workspaceId,
            isImportant: important,
          },
        })
        await tx.blockRelation.create({
          data: {
            workspaceId,
            fromBlockId: targetSubjectId,
            toBlockId: chapterId,
            relationTypeId: subjectChapterRelType.id,
            position: (lastRelation?.position ?? -1) + 1,
          },
        })

        if (op.clientKey) {
          clientKeyMap.set(op.clientKey, {
            id: chapterId,
            kind: "chapter",
            parentSubjectId: targetSubjectId,
          })
        }
        createdBlockIds.push(chapterId)
        touchedBlockIds.add(chapterId)
        revisionByBlockId.set(chapterId, 1)
        created.push({
          clientKey: op.clientKey ?? null,
          blockId: chapterId,
          kind: "chapter",
          parentId: targetSubjectId,
          title,
          summary,
          important,
          revision: 1,
        })
        break
      }

      case "update-chapter": {
        const { chapter } = await requireChapterInScope(op.chapterId)
        const title = op.title !== undefined ? op.title.trim() : chapter.title
        const nextSummary =
          op.summary !== undefined
            ? normalizeSummary(op.summary)
            : (chapter.summary ?? null)
        const important =
          op.important !== undefined
            ? op.important
            : (chapter.chapterDetails?.isImportant ?? false)
        const existingProps = isRecord(chapter.properties)
          ? chapter.properties
          : {}
        const nextProperties = {
          ...existingProps,
          important,
        }

        const updatedBlock = await tx.block.update({
          where: { id: chapter.id },
          data: {
            ...(op.title !== undefined ? { title } : {}),
            ...(op.summary !== undefined ? { summary: nextSummary } : {}),
            properties: nextProperties as Prisma.InputJsonValue,
            revision: { increment: 1 },
          },
          select: { revision: true, title: true, summary: true },
        })
        await tx.chapterBlock.update({
          where: { blockId: chapter.id },
          data: { isImportant: important },
        })

        const nextRevision = Number(updatedBlock.revision)
        touchedBlockIds.add(chapter.id)
        revisionByBlockId.set(chapter.id, nextRevision)
        updated.push({
          id: chapter.id,
          type: "chapter",
          title: updatedBlock.title ?? title,
          summary:
            updatedBlock.summary !== undefined
              ? updatedBlock.summary
              : nextSummary,
          important,
          revision: nextRevision,
        })
        break
      }

      case "create-topic": {
        let targetChapterId: string
        let parentSubjectId: string

        if (op.chapterKey !== undefined) {
          const resolved = clientKeyMap.get(op.chapterKey)
          if (!resolved || resolved.kind !== "chapter") {
            invalidInput(`Unknown chapterKey "${op.chapterKey}".`)
          }
          targetChapterId = resolved.id
          parentSubjectId = resolved.parentSubjectId
        } else {
          const resolved = await requireChapterInScope(op.chapterId!)
          targetChapterId = resolved.chapter.id
          parentSubjectId = resolved.parentSubjectId
        }

        const title = op.title.trim()
        const summary = normalizeSummary(op.summary)
        const important = op.important ?? false

        const lastRelation = await tx.blockRelation.findFirst({
          where: {
            workspaceId,
            fromBlockId: targetChapterId,
            relationTypeId: chapterTopicRelType.id,
          },
          orderBy: { position: "desc" },
          select: { position: true },
        })

        const topicId = crypto.randomUUID()
        await tx.block.create({
          data: {
            id: topicId,
            workspaceId,
            originToolInstallationId: installationId,
            originToolRunId: runId,
            createdById: actorId,
            blockTypeId: topicBlockType.id,
            status: BlockStatus.ACTIVE,
            visibility: BlockVisibility.WORKSPACE,
            allowAgentAccess: true,
            title,
            slug: `topic-${topicId.replace(/-/g, "")}`,
            summary,
            properties: {
              learningStatus: false,
              revisionCount: 0,
              practiceCount: 0,
              testCount: 0,
            },
            schemaVersion: 1,
            revision: 1,
          },
        })
        await tx.topicBlock.create({
          data: {
            blockId: topicId,
            workspaceId,
            isImportant: important,
          },
        })
        await tx.blockRelation.create({
          data: {
            workspaceId,
            fromBlockId: targetChapterId,
            toBlockId: topicId,
            relationTypeId: chapterTopicRelType.id,
            position: (lastRelation?.position ?? -1) + 1,
          },
        })

        if (op.clientKey) {
          clientKeyMap.set(op.clientKey, {
            id: topicId,
            kind: "topic",
            parentSubjectId,
            parentChapterId: targetChapterId,
          })
        }
        createdBlockIds.push(topicId)
        touchedBlockIds.add(topicId)
        revisionByBlockId.set(topicId, 1)
        created.push({
          clientKey: op.clientKey ?? null,
          blockId: topicId,
          kind: "topic",
          parentId: targetChapterId,
          title,
          summary,
          important,
          revision: 1,
        })
        break
      }

      case "update-topic": {
        const { topic } = await requireTopicInScope(op.topicId)
        const title = op.title !== undefined ? op.title.trim() : topic.title
        const nextSummary =
          op.summary !== undefined
            ? normalizeSummary(op.summary)
            : (topic.summary ?? null)
        const important =
          op.important !== undefined
            ? op.important
            : (topic.topicDetails?.isImportant ?? false)
        const existingProps = isRecord(topic.properties) ? topic.properties : {}
        const nextProperties = !important
          ? {
              ...existingProps,
              important,
              revisionCount: Math.min(
                Number(existingProps.revisionCount ?? 0),
                3
              ),
              practiceCount: Math.min(
                Number(existingProps.practiceCount ?? 0),
                3
              ),
              testCount: Math.min(Number(existingProps.testCount ?? 0), 3),
            }
          : { ...existingProps, important }

        const updatedBlock = await tx.block.update({
          where: { id: topic.id },
          data: {
            ...(op.title !== undefined ? { title } : {}),
            ...(op.summary !== undefined ? { summary: nextSummary } : {}),
            properties: nextProperties as Prisma.InputJsonValue,
            revision: { increment: 1 },
          },
          select: { revision: true, title: true, summary: true },
        })
        await tx.topicBlock.update({
          where: { blockId: topic.id },
          data: { isImportant: important },
        })

        const nextRevision = Number(updatedBlock.revision)
        touchedBlockIds.add(topic.id)
        revisionByBlockId.set(topic.id, nextRevision)
        updated.push({
          id: topic.id,
          type: "topic",
          title: updatedBlock.title ?? title,
          summary:
            updatedBlock.summary !== undefined
              ? updatedBlock.summary
              : nextSummary,
          important,
          revision: nextRevision,
        })
        break
      }

      case "reorder-chapters": {
        const targetSubjectId = op.subjectId ?? subjectId!
        await requireSubjectInScope(targetSubjectId)

        const orderedChapterIds = op.chapterRefs.map((ref) => {
          if (UUID_REGEX.test(ref)) return ref
          const resolved = clientKeyMap.get(ref)
          if (
            !resolved ||
            resolved.kind !== "chapter" ||
            resolved.parentSubjectId !== targetSubjectId
          ) {
            invalidInput(
              `Chapter reference "${ref}" does not belong to target subject.`
            )
          }
          return resolved.id
        })

        const relations = await tx.blockRelation.findMany({
          where: {
            workspaceId,
            fromBlockId: targetSubjectId,
            relationTypeId: subjectChapterRelType.id,
            toBlock: {
              workspaceId,
              originToolInstallationId: installationId,
              status: BlockStatus.ACTIVE,
              archivedAt: null,
              blockType: { key: "exam-prep.chapter" },
            },
          },
          select: {
            id: true,
            toBlockId: true,
            position: true,
            toBlock: { select: { allowAgentAccess: true } },
          },
        })

        await applyDiffChildOrder(tx, {
          relations,
          orderedTargetIds: orderedChapterIds,
          isAgent,
          hiddenErrorMessage:
            "Cannot reorder chapters while agent-hidden chapters exist.",
          mismatchErrorMessage:
            "The submitted chapterRefs do not match the active chapters in this subject.",
        })

        touchedBlockIds.add(targetSubjectId)
        break
      }

      case "reorder-topics": {
        let targetChapterId: string
        if (op.chapterKey !== undefined) {
          const resolved = clientKeyMap.get(op.chapterKey)
          if (!resolved || resolved.kind !== "chapter") {
            invalidInput(`Unknown chapterKey "${op.chapterKey}".`)
          }
          targetChapterId = resolved.id
        } else {
          const resolved = await requireChapterInScope(op.chapterId!)
          targetChapterId = resolved.chapter.id
          if (!revisionByBlockId.has(targetChapterId)) {
            revisionByBlockId.set(
              targetChapterId,
              Number(resolved.chapter.revision)
            )
          }
        }

        const orderedTopicIds = op.topicRefs.map((ref) => {
          if (UUID_REGEX.test(ref)) return ref
          const resolved = clientKeyMap.get(ref)
          if (
            !resolved ||
            resolved.kind !== "topic" ||
            resolved.parentChapterId !== targetChapterId
          ) {
            invalidInput(
              `Topic reference "${ref}" does not belong to target chapter.`
            )
          }
          return resolved.id
        })

        const relations = await tx.blockRelation.findMany({
          where: {
            workspaceId,
            fromBlockId: targetChapterId,
            relationTypeId: chapterTopicRelType.id,
            toBlock: {
              workspaceId,
              originToolInstallationId: installationId,
              status: BlockStatus.ACTIVE,
              archivedAt: null,
              blockType: { key: "exam-prep.topic" },
            },
          },
          select: {
            id: true,
            toBlockId: true,
            position: true,
            toBlock: { select: { allowAgentAccess: true } },
          },
        })

        await applyDiffChildOrder(tx, {
          relations,
          orderedTargetIds: orderedTopicIds,
          isAgent,
          hiddenErrorMessage:
            "Cannot reorder topics while agent-hidden topics exist.",
          mismatchErrorMessage:
            "The submitted topicRefs do not match the active topics in this chapter.",
        })

        touchedBlockIds.add(targetChapterId)
        break
      }

      case "reorder-subjects": {
        const relations = await tx.blockRelation.findMany({
          where: {
            workspaceId,
            fromBlockId: examId!,
            relationTypeId: examSubjectRelType.id,
            toBlock: {
              workspaceId,
              originToolInstallationId: installationId,
              status: BlockStatus.ACTIVE,
              archivedAt: null,
              blockType: { key: "exam-prep.subject" },
            },
          },
          select: {
            id: true,
            toBlockId: true,
            position: true,
            toBlock: { select: { allowAgentAccess: true } },
          },
        })

        await applyDiffChildOrder(tx, {
          relations,
          orderedTargetIds: op.subjectIds,
          isAgent,
          hiddenErrorMessage:
            "Cannot reorder subjects while agent-hidden subjects exist.",
          mismatchErrorMessage:
            "The submitted subjectIds do not match the active subjects attached to this exam.",
        })

        touchedBlockIds.add(examId!)
        break
      }
    }
  }

  const rootBlockId = subjectId ?? examId!
  const touchedIdsList = Array.from(touchedBlockIds)
  const revisions: Record<string, number> = {}
  for (const id of new Set([...createdBlockIds, ...touchedIdsList, rootBlockId])) {
    const rev = revisionByBlockId.get(id)
    if (rev !== undefined) {
      revisions[id] = rev
    }
  }

  return {
    rootBlockId,
    createdBlockIds,
    evidenceIds: [],
    data: {
      scope: { examId, subjectId },
      created,
      updated,
      touchedBlockIds: touchedIdsList,
      revisions,
    } as unknown as Record<string, JsonValue>,
  }
}
