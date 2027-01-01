import crypto from "node:crypto"
import { z } from "zod"
import {
  BlockStatus,
  PracticeSessionSource,
  PracticeSessionStatus,
  Prisma,
} from "@/generated/prisma/client"
import type { prisma } from "@/lib/prisma"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { getConfiguredSiteOrigin } from "@/lib/auth/urls"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import { getRequiredPractices } from "@/lib/tools/exam-prep/progress/rules"
import { writePracticeEvidence } from "@/lib/tools/definitions/mock-tests/calculations/evidence"
import {
  markResponse,
  type QuestionKind,
} from "@/lib/tools/definitions/mock-tests/calculations/scoring"
import {
  normalizeQuestionTag,
  readQuestionMetadata,
  type QuestionSourceMeta,
} from "./question-metadata"
import {
  PRACTICE_SESSION_MAX_QUESTIONS,
  buildDefaultPracticeTitle,
  clampPracticeLimit,
  selectPracticeQuestionIds,
  type PracticeCandidateQuestion,
  type PracticeFilterInput,
  type PracticeHistoryStatus,
  type PracticeOrder,
  type PracticePyqFilter,
  type PracticeQuestionHistory,
} from "./practice-selection"

const uuidArraySchema = z.array(z.uuid()).max(PRACTICE_SESSION_MAX_QUESTIONS)

export const practiceFilterSchema = z.object({
  blockIds: z.array(z.uuid()).max(50).optional(),
  pyq: z.enum(["ALL", "PYQ", "NON_PYQ"]).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  difficulties: z.array(z.number().int().min(1).max(5)).max(5).optional(),
  kinds: z
    .array(
      z.enum([
        "SINGLE_CHOICE",
        "MULTIPLE_CHOICE",
        "TRUE_FALSE",
        "NUMERIC",
        "SHORT_ANSWER",
      ])
    )
    .max(5)
    .optional(),
  historyStatus: z
    .enum(["ALL", "unseen", "wrong_before", "mastered"])
    .optional(),
  order: z.enum(["interleaved", "weak_first", "random"]).optional(),
  limit: z.number().int().min(1).max(PRACTICE_SESSION_MAX_QUESTIONS).optional(),
})

export function buildPracticeSessionLaunchUrl(
  workspaceSlug: string,
  sessionId: string
): string {
  const path = workspaceRoutes.mockTests.practiceSession(
    workspaceSlug,
    sessionId
  )
  try {
    return `${getConfiguredSiteOrigin()}${path}`
  } catch {
    return path
  }
}

export function parseStoredQuestionIds(raw: unknown): string[] {
  const parsed = z.array(z.uuid()).safeParse(raw)
  return parsed.success ? parsed.data : []
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const num = Number(String(value))
  return Number.isFinite(num) ? num : null
}

/** Expands selected Exam / Subject / Chapter / Topic blocks to include descendants. */
export async function expandBlockIdsToDescendants(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  rootBlockIds: string[],
  agentOnly = false
): Promise<Set<string>> {
  const result = new Set<string>()
  if (rootBlockIds.length === 0) return result

  const activeFilter: Prisma.BlockWhereInput = {
    workspaceId,
    status: BlockStatus.ACTIVE,
    archivedAt: null,
    ...(agentOnly ? { allowAgentAccess: true } : {}),
  }

  const validRoots = await tx.block.findMany({
    where: { id: { in: rootBlockIds }, ...activeFilter },
    select: { id: true },
  })
  for (const row of validRoots) result.add(row.id)

  let frontier = [...result]
  for (let depth = 0; depth < 3 && frontier.length > 0; depth += 1) {
    const edges = await tx.blockRelation.findMany({
      where: {
        workspaceId,
        fromBlockId: { in: frontier },
        relationType: {
          key: {
            in: [
              "exam-prep.exam-has-subject",
              "exam-prep.subject-has-chapter",
              "exam-prep.chapter-has-topic",
            ],
          },
        },
        toBlock: activeFilter,
      },
      select: { toBlockId: true },
    })
    const next: string[] = []
    for (const edge of edges) {
      if (!result.has(edge.toBlockId)) {
        result.add(edge.toBlockId)
        next.push(edge.toBlockId)
      }
    }
    frontier = next
  }

  return result
}

async function loadUserQuestionHistory(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  userId: string,
  questionIds?: string[]
): Promise<Map<string, PracticeQuestionHistory>> {
  const rows = await tx.questionPracticeLog.findMany({
    where: {
      workspaceId,
      userId,
      ...(questionIds ? { questionId: { in: questionIds } } : {}),
    },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: {
      questionId: true,
      isCorrect: true,
      occurredAt: true,
    },
  })

  const map = new Map<string, PracticeQuestionHistory>()
  for (const row of rows) {
    const existing = map.get(row.questionId)
    if (!existing) {
      map.set(row.questionId, {
        attempts: 1,
        misses: row.isCorrect ? 0 : 1,
        lastIsCorrect: row.isCorrect,
        lastMissedAtMs: row.isCorrect ? null : row.occurredAt.getTime(),
      })
    } else {
      existing.attempts += 1
      if (!row.isCorrect) {
        existing.misses += 1
        if (existing.lastMissedAtMs === null) {
          existing.lastMissedAtMs = row.occurredAt.getTime()
        }
      }
    }
  }
  return map
}

