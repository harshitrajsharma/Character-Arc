// @ts-expect-error Bun supplies this module in test runs.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { validateToolActionInput } from "@/lib/tools/action-contract"
import {
  mockTestsErgonomicsManifest,
  mockTestsQuestionShuffleManifest,
} from "@/lib/tools/definitions/mock-tests/manifest"
import type { ToolExecutionPrincipal } from "@/lib/tools/contracts"

mock.module("server-only", () => ({}))

const WS_ID = "11111111-1111-4111-8111-111111111111"
const INST_ID = "22222222-2222-4222-8222-222222222222"
const ACTOR_ID = "33333333-3333-4333-8333-333333333333"
const ASSESSMENT_ID = "44444444-4444-4444-8444-444444444444"
const EXAM_BLOCK_ID = "55555555-5555-4555-8555-555555555555"
const VISIBLE_TOPIC_ID = "66666666-6666-4666-8666-666666666666"
const HIDDEN_TOPIC_ID = "77777777-7777-4777-8777-777777777777"
const QUESTION_ID = "88888888-8888-4888-8888-888888888888"

const agentPrincipal: ToolExecutionPrincipal = {
  actorId: ACTOR_ID,
  workspaceId: WS_ID,
  invocationSource: "mcp",
}

const webPrincipal: ToolExecutionPrincipal = {
  actorId: ACTOR_ID,
  workspaceId: WS_ID,
  invocationSource: "web",
}

type AssessmentState = {
  blockId: string
  workspaceId: string
  installationId: string
  title: string
  revision: number
  updatedAt: Date
  allowAgentAccess: boolean
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
  durationMinutes: number | null
  totalMarks: number | null
  instructions: string | null
  examBlockId: string | null
  properties: Record<string, unknown>
  blueprint: Record<string, unknown>
  questionCount: number
}

let state: AssessmentState
let lastAssessmentFindFirstSelect: unknown = null
let lastQuestionsTargetsWhere: unknown = null
let lastAssessmentUpdateData: Record<string, unknown> | null = null
let lastBlockUpdateData: Record<string, unknown> | null = null
let recordedRuns: Array<{ actionKey: string }> = []

const storedTargets = [
  {
    blockId: VISIBLE_TOPIC_ID,
    weight: 70,
    isPrimary: true,
    block: { allowAgentAccess: true, status: "ACTIVE", archivedAt: null },
  },
  {
    blockId: HIDDEN_TOPIC_ID,
    weight: 30,
    isPrimary: false,
    block: { allowAgentAccess: false, status: "ACTIVE", archivedAt: null },
  },
]

