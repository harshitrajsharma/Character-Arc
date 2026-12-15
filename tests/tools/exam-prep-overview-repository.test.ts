// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { beforeEach, describe, expect, mock, test } from "bun:test"

mock.module("server-only", () => ({}))

const workspaceId = "11111111-1111-4111-8111-111111111111"
const installationId = "22222222-2222-4222-8222-222222222222"
const userId = "33333333-3333-4333-8333-333333333333"
const otherUserId = "44444444-4444-4444-8444-444444444444"
const examId = "55555555-5555-4555-8555-555555555555"
const subjectId = "66666666-6666-4666-8666-666666666666"
const chapterId = "77777777-7777-4777-8777-777777777777"
const topicId = "88888888-8888-4888-8888-888888888888"

const now = new Date("2026-12-15T00:00:00.000Z")

let failProgressRelations = false
let testRecordRows: Array<Record<string, unknown>> = []
const recordedTestWhereClauses: Array<Record<string, unknown>> = []

const mockFindUniqueRelType = mock(async (args: { where: { key: string } }) => {
  const key = args.where.key
  if (key === "exam-prep.exam-has-subject") return { id: "rel-exam-subject" }
  if (key === "exam-prep.subject-has-chapter") return { id: "rel-subject-chapter" }
  if (key === "exam-prep.chapter-has-topic") return { id: "rel-chapter-topic" }
  return null
})

const mockFindManyBlocks = mock(async (args: Record<string, any>) => {
  const blockTypeKey = args.where?.blockType?.key
  if (blockTypeKey === "exam-prep.exam") {
    return [
      {
        id: examId,
        title: "GATE CSIT 2027",
        summary: "Exam summary",
        body: null,
        status: "ACTIVE",
        visibility: "PRIVATE",
        allowAgentAccess: true,
        schemaVersion: 1,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        originToolInstallationId: installationId,
        examDetails: {
          examCode: "CS",
          conductingBody: "IIT",
          durationMinutes: 180,
          totalMarks: 100,
          targetMarks: 75,
          expectedStartDate: new Date("2027-02-07T00:00:00.000Z"),
          officialStartAt: null,
          scheduleStatus: "CONFIRMED",
          timezone: "Asia/Kolkata",
          officialUrl: null,
        },
        userStates: [
          {
            blockId: examId,
            status: "ACTIVE",
            progressPercent: 99, // intentionally stale legacy value
            lastActivityAt: now,
          },
        ],
      },
    ]
  }
  if (blockTypeKey === "exam-prep.subject") {
    return [
      {
        id: subjectId,
        title: "Operating Systems",
        properties: {
          revisionTarget: 1,
          practiceTarget: 1,
          highYieldRevisionTarget: 1,
          highYieldPracticeTarget: 1,
          chapterTestTarget: 1,
          subjectTestTarget: 0,
        },
        status: "ACTIVE",
        archivedAt: null,
        originToolInstallationId: installationId,
        workspaceId,
        createdAt: now,
        updatedAt: now,
        subjectDetails: { foundationLevel: "MODERATE" },
      },
    ]
  }
  if (blockTypeKey === "exam-prep.chapter") {
    return [
      {
        id: chapterId,
        title: "Processes",
        properties: {},
        createdAt: now,
        updatedAt: now,
        chapterDetails: { isImportant: false },
      },
    ]
  }
  if (blockTypeKey === "exam-prep.topic") {
    return [
      {
        id: topicId,
        title: "Scheduling",
        properties: {
          learningStatus: true,
          revisionCount: 1,
          practiceCount: 1,
        },
        createdAt: now,
        updatedAt: now,
        topicDetails: { isImportant: false },
      },
    ]
  }
  return []
})

