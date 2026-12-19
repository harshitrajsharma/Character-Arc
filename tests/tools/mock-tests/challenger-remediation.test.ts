// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { beforeEach, describe, expect, mock, test } from "bun:test"

mock.module("server-only", () => ({}))

const revalidateCalls: Array<{ path: string; type?: string }> = []
mock.module("next/cache", () => ({
  revalidatePath: (path: string, type?: string) => {
    revalidateCalls.push({ path, type })
  },
}))

const WORKSPACE_ID = "33333333-3333-4333-8333-333333333333"
const USER_ID = "44444444-4444-4444-8444-444444444444"
const INSTALLATION_ID = "12121212-1212-4121-8121-121212121212"
const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111"
const ASSESSMENT_ID = "22222222-2222-4222-8222-222222222222"
const Q1_ID = "55555555-5555-4555-8555-555555555555"
const OPT_A_ID = "88888888-8888-4888-8888-888888888888"
const TOPIC_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const TOPIC_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const TOPIC_C_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const TOPIC_D_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
const TOPIC_E_ID = "12345678-1234-4123-8123-123456789012"
const CHAPTER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
const FOREIGN_TOPIC_ID = "99999999-9999-4999-8999-999999999999"

let currentAttemptRecord: Record<string, unknown> | null = null
let currentVersionQuestions: Array<Record<string, unknown>> = []
let currentAssessmentQuestions: Array<Record<string, unknown>> = []
let topicProgressRows: Array<Record<string, unknown>> = []
let workspaceBlocks: Array<{
  id: string
  workspaceId: string
  status?: string
  archivedAt?: Date | null
  revision: number
  properties: Record<string, unknown>
  blockType: { key: string }
  topicDetails?: { isImportant: boolean } | null
}> = []
let updateManyCount = 1

const attemptFindFirst = mock(async () => currentAttemptRecord)
const versionQuestionFindMany = mock(async () => currentVersionQuestions)
const assessmentQuestionFindMany = mock(async () => currentAssessmentQuestions)
const topicProgressFindMany = mock(async (args: Record<string, unknown>) => {
  const where = args.where as { blockId?: { in?: string[] } } | undefined
  const take = typeof args.take === "number" ? args.take : undefined
  const inIds = where?.blockId?.in
  const filtered = inIds
    ? topicProgressRows.filter((row) =>
        inIds.includes(row.blockId as string)
      )
    : topicProgressRows
  return take !== undefined ? filtered.slice(0, take) : filtered
})
const blockRelationFindMany = mock(async () => [])
const blockFindMany = mock(async (args: Record<string, unknown>) => {
  const where = args.where as {
    id?: { in?: string[] }
    workspaceId?: string
  }
  const ids = new Set(where?.id?.in ?? [])
  return workspaceBlocks.filter(
    (b) =>
      ids.has(b.id) &&
      (!where.workspaceId || b.workspaceId === where.workspaceId) &&
      (b.status ?? "ACTIVE") === "ACTIVE" &&
      (b.archivedAt ?? null) === null
  )
})
const blockUpdateMany = mock(async () => ({ count: updateManyCount }))

const txClient = {
  attempt: { findFirst: attemptFindFirst },
  assessmentVersionQuestion: { findMany: versionQuestionFindMany },
  assessmentQuestion: { findMany: assessmentQuestionFindMany },
  topicProgress: { findMany: topicProgressFindMany },
  blockRelation: { findMany: blockRelationFindMany },
  block: { findMany: blockFindMany, updateMany: blockUpdateMany },
}

const transactionMock = mock(
  async (operation: (tx: typeof txClient) => Promise<unknown>) =>
    operation(txClient)
)

mock.module("@/lib/prisma", () => ({
  prisma: {
    ...txClient,
    $transaction: transactionMock,
  },
}))

mock.module("@/lib/tools/definitions/mock-tests/action-context", () => ({
  MockTestsActionContextError: class extends Error {},
  getMockTestsActionContext: async (workspaceSlug: string) => ({
    userId: USER_ID,
    workspaceId: WORKSPACE_ID,
    workspaceSlug,
    installationId: INSTALLATION_ID,
    role: "OWNER",
  }),
  getMockTestsWriteContext: async (workspaceSlug: string) => ({
    userId: USER_ID,
    workspaceId: WORKSPACE_ID,
    workspaceSlug,
    installationId: INSTALLATION_ID,
    role: "OWNER",
  }),
  requireMockTestsAuthoringAccess: async (workspaceSlug: string) => ({
    id: WORKSPACE_ID,
    slug: workspaceSlug,
    userId: USER_ID,
    role: "OWNER",
  }),
}))

const { getAttemptAnalysis, getWeakTopics } = await import(
  "@/lib/tools/definitions/mock-tests/repository"
)
const { queueTopicsForRevisionAction } = await import(
  "@/lib/tools/mock-tests/actions/remediation-actions"
)

