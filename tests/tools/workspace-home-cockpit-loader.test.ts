// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import type {
  BaseTopic,
  SubjectWithRelations,
} from "@/types/progressapp/domain"

const NOW = new Date("2026-12-17T10:00:00.000Z")

const batchCalls: Array<{
  examIds: readonly string[]
  workspaceId: string
  installationId: string
  userId: string
}> = []

const queryLog = {
  examTake: null as number | null,
  attemptTake: null as number | null,
  testRecordTake: null as number | null,
  readyTestsTake: null as number | null,
  practiceSessionTake: null as number | null,
  scheduledTake: null as number | null,
  mcpWhere: null as unknown,
}

function makeSubject(
  id: string,
  name: string,
  weightage: number,
  topics: Array<{
    id: string
    name: string
    learned: boolean
    revisions?: number
    practices?: number
  }>
): SubjectWithRelations {
  const mappedTopics: BaseTopic[] = topics.map((t, index) => ({
    id: t.id,
    name: t.name,
    important: false,
    learningStatus: t.learned,
    revisionCount: t.revisions ?? 0,
    practiceCount: t.practices ?? 0,
    testCount: 0,
    position: index,
    learningCompletedAt: t.learned ? NOW : null,
    lastRevised: null,
    lastPracticed: null,
    nextRevision: null,
    chapterId: `${id}-ch-1`,
    createdAt: NOW,
    updatedAt: NOW,
  }))

  return {
    id,
    name,
    weightage,
    isRequired: true,
    expectedMarks: null,
    foundationLevel: "Beginner",
    overallProgress: 0,
    learningProgress: 0,
    revisionProgress: 0,
    practiceProgress: 0,
    testProgress: 0,
    position: 0,
    userId: "user-1",
    createdAt: NOW,
    updatedAt: NOW,
    chapterCount: 1,
    topicCount: mappedTopics.length,
    chapters: [
      {
        id: `${id}-ch-1`,
        name: `${name} Foundations`,
        important: true,
        overallProgress: 0,
        learningProgress: 0,
        revisionProgress: 0,
        practiceProgress: 0,
        testProgress: 0,
        position: 0,
        subjectId: id,
        createdAt: NOW,
        updatedAt: NOW,
        topicCount: mappedTopics.length,
        topics: mappedTopics,
        testRecords: [],
        subject: null as unknown as SubjectWithRelations,
      },
    ],
    tests: [],
    mockTests: [],
  }
}

const subjectsByExam: Record<string, SubjectWithRelations[]> = {
  "exam-1": [
    makeSubject("subj-1a", "Operating Systems", 60, [
      { id: "topic-1a-1", name: "Virtual Memory", learned: true, revisions: 3, practices: 3 },
      { id: "topic-1a-2", name: "CPU Scheduling", learned: false },
    ]),
    makeSubject("subj-1b", "Databases", 40, [
      { id: "topic-1b-1", name: "Indexing", learned: false },
    ]),
  ],
  "exam-2": [
    makeSubject("subj-2a", "Probability & Stats", 70, [
      { id: "topic-2a-1", name: "Bayes Theorem", learned: true, revisions: 3, practices: 3 },
    ]),
    makeSubject("subj-2b", "Linear Algebra", 30, [
      { id: "topic-2b-1", name: "Eigenvalues", learned: false },
    ]),
  ],
}

let mockedRole: "OWNER" | "VIEWER" = "OWNER"

mock.module("server-only", () => ({}))
mock.module("react", () => ({
  cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}))