const mockFindManyRelations = mock(async (args: Record<string, any>) => {
  const relationTypeId = args.where?.relationTypeId
  if (relationTypeId === "rel-exam-subject") {
    if (failProgressRelations) {
      throw new Error("Simulated progress query outage")
    }
    return [
      {
        fromBlockId: examId,
        toBlockId: subjectId,
        position: 0,
        examSubject: { weightage: 100, isRequired: true },
      },
    ]
  }
  if (relationTypeId === "rel-subject-chapter") {
    return [{ fromBlockId: subjectId, toBlockId: chapterId, position: 0 }]
  }
  if (relationTypeId === "rel-chapter-topic") {
    return [{ fromBlockId: chapterId, toBlockId: topicId, position: 0 }]
  }
  return []
})

const mockFindManyTestRecords = mock(async (args: Record<string, any>) => {
  recordedTestWhereClauses.push(args.where)
  const expectedUserId = args.where?.userId
  return testRecordRows.filter((row) => row.userId === expectedUserId)
})

mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({ sub: userId }),
}))

mock.module("@/lib/prisma", () => ({
  prisma: {
    blockRelationType: { findUnique: mockFindUniqueRelType },
    block: { findMany: mockFindManyBlocks },
    blockRelation: { findMany: mockFindManyRelations },
    testRecord: { findMany: mockFindManyTestRecords },
  },
}))

const { getExamsOverview } = await import(
  "@/lib/tools/definitions/exam-prep/repository"
)

describe("Exam Prep overview repository progress & isolation", () => {
  beforeEach(() => {
    failProgressRelations = false
    recordedTestWhereClauses.length = 0
    testRecordRows = [
      {
        id: "99999999-9999-4999-8999-999999999991",
        workspaceId,
        userId: otherUserId, // must never leak into current learner progress
        examId,
        subjectId,
        chapterId,
        scheduledTestId: null,
        scope: "CHAPTER",
        marksObtained: 10,
        totalMarks: 10,
        attemptedAt: now,
        createdAt: now,
        updatedAt: now,
        targetChapters: [],
      },
    ]
  })

  test("derives progress from canonical topic and user-scoped test data instead of stale userBlockState", async () => {
    const resultWithoutUserTest = await getExamsOverview(
      workspaceId,
      "personal-ws",
      installationId
    )
    expect(resultWithoutUserTest.issue).toBeNull()
    expect(resultWithoutUserTest.exams).toHaveLength(1)
    expect(resultWithoutUserTest.exams[0]?.timezone).toBe("Asia/Kolkata")
    expect(resultWithoutUserTest.exams[0]?.progress.status).toBe("ready")
    // Stale userBlockState.progressPercent was 99, actual without learner test is learning(25)+rev(30)+practice(30) = 85%
    expect(resultWithoutUserTest.exams[0]?.progressPercent).toBe(85)
    expect(recordedTestWhereClauses[0]).toMatchObject({
      workspaceId,
      userId,
      examId: { in: [examId] },
      subjectId: { in: [subjectId] },
    })

    // Add current user's chapter test record -> reaches 100%
    testRecordRows.push({
      id: "99999999-9999-4999-8999-999999999992",
      workspaceId,
      userId,
      examId,
      subjectId,
      chapterId,
      scheduledTestId: null,
      scope: "CHAPTER",
      marksObtained: 10,
      totalMarks: 10,
      attemptedAt: now,
      createdAt: now,
      updatedAt: now,
      targetChapters: [],
    })

    const resultWithUserTest = await getExamsOverview(
      workspaceId,
      "personal-ws",
      installationId
    )
    expect(resultWithUserTest.exams[0]?.progress).toMatchObject({
      status: "ready",
      percent: 100,
    })
  })

  test("keeps exams navigable with unavailable progress when batched progress fails", async () => {
    failProgressRelations = true
    const result = await getExamsOverview(
      workspaceId,
      "personal-ws",
      installationId
    )
    expect(result.issue).toBeNull()
    expect(result.exams).toHaveLength(1)
    expect(result.exams[0]?.title).toBe("GATE CSIT 2027")
    expect(result.exams[0]?.progress).toEqual({
      status: "unavailable",
      percent: null,
    })
  })
})