async function loadCandidateQuestions(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  allowedBlockIds?: Set<string>,
  agentOnly = false
): Promise<PracticeCandidateQuestion[]> {
  if (allowedBlockIds && allowedBlockIds.size === 0) return []
  const rows = await tx.question.findMany({
    where: {
      workspaceId,
      status: { in: ["DRAFT", "PUBLISHED"] },
      ...(allowedBlockIds
        ? {
            targets: {
              some: {
                workspaceId,
                blockId: { in: [...allowedBlockIds] },
                ...(agentOnly ? { block: { allowAgentAccess: true } } : {}),
              },
            },
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: {
      id: true,
      kind: true,
      difficulty: true,
      metadata: true,
      createdAt: true,
      targets: {
        where: {
          workspaceId,
          block: {
            workspaceId,
            status: BlockStatus.ACTIVE,
            archivedAt: null,
            ...(agentOnly ? { allowAgentAccess: true } : {}),
          },
        },
        select: { blockId: true, isPrimary: true },
      },
    },
  })

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as QuestionKind,
    difficulty: row.difficulty,
    metadata: row.metadata,
    targets: row.targets,
    createdAtMs: row.createdAt.getTime(),
  }))
}

export async function countMatchingPracticeQuestions(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    userId: string
    filters: PracticeFilterInput
    agentOnly?: boolean
  }
): Promise<number> {
  const allowedBlockIds =
    args.filters.blockIds && args.filters.blockIds.length > 0
      ? await expandBlockIdsToDescendants(
          tx,
          args.workspaceId,
          args.filters.blockIds,
          Boolean(args.agentOnly)
        )
      : undefined
  const candidates = await loadCandidateQuestions(
    tx,
    args.workspaceId,
    allowedBlockIds,
    Boolean(args.agentOnly)
  )
  const historyMap =
    args.filters.historyStatus && args.filters.historyStatus !== "ALL"
      ? await loadUserQuestionHistory(tx, args.workspaceId, args.userId)
      : undefined

  return selectPracticeQuestionIds(
    candidates,
    { ...args.filters, limit: Math.max(candidates.length, 1) },
    {
      allowedBlockIds,
      historyByQuestion: historyMap,
    }
  ).length
}

/** Counts every match cleanly without the 50-question session cap. */
export async function countAllMatchingPracticeQuestions(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    userId: string
    filters: PracticeFilterInput
    agentOnly?: boolean
  }
): Promise<number> {
  const allowedBlockIds =
    args.filters.blockIds && args.filters.blockIds.length > 0
      ? await expandBlockIdsToDescendants(
          tx,
          args.workspaceId,
          args.filters.blockIds,
          Boolean(args.agentOnly)
        )
      : undefined
  const candidates = await loadCandidateQuestions(
    tx,
    args.workspaceId,
    allowedBlockIds,
    Boolean(args.agentOnly)
  )
  const historyMap =
    args.filters.historyStatus && args.filters.historyStatus !== "ALL"
      ? await loadUserQuestionHistory(tx, args.workspaceId, args.userId)
      : undefined

  const pyq = args.filters.pyq ?? "ALL"
  const tagSet = new Set(
    (args.filters.tags ?? []).map(normalizeQuestionTag).filter(Boolean)
  )
  const diffSet =
    args.filters.difficulties && args.filters.difficulties.length > 0
      ? new Set(args.filters.difficulties)
      : null
  const kindSet =
    args.filters.kinds && args.filters.kinds.length > 0
      ? new Set(args.filters.kinds)
      : null
  const hist = args.filters.historyStatus ?? "ALL"

  let count = 0
  for (const q of candidates) {
    if (
      allowedBlockIds &&
      !q.targets.some((t) => allowedBlockIds.has(t.blockId))
    ) {
      continue
    }
    const meta = readQuestionMetadata(q.metadata)
    const isPyq = meta.source?.isPyq === true
    if (pyq === "PYQ" && !isPyq) continue
    if (pyq === "NON_PYQ" && isPyq) continue
    if (tagSet.size > 0 && !(meta.tags ?? []).some((t) => tagSet.has(t))) {
      continue
    }
    if (diffSet && (q.difficulty === null || !diffSet.has(q.difficulty))) {
      continue
    }
    if (kindSet && !kindSet.has(q.kind)) continue
    if (hist !== "ALL") {
      const h = historyMap?.get(q.id)
      const status: PracticeHistoryStatus =
        !h || h.attempts === 0
          ? "unseen"
          : h.lastIsCorrect === true
            ? "mastered"
            : "wrong_before"
      if (status !== hist) continue
    }
    count += 1
  }
  return count
}

export type CreatePracticeSessionInput = {
  workspaceId: string
  workspaceSlug: string
  userId: string
  title?: string | null
  note?: string | null
  source: "USER" | "AGENT"
  questionIds?: string[]
  filters?: PracticeFilterInput
  seed?: number
}

