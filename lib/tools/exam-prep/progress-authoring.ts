import { z } from "zod"

import { BlockStatus, type Prisma } from "@/generated/prisma/client"
import { agentStudyBlockWhere } from "@/lib/tools/agent-action-access"
import type { JsonValue, ToolExecutionPrincipal } from "@/lib/tools/contracts"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import { serializeTopicProgress } from "@/lib/tools/exam-prep/progress/topic-progress-state"
import {
  appendExamPrepActivityEvidence,
  type ExamPrepActivityEntry,
} from "@/lib/tools/exam-prep/activity-log"
import type { ExecuteToolActionInput } from "@/lib/tools/execute-tool-action"

const setLearningItemSchema = z
  .object({
    itemKey: z.string().min(1).max(64),
    topicId: z.string().uuid(),
    mode: z.literal("set-learning"),
    learned: z.boolean(),
    expectedRevision: z.number().int().min(1).optional(),
  })
  .strict()

const setProgressItemSchema = z
  .object({
    itemKey: z.string().min(1).max(64),
    topicId: z.string().uuid(),
    mode: z.literal("set-progress"),
    stage: z.enum(["revision", "practice", "test"]),
    count: z.number().int().min(0).max(100),
    expectedRevision: z.number().int().min(1).optional(),
  })
  .strict()

const recordRevisionItemSchema = z
  .object({
    itemKey: z.string().min(1).max(64),
    topicId: z.string().uuid(),
    mode: z.literal("record-revision"),
    note: z.string().max(500).nullable().optional(),
    expectedRevision: z.number().int().min(1).optional(),
  })
  .strict()

const recordPracticeItemSchema = z
  .object({
    itemKey: z.string().min(1).max(64),
    topicId: z.string().uuid(),
    mode: z.literal("record-practice"),
    note: z.string().max(500).nullable().optional(),
    expectedRevision: z.number().int().min(1).optional(),
  })
  .strict()

const recordTestItemSchema = z
  .object({
    itemKey: z.string().min(1).max(64),
    topicId: z.string().uuid(),
    mode: z.literal("record-test"),
    note: z.string().max(500).nullable().optional(),
    expectedRevision: z.number().int().min(1).optional(),
  })
  .strict()

const progressUpdateItemSchema = z.discriminatedUnion("mode", [
  setLearningItemSchema,
  setProgressItemSchema,
  recordRevisionItemSchema,
  recordPracticeItemSchema,
  recordTestItemSchema,
])

const progressApplyInputSchema = z
  .object({
    updates: z.array(progressUpdateItemSchema).min(1).max(50),
  })
  .strict()

export type ProgressApplyInput = z.infer<typeof progressApplyInputSchema>
export type ProgressUpdateItem = z.infer<typeof progressUpdateItemSchema>

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function invalidInput(message: string): never {
  throw new ToolActionExecutionError(message, "INVALID_INPUT")
}

export function parseProgressApplyInput(rawInput: unknown): {
  updates: ProgressUpdateItem[]
  expectedRevisionByTopicId: Map<string, number>
} {
  const parsed = progressApplyInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    invalidInput(
      parsed.error.issues[0]?.message ?? "Invalid progress.apply input."
    )
  }

  const seenItemKeys = new Set<string>()
  const expectedRevisionByTopicId = new Map<string, number>()

  for (const item of parsed.data.updates) {
    if (seenItemKeys.has(item.itemKey)) {
      invalidInput(`Duplicate itemKey "${item.itemKey}" in updates.`)
    }
    seenItemKeys.add(item.itemKey)

    if (item.expectedRevision !== undefined) {
      const prev = expectedRevisionByTopicId.get(item.topicId)
      if (prev !== undefined && prev !== item.expectedRevision) {
        invalidInput(
          `Conflicting expectedRevision values for topic "${item.topicId}".`
        )
      }
      expectedRevisionByTopicId.set(item.topicId, item.expectedRevision)
    }
  }

  return {
    updates: parsed.data.updates,
    expectedRevisionByTopicId,
  }
}

type ParsedProgressApply = ReturnType<typeof parseProgressApplyInput>

