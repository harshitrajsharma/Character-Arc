/**
 * Writes progress evidence from graded mock-test attempts and Practice Room
 * checks into the shared progress system. Both feed the unified `TopicProgress`
 * projection, which weak-topic reads surface across Exam Prep and Mock Tests.
 */
import crypto from "crypto"

import { EvidenceSourceType, Prisma } from "@/generated/prisma/client"

export type QuestionEvidenceInput = {
  questionId: string
  awardedMarks: number
  marks: number
  isCorrect: boolean | null
  /** QuestionTarget rows linking this question to study blocks. */
  targets: Array<{ blockId: string; weight: number }>
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000
}

/** Confidence heuristic: more attempts/checks -> more confidence in the estimate. */
function confidenceForCount(count: number): number {
  return round2(Math.min(95, 40 + count * 10))
}

/**
 * Rebuilds the `TopicProgress` projection for the given blocks by aggregating
 * unified Mock Tests attempt evidence AND Practice Room check evidence.
 */
export async function rebuildTopicProgressForBlocks(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    userId: string
    blockIds: Iterable<string>
    fallbackOccurredAt: Date
  }
): Promise<void> {
  const uniqueBlockIds = [...new Set(args.blockIds)].filter(
    (id) => typeof id === "string" && id.length > 0
  )
  if (uniqueBlockIds.length === 0) return

  const totals = await tx.progressEvidence.groupBy({
    by: ["blockId"],
    where: {
      workspaceId: args.workspaceId,
      userId: args.userId,
      blockId: { in: uniqueBlockIds },
      OR: [
        {
          sourceType: EvidenceSourceType.ASSESSMENT_ATTEMPT,
          evidenceKey: "mock-tests.attempt",
        },
        {
          sourceType: EvidenceSourceType.STUDY_ACTIVITY,
          evidenceKey: "mock-tests.practice",
        },
      ],
    },
    _sum: { numericValue: true, maxValue: true },
    _count: { _all: true },
    _max: { occurredAt: true },
    orderBy: { blockId: "asc" },
  })

  await Promise.all(
    totals
      .filter((row): row is typeof row & { blockId: string } =>
        Boolean(row.blockId)
      )
      .map((row) => {
        const evidenceCount = row._count._all
        const totalNumerator = Number(row._sum.numericValue ?? 0)
        const totalDenominator = Number(row._sum.maxValue ?? 0)
        const progress = {
          proficiency:
            totalDenominator > 0
              ? round2(
                  Math.max(
                    0,
                    Math.min(100, (totalNumerator * 100) / totalDenominator)
                  )
                )
              : 0,
          confidence: confidenceForCount(evidenceCount),
          evidenceCount,
          lastPracticedAt: row._max.occurredAt ?? args.fallbackOccurredAt,
        }
        return tx.topicProgress.upsert({
          where: {
            userId_blockId: { userId: args.userId, blockId: row.blockId },
          },
          create: {
            workspaceId: args.workspaceId,
            userId: args.userId,
            blockId: row.blockId,
            ...progress,
          },
          update: progress,
        })
      })
  )
}

/**
 * Creates ProgressEvidence rows efficiently via createMany per (question, target block)
 * and rebuilds the TopicProgress projection for every touched block. Returns evidence ids.
 */
export async function writeAttemptEvidence(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    userId: string
    attemptId: string
    occurredAt: Date
    questions: QuestionEvidenceInput[]
  }
): Promise<string[]> {
  const evidenceRows: Prisma.ProgressEvidenceCreateManyInput[] = []
  const evidenceIds: string[] = []
  const blockKeys = new Set<string>()

  for (const question of args.questions) {
    for (const target of question.targets) {
      // Weight scales how much of the question's marks this evidence covers.
      const factor = target.weight > 0 ? target.weight / 100 : 1
      const numericValue = round4(question.awardedMarks * factor)
      const maxValue = round4(question.marks * factor)
      const id = crypto.randomUUID()

      evidenceRows.push({
        id,
        workspaceId: args.workspaceId,
        userId: args.userId,
        blockId: target.blockId,
        attemptId: args.attemptId,
        sourceType: EvidenceSourceType.ASSESSMENT_ATTEMPT,
        evidenceKey: "mock-tests.attempt",
        numericValue,
        maxValue,
        confidence: round2(factor),
        properties: {
          questionId: question.questionId,
          isCorrect: question.isCorrect,
          awardedMarks: question.awardedMarks,
          marks: question.marks,
        },
        occurredAt: args.occurredAt,
      })
      evidenceIds.push(id)
      blockKeys.add(target.blockId)
    }
  }

  if (!evidenceRows.length) return evidenceIds

  await tx.progressEvidence.createMany({ data: evidenceRows })
  await rebuildTopicProgressForBlocks(tx, {
    workspaceId: args.workspaceId,
    userId: args.userId,
    blockIds: blockKeys,
    fallbackOccurredAt: args.occurredAt,
  })

  return evidenceIds
}

/**
 * Writes unified `STUDY_ACTIVITY` evidence (`evidenceKey: "mock-tests.practice"`)
 * for a single Practice Room answer check and rebuilds `TopicProgress`.
 */
export async function writePracticeEvidence(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    userId: string
    questionId: string
    logId: string
    isCorrect: boolean
    occurredAt: Date
    targets: Array<{ blockId: string; weight: number }>
  }
): Promise<string[]> {
  const evidenceRows: Prisma.ProgressEvidenceCreateManyInput[] = []
  const evidenceIds: string[] = []
  const blockKeys = new Set<string>()

  for (const target of args.targets) {
    const factor = target.weight > 0 ? target.weight / 100 : 1
    const numericValue = args.isCorrect ? round4(factor) : 0
    const maxValue = round4(factor)
    const id = crypto.randomUUID()

    evidenceRows.push({
      id,
      workspaceId: args.workspaceId,
      userId: args.userId,
      blockId: target.blockId,
      attemptId: null,
      sourceType: EvidenceSourceType.STUDY_ACTIVITY,
      sourceId: args.logId,
      evidenceKey: "mock-tests.practice",
      numericValue,
      maxValue,
      confidence: round2(factor),
      properties: {
        questionId: args.questionId,
        isCorrect: args.isCorrect,
        practiceLogId: args.logId,
      },
      occurredAt: args.occurredAt,
    })
    evidenceIds.push(id)
    blockKeys.add(target.blockId)
  }

  if (!evidenceRows.length) return evidenceIds

  await tx.progressEvidence.createMany({ data: evidenceRows })
  await rebuildTopicProgressForBlocks(tx, {
    workspaceId: args.workspaceId,
    userId: args.userId,
    blockIds: blockKeys,
    fallbackOccurredAt: args.occurredAt,
  })

  return evidenceIds
}
