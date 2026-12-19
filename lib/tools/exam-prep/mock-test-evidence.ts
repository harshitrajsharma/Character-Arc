import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import type { BaseTestRecord } from "@/types/progressapp/domain"

export type MockTestEvidenceSubjectInput = {
  examId: string
  subjectId: string
  chapterIds: readonly string[]
  topicToChapterMap: ReadonlyMap<string, string>
}

export type EvaluatedMockTestAttemptRow = {
  id: string
  status: string
  score: unknown
  maxScore: unknown
  startedAt: Date
  submittedAt: Date | null
  evaluatedAt: Date | null
  assessment: {
    examBlockId: string | null
    status: string
    block: {
      title: string
      status?: string
      archivedAt?: Date | null
    }
    questions: Array<{
      question: {
        targets: Array<{ blockId: string }>
      }
    }>
  }
}

/**
 * Pure read-time projection from evaluated core.mock-tests attempts into
 * BaseTestRecord entries scoped to each subject/chapter without persisting
 * duplicate TestRecord rows.
 */
export function projectEvaluatedMockTestRecords({
  workspaceId,
  userId,
  subjects,
  attempts,
}: {
  workspaceId: string
  userId: string
  subjects: readonly MockTestEvidenceSubjectInput[]
  attempts: readonly EvaluatedMockTestAttemptRow[]
}): Map<string, BaseTestRecord[]> {
  const result = new Map<string, BaseTestRecord[]>()
  if (subjects.length === 0 || attempts.length === 0) return result

  const indexedSubjects = subjects.map((subject) => {
    const chapterIdSet = new Set(subject.chapterIds)
    const chapterByTarget = new Map<string, string>()
    for (const chapterId of subject.chapterIds) {
      chapterByTarget.set(chapterId, chapterId)
    }
    for (const [topicId, chapterId] of subject.topicToChapterMap) {
      if (chapterIdSet.has(chapterId)) {
        chapterByTarget.set(topicId, chapterId)
      }
    }
    const targetIds = new Set<string>([
      subject.subjectId,
      ...chapterByTarget.keys(),
    ])
    return {
      key: `${subject.examId}:${subject.subjectId}`,
      subject,
      chapterByTarget,
      targetIds,
    }
  })

  const seenByKey = new Map<string, Set<string>>()

  for (const attempt of attempts) {
    if (attempt.status !== "EVALUATED") continue
    if (attempt.assessment.status === "ARCHIVED") continue
    if (
      attempt.assessment.block.status !== undefined &&
      attempt.assessment.block.status !== "ACTIVE"
    ) {
      continue
    }
    if (
      attempt.assessment.block.archivedAt !== undefined &&
      attempt.assessment.block.archivedAt !== null
    ) {
      continue
    }

    const totalMarks = Number(attempt.maxScore)
    if (!Number.isFinite(totalMarks) || totalMarks <= 0) continue

    const rawScore = Number(attempt.score ?? 0)
    const safeRawScore = Number.isFinite(rawScore) ? rawScore : 0
    const marksObtained = Math.min(totalMarks, Math.max(0, safeRawScore))

    const questionTargetIds = attempt.assessment.questions.flatMap(
      ({ question }) => question.targets.map((target) => target.blockId)
    )
    const attemptedAt =
      attempt.submittedAt ?? attempt.evaluatedAt ?? attempt.startedAt
    const updatedAt =
      attempt.evaluatedAt ?? attempt.submittedAt ?? attempt.startedAt
    const projectedId = `mock-attempt:${attempt.id}`

    for (const entry of indexedSubjects) {
      const matchedTargets = questionTargetIds.filter((blockId) =>
        entry.targetIds.has(blockId)
      )
      const targetsWholeSubject =
        attempt.assessment.examBlockId === entry.subject.subjectId ||
        matchedTargets.includes(entry.subject.subjectId)
      const contextChapter = attempt.assessment.examBlockId
        ? entry.chapterByTarget.get(attempt.assessment.examBlockId)
        : undefined
      const targetChapterIds = [
        ...new Set([
          ...(contextChapter ? [contextChapter] : []),
          ...matchedTargets.flatMap((blockId) => {
            const chapterId = entry.chapterByTarget.get(blockId)
            return chapterId ? [chapterId] : []
          }),
        ]),
      ]

      let scope: "subject" | "chapter" | "multi-chapter"
      let chapterId: string | null
      let resolvedTargetChapterIds: string[]

      if (targetsWholeSubject) {
        scope = "subject"
        chapterId = null
        resolvedTargetChapterIds = []
      } else if (targetChapterIds.length === 1) {
        scope = "chapter"
        chapterId = targetChapterIds[0]
        resolvedTargetChapterIds = [targetChapterIds[0]]
      } else if (targetChapterIds.length > 1) {
        scope = "multi-chapter"
        chapterId = null
        resolvedTargetChapterIds = targetChapterIds
      } else {
        continue
      }

      let seen = seenByKey.get(entry.key)
      if (!seen) {
        seen = new Set()
        seenByKey.set(entry.key, seen)
      }
      if (seen.has(projectedId)) continue
      seen.add(projectedId)

      const record: BaseTestRecord = {
        id: projectedId,
        userId,
        workspaceId,
        examId: entry.subject.examId,
        subjectId: entry.subject.subjectId,
        chapterId,
        scheduledTestId: null,
        scope,
        source: "mock-test",
        targetChapterIds: resolvedTargetChapterIds,
        attemptedAt,
        title: attempt.assessment.block.title,
        marksObtained,
        totalMarks,
        summary: null,
        createdAt: attempt.startedAt,
        updatedAt,
      }

      const list = result.get(entry.key) ?? []
      list.push(record)
      result.set(entry.key, list)
    }
  }

  return result
}

