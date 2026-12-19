// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import type { Prisma } from "@/generated/prisma/client"

mock.module("server-only", () => ({}))
const { getExamDashboardData } = await import(
  "@/lib/tools/definitions/exam-prep/dashboard-queries"
)

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const INSTALLATION_ID = "22222222-2222-4222-8222-222222222222"
const EXAM_ID = "33333333-3333-4333-8333-333333333333"
const USER_ID = "44444444-4444-4444-8444-444444444444"

const SUBJ_1 = "55555555-5555-4555-8555-555555555551"
const SUBJ_2 = "55555555-5555-4555-8555-555555555552"
const SUBJ_ARCHIVED = "55555555-5555-4555-8555-555555555553"
const CHAP_1 = "66666666-6666-4666-8666-666666666661"
const CHAP_2 = "66666666-6666-4666-8666-666666666662"
const TOP_1 = "77777777-7777-4777-8777-777777777771"
const TOP_2 = "77777777-7777-4777-8777-777777777772"

const REL_TYPE_IDS: Record<string, string> = {
  "exam-prep.exam-has-subject": "rel-exam-has-subject",
  "exam-prep.subject-has-chapter": "rel-subject-has-chapter",
  "exam-prep.chapter-has-topic": "rel-chapter-has-topic",
}

const NOW = new Date("2026-12-10T10:00:00.000Z")

type MockDbOptions = {
  subjectsRels: Array<Record<string, unknown>>
  chaptersRels?: Array<Record<string, unknown>>
  topicsRels?: Array<Record<string, unknown>>
  testRecords?: Array<Record<string, unknown>>
  scheduledTests?: Array<Record<string, unknown>>
}

function createMockDb(options: MockDbOptions) {
  const relationFindManyCalls: Array<Record<string, unknown>> = []
  const blockFindManyCalls: Array<Record<string, unknown>> = []
  const testRecordFindManyCalls: Array<Record<string, unknown>> = []
  const scheduledTestFindManyCalls: Array<Record<string, unknown>> = []

  const db = {
    blockRelationType: {
      findUnique: async (args: { where: { key: string } }) => ({
        id: REL_TYPE_IDS[args.where.key] ?? "rel-unknown",
      }),
    },
    block: {
      findMany: async (args: Record<string, unknown>) => {
        blockFindManyCalls.push(args)
        return []
      },
    },
    blockRelation: {
      findMany: async (args: { where: { relationTypeId: string } } & Record<string, unknown>) => {
        relationFindManyCalls.push(args)
        if (args.where.relationTypeId === REL_TYPE_IDS["exam-prep.exam-has-subject"]) {
          return options.subjectsRels
        }
        if (args.where.relationTypeId === REL_TYPE_IDS["exam-prep.subject-has-chapter"]) {
          return options.chaptersRels ?? []
        }
        if (args.where.relationTypeId === REL_TYPE_IDS["exam-prep.chapter-has-topic"]) {
          return options.topicsRels ?? []
        }
        return []
      },
    },
    testRecord: {
      findMany: async (args: Record<string, unknown>) => {
        testRecordFindManyCalls.push(args)
        return options.testRecords ?? []
      },
    },
    scheduledTest: {
      findMany: async (args: Record<string, unknown>) => {
        scheduledTestFindManyCalls.push(args)
        return options.scheduledTests ?? []
      },
    },
    toolInstallation: {
      findFirst: async () => null,
    },
  }

  return {
    db: db as unknown as Prisma.TransactionClient,
    relationFindManyCalls,
    blockFindManyCalls,
    testRecordFindManyCalls,
    scheduledTestFindManyCalls,
  }
}

