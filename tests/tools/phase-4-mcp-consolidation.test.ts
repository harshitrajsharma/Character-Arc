// @ts-expect-error Bun supplies this module in test runs.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"

mock.module("server-only", () => ({}))

const recordedDispatches: Array<{
  route: string
  actionKey: string
  handlerVersion: string
  input: unknown
  invocationSource: string
}> = []

let injectedHandlerError: { code: string; message: string } | null = null

const { ToolActionExecutionError } = await import("@/lib/tools/errors")

function fakeHandler(route: string, extraData: Record<string, unknown> = {}) {
  return async (
    input: { actionKey: string; input: unknown; installationId: string },
    principal: { invocationSource: string },
    handlerVersion: string
  ) => {
    if (injectedHandlerError) {
      throw new ToolActionExecutionError(
        injectedHandlerError.message,
        injectedHandlerError.code as never
      )
    }
    recordedDispatches.push({
      route,
      actionKey: input.actionKey,
      handlerVersion,
      input: input.input,
      invocationSource: principal.invocationSource,
    })
    return {
      runId: `run-${route}`,
      status: "succeeded" as const,
      createdBlockIds: [],
      evidenceIds: [],
      data: { route, ...extraData },
    }
  }
}

mock.module("@/lib/tools/agent-read-handlers", () => ({
  createAgentReadExecutor: (kind: string) => fakeHandler(`read:${kind}`),
}))

mock.module("@/lib/tools/exam-prep-handlers", () => ({
  executeExamPrepCreateExam: fakeHandler("exam.create"),
  executeExamPrepUpdateExam: fakeHandler("exam.update"),
  executeExamPrepExamUpdateSettings: fakeHandler("exam.update-settings"),
  executeExamPrepDeleteExam: fakeHandler("exam.delete"),
  executeExamPrepCreateSubject: fakeHandler("subject.create"),
  executeExamPrepUpdateSubject: fakeHandler("subject.update"),
  executeExamPrepDeleteSubject: fakeHandler("subject.delete"),
  createExamPrepExamSubjectExecutor: (op: string) =>
    fakeHandler(`exam.${op}-subject`),
  executeExamPrepCreateChapter: fakeHandler("chapter.create"),
  executeExamPrepCreateTopic: fakeHandler("topic.create"),
  createExamPrepSyllabusItemExecutor: (kind: string, op: string) =>
    fakeHandler(`${kind}.${op}`),
  executeExamPrepReorderChapters: fakeHandler("chapter.reorder"),
  executeExamPrepReorderSubjects: fakeHandler("exam.reorder-subjects"),
  executeExamPrepReorderTopics: fakeHandler("topic.reorder"),
  executeExamPrepTopicRecordPractice: fakeHandler("topic.record-practice"),
  executeExamPrepTopicRecordRevision: fakeHandler("topic.record-revision"),
  executeExamPrepTopicRecordTest: fakeHandler("topic.record-test"),
  executeExamPrepTopicSetProgress: fakeHandler("topic.set-progress"),
  executeExamPrepTopicSetLearning: fakeHandler("topic.set-learning"),
  executeExamPrepSubjectUpdateSettings: fakeHandler("subject.update-settings"),
  executeExamPrepTestRecordCreate: fakeHandler("test-record.create"),
  executeExamPrepTestRecordUpdate: fakeHandler("test-record.update"),
  executeExamPrepTestRecordDelete: fakeHandler("test-record.delete"),
  executeExamPrepGetSubjectRecommendations: fakeHandler(
    "exam.get-subject-recommendations.v1"
  ),
  executeExamPrepGetSubjectRecommendationsV2: fakeHandler(
    "exam.get-subject-recommendations.v2"
  ),
  executeExamPrepSyllabusApply: fakeHandler("syllabus.apply"),
  executeExamPrepProgressApply: fakeHandler("progress.apply"),
}))

mock.module("@/lib/tools/exam-prep-scheduled-test-handlers", () => ({
  executeExamPrepScheduledTestCreate: fakeHandler("scheduled-test.create"),
  executeExamPrepScheduledTestUpdate: fakeHandler("scheduled-test.update"),
  executeExamPrepScheduledTestCancel: fakeHandler("scheduled-test.cancel"),
  executeExamPrepScheduledTestRestore: fakeHandler("scheduled-test.restore"),
  executeExamPrepScheduledTestComplete: fakeHandler("scheduled-test.complete"),
  executeExamPrepScheduledTestReopen: fakeHandler("scheduled-test.reopen"),
  executeExamPrepScheduledTestDelete: fakeHandler("scheduled-test.delete"),
}))

const mockHandlerObj = (route: string, handlerVersion: string) => ({
  handlerVersion,
  execute: fakeHandler(route),
})

