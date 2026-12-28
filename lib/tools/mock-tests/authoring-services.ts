import crypto from "node:crypto"
import {
  BlockStatus,
  BlockVisibility,
  Prisma,
} from "@/generated/prisma/client"
import type { JsonValue, ToolExecutionPrincipal } from "@/lib/tools/contracts"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import { activeExamPrepBlock, assertAssessmentStudyContext } from "../exam-prep/assessment-study-validation"
import { lockAssessmentPaper, requireUnusedPaper } from "./paper-lock"
import { readPublishedQuestion } from "./publication"
import {
  mergeQuestionMetadata,
  normalizeQuestionMetadata,
  readQuestionMetadata,
  validateQuestionMetadataFields,
  type QuestionSourceMeta,
} from "./question-metadata"
import { equivalentQuestionRevision } from "./question-revision"
import { REVISION_CONFLICT_MESSAGE } from "./revision-conflict"

export const MAX_AUTHORING_PAYLOAD_BYTES = 256 * 1024
export const MAX_QUESTION_BATCH_ITEMS = 20
export const MAX_PAPER_SECTIONS = 20
export const MAX_PAPER_QUESTIONS = 200
export const MAX_COMPOSITE_ALLOCATIONS = 40
export const MAX_COMPOSITE_INLINE_NEW_QUESTIONS = 20
export const MAX_PAPER_CHANGE_OPERATIONS = 40

const QUESTION_KIND = {
  SINGLE_CHOICE: "SINGLE_CHOICE",
  MULTIPLE_CHOICE: "MULTIPLE_CHOICE",
  TRUE_FALSE: "TRUE_FALSE",
  NUMERIC: "NUMERIC",
  SHORT_ANSWER: "SHORT_ANSWER",
} as const

type QuestionKind = keyof typeof QUESTION_KIND

const BLOCKED_AGENT_TOP_FIELDS = [
  "allowAgentAccess",
  "visibility",
  "allowCloning",
  "status",
  "publishedAt",
  "publication",
] as const

const BLOCKED_AGENT_BLUEPRINT_FIELDS = ["visibility", "allowCloning"] as const

export type QuestionPayload = {
  stem: string
  kind: string
  difficulty?: number | null
  options?: Array<{ key: string; content: string; position?: number }>
  answerKeys?: string[]
  numericAnswer?: number | null
  textAnswer?: string | null
  explanation?: string | null
  source?: QuestionSourceMeta | null
  tags?: string[]
  targets?: Array<{ blockId: string; weight?: number; isPrimary?: boolean }>
}

export type AssessmentSectionInput = {
  key: string
  title: string
  description?: string | null
}

export type SafeAssessmentConfigInput = {
  title?: string
  instructions?: string | null
  durationMinutes?: number | null
  totalMarks?: number | null
  examBlockId?: string | null
  blueprint?: Record<string, unknown>
  passingBenchmark?: number | null
  distinctionBenchmark?: number | null
}

export type BatchQuestionItemInput = QuestionPayload & {
  clientItemKey?: string
}

export type CompositeAssessmentItemInput = {
  questionId?: string
  newQuestion?: BatchQuestionItemInput
  section?: string | null
  position?: number
  marks: number
  negativeMarks?: number
}

export type PaperChangeOperationInput =
  | {
      op: "add_existing"
      questionId?: string
      section?: string | null
      position?: number
      marks?: number
      negativeMarks?: number
    }
  | {
      op: "create_and_add"
      question?: BatchQuestionItemInput
      section?: string | null
      position?: number
      marks?: number
      negativeMarks?: number
    }
  | {
      op: "update_allocation"
      questionId?: string
      section?: string | null
      marks?: number
      negativeMarks?: number
    }
  | {
      op: "remove_from_paper"
      questionId?: string
    }
  | {
      op: "reorder"
      questionIds?: string[]
    }

export type AssessmentValidationIssue = {
  severity: "error" | "warning"
  code: string
  message: string
  field?: string
  questionId?: string
  sectionKey?: string
}

export function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100
}

export function decimalToNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(String(value))
  return Number.isFinite(parsed) ? parsed : null
}

function hasAtMostTwoDecimalPlaces(value: number): boolean {
  return Math.round(value * 100) / 100 === value
}

export function requireDecimal(value: number, field: string): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    !hasAtMostTwoDecimalPlaces(value)
  ) {
    throw new ToolActionExecutionError(
      `${field} must be a number with at most two decimal places.`,
      "INVALID_INPUT"
    )
  }
  return value
}

export function requireNonNegative(value: number, field: string): number {
  if (value < 0) {
    throw new ToolActionExecutionError(
      `${field} must be zero or greater.`,
      "INVALID_INPUT"
    )
  }
  return value
}

export function requireNonPositive(value: number, field: string): number {
  if (value > 0) {
    throw new ToolActionExecutionError(
      `${field} must be zero or a negative penalty.`,
      "INVALID_INPUT"
    )
  }
  return value
}

export function assertUniqueKeys(values: string[], field: string): void {
  const seen = new Set<string>()
  for (const key of values) {
    if (seen.has(key)) {
      throw new ToolActionExecutionError(
        `${field} contains a duplicate key "${key}".`,
        "INVALID_INPUT"
      )
    }
    seen.add(key)
  }
}

export function requireOptionalPositiveInt(
  value: number | null | undefined,
  field: string,
  max?: number
): void {
  if (value === null || value === undefined) return
  if (!Number.isInteger(value) || value < 1 || (max !== undefined && value > max)) {
    throw new ToolActionExecutionError(
      max !== undefined
        ? `${field} must be an integer between 1 and ${max}.`
        : `${field} must be a positive integer.`,
      "INVALID_INPUT"
    )
  }
}

export function assertAuthoringPayloadByteLimit(input: unknown): void {
  let encoded: string | undefined
  try {
    encoded = JSON.stringify(input ?? {})
  } catch {
    throw new ToolActionExecutionError(
      "The authoring payload could not be serialized.",
      "INVALID_INPUT"
    )
  }
  if (!encoded || Buffer.byteLength(encoded, "utf8") > MAX_AUTHORING_PAYLOAD_BYTES) {
    throw new ToolActionExecutionError(
      `Authoring payload exceeds the ${MAX_AUTHORING_PAYLOAD_BYTES} byte limit.`,
      "INVALID_INPUT"
    )
  }
}

export function validateQuestionPayload(payload: QuestionPayload): void {
  assertAuthoringPayloadByteLimit(payload)
  const { stem, kind, options = [], answerKeys = [], targets = [] } = payload
  if (typeof stem !== "string" || !stem.trim()) {
    throw new ToolActionExecutionError(
      "Question stem is required.",
      "INVALID_INPUT"
    )
  }
  if (!(kind in QUESTION_KIND)) {
    throw new ToolActionExecutionError(
      `Unsupported question kind "${kind}".`,
      "INVALID_INPUT"
    )
  }
  if (options.length > 26) {
    throw new ToolActionExecutionError(
      "A question can have at most 26 options.",
      "INVALID_INPUT"
    )
  }
  assertUniqueKeys(
    options.map((option) => option.key),
    "options"
  )
  const seenPositions = new Set<number>()
  for (const [index, option] of options.entries()) {
    const position = option.position ?? index
    if (!Number.isInteger(position) || position < 0 || position > 25) {
      throw new ToolActionExecutionError(
        "options position must be an integer between 0 and 25.",
        "INVALID_INPUT"
      )
    }
    if (seenPositions.has(position)) {
      throw new ToolActionExecutionError(
        `options contains a duplicate position ${position}.`,
        "INVALID_INPUT"
      )
    }
    seenPositions.add(position)
  }
  assertUniqueKeys(answerKeys, "answerKeys")
  assertUniqueKeys(
    targets.map((target) => target.blockId),
    "targets"
  )
  validateQuestionMetadataFields({
    source: payload.source,
    tags: payload.tags,
  })

  for (const target of targets) {
    if (
      target.weight !== undefined &&
      (target.weight < 0 || target.weight > 100 || !Number.isFinite(target.weight))
    ) {
      throw new ToolActionExecutionError(
        `Target weight for block "${target.blockId}" must be between 0 and 100.`,
        "INVALID_INPUT"
      )
    }
  }

  const optionKeys = new Set(options.map((option) => option.key))
  for (const key of answerKeys) {
    if (!optionKeys.has(key)) {
      throw new ToolActionExecutionError(
        `Answer key "${key}" does not match any option.`,
        "INVALID_INPUT"
      )
    }
  }

  if (kind === QUESTION_KIND.SINGLE_CHOICE) {
    if (answerKeys.length !== 1) {
      throw new ToolActionExecutionError(
        "SINGLE_CHOICE questions require exactly one answer key.",
        "INVALID_INPUT"
      )
    }
  } else if (kind === QUESTION_KIND.MULTIPLE_CHOICE) {
    if (answerKeys.length < 1) {
      throw new ToolActionExecutionError(
        "MULTIPLE_CHOICE questions require at least one answer key.",
        "INVALID_INPUT"
      )
    }
  } else if (kind === QUESTION_KIND.TRUE_FALSE) {
    if (options.length !== 2 || answerKeys.length !== 1) {
      throw new ToolActionExecutionError(
        "TRUE_FALSE questions require exactly two options and one answer key.",
        "INVALID_INPUT"
      )
    }
  } else if (kind === QUESTION_KIND.NUMERIC) {
    if (options.length > 0 || answerKeys.length > 0) {
      throw new ToolActionExecutionError(
        "NUMERIC questions cannot have options or answer keys.",
        "INVALID_INPUT"
      )
    }
    if (payload.numericAnswer === null || payload.numericAnswer === undefined) {
      throw new ToolActionExecutionError(
        "NUMERIC questions require a numericAnswer.",
        "INVALID_INPUT"
      )
    }
    if (!Number.isFinite(payload.numericAnswer)) {
      throw new ToolActionExecutionError(
        "numericAnswer must be a finite number.",
        "INVALID_INPUT"
      )
    }
  } else if (kind === QUESTION_KIND.SHORT_ANSWER) {
    throw new ToolActionExecutionError(
      "Short answer questions are not supported because they cannot be evaluated automatically in CBT mock tests.",
      "INVALID_INPUT"
    )
  }
}

