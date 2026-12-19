// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import type { Prisma } from "@/generated/prisma/client"
import { calculateSubjectProgress } from "@/lib/tools/exam-prep/calculations/progress"
import { isValidTestRecord } from "@/lib/tools/exam-prep/calculations/test-records"
import type {
  EvaluatedMockTestAttemptRow,
  MockTestEvidenceSubjectInput,
} from "@/lib/tools/exam-prep/mock-test-evidence"
import type { SubjectWithRelations } from "@/types/progressapp/domain"

mock.module("server-only", () => ({}))
mock.module("@/lib/prisma", () => ({ prisma: {} }))

const {
  getEvaluatedMockTestRecordsForSubjects,
  projectEvaluatedMockTestRecords,
} = await import("@/lib/tools/exam-prep/mock-test-evidence")

const WS_ID = "ws-1"
const USER_ID = "user-1"
const EXAM_ID = "exam-1"
const SUBJ_ID = "subj-1"
const CH_1 = "ch-1"
const CH_2 = "ch-2"
const CH_3 = "ch-3"
const CH_4 = "ch-4"
const CH_5 = "ch-5"
const CH_6 = "ch-6"
const CH_7 = "ch-7"
const TOPIC_1 = "topic-1"
const TOPIC_2 = "topic-2"
const STARTED = new Date("2026-12-10T09:00:00.000Z")
const SUBMITTED = new Date("2026-12-10T10:00:00.000Z")
const EVALUATED = new Date("2026-12-10T10:05:00.000Z")

const subjectInput: MockTestEvidenceSubjectInput = {
  examId: EXAM_ID,
  subjectId: SUBJ_ID,
  chapterIds: [CH_1, CH_2, CH_3, CH_4, CH_5, CH_6, CH_7],
  topicToChapterMap: new Map([
    [TOPIC_1, CH_1],
    [TOPIC_2, CH_2],
  ]),
}

function makeAttempt(
  overrides: Partial<EvaluatedMockTestAttemptRow> = {}
): EvaluatedMockTestAttemptRow {
  return {
    id: "att-1",
    status: "EVALUATED",
    score: 16,
    maxScore: 20,
    startedAt: STARTED,
    submittedAt: SUBMITTED,
    evaluatedAt: EVALUATED,
    assessment: {
      examBlockId: CH_1,
      status: "PUBLISHED",
      block: {
        title: "Chapter 1 Quiz",
        status: "ACTIVE",
        archivedAt: null,
      },
      questions: [],
    },
    ...overrides,
  }
}