/**
 * Loads evaluated core.mock-tests attempts matching any subject, chapter, or
 * topic target in the requested Exam Prep subjects and projects them into
 * BaseTestRecord entries keyed by `${examId}:${subjectId}`.
 */
export async function getEvaluatedMockTestRecordsForSubjects({
  workspaceId,
  userId,
  subjects,
  db = prisma,
}: {
  workspaceId: string
  userId: string
  subjects: readonly MockTestEvidenceSubjectInput[]
  db?: Prisma.TransactionClient
}): Promise<Map<string, BaseTestRecord[]>> {
  if (subjects.length === 0) return new Map()

  const targetIdSet = new Set<string>()
  for (const subject of subjects) {
    targetIdSet.add(subject.subjectId)
    for (const chapterId of subject.chapterIds) {
      targetIdSet.add(chapterId)
    }
    for (const topicId of subject.topicToChapterMap.keys()) {
      targetIdSet.add(topicId)
    }
  }
  const allTargetIds = [...targetIdSet]
  if (allTargetIds.length === 0) return new Map()

  const installation = await db.toolInstallation.findFirst({
    where: {
      workspaceId,
      status: "ACTIVE",
      toolDefinition: { key: "core.mock-tests" },
    },
    select: { id: true },
  })
  if (!installation) return new Map()

  const targetWhere = {
    workspaceId,
    blockId: { in: allTargetIds },
    block: { status: "ACTIVE" as const, archivedAt: null },
  }

  const attempts = await db.attempt.findMany({
    where: {
      workspaceId,
      userId,
      status: "EVALUATED",
      assessment: {
        workspaceId,
        status: { not: "ARCHIVED" },
        block: {
          workspaceId,
          status: "ACTIVE",
          archivedAt: null,
          originToolInstallationId: installation.id,
        },
        OR: [
          { examBlockId: { in: allTargetIds } },
          {
            questions: {
              some: {
                workspaceId,
                question: {
                  workspaceId,
                  status: { not: "ARCHIVED" },
                  targets: { some: targetWhere },
                },
              },
            },
          },
        ],
      },
    },
    orderBy: [
      { submittedAt: "desc" },
      { evaluatedAt: "desc" },
      { startedAt: "desc" },
    ],
    select: {
      id: true,
      status: true,
      score: true,
      maxScore: true,
      startedAt: true,
      submittedAt: true,
      evaluatedAt: true,
      assessment: {
        select: {
          examBlockId: true,
          status: true,
          block: {
            select: { title: true, status: true, archivedAt: true },
          },
          questions: {
            where: {
              workspaceId,
              question: {
                workspaceId,
                status: { not: "ARCHIVED" },
              },
            },
            select: {
              question: {
                select: {
                  targets: {
                    where: targetWhere,
                    select: { blockId: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  })

  return projectEvaluatedMockTestRecords({
    workspaceId,
    userId,
    subjects,
    attempts,
  })
}
