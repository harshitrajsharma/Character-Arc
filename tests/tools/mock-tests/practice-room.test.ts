// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { readFileSync } from "node:fs"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ReadyPracticeSessionsStrip } from "@/components/tools/mock-tests/dashboard/ready-practice-sessions-strip"
import { EvidenceSourceType } from "@/generated/prisma/client"
import { validateToolActionInput } from "@/lib/tools/action-contract"
import {
  mockTestsPracticeRoomManifest,
  mockTestsQuestionTagsManifest,
  mockTestsRecentActivityManifest,
} from "@/lib/tools/definitions/mock-tests/manifest"
import { appendExamPrepActivityEvidence } from "@/lib/tools/exam-prep/activity-log"
import {
  getRecentStudyActivity,
  resolveRecentActivityWindow,
} from "@/lib/workspaces/study-timeline"
import {
  rebuildTopicProgressForBlocks,
  writeAttemptEvidence,
  writePracticeEvidence,
} from "@/lib/tools/definitions/mock-tests/calculations/evidence"
import {
  buildDefaultPracticeTitle,
  clampPracticeLimit,
  selectPracticeQuestionIds,
  type PracticeCandidateQuestion,
  type PracticeQuestionHistory,
} from "@/lib/tools/mock-tests/practice-selection"
import {
  adjustPracticeTopicCount,
  createPracticeSession,
  getPracticeInsights,
  getPracticeSessionDetail,
  listPracticeSessions,
  submitPracticeCheck,
} from "@/lib/tools/mock-tests/practice-service"

mock.module("server-only", () => ({}))

const WS_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const BLOCK_A = "33333333-3333-4333-8333-333333333333"
const BLOCK_B = "44444444-4444-4444-8444-444444444444"
const Q1 = "55555555-5555-4555-8555-555555555551"
const Q2 = "55555555-5555-4555-8555-555555555552"
const Q3 = "55555555-5555-4555-8555-555555555553"
const Q4 = "55555555-5555-4555-8555-555555555554"
const Q5 = "55555555-5555-4555-8555-555555555555"

const candidates: PracticeCandidateQuestion[] = [
  {
    id: Q1,
    kind: "SINGLE_CHOICE",
    difficulty: 2,
    metadata: { source: { isPyq: true, exam: "GATE CSIT", year: 2024 }, tags: ["tricky", "nptel-mock"] },
    targets: [{ blockId: BLOCK_A, isPrimary: true }],
    createdAtMs: 500,
  },
  {
    id: Q2,
    kind: "NUMERIC",
    difficulty: 3,
    metadata: { source: { isPyq: false, label: "Quiz 1" }, tags: ["formula-based"] },
    targets: [{ blockId: BLOCK_A, isPrimary: true }],
    createdAtMs: 400,
  },
  {
    id: Q3,
    kind: "SINGLE_CHOICE",
    difficulty: 2,
    metadata: { source: { isPyq: true, exam: "GATE CSIT", year: 2023 }, tags: ["tricky"] },
    targets: [{ blockId: BLOCK_B, isPrimary: true }],
    createdAtMs: 300,
  },
  {
    id: Q4,
    kind: "MULTIPLE_CHOICE",
    difficulty: 4,
    metadata: { tags: ["formula-based"] },
    targets: [{ blockId: BLOCK_B, isPrimary: true }],
    createdAtMs: 200,
  },
  {
    id: Q5,
    kind: "TRUE_FALSE",
    difficulty: 1,
    metadata: {},
    targets: [],
    createdAtMs: 100,
  },
]

describe("Practice Room selection and interleaving", () => {
  test("interleaved order mixes primary target blocks round-robin", () => {
    const ids = selectPracticeQuestionIds(candidates, {
      order: "interleaved",
      limit: 5,
    })
    // BLOCK_A (Q1, Q2) and BLOCK_B (Q3, Q4) alternate before unlinked Q5
    expect(ids).toEqual([Q1, Q3, Q2, Q4, Q5])
  })

  test("filters by allowedBlockIds, PYQ, normalized tags, difficulties, kinds, and historyStatus", () => {
    const history = new Map<string, PracticeQuestionHistory>([
      [Q1, { attempts: 2, misses: 1, lastIsCorrect: true, lastMissedAtMs: 10 }],
      [Q3, { attempts: 1, misses: 1, lastIsCorrect: false, lastMissedAtMs: 50 }],
    ])

    expect(
      selectPracticeQuestionIds(
        candidates,
        { pyq: "PYQ", tags: [" TRICKY "] },
        { allowedBlockIds: new Set([BLOCK_A, BLOCK_B]) }
      )
    ).toEqual([Q1, Q3])

    expect(
      selectPracticeQuestionIds(
        candidates,
        { pyq: "NON_PYQ" },
        { allowedBlockIds: new Set([BLOCK_A, BLOCK_B]) }
      )
    ).toEqual([Q2, Q4])

    expect(
      selectPracticeQuestionIds(
        candidates,
        { historyStatus: "wrong_before" },
        { historyByQuestion: history }
      )
    ).toEqual([Q3])

    expect(
      selectPracticeQuestionIds(
        candidates,
        { historyStatus: "mastered" },
        { historyByQuestion: history }
      )
    ).toEqual([Q1])

    expect(
      selectPracticeQuestionIds(
        candidates,
        { historyStatus: "unseen", kinds: ["NUMERIC", "TRUE_FALSE"] },
        { historyByQuestion: history }
      )
    ).toEqual([Q2, Q5])

    expect(
      selectPracticeQuestionIds(candidates, { difficulties: [4] })
    ).toEqual([Q4])
  })

  test("weak_first prioritizes wrong_before, then unseen by lowest proficiency, then mastered", () => {
    const history = new Map<string, PracticeQuestionHistory>([
      [Q1, { attempts: 1, misses: 0, lastIsCorrect: true, lastMissedAtMs: null }],
      [Q3, { attempts: 1, misses: 1, lastIsCorrect: false, lastMissedAtMs: 100 }],
    ])
    const proficiency = new Map<string, number>([
      [BLOCK_A, 70],
      [BLOCK_B, 25],
    ])
    const ids = selectPracticeQuestionIds(
      candidates,
      { order: "weak_first", limit: 5 },
      { historyByQuestion: history, proficiencyByBlock: proficiency }
    )
    expect(ids[0]).toBe(Q3) // wrong_before
    expect(ids[1]).toBe(Q4) // unseen + BLOCK_B (25%)
    expect(ids[2]).toBe(Q2) // unseen + BLOCK_A (70%)
    expect(ids[3]).toBe(Q5) // unseen + unlinked (101%)
    expect(ids[4]).toBe(Q1) // mastered
  })

  test("clamps limits to 1..50 and generates readable default titles", () => {
    expect(clampPracticeLimit(0)).toBe(1)
    expect(clampPracticeLimit(999)).toBe(50)
    expect(clampPracticeLimit(undefined)).toBe(20)
    expect(buildDefaultPracticeTitle({ pyq: "PYQ", tags: ["tricky"] }, 15)).toBe(
      "PYQ · tricky (15 Qs)"
    )
  })
})