const fakeTx = {
  $queryRaw: async () => [],
  workspaceMember: {
    findFirst: async () => ({ role: "OWNER" }),
    findUnique: async () => ({ role: "OWNER" }),
  },
  toolInstallation: {
    findFirst: async () => ({ id: INST_ID, toolReleaseId: "rel-1.9.0" }),
    findFirstOrThrow: async () => ({
      id: INST_ID,
      toolReleaseId: "rel-1.9.0",
      toolRelease: { manifest: mockTestsErgonomicsManifest },
    }),
  },
  toolRun: {
    create: async ({ data }: { data: { actionKey: string } }) => {
      recordedRuns.push({ actionKey: data.actionKey })
      return { id: "run-1" }
    },
    findFirst: async () => null,
    update: async () => ({ id: "run-1" }),
    updateMany: async () => ({ count: 1 }),
  },
  toolRunPayload: {
    update: async () => ({}),
  },
  attempt: {
    findFirst: async () => null,
  },
  assessmentQuestion: {
    findMany: async ({
      select,
    }: {
      select?: {
        question?: {
          select?: {
            targets?: {
              where?: {
                block?: { allowAgentAccess?: boolean }
              }
            }
          }
        }
      }
    }) => {
      const targetWhere = select?.question?.select?.targets?.where
      lastQuestionsTargetsWhere = targetWhere
      const requireVisible = targetWhere?.block?.allowAgentAccess === true
      const filteredTargets = requireVisible
        ? storedTargets.filter((t) => t.block.allowAgentAccess)
        : storedTargets
      return [
        {
          questionId: QUESTION_ID,
          section: "sec_a",
          position: 0,
          marks: 2,
          negativeMarks: -0.5,
          question: {
            id: QUESTION_ID,
            kind: "SINGLE_CHOICE",
            stem: "Sample stem?",
            difficulty: 2,
            options: [{ key: "A", content: "Option A" }],
            targets: filteredTargets.map((t) => ({
              blockId: t.blockId,
              weight: t.weight,
              isPrimary: t.isPrimary,
            })),
          },
        },
      ]
    },
  },
  block: {
    findFirst: async () => ({
      id: state.blockId,
      title: state.title,
      revision: BigInt(state.revision),
      allowAgentAccess: state.allowAgentAccess,
      properties: state.properties,
      assessmentDetails: {
        workspaceId: state.workspaceId,
        status: state.status,
        durationMinutes: state.durationMinutes,
        totalMarks: state.totalMarks,
        instructions: state.instructions,
        examBlockId: state.examBlockId,
        blueprint: state.blueprint,
      },
    }),
    update: async ({ data }: { data: Record<string, unknown> }) => {
      lastBlockUpdateData = data
      if (typeof data.title === "string") state.title = data.title
      if (data.properties && typeof data.properties === "object") {
        state.properties = data.properties as Record<string, unknown>
      }
      return state
    },
    updateMany: async () => {
      state.revision += 1
      return { count: 1 }
    },
  },
  assessment: {
    findFirst: async (args: {
      where: { blockId: string; workspaceId: string }
      select?: unknown
    }) => {
      lastAssessmentFindFirstSelect = args.select
      if (
        args.where.blockId !== state.blockId ||
        args.where.workspaceId !== state.workspaceId
      ) {
        return null
      }
      return {
        blockId: state.blockId,
        status: state.status,
        durationMinutes: state.durationMinutes,
        totalMarks: state.totalMarks,
        instructions: state.instructions,
        examBlockId: state.examBlockId,
        blueprint: state.blueprint,
        block: {
          title: state.title,
          revision: BigInt(state.revision),
          updatedAt: state.updatedAt,
          allowAgentAccess: state.allowAgentAccess,
          properties: state.properties,
        },
        _count: {
          questions: state.questionCount,
        },
      }
    },
    update: async ({ data }: { data: Record<string, unknown> }) => {
      lastAssessmentUpdateData = data
      if ("examBlockId" in data) {
        state.examBlockId = data.examBlockId as string | null
      }
      if ("durationMinutes" in data) {
        state.durationMinutes = data.durationMinutes as number | null
      }
      if ("totalMarks" in data) {
        state.totalMarks = data.totalMarks as number | null
      }
      if ("instructions" in data) {
        state.instructions = data.instructions as string | null
      }
      if ("blueprint" in data && data.blueprint) {
        state.blueprint = data.blueprint as Record<string, unknown>
      }
      return state
    },
  },
}

mock.module("@/lib/prisma", () => ({
  prisma: {
    $transaction: async <T,>(cb: (tx: typeof fakeTx) => Promise<T>) =>
      cb(fakeTx),
  },
}))

const {
  assertSafeAssessmentConfigInput,
  updateAssessmentConfigService,
} = await import("@/lib/tools/mock-tests/authoring-services")
const {
  executeMockTestsAssessmentGetDetail,
  executeMockTestsAssessmentGetQuestions,
} = await import("@/lib/tools/mock-tests-handlers")

beforeEach(() => {
  state = {
    blockId: ASSESSMENT_ID,
    workspaceId: WS_ID,
    installationId: INST_ID,
    title: "GATE OS Full Mock",
    revision: 3,
    updatedAt: new Date("2026-12-21T10:00:00.000Z"),
    allowAgentAccess: true,
    status: "DRAFT",
    durationMinutes: 90,
    totalMarks: 100,
    instructions: "Read carefully before starting.",
    examBlockId: EXAM_BLOCK_ID,
    properties: { passingBenchmark: 40, distinctionBenchmark: 80 },
    blueprint: {
      sections: [{ key: "sec_a", title: "Section A" }],
      calculatorAllowed: true,
      shuffleQuestions: false,
      taxonomy: {
        paperType: "subject_wise",
        subjectScope: "single_subject",
        subjects: ["Operating Systems"],
        examTag: "GATE-2027",
      },
      visibility: "private",
      allowCloning: false,
    },
    questionCount: 12,
  }
  lastAssessmentFindFirstSelect = null
  lastQuestionsTargetsWhere = null
  lastAssessmentUpdateData = null
  lastBlockUpdateData = null
  recordedRuns = []
})

