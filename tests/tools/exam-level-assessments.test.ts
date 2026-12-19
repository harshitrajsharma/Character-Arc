// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { examAssessmentCreationHref } from "@/lib/tools/exam-prep/assessment-study-context"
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
  },
}))

const { getExamLevelAssessmentData, mapExamLevelAssessments } = await import(
  "@/lib/tools/exam-prep/linked-assessments"
)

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
})