mock.module("@/lib/tools/mock-tests-handlers", () => ({
  executeMockTestsAssessmentAddQuestions: mockHandlerObj(
    "assessment.add-questions",
    "mock-tests.assessment.add-questions.v1"
  ),
  executeMockTestsAssessmentApplyPaperChanges: mockHandlerObj(
    "assessment.apply-paper-changes",
    "mock-tests.assessment.apply-paper-changes.v1"
  ),
  executeMockTestsAssessmentClone: mockHandlerObj(
    "assessment.clone",
    "mock-tests.assessment.clone.v1"
  ),
  executeMockTestsAssessmentCreate: mockHandlerObj(
    "assessment.create",
    "mock-tests.assessment.create.v1"
  ),
  executeMockTestsAssessmentCreateQuestion: mockHandlerObj(
    "assessment.create-question",
    "mock-tests.assessment.create-question.v1"
  ),
  executeMockTestsAssessmentCreateV2: mockHandlerObj(
    "assessment.create.v2",
    "mock-tests.assessment.create.v2"
  ),
  executeMockTestsAssessmentCreateWithQuestions: mockHandlerObj(
    "assessment.create-with-questions",
    "mock-tests.assessment.create-with-questions.v1"
  ),
  executeMockTestsAssessmentDelete: mockHandlerObj(
    "assessment.delete",
    "mock-tests.assessment.delete.v1"
  ),
  executeMockTestsAssessmentGetDetail: mockHandlerObj(
    "assessment.get-detail",
    "mock-tests.assessment.get-detail.v1"
  ),
  executeMockTestsAssessmentGetLaunchUrl: mockHandlerObj(
    "assessment.get-launch-url",
    "mock-tests.assessment.get-launch-url.v1"
  ),
  executeMockTestsAssessmentGetQuestions: mockHandlerObj(
    "assessment.get-questions",
    "mock-tests.assessment.get-questions.v1"
  ),
  executeMockTestsAssessmentGetWeakTopics: mockHandlerObj(
    "assessment.get-weak-topics",
    "mock-tests.assessment.get-weak-topics.v1"
  ),
  executeMockTestsAssessmentPublish: mockHandlerObj(
    "assessment.publish",
    "mock-tests.assessment.publish.v1"
  ),
  executeMockTestsAssessmentPublishPrivate: mockHandlerObj(
    "assessment.publish-private",
    "mock-tests.assessment.publish-private.v1"
  ),
  executeMockTestsAssessmentPublishWorkspace: mockHandlerObj(
    "assessment.publish-workspace",
    "mock-tests.assessment.publish-workspace.v1"
  ),
  executeMockTestsAssessmentRemoveQuestion: mockHandlerObj(
    "assessment.remove-question",
    "mock-tests.assessment.remove-question.v1"
  ),
  executeMockTestsAssessmentRename: mockHandlerObj(
    "assessment.rename",
    "mock-tests.assessment.rename.v1"
  ),
  executeMockTestsAssessmentReorderQuestions: mockHandlerObj(
    "assessment.reorder-questions",
    "mock-tests.assessment.reorder-questions.v1"
  ),
  executeMockTestsAssessmentUpdate: mockHandlerObj(
    "assessment.update",
    "mock-tests.assessment.update.v1"
  ),
  executeMockTestsAssessmentUpdateV2: mockHandlerObj(
    "assessment.update.v2",
    "mock-tests.assessment.update.v2"
  ),
  executeMockTestsAssessmentValidate: mockHandlerObj(
    "assessment.validate",
    "mock-tests.assessment.validate.v1"
  ),
  executeMockTestsAttemptAbandon: mockHandlerObj(
    "attempt.abandon",
    "mock-tests.attempt.abandon.v1"
  ),
  executeMockTestsAttemptCreate: mockHandlerObj(
    "attempt.create",
    "mock-tests.attempt.create.v1"
  ),
  executeMockTestsAttemptGetAnalysis: mockHandlerObj(
    "attempt.get-analysis",
    "mock-tests.attempt.get-analysis.v1"
  ),
  executeMockTestsAttemptRecordAnswer: mockHandlerObj(
    "attempt.record-answer",
    "mock-tests.attempt.record-answer.v1"
  ),
  executeMockTestsAttemptRecordAnswers: mockHandlerObj(
    "attempt.record-answers",
    "mock-tests.attempt.record-answers.v1"
  ),
  executeMockTestsAttemptSubmit: mockHandlerObj(
    "attempt.submit",
    "mock-tests.attempt.submit.v1"
  ),
  executeMockTestsPracticeCreateSession: mockHandlerObj(
    "practice.create-session",
    "mock-tests.practice.create-session.v1"
  ),
  executeMockTestsPracticeQuery: mockHandlerObj(
    "practice.query",
    "mock-tests.practice.query.v1"
  ),
  executeMockTestsQuestionCreate: mockHandlerObj(
    "question.create",
    "mock-tests.question.create.v1"
  ),
  executeMockTestsQuestionCreateBatch: mockHandlerObj(
    "question.create-batch",
    "mock-tests.question.create-batch.v1"
  ),
  executeMockTestsQuestionDelete: mockHandlerObj(
    "question.delete",
    "mock-tests.question.delete.v1"
  ),
  executeMockTestsQuestionUpdate: mockHandlerObj(
    "question.update",
    "mock-tests.question.update.v1"
  ),
}))