describe("core.mock-tests@1.9.0 ergonomics, partial updates, and readback", () => {
  test("updateAssessmentConfigService performs true partial patches and echoes full config", async () => {
    const updated = await updateAssessmentConfigService(
      fakeTx as never,
      {
        workspaceId: WS_ID,
        installationId: INST_ID,
        assessmentId: ASSESSMENT_ID,
        expectedRevision: 3,
        input: {
          blueprint: { calculatorAllowed: false },
        },
      },
      agentPrincipal
    )

    // Omitted fields are NOT included in Prisma update data (no silent wipe to null).
    expect(lastBlockUpdateData).not.toHaveProperty("title")
    expect(lastAssessmentUpdateData).not.toHaveProperty("durationMinutes")
    expect(lastAssessmentUpdateData).not.toHaveProperty("totalMarks")
    expect(lastAssessmentUpdateData).not.toHaveProperty("instructions")
    expect(lastAssessmentUpdateData).not.toHaveProperty("examBlockId")

    // Existing DB values remain intact and are echoed back.
    expect(updated).toMatchObject({
      id: ASSESSMENT_ID,
      title: "GATE OS Full Mock",
      revision: 4,
      durationMinutes: 90,
      totalMarks: 100,
      instructions: "Read carefully before starting.",
      examBlockId: EXAM_BLOCK_ID,
      passingBenchmark: 40,
      distinctionBenchmark: 80,
      blueprint: {
        sections: [{ key: "sec_a", title: "Section A" }],
        calculatorAllowed: false,
        shuffleQuestions: false,
        visibility: "private",
        allowCloning: false,
      },
    })

    // Explicit null clears nullable fields while preserving title.
    const cleared = await updateAssessmentConfigService(
      fakeTx as never,
      {
        workspaceId: WS_ID,
        installationId: INST_ID,
        assessmentId: ASSESSMENT_ID,
        expectedRevision: 4,
        input: {
          durationMinutes: null,
          totalMarks: null,
          instructions: null,
        },
      },
      agentPrincipal
    )
    expect(cleared).toMatchObject({
      id: ASSESSMENT_ID,
      title: "GATE OS Full Mock",
      revision: 5,
      durationMinutes: null,
      totalMarks: null,
      instructions: null,
      examBlockId: EXAM_BLOCK_ID,
    })

    // Whitespace-only title is rejected even when requireTitle is false.
    expect(() =>
      assertSafeAssessmentConfigInput({ title: "   " }, "mcp", {
        requireTitle: false,
      })
    ).toThrow(/title is required/i)

    // Create path keeps requireTitle = true by default.
    expect(() => assertSafeAssessmentConfigInput({}, "mcp")).toThrow(
      /title is required/i
    )
  })

  test("assessment.get-detail returns full config without keys/governance fields and enforces allowAgentAccess", async () => {
    const detail = await executeMockTestsAssessmentGetDetail.execute(
      {
        workspaceId: WS_ID,
        installationId: INST_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.get-detail",
        idempotencyKey: "detail-read-1",
        input: { assessmentId: ASSESSMENT_ID },
      },
      agentPrincipal,
      "mock-tests.assessment.get-detail.v1"
    )
    expect(detail.status).toBe("succeeded")
    expect(detail.data).toEqual({
      id: ASSESSMENT_ID,
      title: "GATE OS Full Mock",
      revision: 3,
      status: "DRAFT",
      updatedAt: "2026-12-21T10:00:00.000Z",
      durationMinutes: 90,
      totalMarks: 100,
      instructions: "Read carefully before starting.",
      examBlockId: EXAM_BLOCK_ID,
      passingBenchmark: 40,
      distinctionBenchmark: 80,
      blueprint: {
        sections: [{ key: "sec_a", title: "Section A" }],
        calculatorAllowed: true,
        shuffleQuestions: false,
        taxonomy: {
          paperType: "subject_wise",
          subjectScope: "single_subject",
          subjects: ["Operating Systems"],
          examTag: "GATE-2027",
        },
      },
      questionCount: 12,
    })
    const serializedSelect = JSON.stringify(lastAssessmentFindFirstSelect)
    expect(serializedSelect).not.toContain("solution")
    expect(serializedSelect).not.toContain("answer")
    expect(detail.data).not.toHaveProperty("blueprint.visibility")
    expect(detail.data).not.toHaveProperty("blueprint.allowCloning")

    // Hidden test is forbidden for external agents, allowed for web.
    state.allowAgentAccess = false
    await expect(
      executeMockTestsAssessmentGetDetail.execute(
        {
          workspaceId: WS_ID,
          installationId: INST_ID,
          toolKey: "core.mock-tests",
          actionKey: "assessment.get-detail",
          idempotencyKey: "detail-read-hidden",
          input: { assessmentId: ASSESSMENT_ID },
        },
        agentPrincipal,
        "mock-tests.assessment.get-detail.v1"
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    const webDetail = await executeMockTestsAssessmentGetDetail.execute(
      {
        workspaceId: WS_ID,
        installationId: INST_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.get-detail",
        idempotencyKey: "detail-read-web",
        input: { assessmentId: ASSESSMENT_ID },
      },
      webPrincipal,
      "mock-tests.assessment.get-detail.v1"
    )
    expect(webDetail.status).toBe("succeeded")
  })

  test("assessment.get-questions returns agent-visible targets and filters hidden blocks for agents", async () => {
    const agentRes = await executeMockTestsAssessmentGetQuestions.execute(
      {
        workspaceId: WS_ID,
        installationId: INST_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.get-questions",
        idempotencyKey: "q-read-agent",
        input: { assessmentId: ASSESSMENT_ID },
      },
      agentPrincipal,
      "mock-tests.assessment.get-questions.v1"
    )
    expect(lastQuestionsTargetsWhere).toMatchObject({
      workspaceId: WS_ID,
      block: { allowAgentAccess: true, status: "ACTIVE", archivedAt: null },
    })
    const agentQuestions = (
      agentRes.data as {
        questions: Array<{
          targets: Array<{ blockId: string; weight: number; isPrimary: boolean }>
        }>
      }
    ).questions
    expect(agentQuestions[0]?.targets).toEqual([
      { blockId: VISIBLE_TOPIC_ID, weight: 70, isPrimary: true },
    ])

    const webRes = await executeMockTestsAssessmentGetQuestions.execute(
      {
        workspaceId: WS_ID,
        installationId: INST_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.get-questions",
        idempotencyKey: "q-read-web",
        input: { assessmentId: ASSESSMENT_ID },
      },
      webPrincipal,
      "mock-tests.assessment.get-questions.v1"
    )
    const webQuestions = (
      webRes.data as {
        questions: Array<{
          targets: Array<{ blockId: string; weight: number; isPrimary: boolean }>
        }>
      }
    ).questions
    expect(webQuestions[0]?.targets).toHaveLength(2)
  })

  test("1.9.0 schema allows omitting title on update and omitting options[].position, and rejects textAnswer", () => {
    expect(
      validateToolActionInput(
        mockTestsErgonomicsManifest,
        "assessment.update",
        { assessmentId: ASSESSMENT_ID, expectedRevision: 1, durationMinutes: 60 }
      ).success
    ).toBe(true)
    expect(
      validateToolActionInput(
        mockTestsQuestionShuffleManifest,
        "assessment.update",
        { assessmentId: ASSESSMENT_ID, expectedRevision: 1, durationMinutes: 60 }
      ).success
    ).toBe(false)

    expect(
      validateToolActionInput(
        mockTestsErgonomicsManifest,
        "assessment.query",
        { view: "assessment_detail", assessmentId: ASSESSMENT_ID }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsErgonomicsManifest,
        "question.create-batch",
        {
          items: [
            {
              stem: "2 + 2 = ?",
              kind: "SINGLE_CHOICE",
              options: [
                { key: "A", content: "3" },
                { key: "B", content: "4" },
              ],
              answerKeys: ["B"],
            },
          ],
        }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsErgonomicsManifest,
        "question.create-batch",
        {
          items: [
            {
              stem: "Short?",
              kind: "NUMERIC",
              numericAnswer: 4,
              textAnswer: "four",
            },
          ],
        }
      ).success
    ).toBe(false)
  })
})