mock.module("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
  redirect: () => {
    throw new Error("NEXT_REDIRECT")
  },
}))
mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({
    sub: "user-1",
    email: "learner@example.com",
  }),
}))
mock.module("@/lib/tools/definitions/exam-prep/dashboard-queries", () => ({
  getExamsDashboardSubjectsBatch: async (
    examIds: readonly string[],
    workspaceId: string,
    installationId: string,
    userId: string
  ) => {
    batchCalls.push({ examIds, workspaceId, installationId, userId })
    return {
      subjectsByExamId: new Map(
        examIds.map((id) => [id, subjectsByExam[id] ?? []])
      ),
      examTestRecordCounts: new Map<string, number>(),
    }
  },
}))
mock.module("@/lib/prisma", () => ({
  prisma: {
    workspace: {
      findFirst: async () => ({
        id: "ws-1",
        name: "GATE Study Space",
        slug: "gate-study",
        kind: "PERSONAL",
        members: [
          {
            role: mockedRole,
            user: { timezone: "Asia/Kolkata" },
          },
        ],
      }),
    },
    profile: {
      findUnique: async () => ({ displayName: "Harshit Raj sharma" }),
    },
    toolInstallation: {
      findMany: async () => [
        {
          id: "inst-exam-prep",
          toolDefinition: {
            key: "core.exam-prep",
            name: "Exam Prep",
            description: "Track syllabi",
            icon: "graduation-cap",
          },
        },
        {
          id: "inst-mock-tests",
          toolDefinition: {
            key: "core.mock-tests",
            name: "Assessments",
            description: "Practice tests",
            icon: "file-check",
          },
        },
      ],
    },
    progressEvidence: {
      findMany: async () => [],
    },
    questionPracticeLog: {
      findMany: async () => [],
    },
    blockRelation: {
      findMany: async () => [],
    },
    block: {
      findMany: async (args: {
        take?: number
        where?: { blockType?: { key?: string } }
      }) => {
        if (args.take === 6) {
          queryLog.examTake = args.take
        } else {
          return []
        }
        return [
          {
            id: "exam-1",
            title: "GATE CSIT",
            updatedAt: new Date("2026-12-17T08:00:00.000Z"),
            examDetails: {
              examCode: "CS",
              expectedStartDate: new Date("2027-02-06T00:00:00.000Z"),
              officialStartAt: null,
              scheduleStatus: "EXPECTED",
            },
          },
          {
            id: "exam-2",
            title: "GATE DA",
            updatedAt: new Date("2026-12-16T08:00:00.000Z"),
            examDetails: {
              examCode: "DA",
              expectedStartDate: new Date("2027-02-14T00:00:00.000Z"),
              officialStartAt: null,
              scheduleStatus: "ANNOUNCED",
            },
          },
        ]
      },
    },
    attempt: {
      findMany: async (args: {
        take?: number
        where?: { status?: string | { in?: string[] } }
      }) => {
        if (args.where?.status !== "EVALUATED") return []
        queryLog.attemptTake = args.take ?? null
        return [
          {
            id: "att-2",
            assessmentId: "paper-2",
            score: 19.34,
            maxScore: 30,
            evaluatedAt: new Date("2026-12-16T09:36:00.000Z"),
            startedAt: new Date("2026-12-16T09:00:00.000Z"),
            version: { title: "CS Mock #2" },
            assessment: {
              examBlockId: "exam-1",
              examBlock: { title: "GATE CSIT" },
              block: { title: "CS Mock #2" },
            },
          },
          {
            id: "att-1",
            assessmentId: "paper-1",
            score: 12,
            maxScore: 30,
            evaluatedAt: new Date("2026-12-03T09:37:00.000Z"),
            startedAt: new Date("2026-12-03T09:00:00.000Z"),
            version: { title: "DA Diagnostic" },
            assessment: {
              examBlockId: "exam-2",
              examBlock: { title: "GATE DA" },
              block: { title: "DA Diagnostic" },
            },
          },
        ]
      },
      findFirst: async () => null,
    },
    testRecord: {
      findMany: async (args: {
        take?: number
        where?: { OR?: unknown }
      }) => {
        if (args.where?.OR) return []
        queryLog.testRecordTake = args.take ?? null
        return [
          {
            id: "tr-1",
            title: "OS Deadlocks Drill",
            marksObtained: 18,
            totalMarks: 25,
            scope: "CHAPTER",
            examId: "exam-1",
            subjectId: "subj-1a",
            attemptedAt: new Date("2026-12-10T11:00:00.000Z"),
            createdAt: new Date("2026-12-10T11:00:00.000Z"),
            exam: { title: "GATE CSIT" },
            subject: { title: "Operating Systems" },
          },
          {
            id: "tr-2",
            title: "Bayes Theorem Quiz",
            marksObtained: 9,
            totalMarks: 10,
            scope: "SUBJECT",
            examId: "exam-2",
            subjectId: "subj-2a",
            attemptedAt: null,
            createdAt: new Date("2026-12-17T07:00:00.000Z"),
            exam: { title: "GATE DA" },
            subject: { title: "Probability & Stats" },
          },
        ]
      },
    },
    mcpConnection: {
      count: async (args: { where: unknown }) => {
        queryLog.mcpWhere = args.where
        return 2
      },
    },
    assessment: {
      findMany: async (args: { take?: number }) => {
        queryLog.readyTestsTake = args.take ?? null
        return [
          {
            blockId: "paper-drill-hidden",
            durationMinutes: 10,
            totalMarks: 10,
            blueprint: {
              drill: {
                parentAssessmentId: "11111111-1111-4111-8111-111111111111",
                categories: ["persistent_gap"],
                createdAt: NOW.toISOString(),
              },
            },
            block: { title: "Targeted Retry Drill", updatedAt: NOW },
            _count: { questions: 5 },
            attempts: [],
          },
          {
            blockId: "paper-taken-1",
            durationMinutes: 60,
            totalMarks: 100,
            blueprint: {},
            block: { title: "Already Taken Full Mock", updatedAt: NOW },
            _count: { questions: 30 },
            attempts: [{ id: "att-existing-1" }],
          },
          {
            blockId: "paper-new-mcp",
            durationMinutes: 15,
            totalMarks: 20,
            blueprint: {},
            block: { title: "MCP Weak-Topic Drill", updatedAt: NOW },
            _count: { questions: 5 },
            attempts: [],
          },
          {
            blockId: "paper-taken-2",
            durationMinutes: 45,
            totalMarks: 50,
            blueprint: {},
            block: { title: "Older Taken Test", updatedAt: NOW },
            _count: { questions: 20 },
            attempts: [{ id: "att-existing-2" }],
          },
          {
            blockId: "paper-new-2",
            durationMinutes: 20,
            totalMarks: 25,
            blueprint: {},
            block: { title: "Probability Quick Drill", updatedAt: NOW },
            _count: { questions: 10 },
            attempts: [],
          },
        ]
      },
    },
    practiceSession: {
      findMany: async (args: { take?: number }) => {
        queryLog.practiceSessionTake = args.take ?? null
        return [
          {
            id: "ps-active-1",
            title: "Morning Mixed Practice",
            note: "OS + DBMS",
            source: "AGENT",
            status: "ACTIVE",
            questionIds: [
              "22222222-2222-4222-8222-222222222222",
              "33333333-3333-4333-8333-333333333333",
            ],
            createdAt: NOW,
            completedAt: null,
            logs: [
              {
                questionId: "22222222-2222-4222-8222-222222222222",
                isCorrect: true,
              },
            ],
          },
        ]
      },
    },
    scheduledTest: {
      findMany: async (args: { take?: number }) => {
        queryLog.scheduledTake = args.take ?? null
        return [
          {
            id: "sched-1",
            title: "OS Chapter Quiz",
            scope: "CHAPTER",
            status: "SCHEDULED",
            scheduledFor: new Date("2026-12-20T00:00:00.000Z"),
            durationMinutes: 45,
            totalMarks: 50,
            examId: "exam-1",
            subjectId: "subj-1a",
            exam: { title: "GATE CSIT" },
            subject: { title: "Operating Systems" },
          },
        ]
      },
    },
  },
}))