const { getTrustedToolRelease, listFirstPartyToolManifests } = await import(
  "@/lib/tools/registry"
)

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const EXAM_INST_ID = "33333333-3333-4333-8333-333333333333"
const MOCK_INST_ID = "44444444-4444-4444-8444-444444444444"
const DEV_TOKEN_ID = "55555555-5555-4555-8555-555555555555"
const LEGACY_DEV_TOKEN_ID = "66666666-6666-4666-8666-666666666666"
const EXAM_ID = "77777777-7777-4777-8777-777777777777"
const SUBJECT_ID = "88888888-8888-4888-8888-888888888888"
const CHAPTER_ID = "99999999-9999-4999-8999-999999999999"
const TOPIC_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const SCHED_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const RECORD_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const ASSESSMENT_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
const ATTEMPT_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
const QUESTION_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff"

const examRelease117 = getTrustedToolRelease("core.exam-prep", "1.17.0")!
const mockRelease1110 = getTrustedToolRelease("core.mock-tests", "1.13.0")!

let allowAccessBlocks = new Set<string>()
let allowLegacyReplayLookup = false
let simulatedHiddenDescendant = false

const txMock = {
  $queryRaw: async () => [],
  workspaceMember: {
    findUnique: async () => ({ role: "OWNER" as const }),
  },
  mcpToken: {
    findFirst: async ({ where }: { where: { id: string } }) => {
      if (where.id === LEGACY_DEV_TOKEN_ID) {
        return {
          id: LEGACY_DEV_TOKEN_ID,
          grantModel: "LEGACY_COMPAT",
          capabilityGrants: null,
          minRuntimeFloor: 1,
          expiresAt: null,
        }
      }
      if (where.id === DEV_TOKEN_ID) {
        const { listDeveloperKeyCapabilities } = await import(
          "@/lib/tools/capability-catalog"
        )
        return {
          id: DEV_TOKEN_ID,
          grantModel: "CAPABILITY_GRANTS",
          capabilityGrants: listDeveloperKeyCapabilities().map(
            ({ id, major }) => ({ id, major })
          ),
          minRuntimeFloor: 2,
          expiresAt: null,
        }
      }
      return null
    },
  },
  toolInstallation: {
    findMany: async () => [
      {
        status: "ACTIVE",
        toolDefinition: { key: "core.exam-prep", name: "Exam Prep" },
      },
      {
        status: "ACTIVE",
        toolDefinition: { key: "core.mock-tests", name: "Mock Tests" },
      },
    ],
    findUnique: async ({ where }: { where: { id: string } }) => {
      const release =
        where.id === EXAM_INST_ID ? examRelease117 : mockRelease1110
      const toolKey = release.manifest.tool.key
      return {
        id: where.id,
        toolDefinitionId: `def-${toolKey}`,
        toolReleaseId: `rel-${toolKey}-${release.manifest.release.version}`,
        status: "ACTIVE",
        toolDefinition: { key: toolKey, enabled: true },
        toolRelease: {
          toolDefinitionId: `def-${toolKey}`,
          version: release.manifest.release.version,
          status: "PUBLISHED",
          manifest: release.manifest,
        },
        grants: release.manifest.defaultGrants.map((g) => ({
          permissionKey: g.permissionKey,
          effect: g.effect === "deny" ? "DENY" : "ALLOW",
          constraints: g.constraints ?? {},
        })),
      }
    },
  },
  block: {
    findMany: async ({ where }: { where: Record<string, unknown> }) => {
      const or = (where.OR as Array<{ id?: { in?: string[] } }> | undefined) ?? []
      const ids = or.flatMap((clause) => clause.id?.in ?? [])
      return ids
        .filter((id) => allowAccessBlocks.has(id))
        .map((id) => ({ id }))
    },
    findFirst: async () =>
      simulatedHiddenDescendant ? { id: "hidden-descendant" } : null,
  },
  scheduledTest: {
    findFirst: async () => ({
      examId: EXAM_ID,
      subjectId: SUBJECT_ID,
      chapters: [{ chapterId: CHAPTER_ID }],
    }),
  },
  testRecord: {
    findFirst: async () => ({
      examId: EXAM_ID,
      subjectId: SUBJECT_ID,
      chapterId: CHAPTER_ID,
      targetChapters: [{ chapterId: CHAPTER_ID }],
    }),
  },
  attempt: {
    findFirst: async () => ({
      assessmentId: ASSESSMENT_ID,
      assessment: { workspaceId: WORKSPACE_ID },
    }),
  },
  assessment: {
    findFirst: async () => ({
      workspaceId: WORKSPACE_ID,
      status: "PUBLISHED",
      blueprint: { visibility: "public", allowCloning: true },
      examBlockId: null,
    }),
  },
  questionTarget: {
    findFirst: async () => null,
  },
  toolRun: {
    findFirst: async () => (allowLegacyReplayLookup ? null : null),
  },
}

