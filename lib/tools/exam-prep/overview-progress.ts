import { calculateDashboardProgress } from "@/lib/tools/exam-prep/calculations/dashboard-progress"
import { normalizeSubjectProgressPolicy } from "@/lib/tools/exam-prep/progress/policy"
import type { ExamProgressState } from "@/lib/tools/exam-prep/overview"
import type {
  BaseTestRecord,
  ScheduledTest,
  SubjectWithRelations,
} from "@/types/progressapp/domain"

export type OverviewExamSubjectRelationRow = {
  fromBlockId: string
  toBlockId: string
  position: number
  examSubject?: {
    weightage: unknown
    isRequired?: boolean | null
  } | null
}

export type OverviewSubjectRow = {
  id: string
  title: string
  properties: unknown
  createdAt: Date
  updatedAt: Date
  subjectDetails?: {
    foundationLevel?: "BEGINNER" | "MODERATE" | "ADVANCED" | null
  } | null
}

export type OverviewSubjectChapterRelationRow = {
  fromBlockId: string
  toBlockId: string
  position: number
}

export type OverviewChapterRow = {
  id: string
  title: string
  properties: unknown
  createdAt: Date
  updatedAt: Date
  chapterDetails?: {
    isImportant?: boolean | null
  } | null
}

export type OverviewChapterTopicRelationRow = {
  fromBlockId: string
  toBlockId: string
  position: number
}

export type OverviewTopicRow = {
  id: string
  title: string
  properties: unknown
  createdAt: Date
  updatedAt: Date
  topicDetails?: {
    isImportant?: boolean | null
  } | null
}

export type OverviewTestRecordRow = {
  id: string
  examId: string
  subjectId: string | null
  chapterId: string | null
  scheduledTestId?: string | null
  scope?: string | null
  title?: string
  summary?: string | null
  marksObtained: unknown
  totalMarks: unknown
  attemptedAt?: Date | null
  createdAt: Date
  updatedAt?: Date
  targetChapters?: Array<{ chapterId: string }>
}

export function normalizeFoundationLevel(
  level: "BEGINNER" | "MODERATE" | "ADVANCED" | null | undefined
): "Beginner" | "Moderate" | "Advanced" {
  if (level === "MODERATE") return "Moderate"
  if (level === "ADVANCED") return "Advanced"
  return "Beginner"
}

export function normalizeOverviewTestRecord(
  record: OverviewTestRecordRow
): BaseTestRecord {
  const scope = record.scope
    ? (String(record.scope)
        .toLowerCase()
        .replace("_", "-") as BaseTestRecord["scope"])
    : record.chapterId
      ? "chapter"
      : "subject"

  return {
    id: record.id,
    examId: record.examId,
    subjectId: record.subjectId,
    chapterId: record.chapterId,
    scheduledTestId: record.scheduledTestId ?? null,
    scope,
    targetChapterIds: (record.targetChapters ?? []).map(
      (target) => target.chapterId
    ),
    title: record.title ?? "Test",
    marksObtained: Number(record.marksObtained),
    totalMarks: Number(record.totalMarks),
    summary: record.summary ?? null,
    attemptedAt: record.attemptedAt ?? record.createdAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt ?? record.createdAt,
  }
}

type ChapterTemplate = {
  chapter: OverviewChapterRow
  position: number
  topics: Array<{
    topic: OverviewTopicRow
    position: number
  }>
}

