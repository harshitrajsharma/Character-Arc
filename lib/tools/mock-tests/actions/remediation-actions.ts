"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { getMockTestsWriteContext } from "@/lib/tools/definitions/mock-tests/action-context"
import {
  normalizeSubjectProgressPolicy,
  type SubjectProgressPolicy,
  type SubjectProgressPolicyInput,
} from "@/lib/tools/exam-prep/progress/policy"
import { workspaceSlugSchema } from "./common"

const queueTopicsForRevisionSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  blockIds: z
    .array(z.string().uuid())
    .min(1, "Select at least one topic.")
    .max(100),
  attemptId: z.string().uuid().optional(),
})

export type QueueTopicsForRevisionInput = {
  workspaceSlug: string
  blockIds: string[]
  attemptId?: string
}

export type QueueTopicsForRevisionResult = {
  queuedBlockIds: string[]
  bumpedTargetBlockIds: string[]
  alreadyQueuedBlockIds: string[]
  alreadyQueued: boolean
}

function toPlainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {}
}

async function resolveTopicSubjectPolicies(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  topicIds: string[]
): Promise<Map<string, SubjectProgressPolicy>> {
  const policyByTopicId = new Map<string, SubjectProgressPolicy>()
  if (
    topicIds.length === 0 ||
    typeof tx.blockRelation?.findMany !== "function" ||
    typeof tx.block?.findMany !== "function"
  ) {
    return policyByTopicId
  }

  const chapterEdges = await tx.blockRelation.findMany({
    where: {
      workspaceId,
      toBlockId: { in: topicIds },
      relationType: { key: "exam-prep.chapter-has-topic" },
      fromBlock: { workspaceId, status: "ACTIVE", archivedAt: null },
    },
    select: { fromBlockId: true, toBlockId: true },
  })
  if (chapterEdges.length === 0) return policyByTopicId

  const chapterByTopicId = new Map<string, string>()
  for (const edge of chapterEdges) {
    if (!chapterByTopicId.has(edge.toBlockId)) {
      chapterByTopicId.set(edge.toBlockId, edge.fromBlockId)
    }
  }

  const chapterIds = [...new Set(chapterByTopicId.values())]
  const subjectEdges = await tx.blockRelation.findMany({
    where: {
      workspaceId,
      toBlockId: { in: chapterIds },
      relationType: { key: "exam-prep.subject-has-chapter" },
      fromBlock: { workspaceId, status: "ACTIVE", archivedAt: null },
    },
    select: { fromBlockId: true, toBlockId: true },
  })
  if (subjectEdges.length === 0) return policyByTopicId

  const subjectByChapterId = new Map<string, string>()
  for (const edge of subjectEdges) {
    if (!subjectByChapterId.has(edge.toBlockId)) {
      subjectByChapterId.set(edge.toBlockId, edge.fromBlockId)
    }
  }

  const subjectIds = [...new Set(subjectByChapterId.values())]
  const subjects = await tx.block.findMany({
    where: {
      id: { in: subjectIds },
      workspaceId,
      status: "ACTIVE",
      archivedAt: null,
    },
    select: { id: true, properties: true },
  })
  const policyBySubjectId = new Map(
    subjects.map((subject) => [
      subject.id,
      normalizeSubjectProgressPolicy(
        toPlainObject(subject.properties) as Partial<SubjectProgressPolicyInput>
      ),
    ])
  )

  for (const [topicId, chapterId] of chapterByTopicId) {
    const subjectId = subjectByChapterId.get(chapterId)
    if (!subjectId) continue
    const policy = policyBySubjectId.get(subjectId)
    if (policy) policyByTopicId.set(topicId, policy)
  }

  return policyByTopicId
}