export async function replaceQuestionContent(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    questionId: string
    payload: QuestionPayload
    preserveAssessmentContent?: boolean
    requireAgentVisibleTargets?: boolean
  }
): Promise<void> {
  const { workspaceId, questionId, payload } = args
  const options = payload.options ?? []
  const answerKeys = payload.answerKeys ?? []
  const targets = payload.targets ?? []

  if (!args.preserveAssessmentContent) {
    const existingOptions = await tx.questionOption.findMany({
      where: { questionId, workspaceId },
      select: {
        id: true,
        key: true,
        position: true,
        _count: { select: { selectedResponses: true } },
      },
    })
    const nextKeys = new Set(options.map((option) => option.key))
    const removedOptions = existingOptions.filter(
      (option) => !nextKeys.has(option.key)
    )
    if (removedOptions.some((option) => option._count.selectedResponses > 0)) {
      throw new ToolActionExecutionError(
        "A removed answer choice is used by a saved attempt. Keep its key, or create a new question to preserve previous results.",
        "INVALID_INPUT"
      )
    }

    await tx.questionSolutionOption.deleteMany({ where: { questionId } })
    await tx.questionSolution.deleteMany({ where: { questionId } })
    if (removedOptions.length) {
      await tx.questionOption.deleteMany({
        where: {
          questionId,
          id: { in: removedOptions.map((option) => option.id) },
        },
      })
    }

    const retained = existingOptions.filter((option) =>
      nextKeys.has(option.key)
    )
    const stagingStart =
      Math.min(
        0,
        ...existingOptions.map((option) => option.position),
        ...options.map((option, index) => option.position ?? index)
      ) -
      retained.length -
      1
    for (const [index, option] of retained.entries()) {
      await tx.questionOption.update({
        where: { id: option.id },
        data: { position: stagingStart + index },
      })
    }
    const existingByKey = new Map(
      retained.map((option) => [option.key, option])
    )
    const optionIdsByKey = new Map<string, string>()
    for (const [index, option] of options.entries()) {
      const existing = existingByKey.get(option.key)
      const optionId = existing?.id ?? crypto.randomUUID()
      if (existing) {
        await tx.questionOption.update({
          where: { id: optionId },
          data: { content: option.content, position: option.position ?? index },
        })
      } else {
        await tx.questionOption.create({
          data: {
            id: optionId,
            workspaceId,
            questionId,
            key: option.key,
            content: option.content,
            position: option.position ?? index,
            metadata: {},
          },
        })
      }
      optionIdsByKey.set(option.key, optionId)
    }

    await tx.questionSolution.create({
      data: {
        workspaceId,
        questionId,
        explanation: payload.explanation ?? null,
        numericAnswer: payload.numericAnswer ?? null,
        textAnswer: payload.textAnswer ?? null,
        gradingConfig: {},
      },
    })
    for (const key of answerKeys) {
      const optionId = optionIdsByKey.get(key)
      if (!optionId) {
        throw new ToolActionExecutionError(
          `Answer key "${key}" does not match an option.`,
          "INVALID_INPUT"
        )
      }
      await tx.questionSolutionOption.create({
        data: { workspaceId, questionId, questionOptionId: optionId },
      })
    }
  }

  await tx.questionTarget.deleteMany({ where: { questionId } })
  if (targets.length > 0) {
    const blockIds = targets.map((target) => target.blockId)
    const blocks = await tx.block.findMany({
      where: {
        id: { in: blockIds },
        workspaceId,
        status: "ACTIVE",
        archivedAt: null,
        ...(args.requireAgentVisibleTargets ? { allowAgentAccess: true } : {}),
      },
      select: { id: true },
    })
    const found = new Set(blocks.map((block) => block.id))
    for (const target of targets) {
      if (!found.has(target.blockId)) {
        throw new ToolActionExecutionError(
          `Target block "${target.blockId}" is not available in this workspace.`,
          args.requireAgentVisibleTargets ? "FORBIDDEN" : "INVALID_INPUT"
        )
      }
      await tx.questionTarget.create({
        data: {
          workspaceId,
          questionId,
          blockId: target.blockId,
          weight: target.weight ?? 100,
          isPrimary: target.isPrimary ?? false,
        },
      })
    }
  }
}

export async function createBankQuestion(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  actorId: string,
  payload: QuestionPayload,
  options?: { requireAgentVisibleTargets?: boolean }
) {
  const questionId = crypto.randomUUID()
  await tx.question.create({
    data: {
      id: questionId,
      workspaceId,
      authoredById: actorId,
      kind: payload.kind as QuestionKind,
      status: "PUBLISHED",
      stem: payload.stem,
      difficulty: payload.difficulty ?? null,
      metadata: normalizeQuestionMetadata({
        source: payload.source,
        tags: payload.tags,
      }) as Prisma.InputJsonValue,
      publishedAt: new Date(),
    },
  })
  await replaceQuestionContent(tx, {
    workspaceId,
    questionId,
    payload,
    requireAgentVisibleTargets: options?.requireAgentVisibleTargets,
  })
  return { id: questionId, kind: payload.kind, stem: payload.stem }
}

export async function updateBankQuestion(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    questionId: string
    payload: QuestionPayload
    requireAgentVisibleTargets?: boolean
  }
) {
  const { workspaceId, questionId, payload } = args
  await tx.$queryRaw`
    SELECT id FROM questions
    WHERE id = ${questionId}::uuid AND workspace_id = ${workspaceId}::uuid
    FOR UPDATE
  `
  const existing = await tx.question.findFirst({
    where: {
      id: questionId,
      workspaceId,
      status: { not: "ARCHIVED" },
    },
    select: {
      id: true,
      kind: true,
      stem: true,
      metadata: true,
      options: {
        orderBy: { position: "asc" },
        select: { id: true, key: true, content: true, position: true },
      },
      solution: {
        select: {
          explanation: true,
          numericAnswer: true,
          textAnswer: true,
          correctOptions: { select: { questionOptionId: true } },
        },
      },
      _count: {
        select: {
          responses: true,
          publishedVersions: true,
          assessments: {
            where: {
              assessment: {
                OR: [{ status: "PUBLISHED" }, { attempts: { some: {} } }],
              },
            },
          },
        },
      },
    },
  })
  if (!existing) {
    throw new ToolActionExecutionError(
      "The question is not available in this workspace.",
      "NOT_AVAILABLE"
    )
  }

  const hasAttempts =
    existing._count.responses > 0 ||
    existing._count.assessments > 0 ||
    (existing._count.publishedVersions ?? 0) > 0

  let effectivePayload: QuestionPayload = payload
  if (hasAttempts) {
    const keysById = new Map(
      existing.options.map((option) => [option.id, option.key])
    )
    const previousContent = {
      kind: existing.kind,
      stem: existing.stem,
      options: existing.options.map(({ key, content, position }) => ({
        key,
        content,
        position,
      })),
      answerKeys: (existing.solution?.correctOptions ?? []).map(
        (option) =>
          keysById.get(option.questionOptionId) ?? option.questionOptionId
      ),
      explanation: existing.solution?.explanation ?? null,
      numericAnswer: decimalToNumber(existing.solution?.numericAnswer),
      textAnswer: existing.solution?.textAnswer ?? null,
    }
    if (!equivalentQuestionRevision(previousContent, payload)) {
      throw new ToolActionExecutionError(
        "This question belongs to a published paper or has saved attempts. Create a new question to change its text, choices, or answer key.",
        "INVALID_INPUT"
      )
    }
    effectivePayload = { ...payload, ...previousContent }
  }

  const shouldUpdateMetadata =
    payload.source !== undefined || payload.tags !== undefined
  const nextMetadata = shouldUpdateMetadata
    ? (mergeQuestionMetadata(existing.metadata, {
        source: payload.source,
        tags: payload.tags,
      }) as Prisma.InputJsonValue)
    : undefined

  await tx.question.update({
    where: { id: questionId },
    data: {
      kind: effectivePayload.kind as QuestionKind,
      stem: effectivePayload.stem,
      difficulty: payload.difficulty ?? null,
      ...(nextMetadata !== undefined ? { metadata: nextMetadata } : {}),
    },
  })
  await replaceQuestionContent(tx, {
    workspaceId,
    questionId,
    payload: effectivePayload,
    preserveAssessmentContent: hasAttempts,
    requireAgentVisibleTargets: args.requireAgentVisibleTargets,
  })

  return {
    id: questionId,
    kind: payload.kind,
    stem: effectivePayload.stem,
  }
}

