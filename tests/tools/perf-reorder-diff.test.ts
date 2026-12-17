// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"

import type { ToolExecutionPrincipal } from "@/lib/tools/contracts"
import type { ExecuteToolActionInput } from "@/lib/tools/execute-tool-action"

mock.module("server-only", () => ({}))

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const INSTALLATION_ID = "22222222-2222-4222-8222-222222222222"
const ACTOR_ID = "33333333-3333-4333-8333-333333333333"
const SUBJECT_ID = "44444444-4444-4444-8444-444444444444"
const CHAPTER_ID = "55555555-5555-4555-8555-555555555555"
const ASSESSMENT_ID = "66666666-6666-4666-8666-666666666666"

const itemIds = [
  "a1111111-1111-4111-8111-111111111111",
  "a2222222-2222-4222-8222-222222222222",
  "a3333333-3333-4333-8333-333333333333",
  "a4444444-4444-4444-8444-444444444444",
  "a5555555-5555-4555-8555-555555555555",
]

let relationRows: Array<{
  id: string
  toBlockId: string
  position: number
  toBlock: { allowAgentAccess: boolean }
}> = []

let assessmentQuestionRows: Array<{
  questionId: string
  position: number
}> = []

let assessmentRevision = 3

const blockRelationUpdate = mock(
  async (args: { where: { id: string }; data: { position: number } }) => {
    const target = relationRows.find((row) => row.id === args.where.id)
    if (target) target.position = args.data.position
    return target ?? { id: args.where.id, position: args.data.position }
  }
)

const assessmentQuestionUpdateMany = mock(
  async (args: {
    where: { questionId?: { in: string[] } }
    data: { position: { increment: number } }
  }) => {
    const inIds = args.where.questionId?.in
    let count = 0
    for (const row of assessmentQuestionRows) {
      if (!inIds || inIds.includes(row.questionId)) {
        row.position += args.data.position.increment
        count += 1
      }
    }
    return { count }
  }
)

const assessmentQuestionUpdate = mock(
  async (args: {
    where: { assessmentId_questionId: { questionId: string } }
    data: { position: number }
  }) => {
    const row = assessmentQuestionRows.find(
      (candidate) =>
        candidate.questionId === args.where.assessmentId_questionId.questionId
    )
    if (row) row.position = args.data.position
    return row
  }
)

const toolRunCreate = mock(async (args: { data: { id: string } }) => ({
  id: args.data.id,
}))
const toolRunUpdate = mock(async (args: { where: { id: string } }) => ({
  id: args.where.id,
}))
const toolRunUpdateMany = mock(async () => ({ count: 1 }))
const toolRunPayloadUpdate = mock(async () => ({}))
const blockUpdateMany = mock(async () => {
  assessmentRevision += 1
  return { count: 1 }
})

const fakeTx = {
  $queryRaw: mock(async () => []),
  toolInstallation: {
    findFirstOrThrow: mock(async () => ({
      id: INSTALLATION_ID,
      toolReleaseId: "release-1",
      toolRelease: { manifest: {} },
    })),
    findFirst: mock(async () => ({
      id: INSTALLATION_ID,
      toolReleaseId: "release-1",
      toolRelease: { manifest: {} },
    })),
  },
  block: {
    findFirstOrThrow: mock(async () => ({ id: SUBJECT_ID })),
    findMany: mock(async () => [
      { id: SUBJECT_ID, revision: BigInt(1), allowAgentAccess: true },
    ]),
    findFirst: mock(async () => ({
      id: CHAPTER_ID,
      revision: BigInt(1),
      allowAgentAccess: true,
    })),
    updateMany: blockUpdateMany,
  },
  blockRelationType: {
    findUniqueOrThrow: mock(async ({ where }: { where: { key: string } }) => ({
      id: `rel-type-${where.key}`,
    })),
  },
  blockRelation: {
    findFirst: mock(async () => ({ fromBlockId: SUBJECT_ID })),
    findMany: mock(async () => relationRows),
    update: blockRelationUpdate,
  },
  blockType: {
    findUniqueOrThrow: mock(async ({ where }: { where: { key: string } }) => ({
      id: `bt-${where.key}`,
    })),
  },
  assessment: {
    findFirst: mock(async () => ({
      blockId: ASSESSMENT_ID,
      status: "DRAFT",
      block: { revision: BigInt(assessmentRevision) },
    })),
  },
  attempt: {
    findFirst: mock(async () => null),
  },
  assessmentQuestion: {
    findMany: mock(async () => assessmentQuestionRows),
    updateMany: assessmentQuestionUpdateMany,
    update: assessmentQuestionUpdate,
  },
  toolRun: {
    findFirst: mock(async () => null),
    create: toolRunCreate,
    update: toolRunUpdate,
    updateMany: toolRunUpdateMany,
  },
  toolRunPayload: {
    update: toolRunPayloadUpdate,
  },
}