function buildChapterTemplatesBySubject({
  subjectChapterRelations,
  chapters,
  chapterTopicRelations,
  topics,
}: {
  subjectChapterRelations: OverviewSubjectChapterRelationRow[]
  chapters: OverviewChapterRow[]
  chapterTopicRelations: OverviewChapterTopicRelationRow[]
  topics: OverviewTopicRow[]
}): Map<string, ChapterTemplate[]> {
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]))
  const topicById = new Map(topics.map((topic) => [topic.id, topic]))

  const topicsByChapterId = new Map<
    string,
    Array<{ topic: OverviewTopicRow; position: number }>
  >()
  for (const rel of chapterTopicRelations) {
    const topic = topicById.get(rel.toBlockId)
    if (!topic) continue
    const list = topicsByChapterId.get(rel.fromBlockId) ?? []
    list.push({ topic, position: rel.position })
    topicsByChapterId.set(rel.fromBlockId, list)
  }

  const chaptersBySubjectId = new Map<string, ChapterTemplate[]>()
  for (const rel of subjectChapterRelations) {
    const chapter = chapterById.get(rel.toBlockId)
    if (!chapter) continue
    const list = chaptersBySubjectId.get(rel.fromBlockId) ?? []
    list.push({
      chapter,
      position: rel.position,
      topics: topicsByChapterId.get(chapter.id) ?? [],
    })
    chaptersBySubjectId.set(rel.fromBlockId, list)
  }

  return chaptersBySubjectId
}

export function buildSubjectWithRelationsForOverview({
  subject,
  weightage,
  isRequired = true,
  position = 0,
  chapterTemplates,
  testRecords,
  scheduledTests = [],
}: {
  subject: OverviewSubjectRow
  weightage: number
  isRequired?: boolean
  position?: number
  chapterTemplates: ChapterTemplate[]
  testRecords: BaseTestRecord[]
  scheduledTests?: ScheduledTest[]
}): SubjectWithRelations {
  const subjectProps =
    subject.properties && typeof subject.properties === "object"
      ? (subject.properties as Record<string, unknown>)
      : {}

  return {
    id: subject.id,
    name: subject.title,
    weightage,
    isRequired,
    expectedMarks: null,
    foundationLevel: normalizeFoundationLevel(
      subject.subjectDetails?.foundationLevel
    ),
    overallProgress: 0,
    learningProgress: 0,
    revisionProgress: 0,
    practiceProgress: 0,
    testProgress: 0,
    position,
    userId: "",
    createdAt: subject.createdAt,
    updatedAt: subject.updatedAt,
    tests: [],
    mockTests: [],
    testRecords,
    scheduledTests,
    progressPolicy: normalizeSubjectProgressPolicy(subjectProps),
    chapters: chapterTemplates.map(({ chapter, position: chapterPos, topics }, cIndex) => ({
      id: chapter.id,
      name: chapter.title,
      important: chapter.chapterDetails?.isImportant ?? false,
      overallProgress: 0,
      learningProgress: 0,
      revisionProgress: 0,
      practiceProgress: 0,
      testProgress: 0,
      position: chapterPos ?? cIndex,
      subjectId: subject.id,
      createdAt: chapter.createdAt,
      updatedAt: chapter.updatedAt,
      testRecords: testRecords.filter(
        (record) =>
          record.chapterId === chapter.id ||
          (record.targetChapterIds ?? []).includes(chapter.id)
      ),
      subject: null as unknown as SubjectWithRelations,
      topics: topics.map(({ topic, position: topicPos }, tIndex) => {
        const topProps =
          topic.properties && typeof topic.properties === "object"
            ? (topic.properties as Record<string, unknown>)
            : {}
        return {
          id: topic.id,
          name: topic.title,
          important: topic.topicDetails?.isImportant ?? false,
          learningStatus: Boolean(topProps.learningStatus),
          revisionCount:
            typeof topProps.revisionCount === "number"
              ? topProps.revisionCount
              : Number(topProps.revisionCount ?? 0) || 0,
          practiceCount:
            typeof topProps.practiceCount === "number"
              ? topProps.practiceCount
              : Number(topProps.practiceCount ?? 0) || 0,
          testCount:
            typeof topProps.testCount === "number"
              ? topProps.testCount
              : Number(topProps.testCount ?? 0) || 0,
          position: topicPos ?? tIndex,
          learningCompletedAt: topProps.learningCompletedAt
            ? new Date(String(topProps.learningCompletedAt))
            : null,
          lastRevised: topProps.lastRevised
            ? new Date(String(topProps.lastRevised))
            : null,
          lastPracticed: topProps.lastPracticed
            ? new Date(String(topProps.lastPracticed))
            : null,
          nextRevision: topProps.nextRevision
            ? new Date(String(topProps.nextRevision))
            : null,
          chapterId: chapter.id,
          createdAt: topic.createdAt,
          updatedAt: topic.updatedAt,
        }
      }),
    })),
  }
}