export async function createPracticeSession(
  tx: Prisma.TransactionClient,
  args: CreatePracticeSessionInput
) {
  const agentOnly = args.source === "AGENT"
  const rawTitle = args.title?.trim() ?? ""
  if (rawTitle.length > 160) {
    throw new ToolActionExecutionError(
      "Practice session title must be 160 characters or fewer.",
      "INVALID_INPUT"
    )
  }
  const note = args.note?.trim() ? args.note.trim().slice(0, 1000) : null

  let selectedIds: string[] = []
  let storedFilters: Record<string, unknown> = {}

  if (args.questionIds && args.questionIds.length > 0) {
    const parsedIds = uuidArraySchema.safeParse(args.questionIds)
    if (!parsedIds.success) {
      throw new ToolActionExecutionError(
        `Specify between 1 and ${PRACTICE_SESSION_MAX_QUESTIONS} valid question UUIDs.`,
        "INVALID_INPUT"
      )
    }
    const deduped = [...new Set(parsedIds.data)]
    const validRows = await tx.question.findMany({
      where: {
        id: { in: deduped },
        workspaceId: args.workspaceId,
        status: { in: ["DRAFT", "PUBLISHED"] },
      },
      select: { id: true },
    })
    const validSet = new Set(validRows.map((row) => row.id))
    const missing = deduped.find((id) => !validSet.has(id))
    if (missing) {
      throw new ToolActionExecutionError(
        `Question "${missing}" is not available in this workspace.`,
        "INVALID_INPUT"
      )
    }
    selectedIds = deduped
  } else {
    const parsedFilters = practiceFilterSchema.parse(args.filters ?? {})
    const normalizedFilters: PracticeFilterInput = {
      ...parsedFilters,
      tags: (parsedFilters.tags ?? [])
        .map(normalizeQuestionTag)
        .filter(Boolean),
      pyq: (parsedFilters.pyq ?? "ALL") as PracticePyqFilter,
      order: (parsedFilters.order ?? "interleaved") as PracticeOrder,
      limit: clampPracticeLimit(parsedFilters.limit),
    }

    const allowedBlockIds =
      normalizedFilters.blockIds && normalizedFilters.blockIds.length > 0
        ? await expandBlockIdsToDescendants(
            tx,
            args.workspaceId,
            normalizedFilters.blockIds,
            agentOnly
          )
        : undefined
    const [candidates, historyByQuestion, progressRows] = await Promise.all([
      loadCandidateQuestions(tx, args.workspaceId, allowedBlockIds, agentOnly),
      loadUserQuestionHistory(tx, args.workspaceId, args.userId),
      normalizedFilters.order === "weak_first"
        ? tx.topicProgress.findMany({
            where: { workspaceId: args.workspaceId, userId: args.userId },
            select: { blockId: true, proficiency: true },
          })
        : Promise.resolve([]),
    ])

    const proficiencyByBlock = new Map<string, number>()
    for (const row of progressRows) {
      const value = toNumber(row.proficiency)
      if (value !== null) proficiencyByBlock.set(row.blockId, value)
    }

    selectedIds = selectPracticeQuestionIds(candidates, normalizedFilters, {
      allowedBlockIds,
      historyByQuestion,
      proficiencyByBlock,
      seed: args.seed,
    })
    storedFilters = normalizedFilters as Record<string, unknown>
  }

  if (selectedIds.length === 0) {
    throw new ToolActionExecutionError(
      "No matching questions found for this practice session.",
      "INVALID_INPUT"
    )
  }

  const title =
    rawTitle ||
    buildDefaultPracticeTitle(args.filters ?? {}, selectedIds.length)

  const session = await tx.practiceSession.create({
    data: {
      id: crypto.randomUUID(),
      workspaceId: args.workspaceId,
      userId: args.userId,
      title,
      note,
      source:
        args.source === "AGENT"
          ? PracticeSessionSource.AGENT
          : PracticeSessionSource.USER,
      status: PracticeSessionStatus.ACTIVE,
      questionIds: selectedIds as Prisma.InputJsonValue,
      filters: storedFilters as Prisma.InputJsonValue,
    },
    select: { id: true, title: true },
  })

  return {
    sessionId: session.id,
    title: session.title,
    questionCount: selectedIds.length,
    launchUrl: buildPracticeSessionLaunchUrl(args.workspaceSlug, session.id),
  }
}

export type PracticeEvidencePayload = {
  workspaceId: string
  userId: string
  questionId: string
  logId: string
  isCorrect: boolean
  occurredAt: Date
  targets: Array<{ blockId: string; weight: number }>
}