describe("getExamDashboardData collapsed queries", () => {
  test("selects toBlock inline without block.findMany and preserves ordering, eligibility, and record mapping", async () => {
    const {
      db,
      relationFindManyCalls,
      blockFindManyCalls,
      testRecordFindManyCalls,
      scheduledTestFindManyCalls,
    } = createMockDb({
      subjectsRels: [
        {
          toBlockId: SUBJ_2,
          position: 0,
          examSubject: { weightage: 40, isRequired: true },
          toBlock: {
            id: SUBJ_2,
            title: "Algorithms",
            properties: {},
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: INSTALLATION_ID,
            workspaceId: WORKSPACE_ID,
            createdAt: NOW,
            updatedAt: NOW,
            subjectDetails: { foundationLevel: "ADVANCED" },
          },
        },
        {
          // Simulate an ineligible block that leaked past where-clause
          toBlockId: SUBJ_ARCHIVED,
          position: 1,
          examSubject: { weightage: 10, isRequired: false },
          toBlock: {
            id: SUBJ_ARCHIVED,
            title: "Archived Subject",
            properties: {},
            status: "ACTIVE",
            archivedAt: NOW,
            originToolInstallationId: INSTALLATION_ID,
            workspaceId: WORKSPACE_ID,
            createdAt: NOW,
            updatedAt: NOW,
            subjectDetails: { foundationLevel: "BEGINNER" },
          },
        },
        {
          toBlockId: SUBJ_1,
          position: 2,
          examSubject: { weightage: 60, isRequired: false },
          toBlock: {
            id: SUBJ_1,
            title: "Operating Systems",
            properties: {},
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: INSTALLATION_ID,
            workspaceId: WORKSPACE_ID,
            createdAt: NOW,
            updatedAt: NOW,
            subjectDetails: { foundationLevel: "MODERATE" },
          },
        },
      ],
      chaptersRels: [
        {
          fromBlockId: SUBJ_2,
          toBlockId: CHAP_1,
          position: 0,
          toBlock: {
            id: CHAP_1,
            title: "Graph Search",
            properties: {},
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: INSTALLATION_ID,
            workspaceId: WORKSPACE_ID,
            createdAt: NOW,
            updatedAt: NOW,
            chapterDetails: { isImportant: true },
          },
        },
        {
          fromBlockId: SUBJ_1,
          toBlockId: CHAP_2,
          position: 0,
          toBlock: {
            id: CHAP_2,
            title: "CPU Scheduling",
            properties: {},
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: INSTALLATION_ID,
            workspaceId: WORKSPACE_ID,
            createdAt: NOW,
            updatedAt: NOW,
            chapterDetails: { isImportant: false },
          },
        },
      ],
      topicsRels: [
        {
          fromBlockId: CHAP_1,
          toBlockId: TOP_1,
          position: 0,
          toBlock: {
            id: TOP_1,
            title: "Dijkstra",
            properties: {
              learningStatus: true,
              revisionCount: 2,
              practiceCount: 1,
              testCount: 1,
              learningCompletedAt: "2026-12-08T10:00:00.000Z",
            },
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: INSTALLATION_ID,
            workspaceId: WORKSPACE_ID,
            createdAt: NOW,
            updatedAt: NOW,
            topicDetails: { isImportant: true },
          },
        },
        {
          fromBlockId: CHAP_2,
          toBlockId: TOP_2,
          position: 0,
          toBlock: {
            id: TOP_2,
            title: "Round Robin",
            properties: {
              learningStatus: false,
              revisionCount: 0,
              practiceCount: 0,
              testCount: 0,
            },
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: INSTALLATION_ID,
            workspaceId: WORKSPACE_ID,
            createdAt: NOW,
            updatedAt: NOW,
            topicDetails: { isImportant: false },
          },
        },
      ],
      testRecords: [
        {
          id: "rec-1",
          workspaceId: WORKSPACE_ID,
          examId: EXAM_ID,
          subjectId: SUBJ_2,
          chapterId: null,
          userId: USER_ID,
          scope: "MULTI_CHAPTER",
          marksObtained: "18",
          totalMarks: "20",
          attemptedAt: NOW,
          createdAt: NOW,
          updatedAt: NOW,
          targetChapters: [{ chapterId: CHAP_1 }],
        },
      ],
      scheduledTests: [
        {
          id: "sched-1",
          examId: EXAM_ID,
          subjectId: SUBJ_2,
          title: "Graphs Quiz",
          scope: "CHAPTER",
          status: "SCHEDULED",
          scheduledFor: new Date("2026-12-20T00:00:00.000Z"),
          durationMinutes: 45,
          totalMarks: 25,
          notes: null,
          revision: 1,
          rescheduleCount: 0,
          completedAt: null,
          cancelledAt: null,
          cancellationReason: null,
          chapters: [{ chapterId: CHAP_1 }],
          testRecord: { id: "rec-1" },
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    })

    const result = await getExamDashboardData(
      EXAM_ID,
      WORKSPACE_ID,
      INSTALLATION_ID,
      USER_ID,
      db
    )

    // Zero separate block.findMany calls
    expect(blockFindManyCalls).toHaveLength(0)

    // 3 blockRelation hops + 2 parallel evidence queries (5 queries after relType cache)
    expect(relationFindManyCalls).toHaveLength(3)
    expect(testRecordFindManyCalls).toHaveLength(1)
    expect(scheduledTestFindManyCalls).toHaveLength(1)

    // Hop 1 enforces active subject filters on toBlock inline
    expect(relationFindManyCalls[0]?.where).toMatchObject({
      workspaceId: WORKSPACE_ID,
      fromBlockId: EXAM_ID,
      relationTypeId: "rel-exam-has-subject",
      toBlock: {
        workspaceId: WORKSPACE_ID,
        status: "ACTIVE",
        archivedAt: null,
        blockType: { key: "exam-prep.subject" },
        originToolInstallationId: INSTALLATION_ID,
      },
    })

    // Hop 2 only queries eligible subjectIds and enforces DASHBOARD_RECORD_WINDOW = 500
    expect(relationFindManyCalls[1]?.where).toMatchObject({
      fromBlockId: { in: [SUBJ_2, SUBJ_1] },
      relationTypeId: "rel-subject-has-chapter",
      toBlock: {
        workspaceId: WORKSPACE_ID,
        status: "ACTIVE",
        archivedAt: null,
        blockType: { key: "exam-prep.chapter" },
        originToolInstallationId: INSTALLATION_ID,
      },
    })
    expect(testRecordFindManyCalls[0]).toMatchObject({
      take: 500,
      where: { subjectId: { in: [SUBJ_2, SUBJ_1] } },
    })
    expect(scheduledTestFindManyCalls[0]).toMatchObject({
      take: 500,
      where: { subjectId: { in: [SUBJ_2, SUBJ_1] } },
    })

    // Hop 3 queries topic edges inline with active topic filters
    expect(relationFindManyCalls[2]?.where).toMatchObject({
      fromBlockId: { in: [CHAP_1, CHAP_2] },
      relationTypeId: "rel-chapter-has-topic",
      toBlock: {
        workspaceId: WORKSPACE_ID,
        status: "ACTIVE",
        archivedAt: null,
        blockType: { key: "exam-prep.topic" },
        originToolInstallationId: INSTALLATION_ID,
      },
    })

    // Archived subject omitted, remaining subjects in relation position order
    expect(result.map((subject) => subject.id)).toEqual([SUBJ_2, SUBJ_1])
    expect(result[0]?.foundationLevel).toBe("Moderate")
    expect(result[0]?.overallProgress).toBeGreaterThan(0)
    expect(result[0]?.weightage).toBe(40)
    expect(result[0]?.position).toBe(0)
    expect(result[0]?.chapters[0]?.topics[0]?.name).toBe("Dijkstra")
    expect(result[0]?.chapters[0]?.topics[0]?.learningStatus).toBe(true)
    expect(result[0]?.chapters[0]?.topics[0]?.learningCompletedAt).toEqual(
      new Date("2026-12-08T10:00:00.000Z")
    )
    expect(result[0]?.testRecords?.[0]?.marksObtained).toBe(18)
    expect(result[0]?.testRecords?.[0]?.targetChapterIds).toEqual([CHAP_1])
    expect(result[0]?.chapters[0]?.testRecords).toHaveLength(1)
    expect(result[0]?.scheduledTests?.[0]?.scheduledFor).toBe("2026-12-20")
    expect(result[0]?.scheduledTests?.[0]?.testRecordId).toBe("rec-1")

    expect(result[1]?.foundationLevel).toBe("Beginner")
    expect(result[1]?.overallProgress).toBe(0)
    expect(result[1]?.isRequired).toBe(false)
    expect(result[1]?.position).toBe(2)
    expect(result[1]?.chapters[0]?.topics[0]?.name).toBe("Round Robin")
  })

  test("skips Hop 3 topic query when chaptersRels is empty", async () => {
    const {
      db,
      relationFindManyCalls,
      blockFindManyCalls,
      testRecordFindManyCalls,
      scheduledTestFindManyCalls,
    } = createMockDb({
      subjectsRels: [
        {
          toBlockId: SUBJ_1,
          position: 0,
          examSubject: { weightage: 100, isRequired: true },
          toBlock: {
            id: SUBJ_1,
            title: "Computer Networks",
            properties: {},
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: INSTALLATION_ID,
            workspaceId: WORKSPACE_ID,
            createdAt: NOW,
            updatedAt: NOW,
            subjectDetails: { foundationLevel: "BEGINNER" },
          },
        },
      ],
      chaptersRels: [],
    })

    const result = await getExamDashboardData(
      EXAM_ID,
      WORKSPACE_ID,
      INSTALLATION_ID,
      USER_ID,
      db
    )

    expect(blockFindManyCalls).toHaveLength(0)
    expect(relationFindManyCalls).toHaveLength(2)
    expect(testRecordFindManyCalls).toHaveLength(1)
    expect(scheduledTestFindManyCalls).toHaveLength(1)
    expect(result).toHaveLength(1)
    expect(result[0]?.chapters).toEqual([])
  })

  test("skips Hop 2 and Hop 3 when exam has zero eligible subjects", async () => {
    const {
      db,
      relationFindManyCalls,
      blockFindManyCalls,
      testRecordFindManyCalls,
      scheduledTestFindManyCalls,
    } = createMockDb({
      subjectsRels: [],
    })

    const result = await getExamDashboardData(
      EXAM_ID,
      WORKSPACE_ID,
      INSTALLATION_ID,
      USER_ID,
      db
    )

    expect(result).toEqual([])
    expect(blockFindManyCalls).toHaveLength(0)
    expect(relationFindManyCalls).toHaveLength(1)
    expect(testRecordFindManyCalls).toHaveLength(0)
    expect(scheduledTestFindManyCalls).toHaveLength(0)
  })
})