describe("Unified weak-area evidence (attempts + practice)", () => {
  test("writeAttemptEvidence and writePracticeEvidence aggregate into one TopicProgress row", async () => {
    const evidenceStore: Array<{
      blockId: string
      sourceType: EvidenceSourceType
      evidenceKey: string
      numericValue: number
      maxValue: number
      attemptId: string | null
      sourceId?: string
      occurredAt: Date
    }> = []
    const topicProgress = new Map<
      string,
      { proficiency: number; confidence: number; evidenceCount: number }
    >()

    const fakeTx = {
      progressEvidence: {
        createMany: async ({
          data,
        }: {
          data: Array<{
            blockId: string
            sourceType: EvidenceSourceType
            evidenceKey: string
            numericValue: number
            maxValue: number
            attemptId: string | null
            sourceId?: string
            occurredAt: Date
          }>
        }) => {
          evidenceStore.push(...data)
          return { count: data.length }
        },
        groupBy: async ({
          where,
        }: {
          where: {
            blockId: { in: string[] }
            OR: Array<{ sourceType: EvidenceSourceType; evidenceKey: string }>
          }
        }) => {
          const matching = evidenceStore.filter(
            (row) =>
              where.blockId.in.includes(row.blockId) &&
              where.OR.some(
                (branch) =>
                  branch.sourceType === row.sourceType &&
                  branch.evidenceKey === row.evidenceKey
              )
          )
          const grouped = new Map<string, typeof matching>()
          for (const row of matching) {
            const list = grouped.get(row.blockId) ?? []
            list.push(row)
            grouped.set(row.blockId, list)
          }
          return [...grouped.entries()].map(([blockId, rows]) => ({
            blockId,
            _sum: {
              numericValue: rows.reduce((s, r) => s + r.numericValue, 0),
              maxValue: rows.reduce((s, r) => s + r.maxValue, 0),
            },
            _count: { _all: rows.length },
            _max: { occurredAt: rows.at(-1)?.occurredAt ?? new Date() },
          }))
        },
      },
      topicProgress: {
        upsert: async ({
          where,
          create,
        }: {
          where: { userId_blockId: { blockId: string } }
          create: { proficiency: number; confidence: number; evidenceCount: number }
        }) => {
          topicProgress.set(where.userId_blockId.blockId, {
            proficiency: create.proficiency,
            confidence: create.confidence,
            evidenceCount: create.evidenceCount,
          })
          return create
        },
      },
    } as never

    await writeAttemptEvidence(fakeTx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      attemptId: Q1,
      occurredAt: new Date("2026-12-27T10:00:00Z"),
      questions: [
        {
          questionId: Q1,
          awardedMarks: 0,
          marks: 1,
          isCorrect: false,
          targets: [{ blockId: BLOCK_A, weight: 100 }],
        },
      ],
    })
    expect(topicProgress.get(BLOCK_A)?.proficiency).toBe(0)
    expect(topicProgress.get(BLOCK_A)?.evidenceCount).toBe(1)

    await writePracticeEvidence(fakeTx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      questionId: Q2,
      logId: "log-1",
      isCorrect: true,
      occurredAt: new Date("2026-12-28T10:00:00Z"),
      targets: [{ blockId: BLOCK_A, weight: 100 }],
    })

    // 1 wrong (0/1) from attempt + 1 right (1/1) from practice => 50% proficiency, 2 evidence rows
    expect(evidenceStore[1]?.sourceType).toBe(EvidenceSourceType.STUDY_ACTIVITY)
    expect(evidenceStore[1]?.evidenceKey).toBe("mock-tests.practice")
    expect(evidenceStore[1]?.attemptId).toBeNull()
    expect(topicProgress.get(BLOCK_A)).toEqual({
      proficiency: 50,
      confidence: 60,
      evidenceCount: 2,
    })

    await rebuildTopicProgressForBlocks(fakeTx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      blockIds: [BLOCK_A],
      fallbackOccurredAt: new Date("2026-12-28T12:00:00Z"),
    })
    expect(topicProgress.get(BLOCK_A)?.proficiency).toBe(50)
  })
})

