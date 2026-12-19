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
const Q2_ID = "66666666-6666-4666-8666-666666666666"
const OPT_A_ID = "88888888-8888-4888-8888-888888888888"
const TOPIC_A_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const TOPIC_B_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const TOPIC_C_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const TOPIC_D_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
const CHAPTER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
const SUBJECT_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff"
const FOREIGN_TOPIC_ID = "99999999-9999-4999-8999-999999999999"

let writeAuthMode: "ok" | "viewer" | "unauthenticated" = "ok"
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
let blockRelations: Array<{
  fromBlockId: string
  toBlockId: string
  relationTypeKey: string
}> = []
let subjectBlocks: Array<{
  id: string
  properties: Record<string, unknown>
}> = []
let updateManyCount = 1

const attemptFindFirst = mock(async () => currentAttemptRecord)
const versionQuestionFindMany = mock(async () => currentVersionQuestions)
const assessmentQuestionFindMany = mock(async () => currentAssessmentQuestions)
const topicProgressFindMany = mock(async (_args: Record<string, unknown>) =>
  topicProgressRows
)
const blockRelationFindMany = mock(async (args: Record<string, unknown>) => {
  const where = args.where as {
    toBlockId?: { in?: string[] }
    relationType?: { key?: string | { in?: string[] } }
  }
  const toIds = new Set(where?.toBlockId?.in ?? [])
  const relKey = where?.relationType?.key
  const keySet =
    typeof relKey === "string"
      ? new Set([relKey])
      : new Set(relKey?.in ?? [])
  return blockRelations
    .filter((r) => toIds.has(r.toBlockId) && keySet.has(r.relationTypeKey))
    .map((r) => {
      const subject = subjectBlocks.find((s) => s.id === r.fromBlockId)
      return {
        fromBlockId: r.fromBlockId,
        toBlockId: r.toBlockId,
        fromBlock: { properties: subject?.properties ?? {} },
      }
    })
})
const blockFindMany = mock(async (args: Record<string, unknown>) => {
  const where = args.where as {
    id?: { in?: string[] }
    workspaceId?: string
    status?: string
    archivedAt?: null
  }
  const ids = new Set(where?.id?.in ?? [])
  const fromAction = workspaceBlocks.filter(
    (b) =>
      ids.has(b.id) &&
      (!where.workspaceId || b.workspaceId === where.workspaceId) &&
      (b.status ?? "ACTIVE") === "ACTIVE" &&
      (b.archivedAt ?? null) === null
  )
  if (fromAction.length > 0) return fromAction
  return subjectBlocks.filter((s) => ids.has(s.id))
})
const blockUpdateMany = mock(async (_args: Record<string, unknown>) => ({
  count: updateManyCount,
}))

const txClient = {
  attempt: { findFirst: attemptFindFirst },
  assessmentVersionQuestion: { findMany: versionQuestionFindMany },
  assessmentQuestion: { findMany: assessmentQuestionFindMany },
  topicProgress: { findMany: topicProgressFindMany },
  blockRelation: { findMany: blockRelationFindMany },
  block: { findMany: blockFindMany, updateMany: blockUpdateMany },
}

const transactionMock = mock(
  async (
    operation: (tx: typeof txClient) => Promise<unknown>,
    _options?: unknown
  ) => operation(txClient)
)

mock.module("@/lib/prisma", () => ({
  prisma: {
    ...txClient,
    $transaction: transactionMock,
  },
}))

class MockActionContextError extends Error {}

