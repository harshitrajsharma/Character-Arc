// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import type {
  BaseTopic,
  SubjectWithRelations,
} from "@/types/progressapp/domain"

const NOW = new Date("2026-12-17T10:00:00.000Z")

const dashboardCalls: Array<{
  examId: string
  workspaceId: string
  installationId: string
  userId: string
}> = []

const queryLog = {
  examTake: null as number | null,
  attemptTake: null as number | null,
  scheduledTake: null as number | null,
  weakTopicsTake: null as number | null,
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
  getExamDashboardData: async (
    examId: string,
    workspaceId: string,
    installationId: string,
    userId: string
  ) => {
    dashboardCalls.push({ examId, workspaceId, installationId, userId })
    return subjectsByExam[examId] ?? []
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
            role: "OWNER",
            user: { timezone: "Asia/Kolkata" },
          },
        ],
      }),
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
    block: {
      findMany: async (args: { take?: number }) => {
        queryLog.examTake = args.take ?? null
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
      findMany: async (args: { take?: number }) => {
        queryLog.attemptTake = args.take ?? null
        // DB returns newest -> oldest
        return [
          {
            id: "att-3",
            assessmentId: "paper-3",
            workspaceId: "ws-1",
            score: 48,
            maxScore: 100,
            correctCount: 16,
            incorrectCount: 6,
            unansweredCount: 8,
            timeSpentSeconds: 2100,
            startedAt: new Date("2026-12-16T09:00:00.000Z"),
            submittedAt: new Date("2026-12-16T09:35:00.000Z"),
            evaluatedAt: new Date("2026-12-16T09:36:00.000Z"),
            version: { title: "CS Mock #3" },
            assessment: { workspaceId: "ws-1", block: { title: "CS Mock #3" } },
          },
          {
            id: "att-2",
            assessmentId: "paper-2",
            workspaceId: "ws-1",
            score: 64,
            maxScore: 100,
            correctCount: 20,
            incorrectCount: 4,
            unansweredCount: 6,
            timeSpentSeconds: 1900,
            startedAt: new Date("2026-12-10T09:00:00.000Z"),
            submittedAt: new Date("2026-12-10T09:32:00.000Z"),
            evaluatedAt: new Date("2026-12-10T09:33:00.000Z"),
            version: { title: "CS Mock #2" },
            assessment: { workspaceId: "ws-1", block: { title: "CS Mock #2" } },
          },
          {
            id: "att-1",
            assessmentId: "paper-1",
            workspaceId: "ws-1",
            score: 35,
            maxScore: 100,
            correctCount: 11,
            incorrectCount: 9,
            unansweredCount: 10,
            timeSpentSeconds: 2200,
            startedAt: new Date("2026-12-03T09:00:00.000Z"),
            submittedAt: new Date("2026-12-03T09:36:00.000Z"),
            evaluatedAt: new Date("2026-12-03T09:37:00.000Z"),
            version: { title: "CS Mock #1" },
            assessment: { workspaceId: "ws-1", block: { title: "CS Mock #1" } },
          },
        ]
      },
      findFirst: async () => null,
    },
    topicProgress: {
      findMany: async (args: { take?: number }) => {
        queryLog.weakTopicsTake = args.take ?? null
        return [
          {
            blockId: "topic-2b-1",
            proficiency: 28,
            confidence: 0.4,
            evidenceCount: 3,
            block: {
              title: "Eigenvalues",
              blockType: { key: "exam-prep.topic" },
            },
          },
          {
            blockId: "topic-1a-2",
            proficiency: 42,
            confidence: 0.5,
            evidenceCount: 2,
            block: {
              title: "CPU Scheduling",
              blockType: { key: "exam-prep.topic" },
            },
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
      findMany: async () => [],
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
          {
            id: "sched-2",
            title: "Linear Algebra Mock",
            scope: "SUBJECT",
            status: "SCHEDULED",
            scheduledFor: new Date("2026-12-22T00:00:00.000Z"),
            durationMinutes: 60,
            totalMarks: 100,
            examId: "exam-2",
            subjectId: "subj-2b",
            exam: { title: "GATE DA" },
            subject: { title: "Linear Algebra" },
          },
        ]
      },
    },
  },
}))

const { getWorkspaceHome } = await import("@/lib/workspaces/workspace-home")

describe("getWorkspaceHome cockpit backend loader", () => {
  test("selects requested exam, queries dashboard ONCE for active exam, orders attempts oldest->newest, and filters scheduled tests + MCP count", async () => {
    dashboardCalls.length = 0

    const selected = await getWorkspaceHome("gate-study", {
      selectedExamId: "exam-2",
    })

    // Strict bounded limits verified
    expect(queryLog.examTake).toBe(10)
    expect(queryLog.attemptTake).toBe(6)
    expect(queryLog.scheduledTake).toBe(12)
    expect(queryLog.weakTopicsTake).toBe(5)
    expect(queryLog.mcpWhere).toEqual({
      workspaceId: "ws-1",
      userId: "user-1",
      revokedAt: null,
      providerRevokedAt: null,
    })

    // getExamDashboardData called strictly once for selected exam-2
    expect(dashboardCalls).toEqual([
      {
        examId: "exam-2",
        workspaceId: "ws-1",
        installationId: "inst-exam-prep",
        userId: "user-1",
      },
    ])

    expect(selected.selectedExamId).toBe("exam-2")
    expect(selected.activeExam?.title).toBe("GATE DA")
    expect(selected.activeExam?.subjectCount).toBe(2)
    expect(selected.activeExam?.topicCount).toBe(2)
    expect(selected.mcpStatus.activeConnections).toBe(2)

    // Weighted exam progress: subj-2a (70% weightage) vs subj-2b (30% weightage)
    expect(selected.activeExam?.stageProgress.learning).toBe(70)
    expect(selected.activeExam?.overallProgress).toBeGreaterThan(0)

    // Trajectory ordered oldest -> newest while latestResult stays newest
    expect(selected.recentAttempts.map((a) => a.id)).toEqual([
      "att-1",
      "att-2",
      "att-3",
    ])
    expect(selected.latestResult?.id).toBe("att-3")

    // Scheduled tests prioritized to active exam-2
    expect(selected.scheduledTests.map((t) => t.id)).toEqual(["sched-2"])

    // Study queue includes latest low score review + exam-2 weak topic (Eigenvalues)
    expect(selected.studyQueue[0]?.stage).toBe("Test")
    expect(selected.studyQueue.some((item) => item.title.includes("Eigenvalues"))).toBe(true)
  })

  test("falls back to first exam when selectedExamId is missing or unrecognized", async () => {
    dashboardCalls.length = 0

    const fallback = await getWorkspaceHome("gate-study", {
      selectedExamId: "non-existent-exam",
    })

    expect(fallback.selectedExamId).toBe("exam-1")
    expect(fallback.activeExam?.title).toBe("GATE CSIT")
    expect(dashboardCalls.map((call) => call.examId)).toEqual(["exam-1"])
    expect(fallback.scheduledTests.map((t) => t.id)).toEqual(["sched-1"])
  })
})
