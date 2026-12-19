/* eslint-disable @typescript-eslint/no-explicit-any */
import { cache } from "react"
import { z } from "zod"
import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import type {
  BaseTestRecord,
  ScheduledTest,
  SubjectWithRelations,
} from "@/types/progressapp/domain"
import { withCalculatedSubjectProgress } from "@/lib/tools/exam-prep/progress/subject-rollup"
import { normalizeSubjectProgressPolicy } from "@/lib/tools/exam-prep/progress/policy"
import {
  getEvaluatedMockTestRecordsForSubjects,
  type MockTestEvidenceSubjectInput,
} from "@/lib/tools/exam-prep/mock-test-evidence"

// Progress/test evidence only needs the newest attempts per chapter/subject,
// so a bounded window of recent records keeps dashboard hydration from loading
// an unbounded history on heavily-used workspaces.
const DASHBOARD_RECORD_WINDOW = 500

// --- Module-level RelationType ID Cache ---
// BlockRelationType records are static registry data — they only change when
// `bun run db:sync-registry` is run (a deployment-time operation). Caching
// these IDs eliminates 2–3 redundant Prisma round-trips on every request.
let _relTypeIds: {
  examHasSubject: string
  subjectHasChapter: string
  chapterHasTopic: string
} | null = null

async function getExamPrepRelationTypeIds(db: Prisma.TransactionClient = prisma) {
  if (db === prisma && _relTypeIds) return _relTypeIds

  const [t1, t2, t3] = await Promise.all([
    db.blockRelationType.findUnique({
      where: { key: "exam-prep.exam-has-subject" },
      select: { id: true },
    }),
    db.blockRelationType.findUnique({
      where: { key: "exam-prep.subject-has-chapter" },
      select: { id: true },
    }),
    db.blockRelationType.findUnique({
      where: { key: "exam-prep.chapter-has-topic" },
      select: { id: true },
    }),
  ])

  if (!t1 || !t2 || !t3) return null

  const ids = {
    examHasSubject: t1.id,
    subjectHasChapter: t2.id,
    chapterHasTopic: t3.id,
  }
  if (db === prisma) _relTypeIds = ids
  return ids
}

function toFoundationLevel(
  level: "BEGINNER" | "MODERATE" | "ADVANCED" | undefined
): "Beginner" | "Moderate" | "Advanced" {
  if (level === "MODERATE") return "Moderate"
  if (level === "ADVANCED") return "Advanced"
  return "Beginner"
}

function normalizeTestRecord(record: any) {
  const { targetChapters = [], ...rest } = record
  return {
    ...rest,
    scope: record.scope
      ? String(record.scope).toLowerCase().replace("_", "-")
      : record.chapterId
        ? "chapter"
        : "subject",
    attemptedAt: record.attemptedAt ?? record.createdAt,
    targetChapterIds: targetChapters.map(
      (target: { chapterId: string }) => target.chapterId
    ),
    marksObtained: Number(record.marksObtained),
    totalMarks: Number(record.totalMarks),
  }
}