mock.module("@/lib/tools/definitions/mock-tests/action-context", () => ({
  MockTestsActionContextError: MockActionContextError,
  getMockTestsActionContext: async (workspaceSlug: string) => ({
    userId: USER_ID,
    workspaceId: WORKSPACE_ID,
    workspaceSlug,
    installationId: INSTALLATION_ID,
    role: "OWNER",
  }),
  getMockTestsWriteContext: async (workspaceSlug: string) => {
    if (writeAuthMode === "unauthenticated") {
      throw new Error("Authentication required.")
    }
    if (writeAuthMode === "viewer") {
      throw new MockActionContextError(
        "You do not have permission to modify Mock Tests data in this workspace."
      )
    }
    return {
      userId: USER_ID,
      workspaceId: WORKSPACE_ID,
      workspaceSlug,
      installationId: INSTALLATION_ID,
      role: "OWNER",
    }
  },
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

function makePublishedContent(questionId: string, blockIds: string[]) {
  return {
    id: questionId,
    kind: "SINGLE_CHOICE",
    stem: `<p>Stem ${questionId}</p>`,
    difficulty: 2,
    options: [{ id: OPT_A_ID, key: "A", content: "Option A", position: 0 }],
    solution: {
      numericAnswer: null,
      textAnswer: null,
      explanation: "Explanation",
      correctOptions: [{ questionOptionId: OPT_A_ID }],
      gradingConfig: null,
    },
    targets: blockIds.map((blockId) => ({ blockId, weight: 100 })),
  }
}

beforeEach(() => {
  writeAuthMode = "ok"
  currentAttemptRecord = null
  currentVersionQuestions = []
  currentAssessmentQuestions = []
  topicProgressRows = []
  workspaceBlocks = []
  blockRelations = []
  subjectBlocks = []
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

describe("getAttemptAnalysis sectionTitle and scoped weakTopics", () => {
  test("resolves sectionTitle from version.blueprint ?? assessment.blueprint and falls back to section ID when unmatched", async () => {
    currentAttemptRecord = {
      id: ATTEMPT_ID,
      assessmentId: ASSESSMENT_ID,
      status: "EVALUATED",
      startedAt: new Date("2026-12-01T10:00:00Z"),
      submittedAt: new Date("2026-12-01T11:00:00Z"),
      version: {
        id: "ver-1",
        title: "GATE Mock v2",
        durationMinutes: 60,
        benchmarks: null,
        revealSolutions: true,
        blueprint: {
          sections: [
            { key: "sec_1m", title: "Section A: General Aptitude" },
          ],
        },
      },
      assessment: {
        blockId: ASSESSMENT_ID,
        workspaceId: WORKSPACE_ID,
        durationMinutes: 60,
        blueprint: {
          sections: [
            { key: "sec_1m", title: "Stale Draft Title" },
            { key: "sec_2m", title: "Assessment Fallback Title" },
          ],
        },
        block: { title: "GATE Mock", properties: {} },
      },
      responses: [
        {
          questionId: Q1_ID,
          answerText: null,
          isCorrect: true,
          awardedMarks: 1,
          timeSpentSeconds: 30,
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
        {
          questionId: Q2_ID,
          answerText: null,
          isCorrect: false,
          awardedMarks: -0.33,
          timeSpentSeconds: 45,
          selectedOptions: [],
          question: {
            id: Q2_ID,
            kind: "SINGLE_CHOICE",
            stem: "Q2",
            difficulty: 2,
            options: [{ id: OPT_A_ID, key: "A", content: "One" }],
            solution: null,
            targets: [],
          },
        },
      ],
    }

    currentVersionQuestions = [
      {
        questionId: Q1_ID,
        section: "sec_1m",
        position: 0,
        marks: 1,
        negativeMarks: 0,
        content: makePublishedContent(Q1_ID, []),
      },
      {
        questionId: Q2_ID,
        section: "sec_unmapped",
        position: 1,
        marks: 2,
        negativeMarks: -0.66,
        content: makePublishedContent(Q2_ID, []),
      },
    ]

    const analysis = await getAttemptAnalysis(WORKSPACE_ID, ATTEMPT_ID, USER_ID)
    expect(analysis).not.toBeNull()
    expect(analysis?.questions.map((q) => [q.section, q.sectionTitle])).toEqual([
      ["sec_1m", "Section A: General Aptitude"],
      ["sec_unmapped", "sec_unmapped"],
    ])
    expect(analysis?.sections.map((s) => [s.section, s.sectionTitle])).toEqual([
      ["sec_1m", "Section A: General Aptitude"],
      ["sec_unmapped", "sec_unmapped"],
    ])
    // Neither question had linked targets, so weakTopics must stay empty.
    expect(analysis?.weakTopics).toEqual([])
    expect(topicProgressFindMany).not.toHaveBeenCalled()
  })

  test("falls back to assessment.blueprint and scopes weakTopics strictly to linked question targets", async () => {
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
        blueprint: {
          sections: [{ key: "sec_2m", title: "Section B: Core CS" }],
        },
        block: { title: "Unversioned Mock", properties: {} },
      },
      responses: [
        {
          questionId: Q1_ID,
          answerText: null,
          isCorrect: false,
          awardedMarks: -0.66,
          timeSpentSeconds: 50,
          selectedOptions: [],
          question: {
            id: Q1_ID,
            kind: "SINGLE_CHOICE",
            stem: "Q1",
            difficulty: 2,
            options: [{ id: OPT_A_ID, key: "A", content: "One" }],
            solution: null,
            targets: [{ blockId: TOPIC_A_ID }],
          },
        },
      ],
    }

    currentAssessmentQuestions = [
      {
        questionId: Q1_ID,
        section: "sec_2m",
        position: 0,
        marks: 2,
        negativeMarks: -0.66,
      },
    ]

    topicProgressRows = [
      {
        blockId: TOPIC_A_ID,
        proficiency: -33,
        confidence: 10,
        evidenceCount: 1,
        block: {
          title: "Paging & Virtual Memory",
          properties: { revisionCount: 1, nextRevision: "2020-01-01T00:00:00Z" },
          blockType: { key: "exam-prep.topic" },
          topicDetails: { isImportant: false },
        },
      },
    ]

    const analysis = await getAttemptAnalysis(WORKSPACE_ID, ATTEMPT_ID, USER_ID)
    expect(analysis?.sections[0]).toMatchObject({
      section: "sec_2m",
      sectionTitle: "Section B: Core CS",
    })
    expect(topicProgressFindMany).toHaveBeenCalledTimes(1)
    const callWhere = (
      topicProgressFindMany.mock.calls[0]?.[0] as {
        where: { blockId?: { in?: string[] } }
      }
    )?.where
    expect(callWhere.blockId).toEqual({ in: [TOPIC_A_ID] })
    expect(analysis?.weakTopics).toHaveLength(1)
    expect(analysis?.weakTopics[0]).toMatchObject({
      blockId: TOPIC_A_ID,
      proficiency: 0,
      revisionCount: 1,
      revisionTarget: 3,
      isQueuedForRevision: true,
    })
  })
})

describe("getWeakTopics", () => {
  test("returns [] immediately when passed blockIds: []", async () => {
    const result = await getWeakTopics(
      WORKSPACE_ID,
      USER_ID,
      10,
      false,
      txClient as never,
      { blockIds: [] }
    )
    expect(result).toEqual([])
    expect(topicProgressFindMany).not.toHaveBeenCalled()
  })

  test("clamps proficiency to [0, 100], prioritizes missed topics, and resolves revision targets and queue state", async () => {
    const pastIso = new Date(Date.now() - 3600_000).toISOString()
    const futureIso = new Date(Date.now() + 86400_000).toISOString()

    blockRelations = [
      {
        fromBlockId: CHAPTER_ID,
        toBlockId: TOPIC_B_ID,
        relationTypeKey: "exam-prep.chapter-has-topic",
      },
      {
        fromBlockId: CHAPTER_ID,
        toBlockId: TOPIC_C_ID,
        relationTypeKey: "exam-prep.chapter-has-topic",
      },
      {
        fromBlockId: SUBJECT_ID,
        toBlockId: CHAPTER_ID,
        relationTypeKey: "exam-prep.subject-has-chapter",
      },
    ]
    subjectBlocks = [
      {
        id: SUBJECT_ID,
        properties: {
          revisionTarget: 4,
          highYieldRevisionTarget: 7,
        },
      },
    ]

    topicProgressRows = [
      {
        // High mastery non-missed topic -> filtered out
        blockId: TOPIC_D_ID,
        proficiency: 92,
        confidence: 80,
        evidenceCount: 5,
        block: {
          title: "Mastered Topic",
          properties: {},
          blockType: { key: "exam-prep.topic" },
          topicDetails: { isImportant: false },
        },
      },
      {
        // Not missed, lowest proficiency (-33.4 clamps to 0), topic override target = 6, already queued
        blockId: TOPIC_A_ID,
        proficiency: -33.4,
        confidence: 20,
        evidenceCount: 2,
        block: {
          title: "Negative Mastery Topic",
          properties: {
            revisionCount: 2,
            revisionTarget: 6,
            nextRevision: pastIso,
          },
          blockType: { key: "exam-prep.topic" },
          topicDetails: { isImportant: false },
        },
      },
      {
        // Missed topic with 85% proficiency -> kept and prioritized ahead of non-missed TOPIC_A_ID;
        // inherits subject high-yield policy (7)
        blockId: TOPIC_B_ID,
        proficiency: 85,
        confidence: 50,
        evidenceCount: 3,
        block: {
          title: "Missed High-Yield Topic",
          properties: {
            revisionCount: 1,
            nextRevision: futureIso,
          },
          blockType: { key: "exam-prep.topic" },
          topicDetails: { isImportant: true },
        },
      },
      {
        // Missed topic with target already met (revisionCount >= effectiveTarget) -> isQueuedForRevision false
        blockId: TOPIC_C_ID,
        proficiency: 40,
        confidence: 30,
        evidenceCount: 4,
        block: {
          title: "Target Met Missed Topic",
          properties: {
            revisionCount: 4,
            nextRevision: pastIso,
          },
          blockType: { key: "exam-prep.topic" },
          topicDetails: { isImportant: false },
        },
      },
    ]

    const result = await getWeakTopics(
      WORKSPACE_ID,
      USER_ID,
      10,
      false,
      txClient as never,
      {
        blockIds: [TOPIC_A_ID, TOPIC_B_ID, TOPIC_C_ID, TOPIC_D_ID],
        missedBlockIds: [TOPIC_B_ID, TOPIC_C_ID],
      }
    )

    expect(result.map((r) => r.blockId)).toEqual([
      TOPIC_C_ID,
      TOPIC_B_ID,
      TOPIC_A_ID,
    ])
    expect(result[0]).toMatchObject({
      blockId: TOPIC_C_ID,
      proficiency: 40,
      revisionCount: 4,
      revisionTarget: 4,
      isQueuedForRevision: false,
    })
    expect(result[1]).toMatchObject({
      blockId: TOPIC_B_ID,
      proficiency: 85,
      revisionCount: 1,
      revisionTarget: 7,
      isQueuedForRevision: false,
    })
    expect(result[2]).toMatchObject({
      blockId: TOPIC_A_ID,
      proficiency: 0,
      revisionCount: 2,
      revisionTarget: 6,
      isQueuedForRevision: true,
    })
  })
})

describe("queueTopicsForRevisionAction", () => {
  test("rejects unauthenticated, VIEWER, invalid input, and foreign-workspace blockIds", async () => {
    await expect(
      queueTopicsForRevisionAction({
        workspaceSlug: "demo-ws",
        blockIds: [],
      })
    ).rejects.toThrow()

    writeAuthMode = "unauthenticated"
    await expect(
      queueTopicsForRevisionAction({
        workspaceSlug: "demo-ws",
        blockIds: [TOPIC_A_ID],
      })
    ).rejects.toThrow("Authentication required.")

    writeAuthMode = "viewer"
    await expect(
      queueTopicsForRevisionAction({
        workspaceSlug: "demo-ws",
        blockIds: [TOPIC_A_ID],
      })
    ).rejects.toThrow(/permission/i)

    writeAuthMode = "ok"
    workspaceBlocks = [
      {
        id: FOREIGN_TOPIC_ID,
        workspaceId: "other-workspace",
        revision: 1,
        properties: {},
        blockType: { key: "exam-prep.topic" },
      },
    ]
    await expect(
      queueTopicsForRevisionAction({
        workspaceSlug: "demo-ws",
        blockIds: [FOREIGN_TOPIC_ID],
      })
    ).rejects.toThrow()
    expect(blockUpdateMany).not.toHaveBeenCalled()
  })

  test("schedules under-target topics, bumps target when revisionCount >= effectiveTarget, is idempotent, and revalidates paths", async () => {
    const pastIso = new Date(Date.now() - 60_000).toISOString()

    workspaceBlocks = [
      // Under target (1 < 3) and not yet queued -> set nextRevision only
      {
        id: TOPIC_A_ID,
        workspaceId: WORKSPACE_ID,
        revision: 2,
        properties: { revisionCount: 1 },
        blockType: { key: "exam-prep.topic" },
        topicDetails: { isImportant: false },
      },
      // At/above target (5 >= 5 high-yield) -> bump revisionTarget to 6 and set nextRevision
      {
        id: TOPIC_B_ID,
        workspaceId: WORKSPACE_ID,
        revision: 4,
        properties: { revisionCount: 5 },
        blockType: { key: "exam-prep.topic" },
        topicDetails: { isImportant: true },
      },
      // Already queued (nextRevision <= now && revisionCount < effectiveTarget) -> idempotent no-op
      {
        id: TOPIC_C_ID,
        workspaceId: WORKSPACE_ID,
        revision: 3,
        properties: { revisionCount: 1, nextRevision: pastIso },
        blockType: { key: "exam-prep.topic" },
        topicDetails: { isImportant: false },
      },
    ]

    const mixedResult = await queueTopicsForRevisionAction({
      workspaceSlug: "demo-ws",
      blockIds: [TOPIC_A_ID, TOPIC_B_ID, TOPIC_C_ID],
      attemptId: ATTEMPT_ID,
    })

    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(blockUpdateMany).toHaveBeenCalledTimes(2)

    const updateA = blockUpdateMany.mock.calls[0]?.[0] as {
      where: { id: string; workspaceId: string; revision: number }
      data: {
        properties: Record<string, unknown>
        revision: { increment: number }
      }
    }
    expect(updateA.where).toEqual({
      id: TOPIC_A_ID,
      workspaceId: WORKSPACE_ID,
      revision: 2,
    })
    expect(updateA.data.revision).toEqual({ increment: 1 })
    expect(typeof updateA.data.properties.nextRevision).toBe("string")
    expect(updateA.data.properties.revisionTarget).toBeUndefined()

    const updateB = blockUpdateMany.mock.calls[1]?.[0] as {
      where: { id: string; workspaceId: string; revision: number }
      data: {
        properties: Record<string, unknown>
        revision: { increment: number }
      }
    }
    expect(updateB.where).toEqual({
      id: TOPIC_B_ID,
      workspaceId: WORKSPACE_ID,
      revision: 4,
    })
    expect(updateB.data.properties.revisionTarget).toBe(6)
    expect(typeof updateB.data.properties.nextRevision).toBe("string")

    expect(mixedResult).toEqual({
      queuedBlockIds: [TOPIC_A_ID, TOPIC_B_ID, TOPIC_C_ID],
      bumpedTargetBlockIds: [TOPIC_B_ID],
      alreadyQueuedBlockIds: [TOPIC_C_ID],
      alreadyQueued: false,
    })
    expect(
      revalidateCalls.some((c) => c.path.includes("/workspace/demo-ws/exam-prep"))
    ).toBe(true)
    expect(
      revalidateCalls.some((c) =>
        c.path.includes(`/workspace/demo-ws/assessments/attempts/${ATTEMPT_ID}/analysis`)
      )
    ).toBe(true)

    // Repeat with only already-queued topic -> alreadyQueued: true and zero DB writes
    blockUpdateMany.mockClear()
    const idempotentOnly = await queueTopicsForRevisionAction({
      workspaceSlug: "demo-ws",
      blockIds: [TOPIC_C_ID],
    })
    expect(blockUpdateMany).not.toHaveBeenCalled()
    expect(idempotentOnly).toEqual({
      queuedBlockIds: [TOPIC_C_ID],
      bumpedTargetBlockIds: [],
      alreadyQueuedBlockIds: [TOPIC_C_ID],
      alreadyQueued: true,
    })
  })

  test("throws on optimistic revision conflict when updateMany affects 0 rows", async () => {
    workspaceBlocks = [
      {
        id: TOPIC_A_ID,
        workspaceId: WORKSPACE_ID,
        revision: 1,
        properties: { revisionCount: 0 },
        blockType: { key: "exam-prep.topic" },
        topicDetails: { isImportant: false },
      },
    ]
    updateManyCount = 0

    await expect(
      queueTopicsForRevisionAction({
        workspaceSlug: "demo-ws",
        blockIds: [TOPIC_A_ID],
      })
    ).rejects.toThrow()
  })
})