export function computeExamsOverviewProgressFromData({
  examIds,
  examSubjectRelations,
  subjects,
  subjectChapterRelations,
  chapters,
  chapterTopicRelations,
  topics,
  testRecords,
}: {
  examIds: string[]
  examSubjectRelations: OverviewExamSubjectRelationRow[]
  subjects: OverviewSubjectRow[]
  subjectChapterRelations: OverviewSubjectChapterRelationRow[]
  chapters: OverviewChapterRow[]
  chapterTopicRelations: OverviewChapterTopicRelationRow[]
  topics: OverviewTopicRow[]
  testRecords: OverviewTestRecordRow[]
}): Map<string, ExamProgressState> {
  const result = new Map<string, ExamProgressState>()
  if (examIds.length === 0) return result

  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]))
  const chapterTemplatesBySubjectId = buildChapterTemplatesBySubject({
    subjectChapterRelations,
    chapters,
    chapterTopicRelations,
    topics,
  })

  const examSubjectRelsByExamId = new Map<
    string,
    OverviewExamSubjectRelationRow[]
  >()
  for (const rel of examSubjectRelations) {
    if (!subjectById.has(rel.toBlockId)) continue
    const list = examSubjectRelsByExamId.get(rel.fromBlockId) ?? []
    list.push(rel)
    examSubjectRelsByExamId.set(rel.fromBlockId, list)
  }

  const testRecordsByExamAndSubject = new Map<string, BaseTestRecord[]>()
  for (const rawRecord of testRecords) {
    if (!rawRecord.subjectId) continue
    const normalized = normalizeOverviewTestRecord(rawRecord)
    const key = `${rawRecord.examId}:${rawRecord.subjectId}`
    const list = testRecordsByExamAndSubject.get(key) ?? []
    list.push(normalized)
    testRecordsByExamAndSubject.set(key, list)
  }

  for (const examId of examIds) {
    const relations = examSubjectRelsByExamId.get(examId) ?? []
    const subjectModels: SubjectWithRelations[] = []

    for (let index = 0; index < relations.length; index += 1) {
      const relation = relations[index]
      const subject = subjectById.get(relation.toBlockId)
      if (!subject) continue

      const weightageValue = relation.examSubject?.weightage
      const weightage =
        weightageValue !== null && weightageValue !== undefined
          ? Number(weightageValue)
          : 0

      subjectModels.push(
        buildSubjectWithRelationsForOverview({
          subject,
          weightage: Number.isFinite(weightage) ? weightage : 0,
          isRequired: relation.examSubject?.isRequired ?? true,
          position: relation.position ?? index,
          chapterTemplates: chapterTemplatesBySubjectId.get(subject.id) ?? [],
          testRecords:
            testRecordsByExamAndSubject.get(`${examId}:${subject.id}`) ?? [],
        })
      )
    }

    const dashboard = calculateDashboardProgress(subjectModels)
    if (dashboard.stats.topics.total === 0) {
      result.set(examId, {
        status: "no_syllabus",
        percent: null,
        subjectCount: dashboard.stats.subjects.total,
        topicCount: 0,
      })
      continue
    }

    result.set(examId, {
      status: "ready",
      percent: dashboard.overall,
      learningPercent: dashboard.learning,
      revisionPercent: dashboard.revision,
      practicePercent: dashboard.practice,
      testPercent: dashboard.test,
      subjectCount: dashboard.stats.subjects.total,
      topicCount: dashboard.stats.topics.total,
    })
  }

  return result
}