export async function queueTopicsForRevisionAction(
  input: QueueTopicsForRevisionInput
): Promise<QueueTopicsForRevisionResult> {
  const parsed = queueTopicsForRevisionSchema.parse(input)
  const uniqueBlockIds = [...new Set(parsed.blockIds)]
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)

  const result = await prisma.$transaction(
    async (tx) => {
      const blocks = await tx.block.findMany({
        where: {
          id: { in: uniqueBlockIds },
          workspaceId: context.workspaceId,
          status: "ACTIVE",
          archivedAt: null,
        },
        select: {
          id: true,
          revision: true,
          properties: true,
          blockType: { select: { key: true } },
          topicDetails: { select: { isImportant: true } },
        },
      })

      if (blocks.length !== uniqueBlockIds.length) {
        throw new Error(
          "One or more study topics could not be found in this workspace."
        )
      }

      const topicBlocks = blocks.filter(
        (block) => block.blockType.key === "exam-prep.topic"
      )
      const subjectPolicyByTopic = await resolveTopicSubjectPolicies(
        tx,
        context.workspaceId,
        topicBlocks.map((topic) => topic.id)
      )

      const now = new Date()
      const nowIso = now.toISOString()
      const queuedBlockIds: string[] = []
      const bumpedTargetBlockIds: string[] = []
      const alreadyQueuedBlockIds: string[] = []

      for (const topic of topicBlocks) {
        const props = toPlainObject(topic.properties)
        const revisionCount =
          typeof props.revisionCount === "number" &&
          Number.isFinite(props.revisionCount)
            ? props.revisionCount
            : 0
        const important = Boolean(
          topic.topicDetails?.isImportant ?? props.important
        )
        const explicitTarget =
          typeof props.revisionTarget === "number" &&
          Number.isInteger(props.revisionTarget) &&
          props.revisionTarget >= 1
            ? props.revisionTarget
            : null
        const policy = subjectPolicyByTopic.get(topic.id)
        const effectiveTarget =
          explicitTarget ??
          (policy
            ? important
              ? policy.highYieldRevisionTarget
              : policy.revisionTarget
            : important
              ? 5
              : 3)

        const existingNextRev =
          typeof props.nextRevision === "string"
            ? new Date(props.nextRevision)
            : null
        const isDue =
          existingNextRev !== null &&
          !Number.isNaN(existingNextRev.getTime()) &&
          existingNextRev.getTime() <= now.getTime()

        if (isDue && revisionCount < effectiveTarget) {
          alreadyQueuedBlockIds.push(topic.id)
          queuedBlockIds.push(topic.id)
          continue
        }

        if (revisionCount < effectiveTarget) {
          props.nextRevision = nowIso
          const updated = await tx.block.updateMany({
            where: {
              id: topic.id,
              workspaceId: context.workspaceId,
              revision: topic.revision,
            },
            data: {
              properties: props as Prisma.InputJsonValue,
              revision: { increment: 1 },
            },
          })
          if (updated.count !== 1) {
            throw new Error(
              "Revision queue update conflicted with another change. Please try again."
            )
          }
          queuedBlockIds.push(topic.id)
        } else {
          props.revisionTarget = revisionCount + 1
          props.nextRevision = nowIso
          const updated = await tx.block.updateMany({
            where: {
              id: topic.id,
              workspaceId: context.workspaceId,
              revision: topic.revision,
            },
            data: {
              properties: props as Prisma.InputJsonValue,
              revision: { increment: 1 },
            },
          })
          if (updated.count !== 1) {
            throw new Error(
              "Revision queue update conflicted with another change. Please try again."
            )
          }
          queuedBlockIds.push(topic.id)
          bumpedTargetBlockIds.push(topic.id)
        }
      }

      return {
        queuedBlockIds,
        bumpedTargetBlockIds,
        alreadyQueuedBlockIds,
        alreadyQueued:
          topicBlocks.length > 0 &&
          alreadyQueuedBlockIds.length === topicBlocks.length,
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  )

  revalidatePath(workspaceRoutes.examPrep.home(parsed.workspaceSlug), "layout")
  if (parsed.attemptId) {
    revalidatePath(
      workspaceRoutes.mockTests.analysis(parsed.workspaceSlug, parsed.attemptId)
    )
  }
  revalidatePath(
    `/workspace/${encodeURIComponent(parsed.workspaceSlug)}/assessments/attempts`,
    "layout"
  )

  return result
}