mock.module("@/lib/prisma", () => ({
  prisma: {
    ...txMock,
    $transaction: async <T,>(cb: (tx: typeof txMock) => Promise<T>) => cb(txMock),
  },
}))

const { executeToolActionForPrincipal } = await import(
  "@/lib/tools/execute-tool-action"
)
const { listMcpToolsForWorkspace, processMcpJsonRpcRequest } = await import(
  "@/lib/mcp/server"
)
const {
  SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  listDeveloperKeyCapabilities,
  listDeveloperKeyProfiles,
} = await import("@/lib/tools/capability-catalog")
const { MCP_IDEMPOTENCY_FIELD } = await import("@/lib/mcp/contracts")

const devPrincipal = {
  actorId: USER_ID,
  workspaceId: WORKSPACE_ID,
  invocationSource: "mcp" as const,
  credential: { id: DEV_TOKEN_ID, source: "developer-key" as const },
}

const legacyDevPrincipal = {
  actorId: USER_ID,
  workspaceId: WORKSPACE_ID,
  invocationSource: "mcp" as const,
  credential: { id: LEGACY_DEV_TOKEN_ID, source: "developer-key" as const },
}

const mcpDevPrincipal = {
  userId: USER_ID,
  workspaceId: WORKSPACE_ID,
  role: "OWNER" as const,
  credential: { id: DEV_TOKEN_ID, source: "developer-key" as const },
  credentialGrantModel: "CAPABILITY_GRANTS" as const,
  credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  capabilityGrants: listDeveloperKeyCapabilities().map(({ id, major }) => ({
    id,
    major,
  })),
}

function makeMcpDeps() {
  const active = listFirstPartyToolManifests()
  return {
    installations: async () =>
      active.map((manifest, idx) => ({
        id:
          manifest.tool.key === "core.exam-prep"
            ? EXAM_INST_ID
            : manifest.tool.key === "core.mock-tests"
              ? MOCK_INST_ID
              : `inst-${idx}`,
        toolKey: manifest.tool.key,
        definitionEnabled: true,
        status: "ACTIVE",
        releaseStatus: "PUBLISHED",
        version: manifest.release.version,
        manifest,
        grants: manifest.defaultGrants,
      })),
    execute: executeToolActionForPrincipal,
  }
}