export function validateBlueprintSections(rawSections: unknown): AssessmentSectionInput[] {
  if (!Array.isArray(rawSections)) {
    throw new ToolActionExecutionError(
      "sections must be an array.",
      "INVALID_INPUT"
    )
  }
  if (rawSections.length > MAX_PAPER_SECTIONS) {
    throw new ToolActionExecutionError(
      `An assessment can have at most ${MAX_PAPER_SECTIONS} sections.`,
      "INVALID_INPUT"
    )
  }
  const seenKeys = new Set<string>()
  const parsed: AssessmentSectionInput[] = []
  for (const item of rawSections) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new ToolActionExecutionError(
        "Each section must be an object with key and title.",
        "INVALID_INPUT"
      )
    }
    const candidate = item as {
      key?: unknown
      title?: unknown
      description?: unknown
    }
    const key = typeof candidate.key === "string" ? candidate.key.trim() : ""
    const title = typeof candidate.title === "string" ? candidate.title.trim() : ""
    if (!key || key.length > 40) {
      throw new ToolActionExecutionError(
        "Each section key must be between 1 and 40 characters.",
        "INVALID_INPUT"
      )
    }
    if (!title || title.length > 120) {
      throw new ToolActionExecutionError(
        "Each section title must be between 1 and 120 characters.",
        "INVALID_INPUT"
      )
    }
    if (seenKeys.has(key)) {
      throw new ToolActionExecutionError(
        `sections contains a duplicate key "${key}".`,
        "INVALID_INPUT"
      )
    }
    seenKeys.add(key)
    parsed.push({
      key,
      title,
      ...(typeof candidate.description === "string"
        ? { description: candidate.description }
        : candidate.description === null
          ? { description: null }
          : {}),
    })
  }
  return parsed
}

export function assertNoAgentGovernanceFields(
  rawInput: unknown,
  invocationSource: ToolExecutionPrincipal["invocationSource"]
): void {
  if (invocationSource === "web") return
  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    throw new ToolActionExecutionError(
      "The assessment configuration payload is invalid.",
      "INVALID_INPUT"
    )
  }
  const record = rawInput as Record<string, unknown>
  for (const key of BLOCKED_AGENT_TOP_FIELDS) {
    if (key in record) {
      throw new ToolActionExecutionError(
        "Governance, visibility, cloning, and publication state cannot be modified through authoring updates.",
        "FORBIDDEN"
      )
    }
  }
  const blueprint = record.blueprint
  if (blueprint && typeof blueprint === "object" && !Array.isArray(blueprint)) {
    const bpRecord = blueprint as Record<string, unknown>
    for (const key of BLOCKED_AGENT_BLUEPRINT_FIELDS) {
      if (key in bpRecord) {
        throw new ToolActionExecutionError(
          "Visibility and cloning permissions cannot be modified through authoring updates.",
          "FORBIDDEN"
        )
      }
    }
  }
}

function isValidBenchmarkPercent(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 1 &&
    value <= 100
  )
}

export function assertSafeAssessmentConfigInput(
  rawInput: SafeAssessmentConfigInput,
  invocationSource: ToolExecutionPrincipal["invocationSource"],
  options?: {
    existingPassing?: number
    existingDistinction?: number
    deferPartialBenchmarkOrdering?: boolean
    requireTitle?: boolean
  }
): void {
  assertAuthoringPayloadByteLimit(rawInput)
  assertNoAgentGovernanceFields(rawInput, invocationSource)

  const requireTitle = options?.requireTitle ?? true
  if (rawInput.title === undefined) {
    if (requireTitle) {
      throw new ToolActionExecutionError(
        "A test title is required.",
        "INVALID_INPUT"
      )
    }
  } else {
    if (typeof rawInput.title !== "string" || !rawInput.title.trim()) {
      throw new ToolActionExecutionError(
        "A test title is required.",
        "INVALID_INPUT"
      )
    }
    if (rawInput.title.trim().length > 200) {
      throw new ToolActionExecutionError(
        "Test title must be 200 characters or fewer.",
        "INVALID_INPUT"
      )
    }
  }
  if (
    rawInput.instructions !== null &&
    rawInput.instructions !== undefined &&
    rawInput.instructions.length > 20000
  ) {
    throw new ToolActionExecutionError(
      "Instructions must be 20,000 characters or fewer.",
      "INVALID_INPUT"
    )
  }

  requireOptionalPositiveInt(rawInput.durationMinutes, "durationMinutes", 1440)
  if (rawInput.totalMarks !== null && rawInput.totalMarks !== undefined) {
    const marks = requireDecimal(rawInput.totalMarks, "totalMarks")
    if (marks <= 0 || marks > 999_999.99) {
      throw new ToolActionExecutionError(
        "totalMarks must be between 0.01 and 999999.99.",
        "INVALID_INPUT"
      )
    }
  }

  if (
    rawInput.passingBenchmark !== null &&
    rawInput.passingBenchmark !== undefined &&
    !isValidBenchmarkPercent(rawInput.passingBenchmark)
  ) {
    throw new ToolActionExecutionError(
      "passingBenchmark must be a number between 1 and 100.",
      "INVALID_INPUT"
    )
  }
  if (
    rawInput.distinctionBenchmark !== null &&
    rawInput.distinctionBenchmark !== undefined &&
    !isValidBenchmarkPercent(rawInput.distinctionBenchmark)
  ) {
    throw new ToolActionExecutionError(
      "distinctionBenchmark must be a number between 1 and 100.",
      "INVALID_INPUT"
    )
  }

  // On updates, skip pre-transaction cross-field comparison when one benchmark is omitted so
  // persisted assessment thresholds can be loaded first inside updateAssessmentConfigService.
  const canCompareBenchmarks =
    !options?.deferPartialBenchmarkOrdering ||
    (rawInput.passingBenchmark !== undefined &&
      rawInput.distinctionBenchmark !== undefined) ||
    (options?.existingPassing !== undefined &&
      options?.existingDistinction !== undefined)

  if (canCompareBenchmarks) {
    const nextPassing =
      rawInput.passingBenchmark === undefined
        ? (options?.existingPassing ?? 33)
        : (rawInput.passingBenchmark ?? 33)
    const nextDistinction =
      rawInput.distinctionBenchmark === undefined
        ? (options?.existingDistinction ?? 70)
        : (rawInput.distinctionBenchmark ?? 70)

    if (!isValidBenchmarkPercent(nextPassing)) {
      throw new ToolActionExecutionError(
        "passingBenchmark must be a number between 1 and 100.",
        "INVALID_INPUT"
      )
    }
    if (!isValidBenchmarkPercent(nextDistinction)) {
      throw new ToolActionExecutionError(
        "distinctionBenchmark must be a number between 1 and 100.",
        "INVALID_INPUT"
      )
    }
    if (nextDistinction <= nextPassing) {
      throw new ToolActionExecutionError(
        "distinctionBenchmark must be higher than passingBenchmark.",
        "INVALID_INPUT"
      )
    }
  }

  if (rawInput.blueprint && "sections" in rawInput.blueprint) {
    validateBlueprintSections(rawInput.blueprint.sections)
  }
}