describe("mock-test read-time evidence projection", () => {
  test("projects single-chapter evaluated mock test into 1/8 subject test progress and Avg Marks", () => {
    const projected = projectEvaluatedMockTestRecords({
      workspaceId: WS_ID,
      userId: USER_ID,
      subjects: [subjectInput],
      attempts: [makeAttempt({ id: "att-ch1", score: 16, maxScore: 20 })],
    })

    const records = projected.get(`${EXAM_ID}:${SUBJ_ID}`) ?? []
    expect(records).toHaveLength(1)
    expect(records[0]).toEqual({
      id: "mock-attempt:att-ch1",
      userId: USER_ID,
      workspaceId: WS_ID,
      examId: EXAM_ID,
      subjectId: SUBJ_ID,
      chapterId: CH_1,
      scheduledTestId: null,
      scope: "chapter",
      source: "mock-test",
      targetChapterIds: [CH_1],
      attemptedAt: SUBMITTED,
      title: "Chapter 1 Quiz",
      marksObtained: 16,
      totalMarks: 20,
      summary: null,
      createdAt: STARTED,
      updatedAt: EVALUATED,
    })

    const subject: SubjectWithRelations = {
      id: SUBJ_ID,
      name: "Algorithms",
      weightage: 10,
      expectedMarks: null,
      foundationLevel: "Beginner",
      overallProgress: 0,
      learningProgress: 0,
      revisionProgress: 0,
      practiceProgress: 0,
      testProgress: 0,
      position: 0,
      userId: USER_ID,
      createdAt: STARTED,
      updatedAt: STARTED,
      tests: [],
      mockTests: [],
      testRecords: records,
      chapters: subjectInput.chapterIds.map((id, position) => ({
        id,
        name: `Chapter ${position + 1}`,
        important: false,
        overallProgress: 0,
        learningProgress: 0,
        revisionProgress: 0,
        practiceProgress: 0,
        testProgress: 0,
        position,
        subjectId: SUBJ_ID,
        createdAt: STARTED,
        updatedAt: STARTED,
        topics: [],
        testRecords: records.filter(
          (record) =>
            record.chapterId === id || record.targetChapterIds?.includes(id)
        ),
        subject: null as unknown as SubjectWithRelations,
      })),
    }

    const progress = calculateSubjectProgress(subject)
    expect(progress.testEvidence.completedRecords).toBe(1)
    expect(progress.testEvidence.targetRecords).toBe(8)
    expect(progress.expectedMarksEvidence.percentage).toBe(80)
  })

  test("maps multi-chapter topic targets and whole-subject links accurately", () => {
    const projected = projectEvaluatedMockTestRecords({
      workspaceId: WS_ID,
      userId: USER_ID,
      subjects: [subjectInput],
      attempts: [
        makeAttempt({
          id: "att-multi",
          assessment: {
            examBlockId: null,
            status: "PUBLISHED",
            block: { title: "Ch1 + Ch2 Mixed", status: "ACTIVE", archivedAt: null },
            questions: [
              { question: { targets: [{ blockId: TOPIC_1 }] } },
              { question: { targets: [{ blockId: CH_1 }] } },
              { question: { targets: [{ blockId: TOPIC_2 }] } },
            ],
          },
        }),
        makeAttempt({
          id: "att-subject",
          assessment: {
            examBlockId: SUBJ_ID,
            status: "PUBLISHED",
            block: { title: "Full Subject Mock", status: "ACTIVE", archivedAt: null },
            questions: [{ question: { targets: [{ blockId: CH_1 }] } }],
          },
        }),
      ],
    })

    const records = projected.get(`${EXAM_ID}:${SUBJ_ID}`) ?? []
    expect(records).toHaveLength(2)
    expect(records[0]).toMatchObject({
      id: "mock-attempt:att-multi",
      scope: "multi-chapter",
      chapterId: null,
      targetChapterIds: [CH_1, CH_2],
    })
    expect(records[1]).toMatchObject({
      id: "mock-attempt:att-subject",
      scope: "subject",
      chapterId: null,
      targetChapterIds: [],
    })
  })

  test("clamps negative GATE net score to 0 and over-max score to totalMarks so isValidTestRecord passes", () => {
    const projected = projectEvaluatedMockTestRecords({
      workspaceId: WS_ID,
      userId: USER_ID,
      subjects: [subjectInput],
      attempts: [
        makeAttempt({ id: "att-neg", score: -1.33, maxScore: 10 }),
        makeAttempt({ id: "att-over", score: 12, maxScore: 10 }),
      ],
    })

    const records = projected.get(`${EXAM_ID}:${SUBJ_ID}`) ?? []
    expect(records).toHaveLength(2)
    expect(records[0].marksObtained).toBe(0)
    expect(records[0].totalMarks).toBe(10)
    expect(isValidTestRecord(records[0])).toBe(true)
    expect(records[1].marksObtained).toBe(10)
    expect(isValidTestRecord(records[1])).toBe(true)
  })

  test("excludes IN_PROGRESS, SUBMITTED, ARCHIVED assessments, archived blocks, and zero maxScore", () => {
    const projected = projectEvaluatedMockTestRecords({
      workspaceId: WS_ID,
      userId: USER_ID,
      subjects: [subjectInput],
      attempts: [
        makeAttempt({ id: "att-in-prog", status: "IN_PROGRESS" }),
        makeAttempt({ id: "att-sub", status: "SUBMITTED" }),
        makeAttempt({ id: "att-zero-max", maxScore: 0 }),
        makeAttempt({
          id: "att-archived-paper",
          assessment: {
            examBlockId: CH_1,
            status: "ARCHIVED",
            block: { title: "Archived Paper", status: "ACTIVE", archivedAt: null },
            questions: [],
          },
        }),
        makeAttempt({
          id: "att-archived-block",
          assessment: {
            examBlockId: CH_1,
            status: "PUBLISHED",
            block: { title: "Archived Block", status: "ACTIVE", archivedAt: EVALUATED },
            questions: [],
          },
        }),
        makeAttempt({
          id: "att-unrelated",
          assessment: {
            examBlockId: "other-exam-block",
            status: "PUBLISHED",
            block: { title: "Other Exam", status: "ACTIVE", archivedAt: null },
            questions: [],
          },
        }),
      ],
    })

    expect(projected.get(`${EXAM_ID}:${SUBJ_ID}`)).toBeUndefined()
  })

  test("getEvaluatedMockTestRecordsForSubjects short-circuits when core.mock-tests is inactive and filters strictly when active", async () => {
    let attemptCalls = 0
    let lastWhere: Record<string, unknown> | null = null

    const inactiveDb = {
      toolInstallation: { findFirst: async () => null },
      attempt: {
        findMany: async () => {
          attemptCalls += 1
          return []
        },
      },
    } as unknown as Prisma.TransactionClient

    const empty = await getEvaluatedMockTestRecordsForSubjects({
      workspaceId: WS_ID,
      userId: USER_ID,
      subjects: [subjectInput],
      db: inactiveDb,
    })
    expect(empty.size).toBe(0)
    expect(attemptCalls).toBe(0)

    const activeDb = {
      toolInstallation: { findFirst: async () => ({ id: "inst-mock" }) },
      attempt: {
        findMany: async (args: { where: Record<string, unknown> }) => {
          attemptCalls += 1
          lastWhere = args.where
          return [makeAttempt({ id: "att-live", score: 15, maxScore: 20 })]
        },
      },
    } as unknown as Prisma.TransactionClient

    const result = await getEvaluatedMockTestRecordsForSubjects({
      workspaceId: WS_ID,
      userId: USER_ID,
      subjects: [subjectInput],
      db: activeDb,
    })
    expect(attemptCalls).toBe(1)
    expect(lastWhere).toMatchObject({
      workspaceId: WS_ID,
      userId: USER_ID,
      status: "EVALUATED",
      assessment: {
        workspaceId: WS_ID,
        status: { not: "ARCHIVED" },
        block: {
          workspaceId: WS_ID,
          status: "ACTIVE",
          archivedAt: null,
          originToolInstallationId: "inst-mock",
        },
      },
    })
    expect(result.get(`${EXAM_ID}:${SUBJ_ID}`)?.map((r) => r.id)).toEqual([
      "mock-attempt:att-live",
    ])
  })
})