function normalizeScheduledTest(record: any): ScheduledTest {
  return {
    id: record.id,
    examId: record.examId,
    subjectId: record.subjectId,
    title: record.title,
    scope: String(record.scope).toLowerCase().replace("_", "-") as
      "chapter" | "multi-chapter" | "subject",
    status: String(record.status).toLowerCase() as ScheduledTest["status"],
    scheduledFor: record.scheduledFor
      ? record.scheduledFor.toISOString().slice(0, 10)
      : null,
    durationMinutes: record.durationMinutes,
    totalMarks:
      record.totalMarks === null || record.totalMarks === undefined
        ? null
        : Number(record.totalMarks),
    notes: record.notes,
    revision: record.revision,
    rescheduleCount: record.rescheduleCount,
    completedAt: record.completedAt?.toISOString() ?? null,
    cancelledAt: record.cancelledAt?.toISOString() ?? null,
    cancellationReason: record.cancellationReason,
    targetChapterIds: record.chapters.map(
      (target: { chapterId: string }) => target.chapterId
    ),
    testRecordId: record.testRecord?.id ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}

// --- Pure Eligibility Helpers ---

function isActiveToolBlock(
  workspaceId: string,
  installationId: string,
  block: {
    workspaceId: string
    status: string
    archivedAt: Date | null
    originToolInstallationId: string | null
  } | null | undefined
): boolean {
  if (!block) return false
  if (block.workspaceId !== workspaceId) return false
  if (block.originToolInstallationId !== installationId) return false
  if (block.status !== "ACTIVE") return false
  if (block.archivedAt !== null) return false
  return true
}

export function checkExamEligibility(
  workspaceId: string,
  installationId: string,
  exam: {
    workspaceId: string
    status: string
    archivedAt: Date | null
    originToolInstallationId: string | null
  } | null
): boolean {
  return isActiveToolBlock(workspaceId, installationId, exam)
}

export function checkSubjectOnlyEligibility(
  workspaceId: string,
  installationId: string,
  subject: {
    workspaceId: string
    status: string
    archivedAt: Date | null
    originToolInstallationId: string | null
  } | null
): boolean {
  return isActiveToolBlock(workspaceId, installationId, subject)
}

export type CheckSubjectEligibilityInput = {
  workspaceId: string
  installationId: string
  exam: {
    id: string
    workspaceId: string
    status: string
    archivedAt: Date | null
    originToolInstallationId: string | null
  } | null
  subject: {
    id: string
    workspaceId: string
    status: string
    archivedAt: Date | null
    originToolInstallationId: string | null
  } | null
  relation: {
    workspaceId: string
    fromBlockId: string
    toBlockId: string
  } | null
}

export function checkSubjectEligibility({
  workspaceId,
  installationId,
  exam,
  subject,
  relation,
}: CheckSubjectEligibilityInput): boolean {
  if (!checkExamEligibility(workspaceId, installationId, exam)) return false
  if (!checkSubjectOnlyEligibility(workspaceId, installationId, subject))
    return false
  if (!relation) return false
  if (relation.workspaceId !== workspaceId) return false
  if (relation.fromBlockId !== exam!.id || relation.toBlockId !== subject!.id)
    return false
  return true
}

// --- Query Functions ---

async function getExamDashboardChapters(
  chapterIds: string[],
  workspaceId: string,
  installationId: string,
  chapterHasTopic: string,
  db: Prisma.TransactionClient
) {
  const uniqueChapterIds = Array.from(new Set(chapterIds))
  const [chapters, topicsRels] = await Promise.all([
    uniqueChapterIds.length > 0
      ? db.block.findMany({
          where: {
            id: { in: uniqueChapterIds },
            workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            blockType: { key: "exam-prep.chapter" },
            originToolInstallationId: installationId,
          },
          select: {
            id: true,
            title: true,
            properties: true,
            createdAt: true,
            updatedAt: true,
            chapterDetails: { select: { isImportant: true } },
          },
        })
      : [],
    uniqueChapterIds.length > 0
      ? db.blockRelation.findMany({
          where: {
            workspaceId,
            fromBlockId: { in: uniqueChapterIds },
            relationTypeId: chapterHasTopic,
          },
          select: { fromBlockId: true, toBlockId: true, position: true },
          orderBy: [{ fromBlockId: "asc" }, { position: "asc" }],
          take: 5000,
        })
      : [],
  ])
  const uniqueTopicIds = Array.from(new Set(topicsRels.map((r) => r.toBlockId)))
  const topics =
    uniqueTopicIds.length > 0
      ? await db.block.findMany({
          where: {
            id: { in: uniqueTopicIds },
            workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            blockType: { key: "exam-prep.topic" },
            originToolInstallationId: installationId,
          },
          select: {
            id: true,
            title: true,
            properties: true,
            createdAt: true,
            updatedAt: true,
            topicDetails: { select: { isImportant: true } },
          },
        })
      : []
  return { chapters, topicsRels, topics }
}

type SubjectBlockRow = {
  id: string
  title: string
  summary?: string | null
  revision?: number | bigint
  properties: unknown
  status: string
  archivedAt: Date | null
  originToolInstallationId: string | null
  workspaceId: string
  createdAt: Date
  updatedAt: Date
  subjectDetails: {
    foundationLevel: "BEGINNER" | "MODERATE" | "ADVANCED"
  } | null
}

type ChapterBlockRow = {
  id: string
  title: string
  properties: unknown
  createdAt: Date
  updatedAt: Date
  chapterDetails: { isImportant: boolean } | null
}

type TopicBlockRow = {
  id: string
  title: string
  properties: unknown
  createdAt: Date
  updatedAt: Date
  topicDetails: { isImportant: boolean } | null
}

function buildSubjectWithRelationsBase({
  subj,
  index,
  examSubjectConfig,
  relationPosition,
  chaptersBySubject,
  topicsByChapter,
  chapterPositionByPair,
  topicPositionByPair,
  subjectTestRecords,
  subjectScheduledTests,
}: {
  subj: SubjectBlockRow
  index: number
  examSubjectConfig?: { weightage: unknown; isRequired: boolean } | null
  relationPosition?: number
  chaptersBySubject: Map<string, ChapterBlockRow[]>
  topicsByChapter: Map<string, TopicBlockRow[]>
  chapterPositionByPair: Map<string, number>
  topicPositionByPair: Map<string, number>
  subjectTestRecords: BaseTestRecord[]
  subjectScheduledTests: ScheduledTest[]
}): SubjectWithRelations {
  const subjectProps = (subj.properties as any) || {}
  const subjChapters = chaptersBySubject.get(subj.id) || []
  let totalTopicCount = 0

  const chapters = subjChapters.map((chap, cIndex) => {
    const chapTopics = topicsByChapter.get(chap.id) || []
    totalTopicCount += chapTopics.length
    return {
      id: chap.id,
      name: chap.title,
      important: chap.chapterDetails?.isImportant ?? false,
      overallProgress: 0,
      learningProgress: 0,
      revisionProgress: 0,
      practiceProgress: 0,
      testProgress: 0,
      position: chapterPositionByPair.get(`${subj.id}:${chap.id}`) ?? cIndex,
      subjectId: subj.id,
      createdAt: chap.createdAt,
      updatedAt: chap.updatedAt,
      topicCount: chapTopics.length,
      testRecords: subjectTestRecords.filter(
        (record) =>
          record.chapterId === chap.id ||
          (record.targetChapterIds?.includes(chap.id) ?? false)
      ),
      subject: null as any,
      topics: chapTopics.map((top, tIndex) => {
        const topProps = (top.properties as any) || {}
        return {
          id: top.id,
          name: top.title,
          important: top.topicDetails?.isImportant ?? false,
          learningStatus: topProps.learningStatus ?? false,
          revisionCount: topProps.revisionCount ?? 0,
          practiceCount: topProps.practiceCount ?? 0,
          testCount: topProps.testCount ?? 0,
          position: topicPositionByPair.get(`${chap.id}:${top.id}`) ?? tIndex,
          learningCompletedAt: topProps.learningCompletedAt
            ? new Date(topProps.learningCompletedAt)
            : null,
          lastRevised: topProps.lastRevised
            ? new Date(topProps.lastRevised)
            : null,
          lastPracticed: topProps.lastPracticed
            ? new Date(topProps.lastPracticed)
            : null,
          nextRevision: topProps.nextRevision
            ? new Date(topProps.nextRevision)
            : null,
          chapterId: chap.id,
          createdAt: top.createdAt,
          updatedAt: top.updatedAt,
        }
      }),
    }
  })

  return {
    id: subj.id,
    name: subj.title,
    summary: subj.summary ?? null,
    ...(subj.revision !== undefined ? { revision: Number(subj.revision) } : {}),
    weightage: Number(examSubjectConfig?.weightage ?? 0),
    isRequired: examSubjectConfig?.isRequired ?? true,
    expectedMarks: null,
    foundationLevel: toFoundationLevel(subj.subjectDetails?.foundationLevel),
    overallProgress: 0,
    learningProgress: 0,
    revisionProgress: 0,
    practiceProgress: 0,
    testProgress: 0,
    position: relationPosition ?? index,
    userId: "",
    createdAt: subj.createdAt,
    updatedAt: subj.updatedAt,
    chapterCount: chapters.length,
    topicCount: totalTopicCount,
    tests: [],
    mockTests: [],
    testRecords: subjectTestRecords,
    scheduledTests: subjectScheduledTests,
    progressPolicy: normalizeSubjectProgressPolicy(subjectProps),
    chapters,
  }
}

function buildHierarchyIndexMaps(
  chapters: ChapterBlockRow[],
  chaptersRels: Array<{
    fromBlockId: string
    toBlockId: string
    position: number
  }>,
  topics: TopicBlockRow[],
  topicsRels: Array<{
    fromBlockId: string
    toBlockId: string
    position: number
  }>
) {
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]))
  const chaptersBySubject = new Map<string, ChapterBlockRow[]>()
  const chapterPositionByPair = new Map<string, number>()

  for (const rel of chaptersRels) {
    chapterPositionByPair.set(`${rel.fromBlockId}:${rel.toBlockId}`, rel.position)
    const chapter = chapterById.get(rel.toBlockId)
    if (!chapter) continue
    const arr = chaptersBySubject.get(rel.fromBlockId) || []
    arr.push(chapter)
    chaptersBySubject.set(rel.fromBlockId, arr)
  }

  const topicById = new Map(topics.map((topic) => [topic.id, topic]))
  const topicsByChapter = new Map<string, TopicBlockRow[]>()
  const topicPositionByPair = new Map<string, number>()

  for (const rel of topicsRels) {
    topicPositionByPair.set(`${rel.fromBlockId}:${rel.toBlockId}`, rel.position)
    const topic = topicById.get(rel.toBlockId)
    if (!topic) continue
    const arr = topicsByChapter.get(rel.fromBlockId) || []
    arr.push(topic)
    topicsByChapter.set(rel.fromBlockId, arr)
  }

  return {
    chaptersBySubject,
    topicsByChapter,
    chapterPositionByPair,
    topicPositionByPair,
  }
}