export function pickAuthoringBlueprintFields(
  blueprint: unknown,
  invocationSource: ToolExecutionPrincipal["invocationSource"]
): Record<string, unknown> {
  if (!blueprint || typeof blueprint !== "object" || Array.isArray(blueprint)) {
    return {}
  }
  const source = blueprint as Record<string, unknown>
  const out: Record<string, unknown> = {}
  if ("sections" in source) {
    out.sections = validateBlueprintSections(source.sections)
  }
  if ("calculatorAllowed" in source) {
    out.calculatorAllowed = Boolean(source.calculatorAllowed)
  }
  if ("shuffleQuestions" in source && source.shuffleQuestions !== undefined) {
    if (typeof source.shuffleQuestions !== "boolean") {
      throw new ToolActionExecutionError(
        "shuffleQuestions must be a boolean.",
        "INVALID_INPUT"
      )
    }
    out.shuffleQuestions = source.shuffleQuestions
  }
  if ("taxonomy" in source) {
    out.taxonomy = source.taxonomy
  }
  if (invocationSource === "web") {
    if ("visibility" in source) out.visibility = source.visibility
    if ("allowCloning" in source) out.allowCloning = source.allowCloning
  }
  return out
}

export async function requireEditableAssessment(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    installationId: string
    assessmentId: string
    expectedRevision?: number
    principal: ToolExecutionPrincipal
  }
) {
  const { workspaceId, installationId, assessmentId, expectedRevision, principal } =
    args
  const block = await tx.block.findFirst({
    where: {
      id: assessmentId,
      workspaceId,
      status: BlockStatus.ACTIVE,
      archivedAt: null,
      originToolInstallationId: installationId,
      blockType: { key: "mock-tests.assessment" },
    },
    select: {
      id: true,
      title: true,
      revision: true,
      allowAgentAccess: true,
      properties: true,
      assessmentDetails: {
        select: {
          workspaceId: true,
          status: true,
          durationMinutes: true,
          totalMarks: true,
          instructions: true,
          examBlockId: true,
          blueprint: true,
        },
      },
    },
  })
  const assessment = block?.assessmentDetails
  if (
    !block ||
    !assessment ||
    assessment.workspaceId !== workspaceId ||
    assessment.status === "ARCHIVED"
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
  const actualRevision = Number(block.revision)
  if (expectedRevision !== undefined && actualRevision !== expectedRevision) {
    throw new ToolActionExecutionError(
      REVISION_CONFLICT_MESSAGE,
      "REVISION_CONFLICT"
    )
  }
  return { block, assessment, actualRevision }
}

export async function bumpAssessmentRevision(
  tx: Prisma.TransactionClient,
  assessmentId: string,
  actualRevision: number
): Promise<number> {
  const changed = await tx.block.updateMany({
    where: { id: assessmentId, revision: BigInt(actualRevision) },
    data: { revision: { increment: 1 } },
  })
  if (changed.count !== 1) {
    throw new ToolActionExecutionError(
      REVISION_CONFLICT_MESSAGE,
      "REVISION_CONFLICT"
    )
  }
  return actualRevision + 1
}

export async function updateAssessmentConfigService(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    installationId: string
    assessmentId: string
    expectedRevision: number
    input: SafeAssessmentConfigInput
  },
  principal: ToolExecutionPrincipal
) {
  await lockAssessmentPaper(tx, args.workspaceId, args.assessmentId, true)
  const { block, assessment, actualRevision } = await requireEditableAssessment(tx, {
    workspaceId: args.workspaceId,
    installationId: args.installationId,
    assessmentId: args.assessmentId,
    expectedRevision: args.expectedRevision,
    principal,
  })

  const currentProps =
    block.properties &&
    typeof block.properties === "object" &&
    !Array.isArray(block.properties)
      ? (block.properties as Record<string, unknown>)
      : {}
  const existingPassing =
    typeof currentProps.passingBenchmark === "number"
      ? currentProps.passingBenchmark
      : 33
  const existingDistinction =
    typeof currentProps.distinctionBenchmark === "number"
      ? currentProps.distinctionBenchmark
      : 70

  assertSafeAssessmentConfigInput(args.input, principal.invocationSource, {
    existingPassing,
    existingDistinction,
    requireTitle: false,
  })

  if (args.input.examBlockId) {
    await assertAssessmentStudyContext(
      tx,
      args.workspaceId,
      args.input.examBlockId,
      principal.invocationSource !== "web"
    )
  }

  const incomingBlueprint = pickAuthoringBlueprintFields(
    args.input.blueprint,
    principal.invocationSource
  )
  if ("sections" in incomingBlueprint) {
    const allowedSectionKeys = new Set(
      (incomingBlueprint.sections as AssessmentSectionInput[]).map((s) => s.key)
    )
    const assignedSections = await tx.assessmentQuestion.findMany({
      where: {
        assessmentId: args.assessmentId,
        workspaceId: args.workspaceId,
        section: { not: null },
      },
      select: { section: true },
    })
    for (const row of assignedSections) {
      if (row.section && !allowedSectionKeys.has(row.section)) {
        throw new ToolActionExecutionError(
          `Cannot remove section "${row.section}" while questions are assigned to it.`,
          "INVALID_INPUT"
        )
      }
    }
  }

  const updatedProps = {
    ...currentProps,
    ...(args.input.passingBenchmark !== undefined
      ? { passingBenchmark: args.input.passingBenchmark ?? 33 }
      : {}),
    ...(args.input.distinctionBenchmark !== undefined
      ? { distinctionBenchmark: args.input.distinctionBenchmark ?? 70 }
      : {}),
  }

  const currentBlueprint =
    assessment.blueprint &&
    typeof assessment.blueprint === "object" &&
    !Array.isArray(assessment.blueprint)
      ? (assessment.blueprint as Record<string, unknown>)
      : {}
  const mergedBlueprint = {
    ...currentBlueprint,
    ...incomingBlueprint,
  }

  const nextTitle =
    args.input.title !== undefined ? args.input.title.trim() : block.title
  const nextDurationMinutes =
    args.input.durationMinutes !== undefined
      ? args.input.durationMinutes
      : assessment.durationMinutes
  const nextTotalMarks =
    args.input.totalMarks !== undefined
      ? args.input.totalMarks
      : decimalToNumber(assessment.totalMarks)
  const nextInstructions =
    args.input.instructions !== undefined
      ? args.input.instructions
      : assessment.instructions
  const nextExamBlockId =
    args.input.examBlockId !== undefined
      ? args.input.examBlockId
      : assessment.examBlockId
  const nextPassingBenchmark =
    typeof updatedProps.passingBenchmark === "number"
      ? updatedProps.passingBenchmark
      : 33
  const nextDistinctionBenchmark =
    typeof updatedProps.distinctionBenchmark === "number"
      ? updatedProps.distinctionBenchmark
      : 70

  await tx.block.update({
    where: { id: args.assessmentId },
    data: {
      ...(args.input.title !== undefined ? { title: nextTitle } : {}),
      properties: updatedProps as Prisma.InputJsonValue,
    },
  })
  await tx.assessment.update({
    where: { blockId: args.assessmentId },
    data: {
      ...(args.input.examBlockId !== undefined
        ? { examBlockId: args.input.examBlockId }
        : {}),
      ...(args.input.durationMinutes !== undefined
        ? { durationMinutes: args.input.durationMinutes }
        : {}),
      ...(args.input.totalMarks !== undefined
        ? { totalMarks: args.input.totalMarks }
        : {}),
      ...(args.input.instructions !== undefined
        ? { instructions: args.input.instructions }
        : {}),
      blueprint: mergedBlueprint as Prisma.InputJsonValue,
    },
  })
  const revision = await bumpAssessmentRevision(
    tx,
    args.assessmentId,
    actualRevision
  )
  return {
    id: args.assessmentId,
    title: nextTitle,
    revision,
    durationMinutes: nextDurationMinutes,
    totalMarks: nextTotalMarks,
    instructions: nextInstructions,
    examBlockId: nextExamBlockId,
    passingBenchmark: nextPassingBenchmark,
    distinctionBenchmark: nextDistinctionBenchmark,
    blueprint: mergedBlueprint as Record<string, JsonValue>,
  }
}