const { getWorkspaceHome } = await import("@/lib/workspaces/workspace-home")

describe("getWorkspaceHome slim batched backend loader", () => {
  test("batches active exams once, merges CBT attempts + logged testRecords chronologically, and prioritizes untaken readyTests", async () => {
    batchCalls.length = 0
    mockedRole = "OWNER"

    const home = await getWorkspaceHome("gate-study")

    expect(queryLog.examTake).toBe(6)
    expect(queryLog.attemptTake).toBe(100)
    expect(queryLog.testRecordTake).toBe(100)
    expect(queryLog.readyTestsTake).toBe(12)
    expect(queryLog.practiceSessionTake).toBe(3)
    expect(queryLog.scheduledTake).toBe(4)
    expect(queryLog.mcpWhere).toEqual({
      workspaceId: "ws-1",
      userId: "user-1",
      revokedAt: null,
      providerRevokedAt: null,
    })

    // Single batched query across both exams
    expect(batchCalls).toEqual([
      {
        examIds: ["exam-1", "exam-2"],
        workspaceId: "ws-1",
        installationId: "inst-exam-prep",
        userId: "user-1",
      },
    ])

    expect(home.exams).toHaveLength(2)
    expect(home.exams[1]?.stageProgress.learning).toBe(70)
    expect(home.mcpStatus.activeConnections).toBe(2)

    // Unified trajectory merges CBT + TestRecord in chronological order (oldest -> newest)
    expect(home.trajectoryTests.map((t) => t.id)).toEqual([
      "att-1",
      "tr-1",
      "att-2",
      "tr-2",
    ])
    expect(home.trajectoryTests[0]).toMatchObject({
      source: "cbt",
      kind: "cbt",
      examId: "exam-2",
      percentage: 40,
      href: "/workspace/gate-study/assessments/attempts/att-1/analysis",
    })
    expect(home.trajectoryTests[1]).toMatchObject({
      source: "logged",
      kind: "chapter",
      examId: "exam-1",
      subjectTitle: "Operating Systems",
      percentage: 72,
      href: "/workspace/gate-study/exam-prep/exam-1/subjects/subj-1a",
    })
    expect(home.trajectoryTests[3]).toMatchObject({
      source: "logged",
      kind: "subject",
      percentage: 90,
    })

    // readyTests prioritizes untaken ("New") tests before already-taken tests
    // and excludes targeted drill assessments.
    expect(home.readyTests.map((t) => t.id)).toEqual([
      "paper-new-mcp",
      "paper-new-2",
      "paper-taken-1",
    ])
    expect(home.activePracticeSessions).toHaveLength(1)
    expect(home.activePracticeSessions[0]).toMatchObject({
      id: "ps-active-1",
      title: "Morning Mixed Practice",
      note: "OS + DBMS",
      source: "agent",
      status: "active",
      completedCount: 1,
      correctCount: 1,
      totalCount: 2,
      launchUrl: expect.stringContaining(
        "/workspace/gate-study/assessments/practice/ps-active-1"
      ),
      createdAt: NOW.toISOString(),
      completedAt: null,
    })
    expect(home.readyTests[0]?.isUntaken).toBe(true)
    expect(home.readyTests[0]?.href).toBe(
      "/assessments/start/gate-study/paper-new-mcp"
    )
    expect(home.readyTests[2]?.isUntaken).toBe(false)
    expect(home.scheduledTests.map((t) => t.id)).toEqual(["sched-1"])
  })

  test("routes VIEWER readyTests to read-only assessment detail pages", async () => {
    mockedRole = "VIEWER"
    const viewerHome = await getWorkspaceHome("gate-study")
    expect(viewerHome.readyTests[0]?.href).toBe(
      "/workspace/gate-study/assessments/paper-new-mcp"
    )
    mockedRole = "OWNER"
  })
})
