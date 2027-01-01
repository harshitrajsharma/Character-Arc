"use server"

import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import {
  getMockTestsActionContext,
  getMockTestsWriteContext,
} from "@/lib/tools/definitions/mock-tests/action-context"
import {
  adjustPracticeTopicCount,
  countAllMatchingPracticeQuestions,
  createPracticeSession,
  practiceFilterSchema,
  submitPracticeCheck,
  syncPracticeCheckEvidence,
} from "../practice-service"
import { workspaceSlugSchema } from "./common"

const createSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  title: z.string().trim().max(160).nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
  questionIds: z.array(z.uuid()).min(1).max(50).optional(),
  filters: practiceFilterSchema.optional(),
})

export async function createPracticeSessionAction(
  input: z.input<typeof createSchema>
) {
  try {
    const parsed = createSchema.parse(input)
    const context = await getMockTestsWriteContext(parsed.workspaceSlug)
    const result = await prisma.$transaction((tx) =>
      createPracticeSession(tx, {
        workspaceId: context.workspaceId,
        workspaceSlug: context.workspaceSlug,
        userId: context.userId,
        title: parsed.title ?? null,
        note: parsed.note ?? null,
        source: "USER",
        questionIds: parsed.questionIds,
        filters: parsed.filters,
      })
    )
    revalidatePath(workspaceRoutes.mockTests.practice(parsed.workspaceSlug))
    return { ok: true as const, ...result }
  } catch (error) {
    if (error instanceof ToolActionExecutionError) {
      return { ok: false as const, code: error.code, message: error.message }
    }
    throw error
  }
}

const previewSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  filters: practiceFilterSchema,
})

export async function previewPracticeCountAction(
  input: z.input<typeof previewSchema>
): Promise<{ count: number }> {
  const parsed = previewSchema.parse(input)
  const context = await getMockTestsActionContext(parsed.workspaceSlug)
  const count = await countAllMatchingPracticeQuestions(prisma, {
    workspaceId: context.workspaceId,
    userId: context.userId,
    filters: parsed.filters,
  })
  return { count }
}

const checkSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  questionId: z.uuid(),
  sessionId: z.uuid().nullable().optional(),
  selectedKeys: z.array(z.string().min(1).max(2)).max(26).optional(),
  answerText: z.string().max(8000).nullable().optional(),
  timeSpentSeconds: z.number().int().min(0).max(86400).nullable().optional(),
})

export async function submitPracticeCheckAction(
  input: z.input<typeof checkSchema>
) {
  try {
    const parsed = checkSchema.parse(input)
    const context = await getMockTestsWriteContext(parsed.workspaceSlug)
    const { pendingEvidence, ...publicResult } = await prisma.$transaction(
      (tx) =>
        submitPracticeCheck(tx, {
          workspaceId: context.workspaceId,
          userId: context.userId,
          questionId: parsed.questionId,
          sessionId: parsed.sessionId ?? null,
          selectedKeys: parsed.selectedKeys ?? [],
          answerText: parsed.answerText ?? null,
          timeSpentSeconds: parsed.timeSpentSeconds ?? null,
          deferEvidence: true,
        }),
      { timeout: 15_000 }
    )
    if (pendingEvidence) {
      after(() =>
        syncPracticeCheckEvidence(prisma, pendingEvidence).catch((err) =>
          console.error("[practice-evidence] deferred sync failed", err)
        )
      )
    }
    if (publicResult.sessionCompleted) {
      revalidatePath(workspaceRoutes.mockTests.practice(parsed.workspaceSlug))
      if (publicResult.syncedPracticeTopics.length > 0) {
        revalidatePath(workspaceRoutes.home(parsed.workspaceSlug))
      }
    }
    return { ok: true as const, ...publicResult }
  } catch (error) {
    if (error instanceof ToolActionExecutionError) {
      return { ok: false as const, code: error.code, message: error.message }
    }
    throw error
  }
}

const retrySchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  questionIds: z.array(z.uuid()).min(1).max(50),
  sourceSessionTitle: z.string().trim().max(120).optional(),
})

export async function retryMissedPracticeSessionAction(
  input: z.input<typeof retrySchema>
) {
  const parsed = retrySchema.parse(input)
  const title = parsed.sourceSessionTitle
    ? `Retry Missed · ${parsed.sourceSessionTitle}`.slice(0, 160)
    : `Retry Missed (${parsed.questionIds.length} Qs)`
  return createPracticeSessionAction({
    workspaceSlug: parsed.workspaceSlug,
    title,
    questionIds: parsed.questionIds,
  })
}

const toggleTopicSyncSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  blockId: z.uuid(),
  delta: z.union([z.literal(-1), z.literal(1)]),
})

export async function togglePracticeTopicSyncAction(
  input: z.input<typeof toggleTopicSyncSchema>
) {
  try {
    const parsed = toggleTopicSyncSchema.parse(input)
    const context = await getMockTestsWriteContext(parsed.workspaceSlug)
    const result = await prisma.$transaction((tx) =>
      adjustPracticeTopicCount(tx, {
        workspaceId: context.workspaceId,
        blockId: parsed.blockId,
        delta: parsed.delta,
      })
    )
    revalidatePath(workspaceRoutes.home(parsed.workspaceSlug))
    revalidatePath(workspaceRoutes.mockTests.practice(parsed.workspaceSlug))
    return { ok: true as const, ...result }
  } catch (error) {
    if (error instanceof ToolActionExecutionError) {
      return { ok: false as const, code: error.code, message: error.message }
    }
    throw error
  }
}