export function validateQuestionBatchInput(
  rawItems: BatchQuestionItemInput[]
): void {
  assertAuthoringPayloadByteLimit({ items: rawItems })
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new ToolActionExecutionError(
      "At least one question item is required.",
      "INVALID_INPUT"
    )
  }
  if (rawItems.length > MAX_QUESTION_BATCH_ITEMS) {
    throw new ToolActionExecutionError(
      `A batch can create at most ${MAX_QUESTION_BATCH_ITEMS} questions.`,
      "INVALID_INPUT"
    )
  }
  const clientKeys = new Set<string>()
  for (const item of rawItems) {
    if (item.clientItemKey !== undefined) {
      const trimmed = item.clientItemKey.trim()
      if (!trimmed || trimmed.length > 80) {
        throw new ToolActionExecutionError(
          "clientItemKey must be between 1 and 80 characters.",
          "INVALID_INPUT"
        )
      }
      if (clientKeys.has(trimmed)) {
        throw new ToolActionExecutionError(
          `Duplicate clientItemKey "${trimmed}" in question batch.`,
          "INVALID_INPUT"
        )
      }
      clientKeys.add(trimmed)
    }
    validateQuestionPayload(item)
  }
}

export async function createQuestionBatchService(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    actorId: string
    items: BatchQuestionItemInput[]
  },
  principal: ToolExecutionPrincipal
) {
  validateQuestionBatchInput(args.items)
  const requireAgentVisibleTargets = principal.invocationSource !== "web"

  const questions: Array<{
    id: string
    kind: string
    stem: string
    clientItemKey?: string
  }> = []
  const idMap: Record<string, string> = {}

  for (const item of args.items) {
    const created = await createBankQuestion(
      tx,
      args.workspaceId,
      args.actorId,
      item,
      { requireAgentVisibleTargets }
    )
    const clientItemKey = item.clientItemKey?.trim()
    questions.push({
      ...created,
      ...(clientItemKey ? { clientItemKey } : {}),
    })
    if (clientItemKey) {
      idMap[clientItemKey] = created.id
    }
  }

  return {
    questions,
    idMap,
    createdCount: questions.length,
  }
}

export function validateCreateWithQuestionsInput(
  rawInput: SafeAssessmentConfigInput & {
    items?: CompositeAssessmentItemInput[]
  },
  invocationSource: ToolExecutionPrincipal["invocationSource"]
) {
  assertSafeAssessmentConfigInput(rawInput, invocationSource)
  const items = rawInput.items ?? []
  if (items.length > MAX_COMPOSITE_ALLOCATIONS) {
    throw new ToolActionExecutionError(
      `An assessment can create at most ${MAX_COMPOSITE_ALLOCATIONS} paper items in one composite operation.`,
      "INVALID_INPUT"
    )
  }

  const sectionList =
    rawInput.blueprint && "sections" in rawInput.blueprint
      ? validateBlueprintSections(rawInput.blueprint.sections)
      : []
  const sectionKeys = new Set(sectionList.map((s) => s.key))

  const seenExisting = new Set<string>()
  const seenClientKeys = new Set<string>()
  const seenPositions = new Set<number>()
  let inlineNewCount = 0

  for (const [index, item] of items.entries()) {
    const hasExisting = item.questionId !== undefined
    const hasNew = item.newQuestion !== undefined
    if (hasExisting === hasNew) {
      throw new ToolActionExecutionError(
        `Item ${index + 1} must specify either questionId or newQuestion, not both.`,
        "INVALID_INPUT"
      )
    }
    const position = item.position ?? index
    if (!Number.isInteger(position) || position < 0 || position > 9999) {
      throw new ToolActionExecutionError(
        `Item ${index + 1} position must be an integer between 0 and 9999.`,
        "INVALID_INPUT"
      )
    }
    if (seenPositions.has(position)) {
      throw new ToolActionExecutionError(
        `Position ${position} appears more than once.`,
        "INVALID_INPUT"
      )
    }
    seenPositions.add(position)

    requireNonNegative(requireDecimal(item.marks, "marks"), "marks")
    const penalty = item.negativeMarks ?? 0
    requireNonPositive(
      requireDecimal(penalty, "negativeMarks"),
      "negativeMarks"
    )

    if (item.section !== undefined && item.section !== null && item.section !== "") {
      if (!sectionKeys.has(item.section)) {
        throw new ToolActionExecutionError(
          `Section "${item.section}" does not exist in blueprint.sections.`,
          "INVALID_INPUT"
        )
      }
    }

    if (item.questionId) {
      if (seenExisting.has(item.questionId)) {
        throw new ToolActionExecutionError(
          `Question "${item.questionId}" appears more than once.`,
          "INVALID_INPUT"
        )
      }
      seenExisting.add(item.questionId)
    } else if (item.newQuestion) {
      inlineNewCount += 1
      if (inlineNewCount > MAX_COMPOSITE_INLINE_NEW_QUESTIONS) {
        throw new ToolActionExecutionError(
          `At most ${MAX_COMPOSITE_INLINE_NEW_QUESTIONS} inline new questions can be created in one composite call.`,
          "INVALID_INPUT"
        )
      }
      if (item.newQuestion.clientItemKey !== undefined) {
        const trimmed = item.newQuestion.clientItemKey.trim()
        if (!trimmed || trimmed.length > 80) {
          throw new ToolActionExecutionError(
            "clientItemKey must be between 1 and 80 characters.",
            "INVALID_INPUT"
          )
        }
        if (seenClientKeys.has(trimmed)) {
          throw new ToolActionExecutionError(
            `Duplicate clientItemKey "${trimmed}" in items.`,
            "INVALID_INPUT"
          )
        }
        seenClientKeys.add(trimmed)
      }
      validateQuestionPayload(item.newQuestion)
    }
  }
}

export async function createAssessmentWithQuestionsService(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    installationId: string
    runId: string
    actorId: string
    input: SafeAssessmentConfigInput & { items?: CompositeAssessmentItemInput[] }
  },
  principal: ToolExecutionPrincipal
) {
  const { workspaceId, installationId, runId, actorId, input } = args
  validateCreateWithQuestionsInput(input, principal.invocationSource)

  if (input.examBlockId) {
    await assertAssessmentStudyContext(
      tx,
      workspaceId,
      input.examBlockId,
      principal.invocationSource !== "web"
    )
  }

  const items = input.items ?? []
  const existingIds = items
    .map((item) => item.questionId)
    .filter((id): id is string => Boolean(id))

  if (existingIds.length > 0) {
    await tx.$queryRaw`
      SELECT id FROM questions
      WHERE workspace_id = ${workspaceId}::uuid
        AND id IN (${Prisma.join(existingIds.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY id FOR SHARE
    `
    const existingRows = await tx.question.findMany({
      where: {
        id: { in: existingIds },
        workspaceId,
        status: { not: "ARCHIVED" },
      },
      select: { id: true },
    })
    const found = new Set(existingRows.map((row) => row.id))
    for (const id of existingIds) {
      if (!found.has(id)) {
        throw new ToolActionExecutionError(
          `Question "${id}" is not available in this workspace.`,
          "INVALID_INPUT"
        )
      }
    }
  }

  const installation = await tx.toolInstallation.findFirstOrThrow({
    where: { id: installationId, workspaceId, status: "ACTIVE" },
    select: { toolDefinitionId: true },
  })
  const blockType = await tx.blockType.findFirstOrThrow({
    where: {
      key: "mock-tests.assessment",
      toolDefinitionId: installation.toolDefinitionId,
    },
    select: { id: true },
  })

  const blockId = crypto.randomUUID()
  const safeBlueprint = pickAuthoringBlueprintFields(
    input.blueprint,
    principal.invocationSource
  )

  const title = input.title?.trim()
  if (!title) {
    throw new ToolActionExecutionError(
      "A test title is required.",
      "INVALID_INPUT"
    )
  }

  await tx.block.create({
    data: {
      id: blockId,
      workspaceId,
      originToolInstallationId: installationId,
      originToolRunId: runId,
      createdById: actorId,
      blockTypeId: blockType.id,
      status: BlockStatus.ACTIVE,
      visibility: BlockVisibility.WORKSPACE,
      allowAgentAccess: true,
      title,
      slug: `test-${blockId.replace(/-/g, "")}`,
      summary: null,
      properties: {
        passingBenchmark: input.passingBenchmark ?? 33,
        distinctionBenchmark: input.distinctionBenchmark ?? 70,
      },
      schemaVersion: 1,
      revision: 1,
    },
  })

  await tx.assessment.create({
    data: {
      blockId,
      workspaceId,
      examBlockId: input.examBlockId ?? null,
      status: "DRAFT",
      durationMinutes: input.durationMinutes ?? null,
      totalMarks: input.totalMarks ?? null,
      instructions: input.instructions ?? null,
      blueprint: safeBlueprint as Prisma.InputJsonValue,
      publishedAt: null,
    },
  })

  const requireAgentVisibleTargets = principal.invocationSource !== "web"
  const createdQuestions: Array<{
    id: string
    kind: string
    stem: string
    clientItemKey?: string
  }> = []
  const idMap: Record<string, string> = {}

  const allocationRows: Array<{
    id: string
    workspaceId: string
    assessmentId: string
    questionId: string
    section: string | null
    position: number
    marks: number
    negativeMarks: number
    isRequired: boolean
  }> = []

  let allocatedMarks = 0
  for (const [index, item] of items.entries()) {
    let questionId = item.questionId
    if (!questionId && item.newQuestion) {
      const created = await createBankQuestion(
        tx,
        workspaceId,
        actorId,
        item.newQuestion,
        { requireAgentVisibleTargets }
      )
      questionId = created.id
      const clientItemKey = item.newQuestion.clientItemKey?.trim()
      createdQuestions.push({
        ...created,
        ...(clientItemKey ? { clientItemKey } : {}),
      })
      if (clientItemKey) {
        idMap[clientItemKey] = created.id
      }
    }
    allocatedMarks = roundToTwoDecimals(allocatedMarks + item.marks)
    allocationRows.push({
      id: crypto.randomUUID(),
      workspaceId,
      assessmentId: blockId,
      questionId: questionId!,
      section: item.section && item.section !== "" ? item.section : null,
      position: item.position ?? index,
      marks: item.marks,
      negativeMarks: item.negativeMarks ?? 0,
      isRequired: true,
    })
  }

  if (allocationRows.length > 0) {
    await tx.assessmentQuestion.createMany({ data: allocationRows })
  }

  return {
    assessment: {
      id: blockId,
      title,
      status: "draft",
      revision: 1,
      questionCount: allocationRows.length,
      allocatedMarks,
      totalMarks: input.totalMarks ?? null,
    },
    createdQuestions,
    idMap,
  }
}

