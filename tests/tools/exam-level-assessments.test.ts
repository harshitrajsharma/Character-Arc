// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { z } from "zod"
import { examAssessmentCreationHref } from "@/lib/tools/exam-prep/assessment-study-context"
import {
  assertAssessmentLinkOperation,
  buildCreateTestRecordSchema,
} from "@/lib/tools/exam-prep/exam-test-validation"
import type { ExamLevelAssessmentRow } from "@/lib/tools/exam-prep/linked-assessments"

const EXAM_ID = "11111111-1111-4111-8111-111111111111"
const SUBJECT_ID = "22222222-2222-4222-8222-222222222222"
const CHAPTER_ID = "33333333-3333-4333-8333-333333333333"
const WORKSPACE_ID = "ws-1"
const USER_ID = "user-1"
const INSTALL_ID = "install-mock-tests"

let activeInstallation: { id: string } | null = { id: INSTALL_ID }
let returnedRows: ExamLevelAssessmentRow[] = []
let lastFindManyArgs: Record<string, unknown> | null = null
let returnedTestRecords: Array<Record<string, unknown>> = []
let lastTestRecordArgs: Record<string, unknown> | null = null

mock.module("server-only", () => ({}))
mock.module("@/lib/workspaces/workspace-access", () => ({
  getWorkspaceIdentity: async () => ({
    id: WORKSPACE_ID,
    userId: USER_ID,
    role: "OWNER",
  }),
}))
mock.module("@/lib/prisma", () => ({
  prisma: {
    toolInstallation: {
      findFirst: async () => activeInstallation,
    },
    assessment: {
      findMany: async (args: Record<string, unknown>) => {
        lastFindManyArgs = args
        return returnedRows
      },
    },
    testRecord: {
      findMany: async (args: Record<string, unknown>) => {
        lastTestRecordArgs = args
        return returnedTestRecords
      },
    },
  },
}))

const {
  getExamLevelAssessmentData,
  getExamLevelExternalTestRecords,
  mapExamLevelAssessments,
} = await import("@/lib/tools/exam-prep/linked-assessments")

function makeRow(
  overrides: Partial<ExamLevelAssessmentRow> = {}
): ExamLevelAssessmentRow {
  return {
    blockId: "paper-exam-1",
    examBlockId: EXAM_ID,
    status: "PUBLISHED",
    durationMinutes: 180,
    totalMarks: 100,
    block: {
      title: "Full-Length Mock 1",
      revision: BigInt(3),
      status: "ACTIVE",
      archivedAt: null,
    },
    _count: { attempts: 2 },
    questions: [{ marks: 1 }, { marks: 2 }],
    attempts: [
      {
        id: "attempt-1",
        status: "EVALUATED",
        score: 64.5,
        maxScore: 100,
        startedAt: new Date("2026-12-01T10:00:00.000Z"),
        submittedAt: new Date("2026-12-01T13:00:00.000Z"),
      },
    ],
    ...overrides,
  }
}

beforeEach(() => {
  activeInstallation = { id: INSTALL_ID }
  returnedRows = []
  lastFindManyArgs = null
  returnedTestRecords = []
  lastTestRecordArgs = null
})