beforeEach(() => {
  currentAttemptRecord = null
  currentVersionQuestions = []
  currentAssessmentQuestions = []
  topicProgressRows = []
  workspaceBlocks = []
  updateManyCount = 1
  revalidateCalls.length = 0

  attemptFindFirst.mockClear()
  versionQuestionFindMany.mockClear()
  assessmentQuestionFindMany.mockClear()
  topicProgressFindMany.mockClear()
  blockRelationFindMany.mockClear()
  blockFindMany.mockClear()
  blockUpdateMany.mockClear()
  transactionMock.mockClear()
})

describe("Track B challenger probes", () => {
  test("getWeakTopics handles blockIds: [] vs blockIds: undefined, negative/overflow/NaN/null proficiency, and 100% vs 80% thresholds", async () => {
    // 1. Empty array short-circuits DB
    expect(
      await getWeakTopics(WORKSPACE_ID, USER_ID, 10, false, txClient as never, {
        blockIds: [],
      })
    ).toEqual([])
    expect(topicProgressFindMany).not.toHaveBeenCalled()

    topicProgressRows = [
      {
        blockId: TOPIC_A_ID,
        proficiency: -33.4,
        confidence: 10,
        evidenceCount: 1,
        block: {
          title: "Negative",
          properties: {},
          blockType: { key: "exam-prep.topic" },
          topicDetails: null,
        },
      },
      {
        blockId: TOPIC_B_ID,
        proficiency: 125.9,
        confidence: 90,
        evidenceCount: 4,
        block: {
          title: "Over 100",
          properties: {},
          blockType: { key: "exam-prep.topic" },
          topicDetails: null,
        },
      },
      {
        blockId: TOPIC_C_ID,
        proficiency: Number.NaN,
        confidence: 5,
        evidenceCount: 1,
        block: {
          title: "NaN",
          properties: {},
          blockType: { key: "exam-prep.topic" },
          topicDetails: null,
        },
      },
      {
        blockId: TOPIC_D_ID,
        proficiency: null,
        confidence: 15,
        evidenceCount: 2,
        block: {
          title: "Null",
          properties: {},
          blockType: { key: "exam-prep.topic" },
          topicDetails: null,
        },
      },
      {
        blockId: TOPIC_E_ID,
        proficiency: 80,
        confidence: 40,
        evidenceCount: 3,
        block: {
          title: "Exactly 80",
          properties: {},
          blockType: { key: "exam-prep.topic" },
          topicDetails: null,
        },
      },
      {
        blockId: CHAPTER_ID,
        proficiency: 55,
        confidence: 20,
        evidenceCount: 2,
        block: {
          title: "Chapter Block",
          properties: {},
          blockType: { key: "exam-prep.chapter" },
          topicDetails: null,
        },
      },
    ]

    // 2. blockIds: undefined preserves all rows (clamped) without scoped filtering
    const unscoped = await getWeakTopics(
      WORKSPACE_ID,
      USER_ID,
      10,
      false,
      txClient as never
    )
    expect(unscoped).toHaveLength(6)
    expect(unscoped.find((t) => t.blockId === TOPIC_A_ID)?.proficiency).toBe(0)
    expect(unscoped.find((t) => t.blockId === TOPIC_B_ID)?.proficiency).toBe(100)
    expect(unscoped.find((t) => t.blockId === TOPIC_C_ID)?.proficiency).toBe(0)
    expect(unscoped.find((t) => t.blockId === TOPIC_D_ID)?.proficiency).toBe(0)
    expect(unscoped.find((t) => t.blockId === TOPIC_E_ID)?.proficiency).toBe(80)

    // 3. Scoped: 100% missed is excluded; 80% not-missed is excluded; 80% missed is included
    const scopedNotMissed80 = await getWeakTopics(
      WORKSPACE_ID,
      USER_ID,
      10,
      false,
      txClient as never,
      {
        blockIds: [
          TOPIC_A_ID,
          TOPIC_B_ID,
          TOPIC_C_ID,
          TOPIC_D_ID,
          TOPIC_E_ID,
          CHAPTER_ID,
        ],
        missedBlockIds: [TOPIC_B_ID], // 100% missed should still be excluded
      }
    )
    expect(scopedNotMissed80.map((t) => t.blockId)).not.toContain(TOPIC_B_ID)
    expect(scopedNotMissed80.map((t) => t.blockId)).not.toContain(TOPIC_E_ID)
    expect(scopedNotMissed80.map((t) => t.blockId)).toContain(CHAPTER_ID)

    const scopedMissed80 = await getWeakTopics(
      WORKSPACE_ID,
      USER_ID,
      10,
      false,
      txClient as never,
      {
        blockIds: [TOPIC_B_ID, TOPIC_E_ID],
        missedBlockIds: [TOPIC_B_ID, TOPIC_E_ID],
      }
    )
    expect(scopedMissed80.map((t) => t.blockId)).toEqual([TOPIC_E_ID])
  })

  test("queueTopicsForRevisionAction handles mixed valid+foreign IDs, duplicate blockIds, non-topic blocks, and alreadyQueued with revisionCount === effectiveTarget", async () => {
    const pastIso = new Date(Date.now() - 60_000).toISOString()

    // Mix of 1 valid + 1 foreign -> rejects atomically with zero writes
    workspaceBlocks = [
      {
        id: TOPIC_A_ID,
        workspaceId: WORKSPACE_ID,
        revision: 1,
        properties: { revisionCount: 0 },
        blockType: { key: "exam-prep.topic" },
        topicDetails: { isImportant: false },
      },
      {
        id: FOREIGN_TOPIC_ID,
        workspaceId: "other-workspace",
        revision: 1,
        properties: { revisionCount: 0 },
        blockType: { key: "exam-prep.topic" },
        topicDetails: { isImportant: false },
      },
    ]
    await expect(
      queueTopicsForRevisionAction({
        workspaceSlug: "demo-ws",
        blockIds: [TOPIC_A_ID, FOREIGN_TOPIC_ID],
      })
    ).rejects.toThrow("One or more study topics could not be found in this workspace.")
    expect(blockUpdateMany).not.toHaveBeenCalled()

    // Duplicate blockIds -> deduplicates and writes once
    const dupResult = await queueTopicsForRevisionAction({
      workspaceSlug: "demo-ws",
      blockIds: [TOPIC_A_ID, TOPIC_A_ID],
    })
    expect(blockUpdateMany).toHaveBeenCalledTimes(1)
    expect(dupResult).toEqual({
      queuedBlockIds: [TOPIC_A_ID],
      bumpedTargetBlockIds: [],
      alreadyQueuedBlockIds: [],
      alreadyQueued: false,
    })

    // Non-topic block (exam-prep.chapter) -> zero writes, empty queued arrays, alreadyQueued: false
    blockUpdateMany.mockClear()
    workspaceBlocks = [
      {
        id: CHAPTER_ID,
        workspaceId: WORKSPACE_ID,
        revision: 1,
        properties: {},
        blockType: { key: "exam-prep.chapter" },
      },
    ]
    const chapterOnly = await queueTopicsForRevisionAction({
      workspaceSlug: "demo-ws",
      blockIds: [CHAPTER_ID],
    })
    expect(blockUpdateMany).not.toHaveBeenCalled()
    expect(chapterOnly).toEqual({
      queuedBlockIds: [],
      bumpedTargetBlockIds: [],
      alreadyQueuedBlockIds: [],
      alreadyQueued: false,
    })

    // revisionCount === effectiveTarget with nextRevision <= now -> NOT alreadyQueued; bumps target to 4!
    blockUpdateMany.mockClear()
    workspaceBlocks = [
      {
        id: TOPIC_C_ID,
        workspaceId: WORKSPACE_ID,
        revision: 5,
        properties: { revisionCount: 3, nextRevision: pastIso },
        blockType: { key: "exam-prep.topic" },
        topicDetails: { isImportant: false },
      },
    ]
    const atTargetResult = await queueTopicsForRevisionAction({
      workspaceSlug: "demo-ws",
      blockIds: [TOPIC_C_ID],
    })
    expect(blockUpdateMany).toHaveBeenCalledTimes(1)
    expect(atTargetResult).toEqual({
      queuedBlockIds: [TOPIC_C_ID],
      bumpedTargetBlockIds: [TOPIC_C_ID],
      alreadyQueuedBlockIds: [],
      alreadyQueued: false,
    })
  })

  test("getAttemptAnalysis sectionTitle fallback with empty/null section and null blueprints", async () => {
    currentAttemptRecord = {
      id: ATTEMPT_ID,
      assessmentId: ASSESSMENT_ID,
      status: "EVALUATED",
      startedAt: new Date("2026-12-01T10:00:00Z"),
      submittedAt: new Date("2026-12-01T11:00:00Z"),
      version: null,
      assessment: {
        blockId: ASSESSMENT_ID,
        workspaceId: WORKSPACE_ID,
        durationMinutes: 60,
        blueprint: null,
        block: { title: "Null Blueprint Mock", properties: {} },
      },
      responses: [
        {
          questionId: Q1_ID,
          answerText: null,
          isCorrect: true,
          awardedMarks: 1,
          timeSpentSeconds: 10,
          selectedOptions: [{ questionOption: { key: "A" } }],
          question: {
            id: Q1_ID,
            kind: "SINGLE_CHOICE",
            stem: "Q1",
            difficulty: 1,
            options: [{ id: OPT_A_ID, key: "A", content: "One" }],
            solution: null,
            targets: [],
          },
        },
      ],
    }
    currentAssessmentQuestions = [
      {
        questionId: Q1_ID,
        section: null,
        position: 0,
        marks: 1,
        negativeMarks: 0,
      },
    ]

    const analysis = await getAttemptAnalysis(WORKSPACE_ID, ATTEMPT_ID, USER_ID)
    expect(analysis?.questions[0]?.section).toBeNull()
    expect(analysis?.questions[0]?.sectionTitle).toBeNull()
    expect(analysis?.sections[0]).toMatchObject({
      section: "__all__",
      sectionTitle: null,
    })
  })
})