export async function syncPracticeCheckEvidence(
  db: typeof prisma,
  payload: PracticeEvidencePayload
): Promise<void> {
  if (payload.targets.length === 0) return
  const lockScope = `assessment-evidence:${payload.workspaceId}:${payload.userId}`
  await db.$transaction(
    async (tx) => {
      if (typeof tx.$executeRaw === "function") {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockScope}, 0))`
      }
      await writePracticeEvidence(tx, payload)
    },
    { timeout: 15_000 }
  )
}

export type SyncedPracticeTopic = {
  blockId: string
  title: string
  previousCount: number
  practiceCount: number
  questionCount: number
  important?: boolean
  requiredCount?: number
  breadcrumb?: string
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function toNonNegativeInt(value: unknown): number {
  const num = Number(value ?? 0)
  return Number.isFinite(num) ? Math.max(0, Math.floor(num)) : 0
}

export async function adjustPracticeTopicCount(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    blockId: string
    delta: -1 | 1
  }
): Promise<{ blockId: string; practiceCount: number }> {
  const block = await tx.block.findFirst({
    where: {
      id: args.blockId,
      workspaceId: args.workspaceId,
      status: BlockStatus.ACTIVE,
      archivedAt: null,
      blockType: { key: "exam-prep.topic" },
    },
    select: {
      id: true,
      properties: true,
    },
  })
  if (!block) {
    throw new ToolActionExecutionError(
      "The syllabus topic is not available in this workspace.",
      "NOT_AVAILABLE"
    )
  }
  const props = isJsonRecord(block.properties) ? { ...block.properties } : {}
  if (props.learningStatus !== true) {
    throw new ToolActionExecutionError(
      "Mark this topic as learned before adjusting practice reps.",
      "INVALID_INPUT"
    )
  }
  const prev = toNonNegativeInt(props.practiceCount)
  const next = Math.max(0, Math.min(5, prev + args.delta))
  const nextProps: Record<string, unknown> = {
    ...props,
    practiceCount: next,
  }
  if (args.delta === 1 && next > prev) {
    nextProps.lastPracticed = new Date().toISOString()
  }
  await tx.block.update({
    where: { id: block.id },
    data: {
      properties: nextProps as Prisma.InputJsonValue,
    },
  })
  return { blockId: block.id, practiceCount: next }
}

async function syncCompletedSessionTopics(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    sessionQuestionIds: string[]
    occurredAt: Date
  }
): Promise<SyncedPracticeTopic[]> {
  if (
    args.sessionQuestionIds.length === 0 ||
    typeof tx.questionTarget?.findMany !== "function" ||
    typeof tx.block?.update !== "function"
  ) {
    return []
  }

  const targets = await tx.questionTarget.findMany({
    where: {
      workspaceId: args.workspaceId,
      questionId: { in: args.sessionQuestionIds },
      block: {
        workspaceId: args.workspaceId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: { key: "exam-prep.topic" },
      },
    },
    select: {
      questionId: true,
      blockId: true,
      block: {
        select: {
          id: true,
          title: true,
          properties: true,
        },
      },
    },
  })

  if (targets.length === 0) return []

  const byTopic = new Map<
    string,
    {
      title: string
      properties: unknown
      questionIds: Set<string>
    }
  >()
  for (const target of targets) {
    if (!target.block) continue
    let entry = byTopic.get(target.blockId)
    if (!entry) {
      entry = {
        title: target.block.title,
        properties: target.block.properties,
        questionIds: new Set(),
      }
      byTopic.set(target.blockId, entry)
    }
    entry.questionIds.add(target.questionId)
  }

  const distinctTopicCount = byTopic.size
  const occurredIso = args.occurredAt.toISOString()
  const synced: SyncedPracticeTopic[] = []
  const updates: Array<Promise<unknown>> = []

  for (const [blockId, entry] of byTopic.entries()) {
    const questionCount = entry.questionIds.size
    if (questionCount < 2 && distinctTopicCount !== 1) continue
    const props = isJsonRecord(entry.properties) ? { ...entry.properties } : {}
    if (props.learningStatus !== true) continue
    const previousCount = toNonNegativeInt(props.practiceCount)
    if (previousCount >= 5) continue
    const practiceCount = Math.min(5, previousCount + 1)
    const important = props.important === true
    const requiredCount = getRequiredPractices({ important })

    updates.push(
      tx.block.update({
        where: { id: blockId },
        data: {
          properties: {
            ...props,
            practiceCount,
            lastPracticed: occurredIso,
          } as Prisma.InputJsonValue,
        },
      })
    )
    synced.push({
      blockId,
      title: entry.title,
      previousCount,
      practiceCount,
      questionCount,
      important,
      requiredCount,
    })
  }

  if (updates.length > 0) {
    await Promise.all(updates)
  }

  if (
    synced.length > 0 &&
    typeof tx.blockRelation?.findMany === "function"
  ) {
    const topicIds = synced.map((item) => item.blockId)
    const chapterEdges = await tx.blockRelation.findMany({
      where: {
        workspaceId: args.workspaceId,
        toBlockId: { in: topicIds },
        relationType: { key: "exam-prep.chapter-has-topic" },
      },
      select: {
        toBlockId: true,
        fromBlock: { select: { id: true, title: true } },
      },
    })
    const chapterByTopic = new Map<string, { id: string; title: string }>()
    for (const edge of chapterEdges) {
      if (!chapterByTopic.has(edge.toBlockId) && edge.fromBlock) {
        chapterByTopic.set(edge.toBlockId, edge.fromBlock)
      }
    }
    const chapterIds = [...new Set([...chapterByTopic.values()].map((c) => c.id))]
    const subjectByChapter = new Map<string, string>()
    if (chapterIds.length > 0) {
      const subjectEdges = await tx.blockRelation.findMany({
        where: {
          workspaceId: args.workspaceId,
          toBlockId: { in: chapterIds },
          relationType: { key: "exam-prep.subject-has-chapter" },
        },
        select: {
          toBlockId: true,
          fromBlock: { select: { title: true } },
        },
      })
      for (const edge of subjectEdges) {
        if (!subjectByChapter.has(edge.toBlockId) && edge.fromBlock?.title) {
          subjectByChapter.set(edge.toBlockId, edge.fromBlock.title)
        }
      }
    }
    for (const item of synced) {
      const chapter = chapterByTopic.get(item.blockId)
      if (!chapter) continue
      const subjectTitle = subjectByChapter.get(chapter.id)
      item.breadcrumb = subjectTitle
        ? `${subjectTitle} · ${chapter.title}`
        : chapter.title
    }
  }

  return synced
}

export type SubmitPracticeCheckInput = {
  workspaceId: string
  userId: string
  questionId: string
  sessionId?: string | null
  selectedKeys?: string[]
  answerText?: string | null
  timeSpentSeconds?: number | null
  deferEvidence?: boolean
}

export async function submitPracticeCheck(
  tx: Prisma.TransactionClient,
  args: SubmitPracticeCheckInput
) {
  if (args.sessionId && typeof tx.$executeRaw === "function") {
    await tx.$executeRaw`SELECT id FROM practice_sessions WHERE id = ${args.sessionId}::uuid FOR UPDATE`
  }

  const [question, session, sessionLogs] = await Promise.all([
    tx.question.findFirst({
      where: {
        id: args.questionId,
        workspaceId: args.workspaceId,
        status: { in: ["DRAFT", "PUBLISHED"] },
      },
      select: {
        id: true,
        kind: true,
        options: {
          orderBy: { position: "asc" },
          select: { id: true, key: true },
        },
        solution: {
          select: {
            numericAnswer: true,
            textAnswer: true,
            explanation: true,
            correctOptions: { select: { questionOptionId: true } },
          },
        },
        targets: {
          where: {
            workspaceId: args.workspaceId,
            block: {
              workspaceId: args.workspaceId,
              status: BlockStatus.ACTIVE,
              archivedAt: null,
            },
          },
          select: { blockId: true, weight: true },
        },
      },
    }),
    args.sessionId
      ? tx.practiceSession.findFirst({
          where: {
            id: args.sessionId,
            workspaceId: args.workspaceId,
            userId: args.userId,
          },
          select: { id: true, title: true, questionIds: true, status: true },
        })
      : Promise.resolve(null),
    args.sessionId
      ? tx.questionPracticeLog.findMany({
          where: {
            workspaceId: args.workspaceId,
            userId: args.userId,
            sessionId: args.sessionId,
          },
          select: { questionId: true },
        })
      : Promise.resolve([]),
  ])
  if (!question) {
    throw new ToolActionExecutionError(
      "The question is not available in this workspace.",
      "NOT_AVAILABLE"
    )
  }

  let sessionQuestionIds: string[] = []
  let activeSessionId: string | null = null
  if (args.sessionId) {
    if (!session) {
      throw new ToolActionExecutionError(
        "The practice session is not available.",
        "NOT_AVAILABLE"
      )
    }
    sessionQuestionIds = parseStoredQuestionIds(session.questionIds)
    if (!sessionQuestionIds.includes(question.id)) {
      throw new ToolActionExecutionError(
        "This question does not belong to the practice session.",
        "INVALID_INPUT"
      )
    }
    activeSessionId = session.id
  }

  const keyById = new Map(question.options.map((opt) => [opt.id, opt.key]))
  const correctKeys = (question.solution?.correctOptions ?? [])
    .map((entry) => keyById.get(entry.questionOptionId))
    .filter((key): key is string => Boolean(key))
  const numericAnswer = toNumber(question.solution?.numericAnswer ?? null)
  const textAnswer = question.solution?.textAnswer ?? null
  const selectedKeys = [...new Set(args.selectedKeys ?? [])]
  const answerText = args.answerText ?? null

  const scored = markResponse({
    kind: question.kind as QuestionKind,
    selectedKeys,
    answerText,
    correctKeys,
    numericAnswer,
    textAnswer,
    marks: 1,
    negativeMarks: 0,
  })
  if (scored.unanswered) {
    throw new ToolActionExecutionError(
      "Select or enter an answer before checking.",
      "INVALID_INPUT"
    )
  }

  const isCorrect = scored.isCorrect === true
  const timeSpentSeconds =
    typeof args.timeSpentSeconds === "number" &&
    Number.isFinite(args.timeSpentSeconds) &&
    args.timeSpentSeconds >= 0
      ? Math.min(86400, Math.round(args.timeSpentSeconds))
      : null
  const occurredAt = new Date()

  let completedCount = 1
  let totalCount = 1
  let sessionCompleted = false

  if (activeSessionId && sessionQuestionIds.length > 0) {
    const checkedIds = new Set(sessionLogs.map((entry) => entry.questionId))
    checkedIds.add(question.id)
    totalCount = sessionQuestionIds.length
    completedCount = sessionQuestionIds.filter((id) =>
      checkedIds.has(id)
    ).length
    if (completedCount >= totalCount) {
      sessionCompleted = true
    }
  }

  const transitionedToCompleted = Boolean(
    sessionCompleted &&
      activeSessionId &&
      session &&
      session.status !== PracticeSessionStatus.COMPLETED
  )

  const [log] = await Promise.all([
    tx.questionPracticeLog.create({
      data: {
        id: crypto.randomUUID(),
        workspaceId: args.workspaceId,
        userId: args.userId,
        questionId: question.id,
        sessionId: activeSessionId,
        isCorrect,
        timeSpentSeconds,
        answerPayload: {
          selectedKeys,
          ...(answerText !== null ? { answerText } : {}),
        } as Prisma.InputJsonValue,
        occurredAt,
      },
      select: { id: true },
    }),
    transitionedToCompleted && activeSessionId
      ? tx.practiceSession.update({
          where: { id: activeSessionId },
          data: {
            status: PracticeSessionStatus.COMPLETED,
            completedAt: occurredAt,
          },
        })
      : Promise.resolve(null),
  ])

  const syncedPracticeTopics =
    transitionedToCompleted &&
    session &&
    !session.title.startsWith("Retry Missed")
      ? await syncCompletedSessionTopics(tx, {
          workspaceId: args.workspaceId,
          sessionQuestionIds,
          occurredAt,
        })
      : []

  const evidenceTargets = question.targets.map((target) => ({
    blockId: target.blockId,
    weight: toNumber(target.weight) ?? 100,
  }))
  const evidencePayload: PracticeEvidencePayload | null =
    evidenceTargets.length > 0
      ? {
          workspaceId: args.workspaceId,
          userId: args.userId,
          questionId: question.id,
          logId: log.id,
          isCorrect,
          occurredAt,
          targets: evidenceTargets,
        }
      : null

  let pendingEvidence: PracticeEvidencePayload | null = null
  if (args.deferEvidence) {
    pendingEvidence = evidencePayload
  } else if (evidencePayload) {
    // Serialize TopicProgress rebuilds per candidate inside the transaction.
    const lockScope = `assessment-evidence:${args.workspaceId}:${args.userId}`
    if (typeof tx.$executeRaw === "function") {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockScope}, 0))`
    }

    await writePracticeEvidence(tx, evidencePayload)
  }

  return {
    logId: log.id,
    isCorrect,
    correctKeys,
    numericAnswer,
    textAnswer,
    explanation: question.solution?.explanation ?? null,
    completedCount,
    totalCount,
    sessionCompleted,
    syncedPracticeTopics,
    pendingEvidence,
  }
}