describe("Practice Room services & core.mock-tests@1.11.0 contract", () => {
  test("createPracticeSession, submitPracticeCheck, listPracticeSessions, getPracticeSessionDetail (no spoiler), and getPracticeInsights", async () => {
    const sessions = new Map<
      string,
      {
        id: string
        title: string
        note: string | null
        source: "USER" | "AGENT"
        status: "ACTIVE" | "COMPLETED"
        questionIds: string[]
        createdAt: Date
        completedAt: Date | null
      }
    >()
    const logs: Array<{
      id: string
      questionId: string
      sessionId: string | null
      isCorrect: boolean
      timeSpentSeconds: number | null
      answerPayload: Record<string, unknown>
      occurredAt: Date
    }> = []

    const qRow = {
      id: Q1,
      kind: "SINGLE_CHOICE",
      stem: "Time complexity of BFS?",
      difficulty: 2,
      metadata: { source: { isPyq: true, exam: "GATE CSIT", year: 2024 }, tags: ["tricky"] },
      createdAt: new Date("2026-12-20T00:00:00Z"),
      options: [
        { id: "opt-a", key: "A", content: "O(V + E)" },
        { id: "opt-b", key: "B", content: "O(V^2)" },
      ],
      solution: {
        numericAnswer: null,
        textAnswer: null,
        explanation: "BFS visits every vertex and edge once.",
        correctOptions: [{ questionOptionId: "opt-a" }],
      },
      targets: [
        {
          blockId: BLOCK_A,
          weight: 100,
          isPrimary: true,
          block: {
            title: "Graphs",
            blockType: { key: "exam-prep.topic" },
          },
        },
      ],
    }

    const fakeTx = {
      $executeRaw: async () => 1,
      block: { findMany: async () => [{ id: BLOCK_A }] },
      blockRelation: { findMany: async () => [] },
      question: {
        findMany: async () => [qRow],
        findFirst: async () => qRow,
      },
      practiceSession: {
        create: async ({ data }: { data: { id: string; title: string; note: string | null; source: "USER" | "AGENT"; status: "ACTIVE" | "COMPLETED"; questionIds: string[] } }) => {
          sessions.set(data.id, {
            ...data,
            createdAt: new Date("2026-12-28T10:00:00Z"),
            completedAt: null,
          })
          return { id: data.id, title: data.title }
        },
        findFirst: async ({ where }: { where: { id: string } }) => {
          const s = sessions.get(where.id)
          if (!s) return null
          return {
            ...s,
            logs: logs.filter((l) => l.sessionId === s.id),
          }
        },
        findMany: async () =>
          [...sessions.values()].map((s) => ({
            ...s,
            logs: logs.filter((l) => l.sessionId === s.id),
          })),
        count: async () =>
          [...sessions.values()].filter((s) => s.status === "ACTIVE").length,
        update: async ({ where, data }: { where: { id: string }; data: { status: "ACTIVE" | "COMPLETED"; completedAt: Date } }) => {
          const s = sessions.get(where.id)!
          s.status = data.status
          s.completedAt = data.completedAt
          return s
        },
      },
      questionPracticeLog: {
        create: async ({ data }: { data: { id: string; questionId: string; sessionId: string | null; isCorrect: boolean; timeSpentSeconds: number | null; answerPayload: Record<string, unknown>; occurredAt: Date } }) => {
          logs.push(data)
          return { id: data.id }
        },
        findMany: async ({ where }: { where?: { sessionId?: string } }) =>
          (where?.sessionId
            ? logs.filter((l) => l.sessionId === where.sessionId)
            : logs
          ).map((l) => ({ ...l, question: qRow })),
      },
      progressEvidence: {
        createMany: async () => ({ count: 1 }),
        groupBy: async () => [
          {
            blockId: BLOCK_A,
            _sum: { numericValue: 0, maxValue: 1 },
            _count: { _all: 1 },
            _max: { occurredAt: new Date("2026-12-28T10:05:00Z") },
          },
        ],
      },
      topicProgress: {
        upsert: async () => ({}),
        findMany: async () => [
          {
            blockId: BLOCK_A,
            proficiency: 0,
            confidence: 50,
            evidenceCount: 1,
            lastPracticedAt: new Date("2026-12-28T10:05:00Z"),
            block: {
              title: "Graphs",
              blockType: { key: "exam-prep.topic" },
            },
          },
        ],
      },
    } as never

    const created = await createPracticeSession(fakeTx, {
      workspaceId: WS_ID,
      workspaceSlug: "demo-ws",
      userId: USER_ID,
      title: "Agent Drill",
      note: "Focus on graphs",
      source: "AGENT",
      questionIds: [Q1],
    })
    expect(created.questionCount).toBe(1)
    expect(created.launchUrl).toContain(
      `/workspace/demo-ws/assessments/practice/${created.sessionId}`
    )

    // Before check (and on MCP session_detail), no answer keys leak.
    const preCheck = await getPracticeSessionDetail(fakeTx, {
      workspaceId: WS_ID,
      workspaceSlug: "demo-ws",
      userId: USER_ID,
      sessionId: created.sessionId,
      includeSolutionsForChecked: false,
      agentOnly: true,
    })
    expect(preCheck?.questions[0]?.check).toBeNull()
    expect("solution" in (preCheck?.questions[0] ?? {})).toBe(false)

    // Check wrong answer -> marks session completed & records recurring miss
    const checked = await submitPracticeCheck(fakeTx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      questionId: Q1,
      sessionId: created.sessionId,
      selectedKeys: ["B"],
      timeSpentSeconds: 42,
    })
    expect(checked.isCorrect).toBe(false)
    expect(checked.correctKeys).toEqual(["A"])
    expect(checked.sessionCompleted).toBe(true)

    const listed = await listPracticeSessions(fakeTx, {
      workspaceId: WS_ID,
      workspaceSlug: "demo-ws",
      userId: USER_ID,
    })
    expect(listed[0]).toMatchObject({
      source: "agent",
      status: "completed",
      completedCount: 1,
      correctCount: 0,
      totalCount: 1,
    })

    const insights = await getPracticeInsights(fakeTx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      days: 30,
      limit: 15,
      agentOnly: true,
    })
    expect(insights.summary.totalChecks).toBe(1)
    expect(insights.summary.accuracyPercent).toBe(0)
    expect(insights.weakTopics[0]?.title).toBe("Graphs")
    expect(insights.recurringMisses[0]).toMatchObject({
      questionId: Q1,
      attempts: 1,
      misses: 1,
    })
  })

  test("submitPracticeCheck locks session row before reading sessionLogs and preserves completedAt on COMPLETED sessions", async () => {
    const sessionId = "66666666-6666-4666-8666-666666666661"
    const originalCompletedAt = new Date("2026-12-27T09:00:00.000Z")
    const callOrder: string[] = []
    let rawSqlSeen = ""
    let rawArgsSeen: unknown[] = []
    let updateCalls = 0
    const sessionState = {
      id: sessionId,
      questionIds: [Q1],
      status: "COMPLETED" as "ACTIVE" | "COMPLETED",
      completedAt: originalCompletedAt,
    }
    const qRow = {
      id: Q1,
      kind: "SINGLE_CHOICE",
      options: [
        { id: "opt-a", key: "A" },
        { id: "opt-b", key: "B" },
      ],
      solution: {
        numericAnswer: null,
        textAnswer: null,
        explanation: "BFS visits every vertex and edge once.",
        correctOptions: [{ questionOptionId: "opt-a" }],
      },
      targets: [],
    }

    const fakeTx = {
      $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join("?")
        if (sql.includes("practice_sessions") && sql.includes("FOR UPDATE")) {
          callOrder.push("lock:practice_sessions")
          rawSqlSeen = sql
          rawArgsSeen = values
        }
        return 1
      },
      question: {
        findFirst: async () => qRow,
      },
      practiceSession: {
        findFirst: async () => {
          callOrder.push("practiceSession.findFirst")
          return {
            id: sessionState.id,
            questionIds: sessionState.questionIds,
            status: sessionState.status,
          }
        },
        update: async () => {
          updateCalls += 1
          return sessionState
        },
      },
      questionPracticeLog: {
        create: async ({ data }: { data: { id: string } }) => ({ id: data.id }),
        findMany: async () => {
          callOrder.push("questionPracticeLog.findMany")
          return [{ questionId: Q1 }]
        },
      },
    } as never

    const result = await submitPracticeCheck(fakeTx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      questionId: Q1,
      sessionId,
      selectedKeys: ["A"],
    })

    expect(rawSqlSeen).toContain("SELECT id FROM practice_sessions WHERE id =")
    expect(rawSqlSeen).toContain("FOR UPDATE")
    expect(rawArgsSeen).toEqual([sessionId])
    expect(callOrder.indexOf("lock:practice_sessions")).toBe(0)
    expect(callOrder.indexOf("practiceSession.findFirst")).toBeGreaterThan(0)
    expect(callOrder.indexOf("questionPracticeLog.findMany")).toBeGreaterThan(0)
    expect(updateCalls).toBe(0)
    expect(sessionState.completedAt).toBe(originalCompletedAt)
    expect(result.sessionCompleted).toBe(true)
  })

  test("1.11.0 validates practice.create-session and practice.query while leaving 1.10.0 untouched", () => {
    expect(
      validateToolActionInput(
        mockTestsPracticeRoomManifest,
        "practice.create-session",
        {
          title: "Mixed Daily Practice",
          filters: {
            blockIds: [BLOCK_A, BLOCK_B],
            pyq: "PYQ",
            tags: ["tricky"],
            historyStatus: "wrong_before",
            order: "interleaved",
            limit: 15,
          },
        }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsPracticeRoomManifest,
        "practice.query",
        { view: "insights", days: 14, limit: 10 }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsPracticeRoomManifest,
        "practice.query",
        { view: "session_detail", sessionId: Q1 }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsPracticeRoomManifest,
        "practice.query",
        { view: "invalid_view" }
      ).success
    ).toBe(false)

    // 1.10.0 stays immutable without practice actions.
    expect(
      mockTestsQuestionTagsManifest.actions.some((a) =>
        a.key.startsWith("practice.")
      )
    ).toBe(false)
  })

  test("new Practice Room UI components contain zero hardcoded hex colors", () => {
    for (const file of [
      "components/tools/mock-tests/practice-hub-view.tsx",
      "components/tools/mock-tests/practice-runner.tsx",
      "components/tools/mock-tests/dashboard/dashboard-header.tsx",
      "components/tools/mock-tests/dashboard/ready-practice-sessions-strip.tsx",
    ]) {
      const source = readFileSync(file, "utf8")
      expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    }
  })

  test("ReadyPracticeSessionsStrip renders nothing when empty and surfaces active sessions cleanly", () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(ReadyPracticeSessionsStrip, {
        workspaceSlug: "demo-ws",
        sessions: [],
      })
    )
    expect(emptyHtml).toBe("")

    const html = renderToStaticMarkup(
      React.createElement(ReadyPracticeSessionsStrip, {
        workspaceSlug: "demo-ws",
        sessions: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            title: "Morning Weak-Area Warm-Up",
            note: "Focus on graph traversals",
            source: "agent",
            status: "active",
            completedCount: 0,
            correctCount: 0,
            totalCount: 10,
            launchUrl: "/workspace/demo-ws/assessments/practice/11111111-1111-4111-8111-111111111111",
            createdAt: "2026-12-28T06:00:00.000Z",
            completedAt: null,
          },
          {
            id: "22222222-2222-4222-8222-222222222222",
            title: "PYQ Mixed Drill",
            note: null,
            source: "user",
            status: "active",
            completedCount: 3,
            correctCount: 2,
            totalCount: 5,
            launchUrl: "/workspace/demo-ws/assessments/practice/22222222-2222-4222-8222-222222222222",
            createdAt: "2026-12-28T07:00:00.000Z",
            completedAt: null,
          },
        ],
      })
    )
    expect(html).toContain("Ready to practice")
    expect(html).toContain("Open Practice Room")
    expect(html).toContain("/workspace/demo-ws/assessments/practice")
    expect(html).toContain("Morning Weak-Area Warm-Up")
    expect(html).toContain("Focus on graph traversals")
    expect(html).toContain("Agent")
    expect(html).toContain("0 / 10 solved")
    expect(html).toContain(">Start<")
    expect(html).toContain("PYQ Mixed Drill")
    expect(html).toContain("3 / 5 solved")
    expect(html).toContain(">Resume<")
  })

  test("core.mock-tests@1.12.0 validates recent_activity while leaving 1.11.0 untouched", () => {
    expect(
      validateToolActionInput(
        mockTestsRecentActivityManifest,
        "practice.query",
        { view: "recent_activity", days: 366, kind: "revision", limit: 200 }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsRecentActivityManifest,
        "practice.query",
        { view: "recent_activity", date: "2026-12-28", limit: 50 }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsRecentActivityManifest,
        "practice.query",
        { view: "recent_activity", month: "2026-12", kind: "practice" }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsRecentActivityManifest,
        "practice.query",
        {
          view: "recent_activity",
          fromDate: "2026-01-01",
          toDate: "2026-12-31",
        }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsRecentActivityManifest,
        "practice.query",
        { view: "recent_activity", month: "2026-123" }
      ).success
    ).toBe(false)

    expect(
      validateToolActionInput(
        mockTestsRecentActivityManifest,
        "practice.query",
        { view: "recent_activity", kind: "invalid_stage" }
      ).success
    ).toBe(false)

    expect(
      validateToolActionInput(
        mockTestsRecentActivityManifest,
        "practice.query",
        { view: "recent_activity", days: 367 }
      ).success
    ).toBe(false)

    expect(
      validateToolActionInput(
        mockTestsPracticeRoomManifest,
        "practice.query",
        { view: "recent_activity" }
      ).success
    ).toBe(false)
  })

  test("exam-prep.* ProgressEvidence rows are excluded from TopicProgress math", async () => {
    const stored: Array<{
      workspaceId: string
      userId: string
      blockId: string
      attemptId: string | null
      sourceType: string
      evidenceKey: string
      numericValue: number
      maxValue: number | null
      occurredAt: Date
    }> = []

    let upserted: Record<string, unknown> | null = null
    const txStub = {
      progressEvidence: {
        createMany: async ({
          data,
        }: {
          data: typeof stored
        }) => {
          stored.push(...data)
          return { count: data.length }
        },
        groupBy: async ({
          where,
        }: {
          where: { OR: Array<{ sourceType: string; evidenceKey: string }> }
        }) => {
          const allowed = new Set(
            where.OR.map((clause) => `${clause.sourceType}:${clause.evidenceKey}`)
          )
          const matching = stored.filter((row) =>
            allowed.has(`${row.sourceType}:${row.evidenceKey}`)
          )
          if (matching.length === 0) return []
          return [
            {
              blockId: BLOCK_A,
              _sum: {
                numericValue: matching.reduce((s, r) => s + r.numericValue, 0),
                maxValue: matching.reduce((s, r) => s + (r.maxValue ?? 0), 0),
              },
              _count: { _all: matching.length },
              _max: { occurredAt: new Date("2026-12-28T05:00:00.000Z") },
            },
          ]
        },
      },
      topicProgress: {
        upsert: async ({ create }: { create: Record<string, unknown> }) => {
          upserted = create
          return create
        },
      },
    }

    await appendExamPrepActivityEvidence(txStub as never, {
      workspaceId: WS_ID,
      userId: USER_ID,
      occurredAt: new Date("2026-12-28T05:00:00.000Z"),
      entries: [
        { topicId: BLOCK_A, topicTitle: "Paging", stage: "learning", delta: 1 },
        { topicId: BLOCK_A, topicTitle: "Paging", stage: "revision", delta: 2 },
      ],
    })
    expect(stored).toHaveLength(2)
    expect(stored.map((r) => r.evidenceKey)).toEqual([
      "exam-prep.learning",
      "exam-prep.revision",
    ])

    await rebuildTopicProgressForBlocks(txStub as never, {
      workspaceId: WS_ID,
      userId: USER_ID,
      blockIds: [BLOCK_A],
      fallbackOccurredAt: new Date("2026-12-28T05:00:00.000Z"),
    })
    expect(upserted).toBeNull()
  })

  test("getRecentStudyActivity returns streaks, daily breakdown, touched/stale topics, and honors agentOnly", async () => {
    const now = new Date("2026-12-28T12:00:00.000Z")
    const TOPIC_PUBLIC = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    const TOPIC_HIDDEN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
    const SUBJ = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

    const dbStub = {
      progressEvidence: {
        findMany: async ({
          where,
        }: {
          where: { block?: { allowAgentAccess?: boolean } }
        }) => {
          const all = [
            {
              id: "ev-1",
              blockId: TOPIC_PUBLIC,
              evidenceKey: "exam-prep.revision",
              occurredAt: new Date("2026-12-28T08:00:00.000Z"),
              allowAgentAccess: true,
            },
            {
              id: "ev-2",
              blockId: TOPIC_HIDDEN,
              evidenceKey: "exam-prep.learning",
              occurredAt: new Date("2026-12-27T08:00:00.000Z"),
              allowAgentAccess: false,
            },
          ]
          return where.block?.allowAgentAccess
            ? all.filter((r) => r.allowAgentAccess)
            : all
        },
      },
      questionPracticeLog: {
        findMany: async () => [
          {
            isCorrect: true,
            occurredAt: new Date("2026-12-28T09:00:00.000Z"),
            question: { targets: [{ blockId: TOPIC_PUBLIC }] },
          },
          {
            isCorrect: false,
            occurredAt: new Date("2026-12-28T09:05:00.000Z"),
            question: { targets: [{ blockId: TOPIC_PUBLIC }] },
          },
        ],
      },
      attempt: {
        findMany: async () => [
          {
            id: "att-1",
            score: 42,
            maxScore: 60,
            submittedAt: new Date("2026-12-27T10:00:00.000Z"),
            evaluatedAt: new Date("2026-12-27T10:05:00.000Z"),
            version: { title: "OS Subject Test" },
            assessment: { block: { title: "OS Subject Test" } },
          },
        ],
      },
      testRecord: {
        findMany: async () => [],
      },
      topicProgress: {
        findMany: async () => [
          {
            blockId: TOPIC_PUBLIC,
            proficiency: 50,
            lastPracticedAt: null,
          },
        ],
      },
      block: {
        findMany: async ({
          where,
        }: {
          where: { allowAgentAccess?: boolean; id?: { in: string[] } }
        }) => {
          if (!where.id?.in) return []
          const rows = [
            { id: TOPIC_PUBLIC, title: "Deadlocks", allowAgentAccess: true },
            { id: TOPIC_HIDDEN, title: "Secret Topic", allowAgentAccess: false },
          ]
          return rows.filter(
            (r) =>
              where.id!.in.includes(r.id) &&
              (!where.allowAgentAccess || r.allowAgentAccess)
          )
        },
      },
      blockRelation: {
        findMany: async ({
          where,
        }: {
          where: { relationType: { key: string } }
        }) => {
          if (where.relationType.key === "exam-prep.chapter-has-topic") {
            return [{ fromBlockId: "ch-1", toBlockId: TOPIC_PUBLIC }]
          }
          if (where.relationType.key === "exam-prep.subject-has-chapter") {
            return [
              {
                fromBlockId: SUBJ,
                toBlockId: "ch-1",
                fromBlock: { id: SUBJ, title: "Operating Systems" },
              },
            ]
          }
          return []
        },
      },
    }

    const result = await getRecentStudyActivity(dbStub as never, {
      workspaceId: WS_ID,
      workspaceSlug: "demo-ws",
      userId: USER_ID,
      timeZone: "UTC",
      days: 14,
      limit: 30,
      agentOnly: true,
      now,
    })

    expect(result.range).toEqual({
      fromDate: "2026-12-15",
      toDate: "2026-12-28",
      totalDays: 14,
      timeZone: "UTC",
    })
    expect(result.streak.currentStreak).toBe(2)
    expect(result.streak.activeDaysInRange).toBe(2)
    expect(result.totals).toEqual({
      learning: 0,
      revision: 1,
      practice: 2,
      test: 1,
      total: 4,
    })
    expect(result.totalEvents).toBe(3)
    expect(result.hasMore).toBe(false)
    expect(result.events).toHaveLength(3)
    expect(result.events.map((e) => e.kind)).toEqual([
      "practice",
      "revision",
      "test",
    ])
    expect(result.recentTopics).toHaveLength(1)

    // Verify kind filter narrows totals, dailyBreakdown, and events cleanly
    const filteredRevision = await getRecentStudyActivity(dbStub as never, {
      workspaceId: WS_ID,
      workspaceSlug: "demo-ws",
      userId: USER_ID,
      timeZone: "UTC",
      days: 14,
      kind: "revision",
      limit: 50,
      agentOnly: true,
      now,
    })
    expect(filteredRevision.totals).toEqual({
      learning: 0,
      revision: 1,
      practice: 0,
      test: 0,
      total: 1,
    })
    expect(filteredRevision.events).toHaveLength(1)
    expect(filteredRevision.events[0]?.kind).toBe("revision")

    // Verify limit + totalEvents + hasMore
    const limited = await getRecentStudyActivity(dbStub as never, {
      workspaceId: WS_ID,
      workspaceSlug: "demo-ws",
      userId: USER_ID,
      timeZone: "UTC",
      days: 14,
      limit: 1,
      agentOnly: true,
      now,
    })
    expect(limited.events).toHaveLength(1)
    expect(limited.totalEvents).toBe(3)
    expect(limited.hasMore).toBe(true)
    expect(result.recentTopics[0]).toMatchObject({
      blockId: TOPIC_PUBLIC,
      title: "Deadlocks",
      subjectTitle: "Operating Systems",
      practiceChecks: 2,
      practiceAccuracy: 50,
    })
    expect(result.recentAttempts[0]).toMatchObject({
      attemptId: "att-1",
      assessmentTitle: "OS Subject Test",
      percentage: 70,
    })
    expect(result.staleTopics[0]).toMatchObject({
      blockId: TOPIC_PUBLIC,
      title: "Deadlocks",
      lastPracticedAt: null,
      proficiency: 50,
    })

    // Precedence & validation checks for resolveRecentActivityWindow
    expect(
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        date: "2026-12-17",
        month: "2026-11",
        fromDate: "2026-12-01",
        toDate: "2026-12-10",
        days: 30,
      })
    ).toEqual({
      startKey: "2026-12-17",
      endKey: "2026-12-17",
      windowDays: 1,
    })
    expect(
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        month: "2024-02",
        fromDate: "2026-12-01",
        toDate: "2026-12-10",
        days: 30,
      })
    ).toEqual({
      startKey: "2024-02-01",
      endKey: "2024-02-29",
      windowDays: 29,
    })
    expect(
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        fromDate: "2026-12-01",
        toDate: "2026-12-10",
      })
    ).toEqual({
      startKey: "2026-12-01",
      endKey: "2026-12-10",
      windowDays: 10,
    })
    expect(
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        fromDate: "2026-12-20",
      })
    ).toEqual({
      startKey: "2026-12-20",
      endKey: "2026-12-28",
      windowDays: 9,
    })
    expect(
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        toDate: "2026-12-20",
      })
    ).toEqual({
      startKey: "2026-12-07",
      endKey: "2026-12-20",
      windowDays: 14,
    })
    expect(
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        days: 1,
      })
    ).toEqual({
      startKey: "2026-12-28",
      endKey: "2026-12-28",
      windowDays: 1,
    })
    expect(() =>
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        fromDate: "2025-12-01",
        toDate: "2026-12-28",
      })
    ).toThrow("cannot exceed 366 days")
    expect(() =>
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        fromDate: "2026-12-20",
        toDate: "2026-12-10",
      })
    ).toThrow("on or before")
    expect(() =>
      resolveRecentActivityWindow({
        todayKey: "2026-12-28",
        date: "2026-02-30",
      })
    ).toThrow("Invalid")
  })
})