mock.module("@/lib/prisma", () => ({
  prisma: {
    ...fakeTx,
    $transaction: async <T,>(
      fn: (tx: typeof fakeTx) => Promise<T>
    ): Promise<T> => fn(fakeTx),
  },
}))

const principal: ToolExecutionPrincipal = {
  workspaceId: WORKSPACE_ID,
  actorId: ACTOR_ID,
  invocationSource: "web",
}

function resetFixture() {
  relationRows = itemIds.map((id, position) => ({
    id: `rel-${position}`,
    toBlockId: id,
    position,
    toBlock: { allowAgentAccess: true },
  }))
  assessmentQuestionRows = itemIds.map((questionId, position) => ({
    questionId,
    position,
  }))
  assessmentRevision = 3
  blockRelationUpdate.mockClear()
  assessmentQuestionUpdateMany.mockClear()
  assessmentQuestionUpdate.mockClear()
  toolRunCreate.mockClear()
  toolRunUpdate.mockClear()
  blockUpdateMany.mockClear()
}

beforeEach(resetFixture)

describe("diff-only reorder optimizations", () => {
  test("createExamPrepReorderExecutor updates only changed positions (2 of 5) and issues 0 updates on no-op", async () => {
    const {
      executeExamPrepReorderChapters,
      executeExamPrepReorderTopics,
    } = await import("@/lib/tools/exam-prep-handlers")

    // Move index 1 & index 2 (1 slot swap out of 5 chapters)
    const swappedOrder = [
      itemIds[0],
      itemIds[2],
      itemIds[1],
      itemIds[3],
      itemIds[4],
    ]
    const reorderInput: ExecuteToolActionInput = {
      workspaceId: WORKSPACE_ID,
      installationId: INSTALLATION_ID,
      toolKey: "core.exam-prep",
      actionKey: "chapter.reorder",
      idempotencyKey: "reorder-swap-1",
      input: { subjectId: SUBJECT_ID, chapterIds: swappedOrder },
    }
    const swapResult = await executeExamPrepReorderChapters(
      reorderInput,
      principal,
      "1.0.0"
    )
    expect(swapResult.status).toBe("succeeded")
    expect(blockRelationUpdate).toHaveBeenCalledTimes(2)
    expect(
      blockRelationUpdate.mock.calls.map(
        ([arg]: [{ where: { id: string }; data: { position: number } }]) => [
          arg.where.id,
          arg.data.position,
        ]
      )
    ).toEqual([
      ["rel-2", 1],
      ["rel-1", 2],
    ])
    expect(toolRunCreate).toHaveBeenCalledTimes(1)
    expect(toolRunUpdate).toHaveBeenCalledTimes(1)

    // No-op reorder matching current positions [rel-0..4] should issue 0 updates
    blockRelationUpdate.mockClear()
    toolRunCreate.mockClear()
    toolRunUpdate.mockClear()
    const noopResult = await executeExamPrepReorderTopics(
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        toolKey: "core.exam-prep",
        actionKey: "topic.reorder",
        idempotencyKey: "reorder-noop-1",
        input: { chapterId: CHAPTER_ID, topicIds: swappedOrder },
      },
      principal,
      "1.0.0"
    )
    expect(noopResult.status).toBe("succeeded")
    expect(blockRelationUpdate).not.toHaveBeenCalled()
    expect(toolRunCreate).toHaveBeenCalledTimes(1)
    expect(toolRunUpdate).toHaveBeenCalledTimes(1)
  })

  test("syllabus.apply reorder operations skip unchanged relations", async () => {
    const { applyExamPrepSyllabusInTransaction } = await import(
      "@/lib/tools/exam-prep/syllabus-authoring"
    )

    // 1 slot swap on reorder-chapters updates only 2 of 5 relations
    const swapped = [
      itemIds[0],
      itemIds[1],
      itemIds[3],
      itemIds[2],
      itemIds[4],
    ]
    await applyExamPrepSyllabusInTransaction(
      fakeTx as unknown as Parameters<typeof applyExamPrepSyllabusInTransaction>[0],
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        toolKey: "core.exam-prep",
        actionKey: "syllabus.apply",
        idempotencyKey: "syllabus-apply-diff",
        input: {},
      },
      principal,
      "run-1",
      {
        examId: null,
        subjectId: SUBJECT_ID,
        expectedRevisions: [],
        operations: [{ op: "reorder-chapters", chapterRefs: swapped }],
      }
    )
    expect(blockRelationUpdate).toHaveBeenCalledTimes(2)

    // Exact same order as no-op reorder-topics issues 0 updates
    blockRelationUpdate.mockClear()
    await applyExamPrepSyllabusInTransaction(
      fakeTx as unknown as Parameters<typeof applyExamPrepSyllabusInTransaction>[0],
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        toolKey: "core.exam-prep",
        actionKey: "syllabus.apply",
        idempotencyKey: "syllabus-apply-noop",
        input: {},
      },
      principal,
      "run-2",
      {
        examId: null,
        subjectId: SUBJECT_ID,
        expectedRevisions: [],
        operations: [
          { op: "reorder-topics", chapterId: CHAPTER_ID, topicRefs: swapped },
        ],
      }
    )
    expect(blockRelationUpdate).not.toHaveBeenCalled()
  })

  test("assessment.reorder-questions only shifts and updates changed question positions", async () => {
    const { executeMockTestsAssessmentReorderQuestions } = await import(
      "@/lib/tools/mock-tests-handlers"
    )

    const swappedQuestions = [
      itemIds[0],
      itemIds[2],
      itemIds[1],
      itemIds[3],
      itemIds[4],
    ]
    const result = await executeMockTestsAssessmentReorderQuestions.execute(
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.reorder-questions",
        idempotencyKey: "mock-reorder-swap",
        input: {
          assessmentId: ASSESSMENT_ID,
          expectedRevision: 3,
          questionIds: swappedQuestions,
        },
      },
      principal,
      "mock-tests.assessment.reorder-questions.v1"
    )
    expect(result.status).toBe("succeeded")
    expect(result.data).toMatchObject({
      assessment: { id: ASSESSMENT_ID, revision: 4 },
    })
    expect(assessmentQuestionUpdateMany).toHaveBeenCalledTimes(1)
    expect(
      assessmentQuestionUpdateMany.mock.calls[0]?.[0]?.where.questionId?.in
    ).toEqual([itemIds[2], itemIds[1]])
    expect(assessmentQuestionUpdate).toHaveBeenCalledTimes(2)
    expect(blockUpdateMany).toHaveBeenCalledTimes(1)

    // No-op reorder matching [0..4] skips all position updates and revision bump
    assessmentQuestionUpdateMany.mockClear()
    assessmentQuestionUpdate.mockClear()
    blockUpdateMany.mockClear()
    const noopResult = await executeMockTestsAssessmentReorderQuestions.execute(
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.reorder-questions",
        idempotencyKey: "mock-reorder-noop",
        input: {
          assessmentId: ASSESSMENT_ID,
          expectedRevision: 4,
          questionIds: swappedQuestions,
        },
      },
      principal,
      "mock-tests.assessment.reorder-questions.v1"
    )
    expect(noopResult.status).toBe("succeeded")
    expect(noopResult.data).toMatchObject({
      assessment: { id: ASSESSMENT_ID, revision: 4 },
    })
    expect(assessmentQuestionUpdateMany).not.toHaveBeenCalled()
    expect(assessmentQuestionUpdate).not.toHaveBeenCalled()
    expect(blockUpdateMany).not.toHaveBeenCalled()
  })
})