export async function applyExamPrepProgressInTransaction(
  tx: Prisma.TransactionClient,
  input: ExecuteToolActionInput,
  principal: ToolExecutionPrincipal,
  parsed: ParsedProgressApply
): Promise<{
  rootBlockId: string
  createdBlockIds: string[]
  evidenceIds: string[]
  data: Record<string, JsonValue>
}> {
  if (!principal.actorId) {
    throw new ToolActionExecutionError(
      "Workspace write access is required.",
      "FORBIDDEN"
    )
  }

  const isAgent = principal.invocationSource !== "web"
  const { workspaceId, installationId } = input
  const { updates, expectedRevisionByTopicId } = parsed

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
    select: { id: true },
  })
  if (!installation) {
    throw new ToolActionExecutionError(
      "The active Exam Prep installation is unavailable.",
      "NOT_AVAILABLE"
    )
  }

  const distinctTopicIds = Array.from(
    new Set(updates.map((item) => item.topicId))
  )

  const topicBlocks = await tx.block.findMany({
    where: {
      id: { in: distinctTopicIds },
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
      allowAgentAccess: true,
      properties: true,
      revision: true,
    },
  })

  if (topicBlocks.length !== distinctTopicIds.length) {
    throw new ToolActionExecutionError(
      "One or more topics are unavailable.",
      "NOT_AVAILABLE"
    )
  }

  if (isAgent) {
    if (topicBlocks.some((block) => !block.allowAgentAccess)) {
      throw new ToolActionExecutionError(
        "The requested study content is not available to this agent.",
        "FORBIDDEN"
      )
    }

    const visibleTopics = await tx.block.findMany({
      where: {
        id: { in: distinctTopicIds },
        ...agentStudyBlockWhere(workspaceId, "topic", installationId, true),
      },
      select: { id: true },
    })
    if (visibleTopics.length !== distinctTopicIds.length) {
      throw new ToolActionExecutionError(
        "The requested study content is not available to this agent.",
        "FORBIDDEN"
      )
    }
  }

  const blockById = new Map(topicBlocks.map((block) => [block.id, block]))
  const workingPropsByTopic = new Map<string, Record<string, unknown>>()
  const preRevisionByTopic = new Map<string, number>()

  for (const block of topicBlocks) {
    const rev = Number(block.revision)
    preRevisionByTopic.set(block.id, rev)
    workingPropsByTopic.set(
      block.id,
      isRecord(block.properties) ? { ...block.properties } : {}
    )
  }

  for (const [topicId, expectedRevision] of expectedRevisionByTopicId) {
    const actualRevision = preRevisionByTopic.get(topicId)
    if (actualRevision === undefined || actualRevision !== expectedRevision) {
      throw new ToolActionExecutionError(
        "One or more topics changed in another session. Refresh and try again.",
        "REVISION_CONFLICT"
      )
    }
  }

  const results: Array<{
    itemKey: string
    topicId: string
    revision: number
    topicProgress: ReturnType<typeof serializeTopicProgress>
  }> = []
  const activityEntries: ExamPrepActivityEntry[] = []
  const now = new Date()

  for (const item of updates) {
    const props = workingPropsByTopic.get(item.topicId)!
    const topicTitle = blockById.get(item.topicId)?.title ?? "Topic"
    const postBatchRevision = preRevisionByTopic.get(item.topicId)! + 1

    switch (item.mode) {
      case "set-learning": {
        const learned = item.learned
        const wasLearned = props.learningStatus === true
        const existingIso =
          typeof props.learningCompletedAt === "string"
            ? props.learningCompletedAt
            : null
        props.learningStatus = learned
        props.learningCompletedAt = learned
          ? wasLearned && existingIso
            ? existingIso
            : now.toISOString()
          : null
        if (learned && !wasLearned) {
          activityEntries.push({
            topicId: item.topicId,
            topicTitle,
            stage: "learning",
            delta: 1,
          })
        }
        break
      }

      case "set-progress": {
        if (item.count > 100) {
          invalidInput("Topic progress supports at most 100 completed steps.")
        }
        if (item.count > 0 && props.learningStatus !== true) {
          invalidInput(
            "Mark this topic as learned before recording further progress."
          )
        }
        const progressField = `${item.stage}Count` as
          | "revisionCount"
          | "practiceCount"
          | "testCount"
        const prev = Number(props[progressField] ?? 0)
        props[progressField] = item.count

        if (item.count > prev) {
          activityEntries.push({
            topicId: item.topicId,
            topicTitle,
            stage: item.stage,
            delta: item.count - prev,
          })
        }

        if (item.stage === "revision" && item.count > prev) {
          props.lastRevised = now.toISOString()
          props.nextRevision = new Date(
            now.getTime() + item.count * 2 * 86_400_000
          ).toISOString()
        } else if (item.stage === "practice" && item.count > prev) {
          props.lastPracticed = now.toISOString()
        }
        break
      }

      case "record-revision":
      case "record-practice":
      case "record-test": {
        if (props.learningStatus !== true) {
          invalidInput(
            "Mark this topic as learned before recording further progress."
          )
        }
        const progressField =
          item.mode === "record-revision"
            ? "revisionCount"
            : item.mode === "record-practice"
              ? "practiceCount"
              : "testCount"
        const currentCount = Number(props[progressField] ?? 0)
        const nextCount = Math.max(
          currentCount,
          Math.min(currentCount + 1, 5)
        )
        props[progressField] = nextCount

        const stage =
          item.mode === "record-revision"
            ? "revision"
            : item.mode === "record-practice"
              ? "practice"
              : "test"
        activityEntries.push({
          topicId: item.topicId,
          topicTitle,
          stage,
          delta: 1,
          note: item.note ?? null,
        })

        if (item.mode === "record-revision") {
          props.lastRevised = now.toISOString()
          props.nextRevision = new Date(
            now.getTime() + nextCount * 2 * 86_400_000
          ).toISOString()
        } else if (item.mode === "record-practice") {
          props.lastPracticed = now.toISOString()
        }
        break
      }
    }

    results.push({
      itemKey: item.itemKey,
      topicId: item.topicId,
      revision: postBatchRevision,
      topicProgress: serializeTopicProgress(props),
    })
  }

  for (const topicId of distinctTopicIds) {
    const block = blockById.get(topicId)!
    const updateResult = await tx.block.updateMany({
      where: {
        id: topicId,
        workspaceId,
        originToolInstallationId: installationId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: { key: "exam-prep.topic" },
        revision: block.revision,
      },
      data: {
        properties: workingPropsByTopic.get(topicId)! as Prisma.InputJsonValue,
        revision: { increment: 1 },
      },
    })
    if (updateResult.count !== 1) {
      throw new ToolActionExecutionError(
        "One or more topics changed in another session. Refresh and try again.",
        "REVISION_CONFLICT"
      )
    }
  }

  await appendExamPrepActivityEvidence(tx, {
    workspaceId,
    userId: principal.actorId,
    occurredAt: now,
    entries: activityEntries,
  })

  return {
    rootBlockId: updates[0].topicId,
    createdBlockIds: [],
    evidenceIds: [],
    data: {
      appliedCount: updates.length,
      results,
    } as unknown as Record<string, JsonValue>,
  }
}