describe("Practice session completion sync to Exam Prep topics", () => {
  const SESSION_ID = "77777777-7777-4777-8777-777777777777"
  const TOPIC_A = "88888888-8888-4888-8888-888888888881"
  const TOPIC_B = "88888888-8888-4888-8888-888888888882"
  const TOPIC_UNLEARNED = "88888888-8888-4888-8888-888888888883"

  function makeSyncTx(options: {
    sessionTitle: string
    sessionStatus: "ACTIVE" | "COMPLETED"
    sessionQuestionIds: string[]
    priorCheckedIds: string[]
    targetRows: Array<{
      questionId: string
      blockId: string
      block: { id: string; title: string; properties: Record<string, unknown> }
    }>
  }) {
    const updatedBlocks: Array<{ id: string; properties: Record<string, unknown> }> = []
    const createdEvidence: unknown[] = []
    const tx = {
      question: {
        findFirst: async () => ({
          id: options.sessionQuestionIds[options.sessionQuestionIds.length - 1],
          kind: "SINGLE_CHOICE",
          options: [{ id: "opt-a", key: "A" }],
          solution: {
            numericAnswer: null,
            textAnswer: null,
            explanation: "ok",
            correctOptions: [{ questionOptionId: "opt-a" }],
          },
          targets: [],
        }),
      },
      practiceSession: {
        findFirst: async () => ({
          id: SESSION_ID,
          title: options.sessionTitle,
          questionIds: options.sessionQuestionIds,
          status: options.sessionStatus,
        }),
        update: async () => ({ id: SESSION_ID }),
      },
      questionPracticeLog: {
        findMany: async () =>
          options.priorCheckedIds.map((questionId) => ({ questionId })),
        create: async () => ({ id: "log-final" }),
      },
      questionTarget: {
        findMany: async () => options.targetRows,
      },
      block: {
        update: async ({
          where,
          data,
        }: {
          where: { id: string }
          data: { properties: Record<string, unknown> }
        }) => {
          updatedBlocks.push({ id: where.id, properties: data.properties })
          return { id: where.id }
        },
      },
      progressEvidence: {
        create: async (args: unknown) => {
          createdEvidence.push(args)
          return { id: "ev-1" }
        },
      },
    }
    return { tx: tx as never, updatedBlocks, createdEvidence }
  }

  test("bumps qualifying learned topics (>= 2 Qs or single-topic session) once on ACTIVE -> COMPLETED without writing ProgressEvidence", async () => {
    const multi = makeSyncTx({
      sessionTitle: "Quant Drill",
      sessionStatus: "ACTIVE",
      sessionQuestionIds: [Q1, Q2, Q3],
      priorCheckedIds: [Q1, Q2],
      targetRows: [
        { questionId: Q1, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, practiceCount: 1 } } },
        { questionId: Q2, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, practiceCount: 1 } } },
        { questionId: Q3, blockId: TOPIC_B, block: { id: TOPIC_B, title: "Ratios", properties: { learningStatus: true, practiceCount: 1 } } },
        { questionId: Q3, blockId: TOPIC_UNLEARNED, block: { id: TOPIC_UNLEARNED, title: "Profit", properties: { learningStatus: false, practiceCount: 0 } } },
      ],
    })
    const resMulti = await submitPracticeCheck(multi.tx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      questionId: Q3,
      sessionId: SESSION_ID,
      selectedKeys: ["A"],
      deferEvidence: true,
    })
    expect(resMulti.sessionCompleted).toBe(true)
    expect(resMulti.syncedPracticeTopics).toEqual([
      {
        blockId: TOPIC_A,
        title: "Percentages",
        previousCount: 1,
        practiceCount: 2,
        questionCount: 2,
        important: false,
        requiredCount: 3,
      },
    ])
    expect(multi.updatedBlocks).toHaveLength(1)
    expect(multi.updatedBlocks[0].properties.practiceCount).toBe(2)
    expect(typeof multi.updatedBlocks[0].properties.lastPracticed).toBe("string")
    expect(multi.createdEvidence).toHaveLength(0)

    // Single-topic session qualifies even with 1 question and resolves batched breadcrumb
    const single = makeSyncTx({
      sessionTitle: "Quick Single Check",
      sessionStatus: "ACTIVE",
      sessionQuestionIds: [Q1],
      priorCheckedIds: [],
      targetRows: [
        { questionId: Q1, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, important: true, practiceCount: 4 } } },
      ],
    })
    ;(single.tx as Record<string, unknown>).blockRelation = {
      findMany: async ({
        where,
      }: {
        where: { relationType: { key: string } }
      }) => {
        if (where.relationType.key === "exam-prep.chapter-has-topic") {
          return [{ toBlockId: TOPIC_A, fromBlock: { id: "chap-1", title: "Arithmetic" } }]
        }
        return [{ toBlockId: "chap-1", fromBlock: { title: "Quant" } }]
      },
    }
    const resSingle = await submitPracticeCheck(single.tx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      questionId: Q1,
      sessionId: SESSION_ID,
      selectedKeys: ["A"],
      deferEvidence: true,
    })
    expect(resSingle.syncedPracticeTopics).toEqual([
      {
        blockId: TOPIC_A,
        title: "Percentages",
        previousCount: 4,
        practiceCount: 5,
        questionCount: 1,
        important: true,
        requiredCount: 5,
        breadcrumb: "Quant · Arithmetic",
      },
    ])
  })

  test("skips Retry Missed, unlearned topics, maxed topics (5), and already-COMPLETED sessions", async () => {
    const retry = makeSyncTx({
      sessionTitle: "Retry Missed · Quant Drill",
      sessionStatus: "ACTIVE",
      sessionQuestionIds: [Q1, Q2],
      priorCheckedIds: [Q1],
      targetRows: [
        { questionId: Q1, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, practiceCount: 1 } } },
        { questionId: Q2, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, practiceCount: 1 } } },
      ],
    })
    const retryRes = await submitPracticeCheck(retry.tx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      questionId: Q2,
      sessionId: SESSION_ID,
      selectedKeys: ["A"],
      deferEvidence: true,
    })
    expect(retryRes.syncedPracticeTopics).toEqual([])
    expect(retry.updatedBlocks).toHaveLength(0)

    const alreadyDone = makeSyncTx({
      sessionTitle: "Quant Drill",
      sessionStatus: "COMPLETED",
      sessionQuestionIds: [Q1, Q2],
      priorCheckedIds: [Q1],
      targetRows: [
        { questionId: Q1, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, practiceCount: 1 } } },
        { questionId: Q2, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, practiceCount: 1 } } },
      ],
    })
    const doneRes = await submitPracticeCheck(alreadyDone.tx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      questionId: Q2,
      sessionId: SESSION_ID,
      selectedKeys: ["A"],
      deferEvidence: true,
    })
    expect(doneRes.syncedPracticeTopics).toEqual([])
    expect(alreadyDone.updatedBlocks).toHaveLength(0)

    const unlearnedOrMaxed = makeSyncTx({
      sessionTitle: "Mixed Drill",
      sessionStatus: "ACTIVE",
      sessionQuestionIds: [Q1, Q2],
      priorCheckedIds: [Q1],
      targetRows: [
        { questionId: Q1, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, practiceCount: 5 } } },
        { questionId: Q2, blockId: TOPIC_A, block: { id: TOPIC_A, title: "Percentages", properties: { learningStatus: true, practiceCount: 5 } } },
        { questionId: Q1, blockId: TOPIC_UNLEARNED, block: { id: TOPIC_UNLEARNED, title: "Profit", properties: { learningStatus: false, practiceCount: 0 } } },
        { questionId: Q2, blockId: TOPIC_UNLEARNED, block: { id: TOPIC_UNLEARNED, title: "Profit", properties: { learningStatus: false, practiceCount: 0 } } },
      ],
    })
    const skipRes = await submitPracticeCheck(unlearnedOrMaxed.tx, {
      workspaceId: WS_ID,
      userId: USER_ID,
      questionId: Q2,
      sessionId: SESSION_ID,
      selectedKeys: ["A"],
      deferEvidence: true,
    })
    expect(skipRes.syncedPracticeTopics).toEqual([])
    expect(unlearnedOrMaxed.updatedBlocks).toHaveLength(0)
  })

  test("adjustPracticeTopicCount clamps practiceCount within 0..5 and enforces learningStatus", async () => {
    const makeAdjustTx = (properties: Record<string, unknown>) => {
      let saved: Record<string, unknown> | null = null
      return {
        getSaved: () => saved,
        tx: {
          block: {
            findFirst: async () => ({ id: TOPIC_A, properties }),
            update: async ({ data }: { data: { properties: Record<string, unknown> } }) => {
              saved = data.properties
              return { id: TOPIC_A }
            },
          },
        } as never,
      }
    }

    const low = makeAdjustTx({ learningStatus: true, practiceCount: 0 })
    const lowRes = await adjustPracticeTopicCount(low.tx, {
      workspaceId: WS_ID,
      blockId: TOPIC_A,
      delta: -1,
    })
    expect(lowRes.practiceCount).toBe(0)
    expect(low.getSaved()?.practiceCount).toBe(0)

    const high = makeAdjustTx({ learningStatus: true, practiceCount: 5 })
    const highRes = await adjustPracticeTopicCount(high.tx, {
      workspaceId: WS_ID,
      blockId: TOPIC_A,
      delta: 1,
    })
    expect(highRes.practiceCount).toBe(5)
    expect(high.getSaved()?.practiceCount).toBe(5)

    const bump = makeAdjustTx({ learningStatus: true, practiceCount: 2 })
    const bumpRes = await adjustPracticeTopicCount(bump.tx, {
      workspaceId: WS_ID,
      blockId: TOPIC_A,
      delta: 1,
    })
    expect(bumpRes.practiceCount).toBe(3)
    expect(typeof bump.getSaved()?.lastPracticed).toBe("string")

    const unlearned = makeAdjustTx({ learningStatus: false, practiceCount: 0 })
    await expect(
      adjustPracticeTopicCount(unlearned.tx, {
        workspaceId: WS_ID,
        blockId: TOPIC_A,
        delta: 1,
      })
    ).rejects.toThrow("learned")
  })
})