export type PracticeSessionSummary = {
  id: string
  title: string
  note: string | null
  source: "user" | "agent"
  status: "active" | "completed"
  completedCount: number
  correctCount: number
  totalCount: number
  launchUrl: string
  createdAt: string
  completedAt: string | null
}

export async function listPracticeSessions(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    workspaceSlug: string
    userId: string
    status?: "ACTIVE" | "COMPLETED"
    limit?: number
  }
): Promise<PracticeSessionSummary[]> {
  const limit = Math.max(1, Math.min(100, args.limit ?? 20))
  const sessions = await tx.practiceSession.findMany({
    where: {
      workspaceId: args.workspaceId,
      userId: args.userId,
      ...(args.status ? { status: args.status } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    select: {
      id: true,
      title: true,
      note: true,
      source: true,
      status: true,
      questionIds: true,
      createdAt: true,
      completedAt: true,
      logs: {
        orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
        select: { questionId: true, isCorrect: true },
      },
    },
  })

  return sessions.map((session) => {
    const orderedIds = parseStoredQuestionIds(session.questionIds)
    const allowed = new Set(orderedIds)
    const latestByQuestion = new Map<string, boolean>()
    for (const log of session.logs) {
      if (allowed.has(log.questionId)) {
        latestByQuestion.set(log.questionId, log.isCorrect)
      }
    }
    let correctCount = 0
    for (const isCorrect of latestByQuestion.values()) {
      if (isCorrect) correctCount += 1
    }
    return {
      id: session.id,
      title: session.title,
      note: session.note,
      source: session.source === PracticeSessionSource.AGENT ? "agent" : "user",
      status:
        session.status === PracticeSessionStatus.COMPLETED
          ? "completed"
          : "active",
      completedCount: latestByQuestion.size,
      correctCount,
      totalCount: orderedIds.length,
      launchUrl: buildPracticeSessionLaunchUrl(args.workspaceSlug, session.id),
      createdAt: session.createdAt.toISOString(),
      completedAt: session.completedAt?.toISOString() ?? null,
    }
  })
}

export type PracticeSessionQuestionItem = {
  id: string
  kind: QuestionKind
  stem: string
  difficulty: number | null
  source: QuestionSourceMeta | null
  tags: string[]
  options: Array<{ key: string; content: string }>
  targets: Array<{ blockId: string; title: string; blockTypeKey: string }>
  history?: {
    attempts: number
    correct: number
  }
  solution?: {
    correctKeys: string[]
    numericAnswer: number | null
    textAnswer: string | null
    explanation: string | null
  } | null
  check: {
    logId: string
    isCorrect: boolean
    selectedKeys: string[]
    answerText: string | null
    timeSpentSeconds: number | null
    correctKeys?: string[]
    numericAnswer?: number | null
    textAnswer?: string | null
    explanation?: string | null
    occurredAt: string
  } | null
}

export type PracticeSessionDetail = {
  id: string
  title: string
  note: string | null
  source: "user" | "agent"
  status: "active" | "completed"
  totalCount: number
  completedCount: number
  correctCount: number
  launchUrl: string
  createdAt: string
  completedAt: string | null
  questions: PracticeSessionQuestionItem[]
}

export async function getPracticeSessionDetail(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    workspaceSlug: string
    userId: string
    sessionId: string
    includeSolutionsForChecked?: boolean
    includeAllSolutions?: boolean
    agentOnly?: boolean
  }
): Promise<PracticeSessionDetail | null> {
  const session = await tx.practiceSession.findFirst({
    where: {
      id: args.sessionId,
      workspaceId: args.workspaceId,
      userId: args.userId,
    },
    select: {
      id: true,
      title: true,
      note: true,
      source: true,
      status: true,
      questionIds: true,
      createdAt: true,
      completedAt: true,
      logs: {
        orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          questionId: true,
          isCorrect: true,
          timeSpentSeconds: true,
          answerPayload: true,
          occurredAt: true,
        },
      },
    },
  })
  if (!session) return null

  const orderedIds = parseStoredQuestionIds(session.questionIds)
  const latestLogByQuestion = new Map<string, (typeof session.logs)[number]>()
  for (const log of session.logs) {
    latestLogByQuestion.set(log.questionId, log)
  }

  const [questionRows, historyRows] = orderedIds.length
    ? await Promise.all([
        tx.question.findMany({
          where: { id: { in: orderedIds }, workspaceId: args.workspaceId },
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
            targets: {
              where: {
                workspaceId: args.workspaceId,
                block: {
                  workspaceId: args.workspaceId,
                  status: BlockStatus.ACTIVE,
                  archivedAt: null,
                  ...(args.agentOnly ? { allowAgentAccess: true } : {}),
                },
              },
              select: {
                blockId: true,
                block: {
                  select: {
                    title: true,
                    blockType: { select: { key: true } },
                  },
                },
              },
            },
            ...(args.includeSolutionsForChecked || args.includeAllSolutions
              ? {
                  solution: {
                    select: {
                      numericAnswer: true,
                      textAnswer: true,
                      explanation: true,
                      correctOptions: { select: { questionOptionId: true } },
                    },
                  },
                }
              : {}),
          },
        }),
        tx.questionPracticeLog.findMany({
          where: {
            workspaceId: args.workspaceId,
            userId: args.userId,
            questionId: { in: orderedIds },
          },
          select: {
            questionId: true,
            isCorrect: true,
          },
        }),
      ])
    : [[], []]

  const historyByQuestion = new Map<
    string,
    { attempts: number; correct: number }
  >()
  for (const entry of historyRows) {
    const prev = historyByQuestion.get(entry.questionId) ?? {
      attempts: 0,
      correct: 0,
    }
    prev.attempts += 1
    if (entry.isCorrect) prev.correct += 1
    historyByQuestion.set(entry.questionId, prev)
  }

  const rowById = new Map(questionRows.map((row) => [row.id, row]))
  let correctCount = 0
  let completedCount = 0

  const questions: PracticeSessionQuestionItem[] = []
  for (const id of orderedIds) {
    const row = rowById.get(id)
    if (!row) continue
    const meta = readQuestionMetadata(row.metadata)
    const log = latestLogByQuestion.get(row.id)
    const keyById = new Map(row.options.map((opt) => [opt.id, opt.key]))
    const rawPayload =
      log?.answerPayload &&
      typeof log.answerPayload === "object" &&
      !Array.isArray(log.answerPayload)
        ? (log.answerPayload as Record<string, unknown>)
        : {}

    if (log) {
      completedCount += 1
      if (log.isCorrect) correctCount += 1
    }

    const rawSolution =
      args.includeAllSolutions || (log && args.includeSolutionsForChecked)
        ? (row as {
            solution?: {
              numericAnswer: unknown
              textAnswer: string | null
              explanation: string | null
              correctOptions: Array<{ questionOptionId: string }>
            } | null
          }).solution
        : undefined

    const mappedSolution = rawSolution
      ? {
          correctKeys: rawSolution.correctOptions
            .map((co) => keyById.get(co.questionOptionId))
            .filter((k): k is string => Boolean(k)),
          numericAnswer: toNumber(rawSolution.numericAnswer),
          textAnswer: rawSolution.textAnswer ?? null,
          explanation: rawSolution.explanation ?? null,
        }
      : null

    questions.push({
      id: row.id,
      kind: row.kind as QuestionKind,
      stem: row.stem,
      difficulty: row.difficulty,
      source: meta.source ?? null,
      tags: meta.tags ?? [],
      options: row.options.map((opt) => ({
        key: opt.key,
        content: opt.content,
      })),
      targets: row.targets.map((target) => ({
        blockId: target.blockId,
        title: target.block.title,
        blockTypeKey: target.block.blockType.key,
      })),
      history: historyByQuestion.get(row.id) ?? { attempts: 0, correct: 0 },
      ...(args.includeAllSolutions ? { solution: mappedSolution } : {}),
      check: log
        ? {
            logId: log.id,
            isCorrect: log.isCorrect,
            selectedKeys: Array.isArray(rawPayload.selectedKeys)
              ? rawPayload.selectedKeys.filter(
                  (k): k is string => typeof k === "string"
                )
              : [],
            answerText:
              typeof rawPayload.answerText === "string"
                ? rawPayload.answerText
                : null,
            timeSpentSeconds: log.timeSpentSeconds,
            occurredAt: log.occurredAt.toISOString(),
            ...(log && args.includeSolutionsForChecked && mappedSolution
              ? mappedSolution
              : {}),
          }
        : null,
    })
  }

  return {
    id: session.id,
    title: session.title,
    note: session.note,
    source: session.source === PracticeSessionSource.AGENT ? "agent" : "user",
    status:
      session.status === PracticeSessionStatus.COMPLETED
        ? "completed"
        : "active",
    totalCount: questions.length,
    completedCount,
    correctCount,
    launchUrl: buildPracticeSessionLaunchUrl(args.workspaceSlug, session.id),
    createdAt: session.createdAt.toISOString(),
    completedAt: session.completedAt?.toISOString() ?? null,
    questions,
  }
}