/**
 * Loads active subjects, chapters, topics, and test records for a bounded
 * batch of exams in flat queries without per-exam waterfalls.
 */
export async function getExamsDashboardSubjectsBatch(
  examIds: readonly string[],
  workspaceId: string,
  installationId: string,
  userId: string,
  db: Prisma.TransactionClient = prisma
): Promise<{
  subjectsByExamId: Map<string, SubjectWithRelations[]>
  examTestRecordCounts: Map<string, number>
} | null> {
  const uuid = z.string().uuid()
  if (
    !uuid.safeParse(workspaceId).success ||
    !uuid.safeParse(installationId).success ||
    !uuid.safeParse(userId).success
  ) {
    return { subjectsByExamId: new Map(), examTestRecordCounts: new Map() }
  }

  const validExamIds = Array.from(
    new Set(examIds.filter((id) => uuid.safeParse(id).success))
  )
  if (validExamIds.length === 0) {
    return { subjectsByExamId: new Map(), examTestRecordCounts: new Map() }
  }

  const relTypeIds = await getExamPrepRelationTypeIds(db)
  if (!relTypeIds) return null

  const [subjectsRels, testRecords] = await Promise.all([
    db.blockRelation.findMany({
      where: {
        workspaceId,
        fromBlockId: { in: validExamIds },
        relationTypeId: relTypeIds.examHasSubject,
      },
      select: {
        fromBlockId: true,
        toBlockId: true,
        position: true,
        examSubject: { select: { weightage: true, isRequired: true } },
      },
      orderBy: [
        { fromBlockId: "asc" },
        { position: "asc" },
        { createdAt: "asc" },
      ],
      take: 1000,
    }),
    db.testRecord.findMany({
      where: {
        workspaceId,
        userId,
        examId: { in: validExamIds },
      },
      take: 2000,
      include: {
        targetChapters: {
          select: { chapterId: true },
          orderBy: { position: "asc" },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
  ])

  const examTestRecordCounts = new Map<string, number>()
  const testRecordsByExamSubject = new Map<
    string,
    ReturnType<typeof normalizeTestRecord>[]
  >()
  for (const record of testRecords) {
    examTestRecordCounts.set(
      record.examId,
      (examTestRecordCounts.get(record.examId) ?? 0) + 1
    )
    if (!record.subjectId) continue
    const key = `${record.examId}:${record.subjectId}`
    const list = testRecordsByExamSubject.get(key) ?? []
    list.push(normalizeTestRecord(record))
    testRecordsByExamSubject.set(key, list)
  }

  const uniqueSubjectIds = Array.from(
    new Set(subjectsRels.map((relation) => relation.toBlockId))
  )
  const subjectsByExamId = new Map<string, SubjectWithRelations[]>()
  if (uniqueSubjectIds.length === 0) {
    return { subjectsByExamId, examTestRecordCounts }
  }

  const [subjectsData, chaptersRels] = await Promise.all([
    db.block.findMany({
      where: {
        id: { in: uniqueSubjectIds },
        workspaceId,
        status: "ACTIVE",
        archivedAt: null,
        blockType: { key: "exam-prep.subject" },
        originToolInstallationId: installationId,
      },
      select: {
        id: true,
        title: true,
        summary: true,
        revision: true,
        properties: true,
        status: true,
        archivedAt: true,
        originToolInstallationId: true,
        workspaceId: true,
        createdAt: true,
        updatedAt: true,
        subjectDetails: { select: { foundationLevel: true } },
      },
    }),
    db.blockRelation.findMany({
      where: {
        workspaceId,
        fromBlockId: { in: uniqueSubjectIds },
        relationTypeId: relTypeIds.subjectHasChapter,
      },
      select: { fromBlockId: true, toBlockId: true, position: true },
      orderBy: [{ fromBlockId: "asc" }, { position: "asc" }],
      take: 2500,
    }),
  ])

  const eligibleSubjectById = new Map(
    subjectsData
      .filter((subject) =>
        checkSubjectOnlyEligibility(workspaceId, installationId, subject)
      )
      .map((subject) => [subject.id, subject])
  )

  const { chapters, topicsRels, topics } = await getExamDashboardChapters(
    chaptersRels.map((relation) => relation.toBlockId),
    workspaceId,
    installationId,
    relTypeIds.chapterHasTopic,
    db
  )

  const {
    chaptersBySubject,
    topicsByChapter,
    chapterPositionByPair,
    topicPositionByPair,
  } = buildHierarchyIndexMaps(chapters, chaptersRels, topics, topicsRels)

  const relationsByExamId = new Map<string, typeof subjectsRels>()
  for (const relation of subjectsRels) {
    const arr = relationsByExamId.get(relation.fromBlockId) ?? []
    arr.push(relation)
    relationsByExamId.set(relation.fromBlockId, arr)
  }

  const evidenceInputs: MockTestEvidenceSubjectInput[] = []
  for (const examId of validExamIds) {
    const examRelations = relationsByExamId.get(examId) ?? []
    for (const relation of examRelations) {
      const subj = eligibleSubjectById.get(relation.toBlockId)
      if (!subj) continue
      const subjChapters = chaptersBySubject.get(subj.id) ?? []
      const topicToChapterMap = new Map<string, string>()
      for (const chap of subjChapters) {
        for (const topic of topicsByChapter.get(chap.id) ?? []) {
          topicToChapterMap.set(topic.id, chap.id)
        }
      }
      evidenceInputs.push({
        examId,
        subjectId: subj.id,
        chapterIds: subjChapters.map((chap) => chap.id),
        topicToChapterMap,
      })
    }
  }
  const mockRecordsByExamSubject = await getEvaluatedMockTestRecordsForSubjects(
    {
      workspaceId,
      userId,
      subjects: evidenceInputs,
      db,
    }
  )
  const seenMockIdsByExam = new Map<string, Set<string>>()
  for (const [key, mockRecords] of mockRecordsByExamSubject) {
    const existing = testRecordsByExamSubject.get(key) ?? []
    testRecordsByExamSubject.set(key, [...existing, ...mockRecords])
    const separatorIndex = key.indexOf(":")
    const examId = separatorIndex >= 0 ? key.slice(0, separatorIndex) : key
    let seen = seenMockIdsByExam.get(examId)
    if (!seen) {
      seen = new Set()
      seenMockIdsByExam.set(examId, seen)
    }
    for (const record of mockRecords) {
      if (seen.has(record.id)) continue
      seen.add(record.id)
      examTestRecordCounts.set(
        examId,
        (examTestRecordCounts.get(examId) ?? 0) + 1
      )
    }
  }

  for (const examId of validExamIds) {
    const examRelations = relationsByExamId.get(examId) ?? []
    const builtSubjects: SubjectWithRelations[] = []

    examRelations.forEach((relation, index) => {
      const subj = eligibleSubjectById.get(relation.toBlockId)
      if (!subj) return

      const subjectTestRecords =
        testRecordsByExamSubject.get(`${examId}:${subj.id}`) ?? []
      builtSubjects.push(
        buildSubjectWithRelationsBase({
          subj,
          index,
          examSubjectConfig: relation.examSubject,
          relationPosition: relation.position,
          chaptersBySubject,
          topicsByChapter,
          chapterPositionByPair,
          topicPositionByPair,
          subjectTestRecords,
          subjectScheduledTests: [],
        })
      )
    })

    subjectsByExamId.set(examId, builtSubjects)
  }

  return { subjectsByExamId, examTestRecordCounts }
}

export const getExamDashboardData = cache(
  async (
    examId: string,
    workspaceId: string,
    installationId: string,
    userId: string,
    db: Prisma.TransactionClient = prisma
  ): Promise<SubjectWithRelations[]> => {
    const uuid = z.string().uuid()
    if (
      !uuid.safeParse(workspaceId).success ||
      !uuid.safeParse(examId).success ||
      !uuid.safeParse(installationId).success ||
      !uuid.safeParse(userId).success
    ) {
      return []
    }

    // Use module-level cache for relation type IDs (no round-trip after first request)
    const relTypeIds = await getExamPrepRelationTypeIds(db)
    if (!relTypeIds) return []

    // Hop 1: Fetch exam-subject edges together with eligible subject blocks inline
    const subjectsRels = await db.blockRelation.findMany({
      where: {
        workspaceId,
        fromBlockId: examId,
        relationTypeId: relTypeIds.examHasSubject,
        fromBlock: {
          workspaceId,
          originToolInstallationId: installationId,
          blockType: { key: "exam-prep.exam" },
          status: "ACTIVE",
          archivedAt: null,
        },
        toBlock: {
          workspaceId,
          status: "ACTIVE",
          archivedAt: null,
          blockType: { key: "exam-prep.subject" },
          originToolInstallationId: installationId,
        },
      },
      select: {
        toBlockId: true,
        position: true,
        examSubject: { select: { weightage: true, isRequired: true } },
        toBlock: {
          select: {
            id: true,
            title: true,
            summary: true,
            revision: true,
            properties: true,
            status: true,
            archivedAt: true,
            originToolInstallationId: true,
            workspaceId: true,
            createdAt: true,
            updatedAt: true,
            subjectDetails: { select: { foundationLevel: true } },
          },
        },
      },
      orderBy: { position: "asc" },
    })

    const eligibleSubjectsRels = subjectsRels.filter((relation) =>
      checkSubjectOnlyEligibility(workspaceId, installationId, relation.toBlock)
    )
    const subjectIds = eligibleSubjectsRels.map((relation) => relation.toBlock.id)
    if (subjectIds.length === 0) return []

    // Hop 2: Fetch chapters (with blocks inline), test records, and scheduled tests in parallel
    const [chaptersRels, testRecords, scheduledTests] = await Promise.all([
      db.blockRelation.findMany({
        where: {
          workspaceId,
          fromBlockId: { in: subjectIds },
          relationTypeId: relTypeIds.subjectHasChapter,
          toBlock: {
            workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            blockType: { key: "exam-prep.chapter" },
            originToolInstallationId: installationId,
          },
        },
        select: {
          fromBlockId: true,
          toBlockId: true,
          position: true,
          toBlock: {
            select: {
              id: true,
              title: true,
              properties: true,
              status: true,
              archivedAt: true,
              originToolInstallationId: true,
              workspaceId: true,
              createdAt: true,
              updatedAt: true,
              chapterDetails: { select: { isImportant: true } },
            },
          },
        },
        orderBy: [{ fromBlockId: "asc" }, { position: "asc" }],
      }),
      db.testRecord.findMany({
        where: {
          workspaceId,
          userId,
          examId,
          subjectId: { in: subjectIds },
        },
        take: DASHBOARD_RECORD_WINDOW,
        include: {
          targetChapters: {
            select: { chapterId: true },
            orderBy: { position: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.scheduledTest.findMany({
        where: {
          workspaceId,
          installationId,
          userId,
          examId,
          subjectId: { in: subjectIds },
        },
        take: DASHBOARD_RECORD_WINDOW,
        include: {
          chapters: {
            select: { chapterId: true },
            orderBy: { position: "asc" },
          },
          testRecord: { select: { id: true } },
        },
        orderBy: [{ scheduledFor: "asc" }, { createdAt: "desc" }],
      }),
    ])

    const eligibleChaptersRels = chaptersRels.filter((relation) =>
      isActiveToolBlock(workspaceId, installationId, relation.toBlock)
    )
    const chapterIds = Array.from(
      new Set(eligibleChaptersRels.map((relation) => relation.toBlock.id))
    )

    // Hop 3: Fetch chapter-topic edges together with topic blocks inline (skip when zero chapters)
    const topicsRels =
      chapterIds.length > 0
        ? await db.blockRelation.findMany({
            where: {
              workspaceId,
              fromBlockId: { in: chapterIds },
              relationTypeId: relTypeIds.chapterHasTopic,
              toBlock: {
                workspaceId,
                status: "ACTIVE",
                archivedAt: null,
                blockType: { key: "exam-prep.topic" },
                originToolInstallationId: installationId,
              },
            },
            select: {
              fromBlockId: true,
              toBlockId: true,
              position: true,
              toBlock: {
                select: {
                  id: true,
                  title: true,
                  properties: true,
                  status: true,
                  archivedAt: true,
                  originToolInstallationId: true,
                  workspaceId: true,
                  createdAt: true,
                  updatedAt: true,
                  topicDetails: { select: { isImportant: true } },
                },
              },
            },
            orderBy: [{ fromBlockId: "asc" }, { position: "asc" }],
          })
        : []

    const eligibleTopicsRels = topicsRels.filter((relation) =>
      isActiveToolBlock(workspaceId, installationId, relation.toBlock)
    )

    const chapterRelsBySubject = new Map<string, typeof eligibleChaptersRels>()
    for (const rel of eligibleChaptersRels) {
      const list = chapterRelsBySubject.get(rel.fromBlockId) ?? []
      list.push(rel)
      chapterRelsBySubject.set(rel.fromBlockId, list)
    }

    const topicRelsByChapter = new Map<string, typeof eligibleTopicsRels>()
    for (const rel of eligibleTopicsRels) {
      const list = topicRelsByChapter.get(rel.fromBlockId) ?? []
      list.push(rel)
      topicRelsByChapter.set(rel.fromBlockId, list)
    }

    const testRecordsBySubject = new Map<
      string,
      ReturnType<typeof normalizeTestRecord>[]
    >()
    for (const record of testRecords) {
      if (!record.subjectId) continue
      const normalized = normalizeTestRecord(record)
      const list = testRecordsBySubject.get(record.subjectId) ?? []
      list.push(normalized)
      testRecordsBySubject.set(record.subjectId, list)
    }

    const scheduledTestsBySubject = new Map<string, ScheduledTest[]>()
    for (const scheduledTest of scheduledTests) {
      if (!scheduledTest.subjectId) continue
      const normalized = normalizeScheduledTest(scheduledTest)
      const list = scheduledTestsBySubject.get(scheduledTest.subjectId) ?? []
      list.push(normalized)
      scheduledTestsBySubject.set(scheduledTest.subjectId, list)
    }

    const evidenceInputs: MockTestEvidenceSubjectInput[] =
      eligibleSubjectsRels.map((subjectRel) => {
        const subjId = subjectRel.toBlock.id
        const subjChapterRels = chapterRelsBySubject.get(subjId) ?? []
        const topicToChapterMap = new Map<string, string>()
        for (const chapRel of subjChapterRels) {
          for (const topRel of topicRelsByChapter.get(chapRel.toBlock.id) ??
            []) {
            topicToChapterMap.set(topRel.toBlock.id, chapRel.toBlock.id)
          }
        }
        return {
          examId,
          subjectId: subjId,
          chapterIds: subjChapterRels.map((chapRel) => chapRel.toBlock.id),
          topicToChapterMap,
        }
      })
    const mockRecordsByExamSubject =
      await getEvaluatedMockTestRecordsForSubjects({
        workspaceId,
        userId,
        subjects: evidenceInputs,
        db,
      })

    return eligibleSubjectsRels.map((subjectRel, index) => {
      const subj = subjectRel.toBlock
      const subjectProps = subj.properties as any
      const subjChapterRels = chapterRelsBySubject.get(subj.id) ?? []
      const subjectTestRecords: BaseTestRecord[] = [
        ...(testRecordsBySubject.get(subj.id) ?? []),
        ...(mockRecordsByExamSubject.get(`${examId}:${subj.id}`) ?? []),
      ]
      const subjectScheduledTests = scheduledTestsBySubject.get(subj.id) ?? []

      return withCalculatedSubjectProgress({
        id: subj.id,
        name: subj.title,
        summary: subj.summary ?? null,
        revision: Number(subj.revision),
        weightage: Number(subjectRel.examSubject?.weightage ?? 0),
        isRequired: subjectRel.examSubject?.isRequired ?? true,
        expectedMarks: null,
        foundationLevel: toFoundationLevel(subj.subjectDetails?.foundationLevel),
        overallProgress: 0,
        learningProgress: 0,
        revisionProgress: 0,
        practiceProgress: 0,
        testProgress: 0,
        position: subjectRel.position ?? index,
        userId: "",
        createdAt: subj.createdAt,
        updatedAt: subj.updatedAt,
        tests: [],
        mockTests: [],
        testRecords: subjectTestRecords,
        scheduledTests: subjectScheduledTests,
        progressPolicy: normalizeSubjectProgressPolicy(subjectProps),
        chapters: subjChapterRels.map((chapRel, cIndex) => {
          const chap = chapRel.toBlock
          const chapTopicRels = topicRelsByChapter.get(chap.id) ?? []
          return {
            id: chap.id,
            name: chap.title,
            important: chap.chapterDetails?.isImportant ?? false,
            overallProgress: 0,
            learningProgress: 0,
            revisionProgress: 0,
            practiceProgress: 0,
            testProgress: 0,
            position: chapRel.position ?? cIndex,
            subjectId: subj.id,
            createdAt: chap.createdAt,
            updatedAt: chap.updatedAt,
            testRecords: subjectTestRecords.filter(
              (record) =>
                record.chapterId === chap.id ||
                (record.targetChapterIds?.includes(chap.id) ?? false)
            ),
            subject: null as any,
            topics: chapTopicRels.map((topRel, tIndex) => {
              const top = topRel.toBlock
              const topProps = (top.properties as any) || {}
              return {
                id: top.id,
                name: top.title,
                important: top.topicDetails?.isImportant ?? false,
                learningStatus: topProps.learningStatus ?? false,
                revisionCount: topProps.revisionCount ?? 0,
                practiceCount: topProps.practiceCount ?? 0,
                testCount: topProps.testCount ?? 0,
                position: topRel.position ?? tIndex,
                learningCompletedAt: topProps.learningCompletedAt
                  ? new Date(topProps.learningCompletedAt)
                  : null,
                lastRevised: topProps.lastRevised
                  ? new Date(topProps.lastRevised)
                  : null,
                lastPracticed: topProps.lastPracticed
                  ? new Date(topProps.lastPracticed)
                  : null,
                nextRevision: topProps.nextRevision
                  ? new Date(topProps.nextRevision)
                  : null,
                chapterId: chap.id,
                createdAt: top.createdAt,
                updatedAt: top.updatedAt,
              }
            }),
          }
        }),
      })
    })
  }
)

export async function getSubjectDashboardData(
  subjectId: string,
  workspaceId: string,
  userId: string,
  installationId?: string
): Promise<SubjectWithRelations | null> {
  const uuid = z.string().uuid()
  if (
    !uuid.safeParse(subjectId).success ||
    !uuid.safeParse(workspaceId).success ||
    !uuid.safeParse(userId).success
  ) {
    return null
  }
  if (installationId && !uuid.safeParse(installationId).success) {
    return null
  }

  // Use module-level cache for relation type IDs
  const relTypeIds = await getExamPrepRelationTypeIds()
  if (!relTypeIds) return null

  const subject = await prisma.block.findFirst({
    where: {
      id: subjectId,
      workspaceId,
      status: "ACTIVE",
      archivedAt: null,
      blockType: { key: "exam-prep.subject" },
      ...(installationId ? { originToolInstallationId: installationId } : {}),
    },
    select: {
      id: true,
      title: true,
      summary: true,
      revision: true,
      properties: true,
      position: true,
      createdAt: true,
      updatedAt: true,
      subjectDetails: { select: { foundationLevel: true } },
    },
  })
  if (!subject) {
    return null
  }

  const chaptersRels = await prisma.blockRelation.findMany({
    where: {
      workspaceId,
      fromBlockId: subjectId,
      relationTypeId: relTypeIds.subjectHasChapter,
    },
    select: { toBlockId: true, position: true },
    orderBy: { position: "asc" },
  })
  const chapterIds = chaptersRels.map((r) => r.toBlockId)
  const chapters =
    chapterIds.length > 0
      ? await prisma.block.findMany({
          where: {
            id: { in: chapterIds },
            workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            blockType: { key: "exam-prep.chapter" },
            ...(installationId
              ? { originToolInstallationId: installationId }
              : {}),
          },
          select: {
            id: true,
            title: true,
            properties: true,
            createdAt: true,
            updatedAt: true,
            chapterDetails: { select: { isImportant: true } },
          },
        })
      : []

  const topicsRels =
    chapterIds.length > 0
      ? await prisma.blockRelation.findMany({
          where: {
            workspaceId,
            fromBlockId: { in: chapterIds },
            relationTypeId: relTypeIds.chapterHasTopic,
          },
          select: { fromBlockId: true, toBlockId: true, position: true },
          orderBy: [{ fromBlockId: "asc" }, { position: "asc" }],
        })
      : []
  const topicIds = topicsRels.map((r) => r.toBlockId)
  const topics =
    topicIds.length > 0
      ? await prisma.block.findMany({
          where: {
            id: { in: topicIds },
            workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            blockType: { key: "exam-prep.topic" },
            ...(installationId
              ? { originToolInstallationId: installationId }
              : {}),
          },
          select: {
            id: true,
            title: true,
            properties: true,
            createdAt: true,
            updatedAt: true,
            topicDetails: { select: { isImportant: true } },
          },
        })
      : []

  const testRecords = await prisma.testRecord.findMany({
    where: { subjectId, workspaceId, userId },
    take: DASHBOARD_RECORD_WINDOW,
    include: {
      targetChapters: {
        select: { chapterId: true },
        orderBy: { position: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  })
  const topicToChapterMapLegacy = new Map<string, string>()
  for (const rel of topicsRels) {
    topicToChapterMapLegacy.set(rel.toBlockId, rel.fromBlockId)
  }
  const legacyMockRecords = await getEvaluatedMockTestRecordsForSubjects({
    workspaceId,
    userId,
    subjects: [
      {
        examId: "",
        subjectId: subject.id,
        chapterIds: chapters.map((chap) => chap.id),
        topicToChapterMap: topicToChapterMapLegacy,
      },
    ],
  })
  const normalizedTestRecords: BaseTestRecord[] = [
    ...testRecords.map(normalizeTestRecord),
    ...(legacyMockRecords.get(`:${subject.id}`) ?? []),
  ]
  const subProps = (subject.properties as any) || {}

  return withCalculatedSubjectProgress({
    id: subject.id,
    name: subject.title,
    summary: subject.summary ?? null,
    revision: Number(subject.revision),
    // This legacy non-exam-scoped query cannot choose a relation-specific
    // weightage. Exam-scoped routes use getExamSubjectDashboardData instead.
    weightage: 0,
    expectedMarks: null,
    foundationLevel: toFoundationLevel(subject.subjectDetails?.foundationLevel),
    overallProgress: subProps.overallProgress ?? 0,
    learningProgress: subProps.learningProgress ?? 0,
    revisionProgress: subProps.revisionProgress ?? 0,
    practiceProgress: subProps.practiceProgress ?? 0,
    testProgress: subProps.testProgress ?? 0,
    position: subject.position,
    userId: "unknown",
    createdAt: subject.createdAt,
    updatedAt: subject.updatedAt,
    chapterCount: chapters.length,
    topicCount: topics.length,
    tests: [],
    mockTests: [],
    testRecords: normalizedTestRecords,
    scheduledTests: [],
    progressPolicy: normalizeSubjectProgressPolicy(subProps),
    chapters: chapters
      .sort((left, right) => {
        const leftPosition =
          chaptersRels.find((relation) => relation.toBlockId === left.id)
            ?.position ?? 0
        const rightPosition =
          chaptersRels.find((relation) => relation.toBlockId === right.id)
            ?.position ?? 0
        return leftPosition - rightPosition
      })
      .map((chap) => {
        const chapProps = (chap.properties as any) || {}
        const chapTopics = topics.filter((t) =>
          topicsRels.find(
            (r) => r.toBlockId === t.id && r.fromBlockId === chap.id
          )
        )
        return {
          id: chap.id,
          name: chap.title,
          important: chap.chapterDetails?.isImportant ?? false,
          overallProgress: chapProps.overallProgress ?? 0,
          learningProgress: chapProps.learningProgress ?? 0,
          revisionProgress: chapProps.revisionProgress ?? 0,
          practiceProgress: chapProps.practiceProgress ?? 0,
          testProgress: chapProps.testProgress ?? 0,
          position:
            chaptersRels.find((relation) => relation.toBlockId === chap.id)
              ?.position ?? 0,
          subjectId: subject.id,
          createdAt: chap.createdAt,
          updatedAt: chap.updatedAt,
          topicCount: chapTopics.length,
          testRecords: normalizedTestRecords.filter(
            (record) =>
              record.chapterId === chap.id ||
              (record.targetChapterIds?.includes(chap.id) ?? false)
          ),
          subject: null as any,
          topics: chapTopics
            .sort((left, right) => {
              const leftPosition =
                topicsRels.find((relation) => relation.toBlockId === left.id)
                  ?.position ?? 0
              const rightPosition =
                topicsRels.find((relation) => relation.toBlockId === right.id)
                  ?.position ?? 0
              return leftPosition - rightPosition
            })
            .map((top) => {
              const topProps = (top.properties as any) || {}
              return {
                id: top.id,
                name: top.title,
                important: top.topicDetails?.isImportant ?? false,
                learningStatus: topProps.learningStatus ?? false,
                revisionCount: topProps.revisionCount ?? 0,
                practiceCount: topProps.practiceCount ?? 0,
                testCount: topProps.testCount ?? 0,
                position:
                  topicsRels.find((relation) => relation.toBlockId === top.id)
                    ?.position ?? 0,
                learningCompletedAt: topProps.learningCompletedAt
                  ? new Date(topProps.learningCompletedAt)
                  : null,
                lastRevised: topProps.lastRevised
                  ? new Date(topProps.lastRevised)
                  : null,
                lastPracticed: topProps.lastPracticed
                  ? new Date(topProps.lastPracticed)
                  : null,
                nextRevision: topProps.nextRevision
                  ? new Date(topProps.nextRevision)
                  : null,
                chapterId: chap.id,
                createdAt: top.createdAt,
                updatedAt: top.updatedAt,
              }
            }),
        }
      }),
  })
}

export const getExamSubjectDashboardData = cache(
  async (
    workspaceId: string,
    installationId: string,
    examId: string,
    subjectId: string,
    userId: string
  ): Promise<SubjectWithRelations | null> => {
  const uuid = z.string().uuid()
  if (
    !uuid.safeParse(workspaceId).success ||
    !uuid.safeParse(installationId).success ||
    !uuid.safeParse(examId).success ||
    !uuid.safeParse(subjectId).success ||
    !uuid.safeParse(userId).success
  ) {
    return null
  }

  // Step 1: Get all relation type IDs (module-level cache — no DB call after first request)
  const relTypeIds = await getExamPrepRelationTypeIds()
  if (!relTypeIds) return null

  // Step 2: Fetch ALL independent data in parallel.
  // We know examId, subjectId upfront so we prefetch chaptersRels and testRecords
  // alongside the eligibility check, without waiting for it to complete first.
  const [exam, subject, relation, chaptersRels, testRecords, scheduledTests] =
    await Promise.all([
      prisma.block.findFirst({
        where: { id: examId },
        select: {
          id: true,
          workspaceId: true,
          status: true,
          archivedAt: true,
          originToolInstallationId: true,
        },
      }),
      prisma.block.findFirst({
        where: { id: subjectId },
        select: {
          id: true,
          title: true,
          summary: true,
          revision: true,
          properties: true,
          position: true,
          workspaceId: true,
          status: true,
          archivedAt: true,
          originToolInstallationId: true,
          createdAt: true,
          updatedAt: true,
          subjectDetails: { select: { foundationLevel: true } },
        },
      }),
      prisma.blockRelation.findFirst({
        where: {
          workspaceId,
          fromBlockId: examId,
          toBlockId: subjectId,
          relationTypeId: relTypeIds.examHasSubject,
        },
        select: {
          id: true,
          workspaceId: true,
          fromBlockId: true,
          toBlockId: true,
          examSubject: {
            select: { weightage: true, isRequired: true },
          },
        },
      }),
      prisma.blockRelation.findMany({
        where: {
          workspaceId,
          fromBlockId: subjectId,
          relationTypeId: relTypeIds.subjectHasChapter,
        },
        select: { toBlockId: true, position: true },
        orderBy: { position: "asc" },
      }),
      prisma.testRecord.findMany({
        where: { subjectId, workspaceId, userId, examId },
        take: DASHBOARD_RECORD_WINDOW,
        include: {
          targetChapters: {
            select: { chapterId: true },
            orderBy: { position: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.scheduledTest.findMany({
        where: {
          subjectId,
          workspaceId,
          installationId,
          userId,
          examId,
        },
        take: DASHBOARD_RECORD_WINDOW,
        include: {
          chapters: {
            select: { chapterId: true },
            orderBy: { position: "asc" },
          },
          testRecord: { select: { id: true } },
        },
        orderBy: [{ scheduledFor: "asc" }, { createdAt: "desc" }],
      }),
    ])

  // Eligibility check (in-memory — no extra DB calls)
  const eligible = checkSubjectEligibility({
    workspaceId,
    installationId,
    exam,
    subject,
    relation,
  })
  if (!eligible || !subject) return null

  const chapterIds = chaptersRels.map((r) => r.toBlockId)

  // Step 3: Fetch chapters and topicsRels in parallel (now that we have chapterIds)
  const [chapters, topicsRels] = await Promise.all([
    chapterIds.length > 0
      ? prisma.block.findMany({
          where: {
            id: { in: chapterIds },
            workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            blockType: { key: "exam-prep.chapter" },
            originToolInstallationId: installationId,
          },
          select: {
            id: true,
            title: true,
            properties: true,
            createdAt: true,
            updatedAt: true,
            chapterDetails: { select: { isImportant: true } },
          },
        })
      : Promise.resolve([]),
    chapterIds.length > 0
      ? prisma.blockRelation.findMany({
          where: {
            workspaceId,
            fromBlockId: { in: chapterIds },
            relationTypeId: relTypeIds.chapterHasTopic,
          },
          select: { fromBlockId: true, toBlockId: true, position: true },
          orderBy: [{ fromBlockId: "asc" }, { position: "asc" }],
        })
      : Promise.resolve([]),
  ])

  // Step 4: Fetch topics (needs topicIds from topicsRels)
  const topicIds = topicsRels.map((r) => r.toBlockId)
  const topics =
    topicIds.length > 0
      ? await prisma.block.findMany({
          where: {
            id: { in: topicIds },
            workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            blockType: { key: "exam-prep.topic" },
            originToolInstallationId: installationId,
          },
          select: {
            id: true,
            title: true,
            properties: true,
            createdAt: true,
            updatedAt: true,
            topicDetails: { select: { isImportant: true } },
          },
        })
      : []

  // Build and return the SubjectWithRelations
  const subProps = (subject.properties as any) || {}
  const relationConfig = relation?.examSubject
  const topicToChapterMap = new Map<string, string>()
  for (const rel of topicsRels) {
    topicToChapterMap.set(rel.toBlockId, rel.fromBlockId)
  }
  const mockRecordsByExamSubject = await getEvaluatedMockTestRecordsForSubjects(
    {
      workspaceId,
      userId,
      subjects: [
        {
          examId,
          subjectId: subject.id,
          chapterIds: chapters.map((chap) => chap.id),
          topicToChapterMap,
        },
      ],
    }
  )
  const subjectTestRecords: BaseTestRecord[] = [
    ...testRecords.map(normalizeTestRecord),
    ...(mockRecordsByExamSubject.get(`${examId}:${subject.id}`) ?? []),
  ]
  const subjectScheduledTests = scheduledTests.map(normalizeScheduledTest)

  return withCalculatedSubjectProgress({
    id: subject.id,
    name: subject.title,
    summary: subject.summary ?? null,
    revision: Number(subject.revision),
    weightage: relationConfig?.weightage ? Number(relationConfig.weightage) : 0,
    isRequired: relationConfig?.isRequired ?? true,
    expectedMarks: null,
    foundationLevel:
      subject.subjectDetails?.foundationLevel === "MODERATE"
        ? "Moderate"
        : subject.subjectDetails?.foundationLevel === "ADVANCED"
          ? "Advanced"
          : "Beginner",
    overallProgress: 0,
    learningProgress: 0,
    revisionProgress: 0,
    practiceProgress: 0,
    testProgress: 0,
    position: subject.position,
    userId: "",
    createdAt: subject.createdAt,
    updatedAt: subject.updatedAt,
    tests: [],
    mockTests: [],
    testRecords: subjectTestRecords,
    scheduledTests: subjectScheduledTests,
    progressPolicy: normalizeSubjectProgressPolicy(subProps),
    chapters: chapters
      .sort((a, b) => {
        const aPos =
          chaptersRels.find((r) => r.toBlockId === a.id)?.position ?? 0
        const bPos =
          chaptersRels.find((r) => r.toBlockId === b.id)?.position ?? 0
        return aPos - bPos
      })
      .map((chap) => {
        const chapTopicRels = topicsRels
          .filter((r) => r.fromBlockId === chap.id)
          .sort((a, b) => a.position - b.position)
        const chapTopics = chapTopicRels
          .map((topicRel) => topics.find((t) => t.id === topicRel.toBlockId))
          .filter(Boolean) as typeof topics

        return {
          id: chap.id,
          name: chap.title,
          important: chap.chapterDetails?.isImportant ?? false,
          overallProgress: 0,
          learningProgress: 0,
          revisionProgress: 0,
          practiceProgress: 0,
          testProgress: 0,
          position:
            chaptersRels.find((r) => r.toBlockId === chap.id)?.position ?? 0,
          subjectId: subject.id,
          createdAt: chap.createdAt,
          updatedAt: chap.updatedAt,
          testRecords: subjectTestRecords.filter(
            (record) =>
              record.chapterId === chap.id ||
              (record.targetChapterIds?.includes(chap.id) ?? false)
          ),
          subject: null as any,
          topics: chapTopics.map((top) => {
            const topicRel = chapTopicRels.find((r) => r.toBlockId === top.id)
            const topProps = (top.properties as any) || {}
            return {
              id: top.id,
              name: top.title,
              important: top.topicDetails?.isImportant ?? false,
              learningStatus: topProps.learningStatus ?? false,
              revisionCount: topProps.revisionCount ?? 0,
              practiceCount: topProps.practiceCount ?? 0,
              testCount: topProps.testCount ?? 0,
              position: topicRel?.position ?? 0,
              learningCompletedAt: topProps.learningCompletedAt
                ? new Date(topProps.learningCompletedAt)
                : null,
              lastRevised: topProps.lastRevised
                ? new Date(topProps.lastRevised)
                : null,
              lastPracticed: topProps.lastPracticed
                ? new Date(topProps.lastPracticed)
                : null,
              nextRevision: topProps.nextRevision
                ? new Date(topProps.nextRevision)
                : null,
              chapterId: chap.id,
              createdAt: top.createdAt,
              updatedAt: top.updatedAt,
            }
          }),
        }
      }),
  })
})

/**
 * Lightweight subject title lookup — used by generateMetadata on the subject page.
 * React cache()-wrapped so it deduplicates within a single render pass.
 * Cost: 1 Prisma query.
 */
export const getSubjectTitle = cache(
  async (
    workspaceId: string,
    installationId: string,
    subjectId: string
  ): Promise<string | null> => {
    const uuid = z.string().uuid()
    if (
      !uuid.safeParse(workspaceId).success ||
      !uuid.safeParse(installationId).success ||
      !uuid.safeParse(subjectId).success
    )
      return null

    const block = await prisma.block.findFirst({
      where: {
        id: subjectId,
        workspaceId,
        status: "ACTIVE",
        archivedAt: null,
        blockType: { key: "exam-prep.subject" },
        originToolInstallationId: installationId,
      },
      select: { title: true },
    })
    return block?.title ?? null
  }
)

/**
 * Lightweight subject query for the settings page. Returns a SubjectWithRelations-
 * shaped object with chapters: [] — chapter/topic block data and test records are
 * NOT fetched, since the settings form only needs id, name, weightage, progressPolicy.
 *
 * Cost: 3 Prisma queries (subject block → chaptersRels → topicRel count).
 * Compare to getExamSubjectDashboardData: 4 steps / ~9 total queries.
 */
export async function getSubjectForSettings(
  workspaceId: string,
  installationId: string,
  subjectId: string
): Promise<SubjectWithRelations | null> {
  const uuid = z.string().uuid()
  if (
    !uuid.safeParse(workspaceId).success ||
    !uuid.safeParse(installationId).success ||
    !uuid.safeParse(subjectId).success
  )
    return null

  const relTypeIds = await getExamPrepRelationTypeIds()
  if (!relTypeIds) return null

  // Step 1: Fetch the subject block (only data the settings form needs)
  const subject = await prisma.block.findFirst({
    where: {
      id: subjectId,
      workspaceId,
      status: "ACTIVE",
      archivedAt: null,
      blockType: { key: "exam-prep.subject" },
      originToolInstallationId: installationId,
    },
    select: {
      id: true,
      title: true,
      summary: true,
      revision: true,
      properties: true,
      position: true,
      createdAt: true,
      updatedAt: true,
      subjectDetails: { select: { foundationLevel: true } },
    },
  })
  if (!subject) return null

  // Step 2: Get chapter IDs (for counts shown in SubjectHeader)
  const chaptersRels = await prisma.blockRelation.findMany({
    where: {
      workspaceId,
      fromBlockId: subjectId,
      relationTypeId: relTypeIds.subjectHasChapter,
    },
    select: { toBlockId: true },
  })
  const chapterIds = chaptersRels.map((r) => r.toBlockId)

  // Step 3: Count topic relations (cheap count, no block data fetched)
  const topicCount =
    chapterIds.length > 0
      ? await prisma.blockRelation.count({
          where: {
            workspaceId,
            fromBlockId: { in: chapterIds },
            relationTypeId: relTypeIds.chapterHasTopic,
          },
        })
      : 0

  const subProps = (subject.properties as any) || {}

  return {
    id: subject.id,
    name: subject.title,
    summary: subject.summary ?? null,
    revision: Number(subject.revision),
    // Subject settings are shared across exams, so they deliberately do not
    // expose a relation-specific weightage.
    weightage: 0,
    expectedMarks: null,
    foundationLevel: toFoundationLevel(subject.subjectDetails?.foundationLevel),
    overallProgress: 0,
    learningProgress: 0,
    revisionProgress: 0,
    practiceProgress: 0,
    testProgress: 0,
    position: subject.position,
    userId: "",
    createdAt: subject.createdAt,
    updatedAt: subject.updatedAt,
    chapterCount: chapterIds.length,
    topicCount,
    tests: [],
    mockTests: [],
    testRecords: [],
    scheduledTests: [],
    progressPolicy: normalizeSubjectProgressPolicy(subProps),
    chapters: [], // Not needed by SubjectSettingsForm or SubjectHeader (settingsPresentation="none")
  }
}