describe("exam-level assessment scoping", () => {
  test("mapExamLevelAssessments keeps only active papers linked directly to examId", () => {
    const rows: ExamLevelAssessmentRow[] = [
      makeRow({ blockId: "exam-mock", examBlockId: EXAM_ID }),
      makeRow({
        blockId: "subject-mock",
        examBlockId: SUBJECT_ID,
        block: { title: "Subject Test", revision: 1, status: "ACTIVE", archivedAt: null },
      }),
      makeRow({
        blockId: "chapter-drill",
        examBlockId: CHAPTER_ID,
        block: { title: "Chapter Drill", revision: 1, status: "ACTIVE", archivedAt: null },
      }),
      makeRow({
        blockId: "unlinked-paper",
        examBlockId: null,
        block: { title: "Standalone Paper", revision: 1, status: "ACTIVE", archivedAt: null },
      }),
      makeRow({
        blockId: "archived-status",
        examBlockId: EXAM_ID,
        status: "ARCHIVED",
      }),
      makeRow({
        blockId: "archived-block",
        examBlockId: EXAM_ID,
        block: {
          title: "Archived Block Paper",
          revision: 1,
          status: "ACTIVE",
          archivedAt: new Date("2026-12-02T00:00:00.000Z"),
        },
      }),
      makeRow({
        blockId: "deleted-block",
        examBlockId: EXAM_ID,
        block: {
          title: "Inactive Block Paper",
          revision: 1,
          status: "DELETED",
          archivedAt: null,
        },
      }),
    ]

    const mapped = mapExamLevelAssessments(EXAM_ID, rows)
    expect(mapped.map((item) => item.assessmentId)).toEqual(["exam-mock"])
    expect(mapped[0]).toEqual({
      assessmentId: "exam-mock",
      title: "Full-Length Mock 1",
      status: "PUBLISHED",
      durationMinutes: 180,
      linkage: "context",
      studyContextId: EXAM_ID,
      revision: 3,
      questionCount: 2,
      totalMarks: 3,
      attemptCount: 2,
      targetsWholeSubject: false,
      targetChapterIds: [],
      attempts: [
        {
          id: "attempt-1",
          status: "EVALUATED",
          score: 64.5,
          maxScore: 100,
          startedAt: "2026-12-01T10:00:00.000Z",
          submittedAt: "2026-12-01T13:00:00.000Z",
        },
      ],
    })
  })

  test("mapExamLevelAssessments falls back to assessment.totalMarks when paper has no questions", () => {
    const mapped = mapExamLevelAssessments(EXAM_ID, [
      makeRow({
        blockId: "draft-mock",
        status: "DRAFT",
        questions: [],
        totalMarks: "65",
        attempts: [],
        _count: { attempts: 0 },
      }),
    ])
    expect(mapped[0].questionCount).toBe(0)
    expect(mapped[0].totalMarks).toBe(65)
    expect(mapped[0].attemptCount).toBe(0)
  })

  test("getExamLevelAssessmentData returns unavailable without querying papers when Mock Tests is inactive", async () => {
    activeInstallation = null
    const data = await getExamLevelAssessmentData("my-ws", EXAM_ID)
    expect(data).toEqual({
      assessments: [],
      available: false,
      hasMore: false,
    })
    expect(lastFindManyArgs).toBeNull()
  })

  test("getExamLevelAssessmentData queries strictly for active examBlockId === examId papers and scopes attempts to user", async () => {
    returnedRows = [
      makeRow({ blockId: "exam-mock-1", examBlockId: EXAM_ID }),
      makeRow({ blockId: "subject-mock-leak", examBlockId: SUBJECT_ID }),
      makeRow({ blockId: "archived-leak", examBlockId: EXAM_ID, status: "ARCHIVED" }),
    ]

    const data = await getExamLevelAssessmentData("my-ws", EXAM_ID)
    expect(data.available).toBe(true)
    expect(data.hasMore).toBe(false)
    expect(data.assessments.map((a) => a.assessmentId)).toEqual(["exam-mock-1"])
    expect(lastFindManyArgs?.where).toEqual({
      workspaceId: WORKSPACE_ID,
      examBlockId: EXAM_ID,
      status: { not: "ARCHIVED" },
      block: {
        workspaceId: WORKSPACE_ID,
        status: "ACTIVE",
        archivedAt: null,
        originToolInstallationId: INSTALL_ID,
      },
    })
    const select = lastFindManyArgs?.select as Record<string, unknown>
    expect((select.attempts as Record<string, unknown>).where).toEqual({
      workspaceId: WORKSPACE_ID,
      userId: USER_ID,
    })
  })

  test("examAssessmentCreationHref builds an exam-scoped Mock Tests creation URL", () => {
    const url = new URL(
      examAssessmentCreationHref("my-ws", EXAM_ID),
      "https://example.test"
    )
    expect(url.pathname).toBe("/workspace/my-ws/assessments/new")
    expect(url.searchParams.get("fromExam")).toBe(EXAM_ID)
    expect(url.searchParams.get("fromSubject")).toBeNull()
  })

  test("getExamLevelExternalTestRecords queries strictly exam-level manual records (subjectId: null, chapterId: null)", async () => {
    const attemptedAt = new Date("2026-12-10T10:00:00.000Z")
    const createdAt = new Date("2026-12-10T10:05:00.000Z")
    returnedTestRecords = [
      {
        id: "rec-1",
        examId: EXAM_ID,
        subjectId: null,
        chapterId: null,
        scheduledTestId: null,
        scope: null,
        attemptedAt,
        title: "All-India Mock #1",
        marksObtained: "72.5",
        totalMarks: "100",
        summary: "Good pacing",
        createdAt,
        updatedAt: createdAt,
      },
    ]

    const records = await getExamLevelExternalTestRecords("my-ws", EXAM_ID)
    expect(lastTestRecordArgs?.where).toEqual({
      workspaceId: WORKSPACE_ID,
      userId: USER_ID,
      examId: EXAM_ID,
      subjectId: null,
      chapterId: null,
    })
    expect(lastTestRecordArgs?.orderBy).toEqual([
      { attemptedAt: "desc" },
      { createdAt: "desc" },
    ])
    expect(records).toEqual([
      {
        id: "rec-1",
        examId: EXAM_ID,
        subjectId: null,
        chapterId: null,
        scheduledTestId: null,
        scope: null,
        targetChapterIds: [],
        attemptedAt: "2026-12-10T10:00:00.000Z",
        title: "All-India Mock #1",
        marksObtained: 72.5,
        totalMarks: 100,
        summary: "Good pacing",
        createdAt: "2026-12-10T10:05:00.000Z",
        updatedAt: "2026-12-10T10:05:00.000Z",
      },
    ])
  })

  test("assertAssessmentLinkOperation enforces exam-level link and unlink ownership", () => {
    expect(() =>
      assertAssessmentLinkOperation({
        expectedRevision: 2,
        currentRevision: 2,
        currentExamBlockId: null,
        targetBlockId: EXAM_ID,
        operation: "link",
      })
    ).not.toThrow()

    expect(() =>
      assertAssessmentLinkOperation({
        expectedRevision: 2,
        currentRevision: 2,
        currentExamBlockId: SUBJECT_ID,
        targetBlockId: EXAM_ID,
        operation: "link",
      })
    ).toThrow(/already has a study context/)

    expect(() =>
      assertAssessmentLinkOperation({
        expectedRevision: 2,
        currentRevision: 2,
        currentExamBlockId: EXAM_ID,
        targetBlockId: EXAM_ID,
        operation: "unlink",
      })
    ).not.toThrow()

    expect(() =>
      assertAssessmentLinkOperation({
        expectedRevision: 2,
        currentRevision: 2,
        currentExamBlockId: SUBJECT_ID,
        targetBlockId: EXAM_ID,
        operation: "unlink",
      })
    ).toThrow(/not directly linked/)

    // Stale revision passes through to canonical idempotency replay
    expect(() =>
      assertAssessmentLinkOperation({
        expectedRevision: 2,
        currentRevision: 3,
        currentExamBlockId: SUBJECT_ID,
        targetBlockId: EXAM_ID,
        operation: "link",
      })
    ).not.toThrow()
  })

  test("buildCreateTestRecordSchema accepts exam-level records and rejects chapterId without subjectId", () => {
    const schema = buildCreateTestRecordSchema(z.string().min(1))

    expect(
      schema.safeParse({
        workspaceSlug: "my-ws",
        examId: EXAM_ID,
        subjectId: null,
        chapterId: null,
        title: "Full Exam Mock",
        marksObtained: 65.5,
        totalMarks: 100,
      }).success
    ).toBe(true)

    expect(
      schema.safeParse({
        workspaceSlug: "my-ws",
        examId: EXAM_ID,
        title: "Full Exam Mock (omitted ids)",
        marksObtained: 50,
        totalMarks: 100,
      }).success
    ).toBe(true)

    expect(
      schema.safeParse({
        workspaceSlug: "my-ws",
        examId: EXAM_ID,
        subjectId: null,
        chapterId: CHAPTER_ID,
        title: "Invalid chapter without subject",
        marksObtained: 10,
        totalMarks: 20,
      }).success
    ).toBe(false)

    expect(
      schema.safeParse({
        workspaceSlug: "my-ws",
        examId: EXAM_ID,
        subjectId: null,
        chapterId: null,
        title: "Marks overflow",
        marksObtained: 105,
        totalMarks: 100,
      }).success
    ).toBe(false)

    expect(
      schema.safeParse({
        workspaceSlug: "my-ws",
        examId: EXAM_ID,
        subjectId: SUBJECT_ID,
        chapterId: CHAPTER_ID,
        title: "Valid chapter test",
        marksObtained: 18,
        totalMarks: 20,
      }).success
    ).toBe(true)
  })
})