export function validateApplyPaperChangesInput(args: {
  sections?: unknown
  operations?: PaperChangeOperationInput[]
}) {
  assertAuthoringPayloadByteLimit(args)
  if (args.sections !== undefined) {
    validateBlueprintSections(args.sections)
  }
  const operations = args.operations
  if (!Array.isArray(operations) || operations.length === 0) {
    throw new ToolActionExecutionError(
      "At least one paper change operation is required.",
      "INVALID_INPUT"
    )
  }
  if (operations.length > MAX_PAPER_CHANGE_OPERATIONS) {
    throw new ToolActionExecutionError(
      `At most ${MAX_PAPER_CHANGE_OPERATIONS} operations can be applied in one call.`,
      "INVALID_INPUT"
    )
  }

  let inlineNewCount = 0
  const seenClientKeys = new Set<string>()
  for (const [index, op] of operations.entries()) {
    switch (op.op) {
      case "add_existing": {
        if (!op.questionId) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} (add_existing) requires questionId.`,
            "INVALID_INPUT"
          )
        }
        if (op.marks === undefined) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} (add_existing) requires marks.`,
            "INVALID_INPUT"
          )
        }
        requireNonNegative(requireDecimal(op.marks, "marks"), "marks")
        requireNonPositive(
          requireDecimal(op.negativeMarks ?? 0, "negativeMarks"),
          "negativeMarks"
        )
        if (
          op.position !== undefined &&
          (!Number.isInteger(op.position) || op.position < 0 || op.position > 9999)
        ) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} position must be an integer between 0 and 9999.`,
            "INVALID_INPUT"
          )
        }
        break
      }
      case "create_and_add": {
        inlineNewCount += 1
        if (inlineNewCount > MAX_COMPOSITE_INLINE_NEW_QUESTIONS) {
          throw new ToolActionExecutionError(
            `At most ${MAX_COMPOSITE_INLINE_NEW_QUESTIONS} inline new questions can be created in one composite call.`,
            "INVALID_INPUT"
          )
        }
        if (!op.question) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} (create_and_add) requires question.`,
            "INVALID_INPUT"
          )
        }
        if (op.question.clientItemKey !== undefined) {
          const trimmed = op.question.clientItemKey.trim()
          if (!trimmed || trimmed.length > 80) {
            throw new ToolActionExecutionError(
              "clientItemKey must be between 1 and 80 characters.",
              "INVALID_INPUT"
            )
          }
          if (seenClientKeys.has(trimmed)) {
            throw new ToolActionExecutionError(
              `Duplicate clientItemKey "${trimmed}" in operations.`,
              "INVALID_INPUT"
            )
          }
          seenClientKeys.add(trimmed)
        }
        validateQuestionPayload(op.question)
        if (op.marks === undefined) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} (create_and_add) requires marks.`,
            "INVALID_INPUT"
          )
        }
        requireNonNegative(requireDecimal(op.marks, "marks"), "marks")
        requireNonPositive(
          requireDecimal(op.negativeMarks ?? 0, "negativeMarks"),
          "negativeMarks"
        )
        if (
          op.position !== undefined &&
          (!Number.isInteger(op.position) || op.position < 0 || op.position > 9999)
        ) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} position must be an integer between 0 and 9999.`,
            "INVALID_INPUT"
          )
        }
        break
      }
      case "update_allocation": {
        if (!op.questionId) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} (update_allocation) requires questionId.`,
            "INVALID_INPUT"
          )
        }
        if (
          op.section === undefined &&
          op.marks === undefined &&
          op.negativeMarks === undefined
        ) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} (update_allocation) requires section, marks, or negativeMarks.`,
            "INVALID_INPUT"
          )
        }
        if (op.marks !== undefined) {
          requireNonNegative(requireDecimal(op.marks, "marks"), "marks")
        }
        if (op.negativeMarks !== undefined) {
          requireNonPositive(
            requireDecimal(op.negativeMarks, "negativeMarks"),
            "negativeMarks"
          )
        }
        break
      }
      case "remove_from_paper": {
        if (!op.questionId) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} (remove_from_paper) requires questionId.`,
            "INVALID_INPUT"
          )
        }
        break
      }
      case "reorder": {
        if (!Array.isArray(op.questionIds)) {
          throw new ToolActionExecutionError(
            `Operation ${index + 1} (reorder) requires questionIds.`,
            "INVALID_INPUT"
          )
        }
        assertUniqueKeys(op.questionIds, "questionIds")
        break
      }
      default:
        throw new ToolActionExecutionError(
          `Unsupported paper change operation.`,
          "INVALID_INPUT"
        )
    }
  }
}

export async function applyAssessmentPaperChangesService(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    installationId: string
    actorId: string
    assessmentId: string
    expectedRevision: number
    sections?: AssessmentSectionInput[]
    operations: PaperChangeOperationInput[]
  },
  principal: ToolExecutionPrincipal
) {
  validateApplyPaperChangesInput({
    sections: args.sections,
    operations: args.operations,
  })

  await lockAssessmentPaper(tx, args.workspaceId, args.assessmentId, true)
  const { assessment, actualRevision } = await requireEditableAssessment(tx, {
    workspaceId: args.workspaceId,
    installationId: args.installationId,
    assessmentId: args.assessmentId,
    expectedRevision: args.expectedRevision,
    principal,
  })
  await requireUnusedPaper(tx, args.workspaceId, args.assessmentId)

  const existingIds = [
    ...new Set(
      args.operations.flatMap((op) =>
        op.op === "add_existing" && op.questionId ? [op.questionId] : []
      )
    ),
  ]
  if (existingIds.length > 0) {
    await tx.$queryRaw`
      SELECT id FROM questions
      WHERE workspace_id = ${args.workspaceId}::uuid
        AND id IN (${Prisma.join(existingIds.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY id FOR SHARE
    `
    const validQuestions = await tx.question.findMany({
      where: {
        id: { in: existingIds },
        workspaceId: args.workspaceId,
        status: { not: "ARCHIVED" },
      },
      select: { id: true },
    })
    const validSet = new Set(validQuestions.map((row) => row.id))
    for (const id of existingIds) {
      if (!validSet.has(id)) {
        throw new ToolActionExecutionError(
          `Question "${id}" is not available in this workspace.`,
          "INVALID_INPUT"
        )
      }
    }
  }

  const currentRows = await tx.assessmentQuestion.findMany({
    where: { assessmentId: args.assessmentId, workspaceId: args.workspaceId },
    orderBy: { position: "asc" },
    select: {
      questionId: true,
      section: true,
      marks: true,
      negativeMarks: true,
    },
  })

  type WorkingAllocation = {
    questionId: string
    section: string | null
    marks: number
    negativeMarks: number
  }
  let paper: WorkingAllocation[] = currentRows.map((row) => ({
    questionId: row.questionId,
    section: row.section,
    marks: decimalToNumber(row.marks) ?? 0,
    negativeMarks: decimalToNumber(row.negativeMarks) ?? 0,
  }))

  const createdQuestions: Array<{
    id: string
    kind: string
    stem: string
    clientItemKey?: string
  }> = []
  const idMap: Record<string, string> = {}
  const requireAgentVisibleTargets = principal.invocationSource !== "web"

  for (const op of args.operations) {
    if (op.op === "add_existing") {
      const questionId = op.questionId!
      if (paper.some((item) => item.questionId === questionId)) {
        throw new ToolActionExecutionError(
          `Question "${questionId}" is already on this paper.`,
          "INVALID_INPUT"
        )
      }
      const next: WorkingAllocation = {
        questionId,
        section: op.section && op.section !== "" ? op.section : null,
        marks: op.marks!,
        negativeMarks: op.negativeMarks ?? 0,
      }
      const insertAt =
        op.position !== undefined
          ? Math.min(op.position, paper.length)
          : paper.length
      paper.splice(insertAt, 0, next)
    } else if (op.op === "create_and_add") {
      const created = await createBankQuestion(
        tx,
        args.workspaceId,
        args.actorId,
        op.question!,
        { requireAgentVisibleTargets }
      )
      const clientItemKey = op.question!.clientItemKey?.trim()
      createdQuestions.push({
        ...created,
        ...(clientItemKey ? { clientItemKey } : {}),
      })
      if (clientItemKey) {
        idMap[clientItemKey] = created.id
      }
      const next: WorkingAllocation = {
        questionId: created.id,
        section: op.section && op.section !== "" ? op.section : null,
        marks: op.marks!,
        negativeMarks: op.negativeMarks ?? 0,
      }
      const insertAt =
        op.position !== undefined
          ? Math.min(op.position, paper.length)
          : paper.length
      paper.splice(insertAt, 0, next)
    } else if (op.op === "update_allocation") {
      const target = paper.find((item) => item.questionId === op.questionId)
      if (!target) {
        throw new ToolActionExecutionError(
          `Question "${op.questionId}" is not on this paper.`,
          "INVALID_INPUT"
        )
      }
      if (op.section !== undefined) {
        target.section = op.section && op.section !== "" ? op.section : null
      }
      if (op.marks !== undefined) {
        target.marks = op.marks
      }
      if (op.negativeMarks !== undefined) {
        target.negativeMarks = op.negativeMarks
      }
    } else if (op.op === "remove_from_paper") {
      const index = paper.findIndex((item) => item.questionId === op.questionId)
      if (index === -1) {
        throw new ToolActionExecutionError(
          `Question "${op.questionId}" is not on this paper.`,
          "INVALID_INPUT"
        )
      }
      paper.splice(index, 1)
    } else if (op.op === "reorder") {
      const byId = new Map(paper.map((item) => [item.questionId, item]))
      const questionIds = op.questionIds!
      if (
        questionIds.length !== byId.size ||
        questionIds.some((id) => !byId.has(id))
      ) {
        throw new ToolActionExecutionError(
          "reorder questionIds must match the paper's current question set.",
          "INVALID_INPUT"
        )
      }
      paper = questionIds.map((id) => byId.get(id)!)
    }

    if (paper.length > MAX_PAPER_QUESTIONS) {
      throw new ToolActionExecutionError(
        `An assessment can hold at most ${MAX_PAPER_QUESTIONS} questions.`,
        "INVALID_INPUT"
      )
    }
  }

  const currentBlueprint =
    assessment.blueprint &&
    typeof assessment.blueprint === "object" &&
    !Array.isArray(assessment.blueprint)
      ? (assessment.blueprint as Record<string, unknown>)
      : {}
  const validatedSections =
    args.sections !== undefined
      ? validateBlueprintSections(args.sections)
      : Array.isArray(currentBlueprint.sections)
        ? validateBlueprintSections(currentBlueprint.sections)
        : []
  const allowedSectionKeys = new Set(validatedSections.map((s) => s.key))

  for (const item of paper) {
    if (item.section && !allowedSectionKeys.has(item.section)) {
      throw new ToolActionExecutionError(
        `Section "${item.section}" does not exist on this assessment.`,
        "INVALID_INPUT"
      )
    }
  }

  if (args.sections !== undefined) {
    await tx.assessment.update({
      where: { blockId: args.assessmentId },
      data: {
        blueprint: {
          ...currentBlueprint,
          sections: validatedSections,
        } as Prisma.InputJsonValue,
      },
    })
  }

  await tx.assessmentQuestion.deleteMany({
    where: { assessmentId: args.assessmentId, workspaceId: args.workspaceId },
  })
  if (paper.length > 0) {
    await tx.assessmentQuestion.createMany({
      data: paper.map((item, position) => ({
        id: crypto.randomUUID(),
        workspaceId: args.workspaceId,
        assessmentId: args.assessmentId,
        questionId: item.questionId,
        section: item.section,
        position,
        marks: item.marks,
        negativeMarks: item.negativeMarks,
        isRequired: true,
      })),
    })
  }

  const revision = await bumpAssessmentRevision(
    tx,
    args.assessmentId,
    actualRevision
  )
  const allocatedMarks = paper.reduce(
    (sum, item) => roundToTwoDecimals(sum + item.marks),
    0
  )

  return {
    assessment: {
      id: args.assessmentId,
      revision,
      questionCount: paper.length,
      allocatedMarks,
    },
    createdQuestions,
    idMap,
  }
}

export async function validateAssessmentReadinessService(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    installationId: string
    assessmentId: string
    expectedRevision?: number
  },
  principal: ToolExecutionPrincipal
) {
  await lockAssessmentPaper(tx, args.workspaceId, args.assessmentId, false)
  const { block, assessment, actualRevision } = await requireEditableAssessment(tx, {
    workspaceId: args.workspaceId,
    installationId: args.installationId,
    assessmentId: args.assessmentId,
    expectedRevision: args.expectedRevision,
    principal,
  })

  const issues: AssessmentValidationIssue[] = []
  const isAgent = principal.invocationSource !== "web"

  const title = block.title.trim()
  if (!title || title.length > 200) {
    issues.push({
      severity: "error",
      code: "TITLE_INVALID",
      field: "title",
      message: "Assessment title must be between 1 and 200 characters.",
    })
  }

  if (
    assessment.instructions !== null &&
    assessment.instructions.length > 20000
  ) {
    issues.push({
      severity: "error",
      code: "INSTRUCTIONS_TOO_LONG",
      field: "instructions",
      message: "Instructions exceed the 20,000 character limit.",
    })
  }

  if (
    assessment.durationMinutes !== null &&
    (!Number.isInteger(assessment.durationMinutes) ||
      assessment.durationMinutes < 1 ||
      assessment.durationMinutes > 1440)
  ) {
    issues.push({
      severity: "error",
      code: "DURATION_INVALID",
      field: "durationMinutes",
      message: "Duration must be between 1 and 1,440 minutes when configured.",
    })
  }

  const totalMarks = decimalToNumber(assessment.totalMarks)
  if (
    assessment.totalMarks !== null &&
    (totalMarks === null ||
      !hasAtMostTwoDecimalPlaces(totalMarks) ||
      totalMarks <= 0 ||
      totalMarks > 999_999.99)
  ) {
    issues.push({
      severity: "error",
      code: "TOTAL_MARKS_INVALID",
      field: "totalMarks",
      message: "Configured total marks must be between 0.01 and 999,999.99.",
    })
  }

  const props =
    block.properties &&
    typeof block.properties === "object" &&
    !Array.isArray(block.properties)
      ? (block.properties as Record<string, unknown>)
      : {}
  const passing =
    typeof props.passingBenchmark === "number" ? props.passingBenchmark : 33
  const distinction =
    typeof props.distinctionBenchmark === "number"
      ? props.distinctionBenchmark
      : 70
  if (
    !isValidBenchmarkPercent(passing) ||
    !isValidBenchmarkPercent(distinction) ||
    distinction <= passing
  ) {
    issues.push({
      severity: "error",
      code: "BENCHMARKS_INVALID",
      field: "passingBenchmark",
      message:
        "Passing and distinction benchmarks must be between 1 and 100 with distinction strictly greater than passing.",
    })
  }

  if (assessment.examBlockId) {
    try {
      await assertAssessmentStudyContext(
        tx,
        args.workspaceId,
        assessment.examBlockId,
        isAgent
      )
    } catch {
      issues.push({
        severity: "error",
        code: "STUDY_CONTEXT_UNAVAILABLE",
        field: "examBlockId",
        message: "The linked study context block is unavailable or hidden from agents.",
      })
    }
  }

  const blueprint =
    assessment.blueprint &&
    typeof assessment.blueprint === "object" &&
    !Array.isArray(assessment.blueprint)
      ? (assessment.blueprint as Record<string, unknown>)
      : {}
  let sectionKeys = new Set<string>()
  let sectionCount = 0
  if (blueprint.sections !== undefined) {
    try {
      const validSections = validateBlueprintSections(blueprint.sections)
      sectionKeys = new Set(validSections.map((s) => s.key))
      sectionCount = validSections.length
    } catch (error) {
      issues.push({
        severity: "error",
        code: "SECTIONS_INVALID",
        field: "blueprint.sections",
        message:
          error instanceof ToolActionExecutionError
            ? error.message
            : "Assessment sections configuration is invalid.",
      })
    }
  }

  const rows = await tx.assessmentQuestion.findMany({
    where: {
      assessmentId: args.assessmentId,
      workspaceId: args.workspaceId,
    },
    orderBy: { position: "asc" },
    select: {
      questionId: true,
      position: true,
      section: true,
      marks: true,
      negativeMarks: true,
      question: {
        select: {
          id: true,
          status: true,
          kind: true,
          stem: true,
          difficulty: true,
          metadata: true,
          options: {
            orderBy: { position: "asc" },
            select: { id: true, key: true, content: true, position: true },
          },
          solution: {
            select: {
              numericAnswer: true,
              textAnswer: true,
              explanation: true,
              gradingConfig: true,
              correctOptions: { select: { questionOptionId: true } },
            },
          },
          targets: {
            where: { workspaceId: args.workspaceId },
            select: { blockId: true, weight: true },
          },
        },
      },
    },
  })

  if (rows.length === 0) {
    issues.push({
      severity: "error",
      code: "MISSING_QUESTIONS",
      field: "questions",
      message: "Add at least one question before publishing.",
    })
  } else if (rows.length > MAX_PAPER_QUESTIONS) {
    issues.push({
      severity: "error",
      code: "TOO_MANY_QUESTIONS",
      field: "questions",
      message: `Assessments cannot exceed ${MAX_PAPER_QUESTIONS} questions.`,
    })
  }

  const allTargetBlockIds = [
    ...new Set(
      rows.flatMap((row) => row.question.targets.map((target) => target.blockId))
    ),
  ]
  const validTargetIds = new Set<string>()
  if (allTargetBlockIds.length > 0) {
    const blocks = await tx.block.findMany({
      where: isAgent
        ? {
            id: { in: allTargetBlockIds },
            ...activeExamPrepBlock(args.workspaceId, undefined, true),
          }
        : {
            id: { in: allTargetBlockIds },
            workspaceId: args.workspaceId,
            status: BlockStatus.ACTIVE,
            archivedAt: null,
          },
      select: { id: true },
    })
    for (const blockRow of blocks) validTargetIds.add(blockRow.id)
  }

  const seenQuestionIds = new Set<string>()
  const seenPositions = new Set<number>()
  let allocatedMarks = 0

  for (const row of rows) {
    if (seenQuestionIds.has(row.questionId)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_QUESTION",
        questionId: row.questionId,
        message: "A question appears more than once in the paper.",
      })
    }
    seenQuestionIds.add(row.questionId)

    if (seenPositions.has(row.position)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_POSITION",
        questionId: row.questionId,
        message: "Multiple questions share the same paper position.",
      })
    }
    seenPositions.add(row.position)

    if (row.section && !sectionKeys.has(row.section)) {
      issues.push({
        severity: "error",
        code: "INVALID_SECTION",
        questionId: row.questionId,
        sectionKey: row.section,
        message: `Question references missing section "${row.section}".`,
      })
    }

    const qMarks = decimalToNumber(row.marks)
    if (
      qMarks === null ||
      !hasAtMostTwoDecimalPlaces(qMarks) ||
      qMarks < 0 ||
      qMarks > 999_999.99
    ) {
      issues.push({
        severity: "error",
        code: "INVALID_MARKS",
        questionId: row.questionId,
        message: "Question marks must be non-negative with up to two decimal places.",
      })
    } else {
      allocatedMarks = roundToTwoDecimals(allocatedMarks + qMarks)
      if (qMarks === 0) {
        issues.push({
          severity: "warning",
          code: "ZERO_MARKS_QUESTION",
          questionId: row.questionId,
          message: "Question is worth 0 marks.",
        })
      }
    }

    const qNegative = decimalToNumber(row.negativeMarks)
    if (
      qNegative === null ||
      !hasAtMostTwoDecimalPlaces(qNegative) ||
      qNegative > 0 ||
      qNegative < -999_999.99
    ) {
      issues.push({
        severity: "error",
        code: "INVALID_NEGATIVE_MARKS",
        questionId: row.questionId,
        message: "Negative marks must be zero or negative with up to two decimal places.",
      })
    }

    if (row.question.status === "ARCHIVED") {
      issues.push({
        severity: "error",
        code: "QUESTION_ARCHIVED",
        questionId: row.questionId,
        message: "Paper references an archived question.",
      })
      continue
    }

    const keysById = new Map(row.question.options.map((o) => [o.id, o.key]))
    const answerKeys = (row.question.solution?.correctOptions ?? []).map(
      (co) => keysById.get(co.questionOptionId) ?? ""
    )
    const numericAnswer = decimalToNumber(row.question.solution?.numericAnswer)

    if (!row.question.solution) {
      issues.push({
        severity: "error",
        code: "MISSING_SOLUTION",
        questionId: row.questionId,
        message: "Question does not have a gradable answer key configuration.",
      })
    } else {
      try {
        validateQuestionPayload({
          stem: row.question.stem,
          kind: row.question.kind,
          difficulty: row.question.difficulty,
          options: row.question.options.map((o) => ({
            key: o.key,
            content: o.content,
            position: o.position,
          })),
          answerKeys: answerKeys.filter(Boolean),
          numericAnswer,
          textAnswer: row.question.solution.textAnswer,
          targets: row.question.targets.map((t) => ({
            blockId: t.blockId,
            weight: decimalToNumber(t.weight) ?? 0,
          })),
        })
        readPublishedQuestion({
          id: row.question.id,
          kind: row.question.kind,
          stem: row.question.stem,
          difficulty: row.question.difficulty,
          metadata: readQuestionMetadata(row.question.metadata),
          options: row.question.options,
          solution: {
            numericAnswer,
            textAnswer: row.question.solution.textAnswer,
            explanation: row.question.solution.explanation,
            correctOptions: row.question.solution.correctOptions,
            gradingConfig: row.question.solution.gradingConfig ?? {},
          },
          targets: row.question.targets.map((t) => ({
            blockId: t.blockId,
            weight: decimalToNumber(t.weight) ?? 0,
          })),
        })
      } catch (error) {
        issues.push({
          severity: "error",
          code: "INVALID_QUESTION_DEFINITION",
          questionId: row.questionId,
          message:
            error instanceof ToolActionExecutionError
              ? error.message
              : "Question definition or answer key structure is incomplete.",
        })
      }
    }

    for (const target of row.question.targets) {
      if (!validTargetIds.has(target.blockId)) {
        issues.push({
          severity: "error",
          code: "QUESTION_TARGET_UNAVAILABLE",
          questionId: row.questionId,
          message: "Question links to an unavailable or hidden study block.",
        })
        break
      }
    }
  }

  if (
    totalMarks !== null &&
    rows.length > 0 &&
    Math.abs(totalMarks - allocatedMarks) > 0.001
  ) {
    issues.push({
      severity: "warning",
      code: "TOTAL_MARKS_MISMATCH",
      field: "totalMarks",
      message: `Configured totalMarks (${totalMarks}) differs from sum of question marks (${allocatedMarks}).`,
    })
  }

  const errorCount = issues.filter((issue) => issue.severity === "error").length
  const warningCount = issues.filter(
    (issue) => issue.severity === "warning"
  ).length

  return {
    assessment: {
      id: args.assessmentId,
      title,
      status: assessment.status.toLowerCase(),
      revision: actualRevision,
      valid: errorCount === 0,
      questionCount: rows.length,
      allocatedMarks,
      totalMarks,
      sectionCount,
      errorCount,
      warningCount,
    },
    issues,
  }
}