export async function getPracticeInsights(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    userId: string
    days?: number
    blockIds?: string[]
    limit?: number
    agentOnly?: boolean
  }
) {
  const days = Math.max(1, Math.min(365, args.days ?? 30))
  const limit = Math.max(1, Math.min(50, args.limit ?? 15))
  const since = new Date(Date.now() - days * 86_400_000)

  const allowedBlockIds =
    args.blockIds && args.blockIds.length > 0
      ? await expandBlockIdsToDescendants(
          tx,
          args.workspaceId,
          args.blockIds,
          Boolean(args.agentOnly)
        )
      : undefined

  const [logs, activeSessionCount, topicProgressRows] = await Promise.all([
    tx.questionPracticeLog.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        occurredAt: { gte: since },
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      select: {
        questionId: true,
        isCorrect: true,
        timeSpentSeconds: true,
        occurredAt: true,
        question: {
          select: {
            id: true,
            stem: true,
            kind: true,
            difficulty: true,
            metadata: true,
            targets: {
              where: {
                workspaceId: args.workspaceId,
                block: {
                  workspaceId: args.workspaceId,
                  status: BlockStatus.ACTIVE,
                  archivedAt: null,
                  ...(args.agentOnly ? { allowAgentAccess: true } : {}),
                },
              },
              select: {
                blockId: true,
                block: { select: { title: true, blockType: { select: { key: true } } } },
              },
            },
          },
        },
      },
    }),
    tx.practiceSession.count({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        status: PracticeSessionStatus.ACTIVE,
      },
    }),
    tx.topicProgress.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        ...(allowedBlockIds ? { blockId: { in: [...allowedBlockIds] } } : {}),
        ...(args.agentOnly
          ? {
              block: {
                workspaceId: args.workspaceId,
                allowAgentAccess: true,
                status: BlockStatus.ACTIVE,
                archivedAt: null,
              },
            }
          : {}),
      },
      orderBy: [{ proficiency: "asc" }, { confidence: "asc" }],
      take: limit,
      select: {
        blockId: true,
        proficiency: true,
        confidence: true,
        evidenceCount: true,
        lastPracticedAt: true,
        block: {
          select: {
            title: true,
            blockType: { select: { key: true } },
          },
        },
      },
    }),
  ])

  const scopedLogs = allowedBlockIds
    ? logs.filter((log) =>
        log.question.targets.some((target) =>
          allowedBlockIds.has(target.blockId)
        )
      )
    : logs

  let correctTotal = 0
  let timeSum = 0
  let timeCount = 0
  const uniqueQuestionIds = new Set<string>()
  const perQuestion = new Map<
    string,
    {
      question: (typeof logs)[number]["question"]
      attempts: number
      misses: number
      lastMissedAt: Date | null
    }
  >()
  const practiceByBlock = new Map<string, { checks: number; correct: number }>()

  for (const log of scopedLogs) {
    uniqueQuestionIds.add(log.questionId)
    if (log.isCorrect) correctTotal += 1
    if (typeof log.timeSpentSeconds === "number" && log.timeSpentSeconds >= 0) {
      timeSum += log.timeSpentSeconds
      timeCount += 1
    }

    const qEntry = perQuestion.get(log.questionId)
    if (!qEntry) {
      perQuestion.set(log.questionId, {
        question: log.question,
        attempts: 1,
        misses: log.isCorrect ? 0 : 1,
        lastMissedAt: log.isCorrect ? null : log.occurredAt,
      })
    } else {
      qEntry.attempts += 1
      if (!log.isCorrect) {
        qEntry.misses += 1
        if (!qEntry.lastMissedAt || log.occurredAt > qEntry.lastMissedAt) {
          qEntry.lastMissedAt = log.occurredAt
        }
      }
    }

    for (const target of log.question.targets) {
      const b = practiceByBlock.get(target.blockId) ?? { checks: 0, correct: 0 }
      b.checks += 1
      if (log.isCorrect) b.correct += 1
      practiceByBlock.set(target.blockId, b)
    }
  }

  const totalChecks = scopedLogs.length
  const summary = {
    days,
    totalChecks,
    uniqueQuestionsPracticed: uniqueQuestionIds.size,
    accuracyPercent:
      totalChecks > 0
        ? Math.round((correctTotal / totalChecks) * 10000) / 100
        : null,
    avgTimeSeconds: timeCount > 0 ? Math.round(timeSum / timeCount) : null,
    activeSessionCount,
    lastPracticedAt: scopedLogs[0]?.occurredAt.toISOString() ?? null,
  }

  const weakTopics = topicProgressRows.map((row) => {
    const practice = practiceByBlock.get(row.blockId) ?? {
      checks: 0,
      correct: 0,
    }
    return {
      blockId: row.blockId,
      title: row.block.title,
      blockTypeKey: row.block.blockType.key,
      proficiency: Math.max(
        0,
        Math.min(100, Math.round(toNumber(row.proficiency) ?? 0))
      ),
      confidence: toNumber(row.confidence) ?? 0,
      evidenceCount: row.evidenceCount,
      practiceChecks: practice.checks,
      practiceAccuracyPercent:
        practice.checks > 0
          ? Math.round((practice.correct / practice.checks) * 10000) / 100
          : null,
      lastPracticedAt: row.lastPracticedAt?.toISOString() ?? null,
    }
  })

  const recurringMisses = [...perQuestion.values()]
    .filter((entry) => entry.misses > 0)
    .sort((a, b) => {
      if (b.misses !== a.misses) return b.misses - a.misses
      const aMs = a.lastMissedAt?.getTime() ?? 0
      const bMs = b.lastMissedAt?.getTime() ?? 0
      return bMs - aMs
    })
    .slice(0, Math.min(15, limit))
    .map((entry) => {
      const meta = readQuestionMetadata(entry.question.metadata)
      return {
        questionId: entry.question.id,
        stem: entry.question.stem.slice(0, 400),
        kind: entry.question.kind,
        difficulty: entry.question.difficulty,
        source: meta.source ?? null,
        tags: meta.tags ?? [],
        targets: entry.question.targets.map((target) => ({
          blockId: target.blockId,
          title: target.block.title,
          blockTypeKey: target.block.blockType.key,
        })),
        attempts: entry.attempts,
        misses: entry.misses,
        lastMissedAt: entry.lastMissedAt?.toISOString() ?? null,
      }
    })

  return { summary, weakTopics, recurringMisses }
}