describe("Phase 4 MCP tool consolidation (core.exam-prep@1.15.0 & core.mock-tests@1.7.0)", () => {
  beforeEach(() => {
    recordedDispatches.length = 0
    injectedHandlerError = null
    allowAccessBlocks = new Set([
      EXAM_ID,
      SUBJECT_ID,
      CHAPTER_ID,
      TOPIC_ID,
      ASSESSMENT_ID,
    ])
    allowLegacyReplayLookup = false
    simulatedHiddenDescendant = false
  })

  test("shrinks compact workbench to 25 tools (9 Exam Prep + 16 Mock Tests & Practice) in a single RPC page", async () => {
    const deps = makeMcpDeps()
    const profiles = new Map(
      listDeveloperKeyProfiles().map((p) => [p.key, p])
    )
    expect(profiles.get("read_only")?.toolCount).toBe(6)
    expect(profiles.get("oauth_workspace")?.toolCount).toBe(8)
    expect(profiles.get("non_destructive_authoring")?.toolCount).toBe(23)
    expect(profiles.get("full_workbench")?.toolCount).toBe(25)

    const rpc = await processMcpJsonRpcRequest(
      { jsonrpc: "2.0", id: "1", method: "tools/list", params: {} },
      mcpDevPrincipal,
      deps
    )
    const result = rpc?.result as {
      tools: Array<{ name: string }>
      nextCursor?: string
    }
    expect(result.nextCursor).toBeUndefined()
    expect(result.tools).toHaveLength(25)
    for (const tool of result.tools) {
      expect(tool.name).toMatch(/^[a-zA-Z0-9_-]{1,24}$/)
    }

    const nonDestructive = await listMcpToolsForWorkspace(
      {
        ...mcpDevPrincipal,
        capabilityGrants: profiles.get("non_destructive_authoring")!.grants,
      },
      deps
    )
    expect(nonDestructive).toHaveLength(23)

    const readOnly = await listMcpToolsForWorkspace(
      {
        ...mcpDevPrincipal,
        capabilityGrants: profiles.get("read_only")!.grants,
      },
      deps
    )
    expect(readOnly).toHaveLength(6)
  })

  test("dispatches all 11 consolidated actions cleanly and strips discriminators", async () => {
    const studyQueryCases = [
      ["exam_list", {}, "read:exam.list", "exam.list"],
      [
        "exam_context",
        { examId: EXAM_ID },
        "read:exam.get-context",
        "exam.get-context",
      ],
      [
        "exam_weak_topics",
        { examId: EXAM_ID, stage: "revision" },
        "read:exam.get-weak-topics",
        "exam.get-weak-topics",
      ],
      [
        "subject_list",
        { examId: EXAM_ID },
        "read:subject.list",
        "subject.list",
      ],
      [
        "subject_context",
        { subjectId: SUBJECT_ID, chapterId: CHAPTER_ID },
        "read:subject.get-context",
        "subject.get-context",
      ],
      [
        "subject_progress",
        { subjectId: SUBJECT_ID },
        "read:subject.get-progress",
        "subject.get-progress",
      ],
    ] as const
    for (const [view, payload, expectedRoute, expectedActionKey] of studyQueryCases) {
      await executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "study.query",
          idempotencyKey: randomUUID(),
          input: { view, ...payload },
        },
        devPrincipal
      )
      const hit = recordedDispatches.at(-1)!
      expect(hit.route).toBe(expectedRoute)
      expect(hit.actionKey).toBe(expectedActionKey)
      expect(hit.input).toEqual(payload)
    }

    await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: EXAM_INST_ID,
        toolKey: "core.exam-prep",
        actionKey: "study.create",
        idempotencyKey: randomUUID(),
        input: { entity: "exam", title: "GATE CS" },
      },
      devPrincipal
    )
    expect(recordedDispatches.at(-1)?.route).toBe("exam.create")
    expect(recordedDispatches.at(-1)?.input).toEqual({ title: "GATE CS" })

    await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: EXAM_INST_ID,
        toolKey: "core.exam-prep",
        actionKey: "study.create",
        idempotencyKey: randomUUID(),
        input: {
          entity: "subject",
          examId: EXAM_ID,
          title: "OS",
          weightage: 20,
        },
      },
      devPrincipal
    )
    expect(recordedDispatches.at(-1)?.route).toBe("subject.create")

    const studyUpdateCases = [
      ["exam", { examId: EXAM_ID, title: "Updated" }, "exam.update"],
      [
        "exam_settings",
        { examId: EXAM_ID, examCode: "GATE-27" },
        "exam.update-settings",
      ],
      [
        "subject",
        {
          subjectId: SUBJECT_ID,
          title: "Operating Systems",
          summary: "Processes & scheduling",
          examId: EXAM_ID,
          weightage: 25,
          expectedRevision: 2,
        },
        "subject.update",
      ],
      [
        "subject_settings",
        {
          subjectId: SUBJECT_ID,
          revisionTarget: 3,
          practiceTarget: 3,
          highYieldRevisionTarget: 5,
          highYieldPracticeTarget: 5,
          chapterTestTarget: 2,
          subjectTestTarget: 1,
        },
        "subject.update-settings",
      ],
      [
        "detach_subject",
        { examId: EXAM_ID, subjectId: SUBJECT_ID },
        "exam.detach-subject",
      ],
    ] as const
    for (const [target, payload, expectedRoute] of studyUpdateCases) {
      await executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "study.update",
          idempotencyKey: randomUUID(),
          input: { target, ...payload },
        },
        devPrincipal
      )
      expect(recordedDispatches.at(-1)?.route).toBe(expectedRoute)
      expect(recordedDispatches.at(-1)?.input).toEqual(payload)
    }

    const schedCases = [
      [
        "create",
        {
          examId: EXAM_ID,
          subjectId: SUBJECT_ID,
          title: "Mock 1",
          scope: "subject",
          targetChapterIds: [],
        },
        "scheduled-test.create",
      ],
      [
        "update",
        {
          scheduledTestId: SCHED_ID,
          expectedRevision: 1,
          title: "Mock 1B",
          scope: "chapter",
          targetChapterIds: [CHAPTER_ID],
        },
        "scheduled-test.update",
      ],
      [
        "cancel",
        { scheduledTestId: SCHED_ID, expectedRevision: 2 },
        "scheduled-test.cancel",
      ],
      [
        "restore",
        { scheduledTestId: SCHED_ID, expectedRevision: 3 },
        "scheduled-test.restore",
      ],
      [
        "complete",
        {
          scheduledTestId: SCHED_ID,
          expectedRevision: 4,
          marksObtained: 40,
          totalMarks: 50,
        },
        "scheduled-test.complete",
      ],
      [
        "reopen",
        { scheduledTestId: SCHED_ID, expectedRevision: 5 },
        "scheduled-test.reopen",
      ],
    ] as const
    for (const [operation, payload, expectedRoute] of schedCases) {
      await executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "scheduled-test.manage",
          idempotencyKey: randomUUID(),
          input: { operation, ...payload },
        },
        devPrincipal
      )
      expect(recordedDispatches.at(-1)?.route).toBe(expectedRoute)
    }

    // test-record.manage injects workspaceId when omitted for MCP convenience.
    await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: EXAM_INST_ID,
        toolKey: "core.exam-prep",
        actionKey: "test-record.manage",
        idempotencyKey: randomUUID(),
        input: {
          operation: "create",
          examId: EXAM_ID,
          subjectId: SUBJECT_ID,
          title: "Quiz 1",
          marksObtained: 8,
          totalMarks: 10,
        },
      },
      devPrincipal
    )
    expect(recordedDispatches.at(-1)?.route).toBe("test-record.create")
    expect(
      (recordedDispatches.at(-1)?.input as { workspaceId?: string }).workspaceId
    ).toBe(WORKSPACE_ID)

    await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: EXAM_INST_ID,
        toolKey: "core.exam-prep",
        actionKey: "test-record.manage",
        idempotencyKey: randomUUID(),
        input: {
          operation: "update",
          testRecordId: RECORD_ID,
          title: "Quiz 1 Updated",
          marksObtained: 9,
          totalMarks: 10,
        },
      },
      devPrincipal
    )
    expect(recordedDispatches.at(-1)?.route).toBe("test-record.update")

    const studyDeleteCases = [
      ["exam", { examId: EXAM_ID }, "exam.delete"],
      [
        "subject",
        { subjectId: SUBJECT_ID, expectedRevision: 3 },
        "subject.delete",
      ],
      ["chapter", { chapterId: CHAPTER_ID }, "chapter.delete"],
      ["topic", { topicId: TOPIC_ID }, "topic.delete"],
      [
        "scheduled_test",
        { scheduledTestId: SCHED_ID, expectedRevision: 1 },
        "scheduled-test.delete",
      ],
      [
        "test_record",
        { testRecordId: RECORD_ID },
        "test-record.delete",
      ],
    ] as const
    for (const [entity, payload, expectedRoute] of studyDeleteCases) {
      await executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "study.delete",
          idempotencyKey: randomUUID(),
          input: { entity, ...payload },
        },
        devPrincipal
      )
      expect(recordedDispatches.at(-1)?.route).toBe(expectedRoute)
    }

    const assessQueryCases = [
      ["assessment_list", {}, "read:assessment.list"],
      [
        "assessment_detail",
        { assessmentId: ASSESSMENT_ID },
        "assessment.get-detail",
      ],
      [
        "questions",
        { assessmentId: ASSESSMENT_ID },
        "assessment.get-questions",
      ],
      [
        "launch_url",
        { assessmentId: ASSESSMENT_ID },
        "assessment.get-launch-url",
      ],
      ["question_list", {}, "read:question.list"],
    ] as const
    for (const [view, payload, expectedRoute] of assessQueryCases) {
      await executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: MOCK_INST_ID,
          toolKey: "core.mock-tests",
          actionKey: "assessment.query",
          idempotencyKey: randomUUID(),
          input: { view, ...payload },
        },
        devPrincipal
      )
      expect(recordedDispatches.at(-1)?.route).toBe(expectedRoute)
    }

    for (const [view, payload, expectedRoute] of [
      ["attempt_list", { assessmentId: ASSESSMENT_ID }, "read:attempt.list"],
      ["analysis", { attemptId: ATTEMPT_ID }, "attempt.get-analysis"],
      ["weak_topics", { limit: 10 }, "assessment.get-weak-topics"],
    ] as const) {
      await executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: MOCK_INST_ID,
          toolKey: "core.mock-tests",
          actionKey: "attempt.query",
          idempotencyKey: randomUUID(),
          input: { view, ...payload },
        },
        devPrincipal
      )
      expect(recordedDispatches.at(-1)?.route).toBe(expectedRoute)
    }

    await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: MOCK_INST_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.manage-draft",
        idempotencyKey: randomUUID(),
        input: {
          operation: "rename",
          assessmentId: ASSESSMENT_ID,
          expectedRevision: 1,
          title: "Renamed Paper",
        },
      },
      devPrincipal
    )
    expect(recordedDispatches.at(-1)?.route).toBe("assessment.rename")

    await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: MOCK_INST_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.manage-draft",
        idempotencyKey: randomUUID(),
        input: {
          operation: "clone",
          sourceAssessmentId: ASSESSMENT_ID,
          targetTitle: "Cloned Paper",
        },
      },
      devPrincipal
    )
    expect(recordedDispatches.at(-1)?.route).toBe("assessment.clone")

    for (const [operation, payload, expectedRoute] of [
      ["create", { assessmentId: ASSESSMENT_ID }, "attempt.create"],
      [
        "record_answers",
        {
          attemptId: ATTEMPT_ID,
          expectedRevision: 0,
          answers: [{ questionId: QUESTION_ID, answerText: "42" }],
        },
        "attempt.record-answers",
      ],
      [
        "submit",
        { attemptId: ATTEMPT_ID, expectedAnswerRevision: 1 },
        "attempt.submit",
      ],
    ] as const) {
      await executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: MOCK_INST_ID,
          toolKey: "core.mock-tests",
          actionKey: "attempt.manage",
          idempotencyKey: randomUUID(),
          input: { operation, ...payload },
        },
        devPrincipal
      )
      expect(recordedDispatches.at(-1)?.route).toBe(expectedRoute)
    }

    for (const [entity, payload, expectedRoute] of [
      [
        "assessment",
        { assessmentId: ASSESSMENT_ID, expectedRevision: 2 },
        "assessment.delete",
      ],
      ["question", { questionId: QUESTION_ID }, "question.delete"],
    ] as const) {
      await executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: MOCK_INST_ID,
          toolKey: "core.mock-tests",
          actionKey: "mock-tests.delete",
          idempotencyKey: randomUUID(),
          input: { entity, ...payload },
        },
        devPrincipal
      )
      expect(recordedDispatches.at(-1)?.route).toBe(expectedRoute)
    }
  })

  test("preserves schema validation errors, security guards, error codes, LEGACY_COMPAT isolation, and fine-grained tools/call", async () => {
    const deps = makeMcpDeps()

    // Rejects cross-variant parameters (e.g. expectedRevision is invalid for create).
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "scheduled-test.manage",
          idempotencyKey: randomUUID(),
          input: {
            operation: "create",
            examId: EXAM_ID,
            subjectId: SUBJECT_ID,
            title: "Bad Extra Rev",
            scope: "subject",
            targetChapterIds: [],
            expectedRevision: 1,
          },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })

    // Preserves allowAgentAccess hidden descendant check on study.delete({ entity: "exam" }).
    simulatedHiddenDescendant = true
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "study.delete",
          idempotencyKey: randomUUID(),
          input: { entity: "exam", examId: EXAM_ID },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    simulatedHiddenDescendant = false

    // Preserves handler errors verbatim (NOT_AVAILABLE / FORBIDDEN / INVALID_INPUT).
    injectedHandlerError = {
      code: "NOT_AVAILABLE",
      message: "Question is missing.",
    }
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: MOCK_INST_ID,
          toolKey: "core.mock-tests",
          actionKey: "mock-tests.delete",
          idempotencyKey: randomUUID(),
          input: { entity: "question", questionId: QUESTION_ID },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "NOT_AVAILABLE" })
    injectedHandlerError = null

    // LEGACY_COMPAT tokens remain denied on all 11 consolidated actions.
    for (const [toolKey, instId, actionKey, input] of [
      ["core.exam-prep", EXAM_INST_ID, "study.query", { view: "exam_list" }],
      [
        "core.exam-prep",
        EXAM_INST_ID,
        "study.create",
        { entity: "exam", title: "Blocked" },
      ],
      [
        "core.exam-prep",
        EXAM_INST_ID,
        "study.update",
        { target: "exam", examId: EXAM_ID, title: "Blocked" },
      ],
      [
        "core.exam-prep",
        EXAM_INST_ID,
        "scheduled-test.manage",
        {
          operation: "create",
          examId: EXAM_ID,
          subjectId: SUBJECT_ID,
          title: "Blocked",
          scope: "subject",
          targetChapterIds: [],
        },
      ],
      [
        "core.exam-prep",
        EXAM_INST_ID,
        "test-record.manage",
        {
          operation: "create",
          examId: EXAM_ID,
          subjectId: SUBJECT_ID,
          title: "Blocked",
          marksObtained: 5,
          totalMarks: 10,
        },
      ],
      [
        "core.exam-prep",
        EXAM_INST_ID,
        "study.delete",
        { entity: "exam", examId: EXAM_ID },
      ],
      [
        "core.mock-tests",
        MOCK_INST_ID,
        "assessment.query",
        { view: "assessment_list" },
      ],
      [
        "core.mock-tests",
        MOCK_INST_ID,
        "attempt.query",
        { view: "attempt_list" },
      ],
      [
        "core.mock-tests",
        MOCK_INST_ID,
        "assessment.manage-draft",
        { operation: "clone", sourceAssessmentId: ASSESSMENT_ID },
      ],
      [
        "core.mock-tests",
        MOCK_INST_ID,
        "attempt.manage",
        { operation: "create", assessmentId: ASSESSMENT_ID },
      ],
      [
        "core.mock-tests",
        MOCK_INST_ID,
        "mock-tests.delete",
        { entity: "question", questionId: QUESTION_ID },
      ],
    ] as const) {
      await expect(
        executeToolActionForPrincipal(
          {
            workspaceId: WORKSPACE_ID,
            installationId: instId,
            toolKey,
            actionKey,
            idempotencyKey: randomUUID(),
            input,
          },
          legacyDevPrincipal
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })
    }

    // View-specific limit / cursor on subject_progress and analysis are ignored cleanly.
    await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: EXAM_INST_ID,
        toolKey: "core.exam-prep",
        actionKey: "study.query",
        idempotencyKey: randomUUID(),
        input: {
          view: "subject_progress",
          subjectId: SUBJECT_ID,
          limit: 25,
          cursor: "opaque-cursor-1",
        },
      },
      devPrincipal
    )
    expect(recordedDispatches.at(-1)?.route).toBe("read:subject.get-progress")
    expect(recordedDispatches.at(-1)?.input).toEqual({ subjectId: SUBJECT_ID })

    await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: MOCK_INST_ID,
        toolKey: "core.mock-tests",
        actionKey: "attempt.query",
        idempotencyKey: randomUUID(),
        input: {
          view: "analysis",
          attemptId: ATTEMPT_ID,
          limit: 10,
          cursor: "opaque-cursor-2",
        },
      },
      devPrincipal
    )
    expect(recordedDispatches.at(-1)?.route).toBe("attempt.get-analysis")
    expect(recordedDispatches.at(-1)?.input).toEqual({ attemptId: ATTEMPT_ID })

    // exam_weak_topics without stage gives a clear INVALID_INPUT message.
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "study.query",
          idempotencyKey: randomUUID(),
          input: {
            view: "exam_weak_topics",
            examId: EXAM_ID,
          },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: 'stage is required when view is "exam_weak_topics".',
    })

    // tools/call accepts both short compact names and canonical full names.
    for (const wireName of [
      "exam_query",
      "core_exam_prep__study_query",
      "core_exam_prep__exam_list",
    ]) {
      const rpcRead = await processMcpJsonRpcRequest(
        {
          jsonrpc: "2.0",
          id: `call-${wireName}`,
          method: "tools/call",
          params: {
            name: wireName,
            arguments: wireName.endsWith("study_query") || wireName === "exam_query"
              ? { view: "exam_list" }
              : {},
          },
        },
        mcpDevPrincipal,
        deps
      )
      expect((rpcRead?.result as { isError?: boolean }).isError).toBe(false)
      expect(recordedDispatches.at(-1)?.route).toBe("read:exam.list")
    }

    // Fine-grained hidden legacy tools remain callable directly via tools/call.
    const legacyCall = await processMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: "call-legacy",
        method: "tools/call",
        params: {
          name: "core_exam_prep__chapter_create",
          arguments: {
            subjectId: SUBJECT_ID,
            title: "Legacy Direct Call",
            important: false,
            [MCP_IDEMPOTENCY_FIELD]: "legacy-direct-call-1",
          },
        },
      },
      mcpDevPrincipal,
      deps
    )
    expect((legacyCall?.result as { isError?: boolean }).isError).toBe(false)
    expect(recordedDispatches.at(-1)?.route).toBe("chapter.create")
  })

  test("getSettingsToolInventory reports compact tool counts (9 Exam Prep · 16 Mock Tests)", async () => {
    mock.module("next/headers", () => ({
      headers: async () => new Headers(),
    }))
    mock.module("@/lib/auth/session", () => ({
      requireVerifiedClaims: async () => ({ sub: USER_ID }),
    }))
    mock.module("@/lib/workspaces/workspace-access", () => ({
      getWorkspaceIdentity: async () => ({ id: WORKSPACE_ID }),
    }))
    const { getSettingsToolInventory } = await import(
      "@/lib/workspaces/settings-actions"
    )
    const inventory = await getSettingsToolInventory("test-workspace")
    expect(inventory).toEqual([
      { key: "core.exam-prep", name: "Exam Prep", status: "active", actionCount: 9 },
      { key: "core.mock-tests", name: "Mock Tests", status: "active", actionCount: 16 },
    ])
  })
})
