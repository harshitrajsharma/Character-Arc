// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"

mock.module("server-only", () => ({}))

const createdQuestionsStore: Array<{
  id: string
  workspaceId: string
  kind: string
  stem: string
  status: string
}> = []
const createdOptionsStore: Array<{
  id: string
  questionId: string
  key: string
  content: string
  position: number
}> = []
const createdTargetsStore: Array<{
  questionId: string
  blockId: string
  weight: number
}> = []
const assessmentsStore = new Map<
  string,
  {
    blockId: string
    workspaceId: string
    installationId: string
    title: string
    revision: number
    allowAgentAccess: boolean
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
    blockStatus: "ACTIVE" | "ARCHIVED"
    durationMinutes: number | null
    totalMarks: number | null
    instructions: string | null
    examBlockId: string | null
    properties: Record<string, unknown>
    blueprint: Record<string, unknown>
    hasAttempts: boolean
  }
>()
const allocationsStore = new Map<
  string,
  Array<{
    questionId: string
    section: string | null
    position: number
    marks: number
    negativeMarks: number
  }>
>()
const activeStudyBlocks = new Map<
  string,
  { id: string; workspaceId: string; allowAgentAccess: boolean; type: string }
>()
const toolRunsStore = new Map<
  string,
  {
    id: string
    actorId: string | null
    actionKey: string
    handlerVersion: string
    inputHash: string
    status: "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED"
    toolReleaseId: string
    errorMessage: string | null
    output: Record<string, unknown> | null
  }
>()

const WORKSPACE_ID = randomUUID()
const INSTALLATION_ID = randomUUID()
const ACTOR_ID = randomUUID()
const VISIBLE_STUDY_ID = randomUUID()
const HIDDEN_STUDY_ID = randomUUID()

function resetMockDb() {
  createdQuestionsStore.length = 0
  createdOptionsStore.length = 0
  createdTargetsStore.length = 0
  assessmentsStore.clear()
  allocationsStore.clear()
  toolRunsStore.clear()
  activeStudyBlocks.clear()
  activeStudyBlocks.set(VISIBLE_STUDY_ID, {
    id: VISIBLE_STUDY_ID,
    workspaceId: WORKSPACE_ID,
    allowAgentAccess: true,
    type: "exam-prep.topic",
  })
  activeStudyBlocks.set(HIDDEN_STUDY_ID, {
    id: HIDDEN_STUDY_ID,
    workspaceId: WORKSPACE_ID,
    allowAgentAccess: false,
    type: "exam-prep.topic",
  })
}

const txMock = {
  $queryRaw: async () => [],
  toolInstallation: {
    findFirst: async () => ({
      toolReleaseId: "rel-mock-tests-1.5.0",
      toolRelease: { manifest: {} },
    }),
    findFirstOrThrow: async () => ({
      id: INSTALLATION_ID,
      workspaceId: WORKSPACE_ID,
      toolDefinitionId: "def-mock-tests",
      status: "ACTIVE",
      toolRelease: { manifest: {} },
    }),
  },
  toolRun: {
    findFirst: async ({
      where,
    }: {
      where: { actionKey?: string; idempotencyKey?: string }
    }) => {
      const hit = where.idempotencyKey
        ? toolRunsStore.get(where.idempotencyKey)
        : undefined
      if (!hit || (where.actionKey && hit.actionKey !== where.actionKey)) {
        return null
      }
      return {
        ...hit,
        payload: { output: hit.output },
      }
    },
    create: async ({
      data,
    }: {
      data: {
        id: string
        actorId: string
        actionKey: string
        handlerVersion: string
        inputHash: string
        status: "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED"
        toolReleaseId: string
        idempotencyKey: string
      }
    }) => {
      toolRunsStore.set(data.idempotencyKey, {
        id: data.id,
        actorId: data.actorId,
        actionKey: data.actionKey,
        handlerVersion: data.handlerVersion,
        inputHash: data.inputHash,
        status: data.status,
        toolReleaseId: data.toolReleaseId,
        errorMessage: null,
        output: null,
      })
      return { id: data.id }
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string }
      data: {
        status?: "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED"
        payload?: { update?: { output?: Record<string, unknown> } }
      }
    }) => {
      for (const run of toolRunsStore.values()) {
        if (run.id === where.id) {
          if (data.status) run.status = data.status
          if (data.payload?.update?.output) {
            run.output = data.payload.update.output
          }
          break
        }
      }
      return { id: where.id }
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: { id: string; status?: "RUNNING" }
      data: {
        status?: "FAILED"
        errorMessage?: string
      }
    }) => {
      for (const run of toolRunsStore.values()) {
        if (run.id === where.id && (!where.status || run.status === where.status)) {
          if (data.status) run.status = data.status
          if (data.errorMessage !== undefined) run.errorMessage = data.errorMessage
          return { count: 1 }
        }
      }
      return { count: 0 }
    },
  },
  toolRunPayload: {
    update: async () => ({}),
    deleteMany: async () => ({ count: 0 }),
  },
  blockType: {
    findFirstOrThrow: async () => ({ id: "bt-assessment" }),
  },
  workspaceMember: {
    findFirst: async () => ({ role: "OWNER" }),
  },
  block: {
    findFirst: async ({
      where,
    }: {
      where: {
        id?: string
        workspaceId?: string
        allowAgentAccess?: boolean
        originToolInstallation?: unknown
      }
    }) => {
      if (where.id && assessmentsStore.has(where.id)) {
        const paper = assessmentsStore.get(where.id)!
        if (paper.workspaceId !== (where.workspaceId ?? WORKSPACE_ID)) {
          return null
        }
        if (paper.blockStatus !== "ACTIVE") return null
        return {
          id: paper.blockId,
          title: paper.title,
          revision: BigInt(paper.revision),
          allowAgentAccess: paper.allowAgentAccess,
          properties: paper.properties,
          assessmentDetails: {
            workspaceId: paper.workspaceId,
            status: paper.status,
            durationMinutes: paper.durationMinutes,
            totalMarks: paper.totalMarks,
            instructions: paper.instructions,
            examBlockId: paper.examBlockId,
            blueprint: paper.blueprint,
          },
        }
      }
      if (where.id && activeStudyBlocks.has(where.id)) {
        const block = activeStudyBlocks.get(where.id)!
        if (where.allowAgentAccess === true && !block.allowAgentAccess) {
          return null
        }
        return {
          id: block.id,
          originToolInstallationId: "inst-exam-prep",
          blockType: { key: block.type },
          topicDetails: { blockId: block.id },
        }
      }
      return null
    },
    findMany: async ({
      where,
    }: {
      where: {
        id?: { in?: string[] }
        OR?: Array<{ id?: { in?: string[] } }>
        allowAgentAccess?: boolean
      }
    }) => {
      const requestedIds =
        where.id?.in ??
        where.OR?.flatMap((branch) => branch.id?.in ?? []) ??
        []
      return requestedIds
        .map((id) => activeStudyBlocks.get(id))
        .filter((b): b is NonNullable<typeof b> => Boolean(b))
        .filter((b) => where.allowAgentAccess !== true || b.allowAgentAccess)
        .map((b) => ({ id: b.id }))
    },
    create: async ({
      data,
    }: {
      data: {
        id: string
        workspaceId: string
        originToolInstallationId: string
        title: string
        allowAgentAccess: boolean
        properties: Record<string, unknown>
      }
    }) => {
      assessmentsStore.set(data.id, {
        blockId: data.id,
        workspaceId: data.workspaceId,
        installationId: data.originToolInstallationId,
        title: data.title,
        revision: 1,
        allowAgentAccess: data.allowAgentAccess,
        status: "DRAFT",
        blockStatus: "ACTIVE",
        durationMinutes: null,
        totalMarks: null,
        instructions: null,
        examBlockId: null,
        properties: data.properties,
        blueprint: {},
        hasAttempts: false,
      })
      return data
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string }
      data: { title?: string; properties?: Record<string, unknown> }
    }) => {
      const row = assessmentsStore.get(where.id)!
      if (data.title !== undefined) row.title = data.title
      if (data.properties !== undefined) row.properties = data.properties
      return row
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: { id: string; revision?: bigint }
      data: { revision?: { increment?: number } }
    }) => {
      const row = assessmentsStore.get(where.id)
      if (!row || (where.revision && BigInt(row.revision) !== where.revision)) {
        return { count: 0 }
      }
      row.revision += data.revision?.increment ?? 1
      return { count: 1 }
    },
  },
  blockRelation: {
    findFirst: async () => ({
      fromBlockId: "parent",
      fromBlock: { id: "parent" },
    }),
  },
  assessment: {
    findFirst: async () => null,
    create: async ({
      data,
    }: {
      data: {
        blockId: string
        durationMinutes: number | null
        totalMarks: number | null
        instructions: string | null
        examBlockId: string | null
        blueprint: Record<string, unknown>
      }
    }) => {
      const row = assessmentsStore.get(data.blockId)!
      row.durationMinutes = data.durationMinutes
      row.totalMarks = data.totalMarks
      row.instructions = data.instructions
      row.examBlockId = data.examBlockId
      row.blueprint = data.blueprint
      return data
    },
    update: async ({
      where,
      data,
    }: {
      where: { blockId: string }
      data: Partial<{
        examBlockId: string | null
        durationMinutes: number | null
        totalMarks: number | null
        instructions: string | null
        blueprint: Record<string, unknown>
      }>
    }) => {
      const row = assessmentsStore.get(where.blockId)!
      Object.assign(row, data)
      return row
    },
  },
  attempt: {
    findFirst: async ({ where }: { where: { assessmentId: string } }) => {
      const row = assessmentsStore.get(where.assessmentId)
      return row?.hasAttempts ? { id: "attempt-1" } : null
    },
  },
  question: {
    create: async ({
      data,
    }: {
      data: { id: string; workspaceId: string; kind: string; stem: string; status: string }
    }) => {
      createdQuestionsStore.push({
        id: data.id,
        workspaceId: data.workspaceId,
        kind: data.kind,
        stem: data.stem,
        status: data.status,
      })
      return data
    },
    findMany: async ({
      where,
    }: {
      where: { id: { in: string[] }; workspaceId: string; status?: unknown }
    }) =>
      createdQuestionsStore.filter(
        (q) =>
          where.id.in.includes(q.id) &&
          q.workspaceId === where.workspaceId &&
          q.status !== "ARCHIVED"
      ),
  },
  questionOption: {
    findMany: async () => [],
    create: async ({
      data,
    }: {
      data: { id: string; questionId: string; key: string; content: string; position: number }
    }) => {
      createdOptionsStore.push({
        id: data.id,
        questionId: data.questionId,
        key: data.key,
        content: data.content,
        position: data.position,
      })
      return data
    },
  },
  questionSolution: {
    deleteMany: async () => ({ count: 0 }),
    create: async () => ({}),
  },
  questionSolutionOption: {
    deleteMany: async () => ({ count: 0 }),
    create: async () => ({}),
  },
  questionTarget: {
    deleteMany: async () => ({ count: 0 }),
    create: async ({
      data,
    }: {
      data: { questionId: string; blockId: string; weight: number }
    }) => {
      createdTargetsStore.push({
        questionId: data.questionId,
        blockId: data.blockId,
        weight: data.weight,
      })
      return data
    },
  },
  assessmentQuestion: {
    findMany: async ({
      where,
    }: {
      where: { assessmentId: string; section?: { not: null } }
    }) => {
      const rows = allocationsStore.get(where.assessmentId) ?? []
      return rows
        .filter((row) => (!where.section ? true : row.section !== null))
        .map((row) => {
          const q = createdQuestionsStore.find((item) => item.id === row.questionId)!
          const opts = createdOptionsStore.filter((o) => o.questionId === row.questionId)
          const tgs = createdTargetsStore.filter((t) => t.questionId === row.questionId)
          return {
            ...row,
            question: q
              ? {
                  id: q.id,
                  status: q.status,
                  kind: q.kind,
                  stem: q.stem,
                  difficulty: 2,
                  options: opts,
                  solution: {
                    numericAnswer: q.kind === "NUMERIC" ? 42 : null,
                    textAnswer: null,
                    explanation: "Secret solution hint should never leak.",
                    gradingConfig: {},
                    correctOptions: opts[0]
                      ? [{ questionOptionId: opts[0].id }]
                      : [],
                  },
                  targets: tgs,
                }
              : {
                  id: row.questionId,
                  status: "ARCHIVED",
                  kind: "SINGLE_CHOICE",
                  stem: "Archived",
                  difficulty: null,
                  options: [],
                  solution: null,
                  targets: [],
                },
          }
        })
    },
    deleteMany: async ({ where }: { where: { assessmentId: string } }) => {
      const prev = allocationsStore.get(where.assessmentId)?.length ?? 0
      allocationsStore.set(where.assessmentId, [])
      return { count: prev }
    },
    createMany: async ({
      data,
    }: {
      data: Array<{
        assessmentId: string
        questionId: string
        section: string | null
        position: number
        marks: number
        negativeMarks: number
      }>
    }) => {
      if (data.length === 0) return { count: 0 }
      const assessmentId = data[0]!.assessmentId
      allocationsStore.set(
        assessmentId,
        data.map((d) => ({
          questionId: d.questionId,
          section: d.section,
          position: d.position,
          marks: d.marks,
          negativeMarks: d.negativeMarks,
        }))
      )
      return { count: data.length }
    },
  },
}

mock.module("@/lib/prisma", () => ({
  prisma: {
    ...txMock,
    $transaction: async <T,>(cb: (client: typeof txMock) => Promise<T>) =>
      cb(txMock),
  },
}))

const { validateToolActionInput } = await import("@/lib/tools/action-contract")
const {
  getLegacyDeveloperKeyGrants,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  listDeveloperKeyProfiles,
  listOAuthConsentCapabilities,
  parseCapabilityGrants,
} = await import("@/lib/tools/capability-catalog")
const { evaluateToolAccess, resolveInstalledRelease } = await import(
  "@/lib/tools/effective-access"
)
import type { AccessInstallation } from "@/lib/tools/effective-access"
const { getTrustedToolRelease, listTrustedToolReleases } = await import(
  "@/lib/tools/registry"
)
const { mockTestsAuthoringManifest } = await import(
  "@/lib/tools/definitions/mock-tests/manifest"
)
const { hasTrustedToolActionHandler } = await import(
  "@/lib/tools/execute-tool-action"
)
const { assertAgentActionAccess } = await import(
  "@/lib/tools/agent-action-access"
)
const { assertRunCredential } = await import("@/lib/tools/run-binding")
const {
  MAX_AUTHORING_PAYLOAD_BYTES,
  applyAssessmentPaperChangesService,
  createAssessmentWithQuestionsService,
  createQuestionBatchService,
  updateAssessmentConfigService,
  validateAssessmentReadinessService,
  validateQuestionPayload,
} = await import("@/lib/tools/mock-tests/authoring-services")
const {
  executeMockTestsAssessmentCreate,
  executeMockTestsAssessmentUpdateV2,
  executeMockTestsQuestionCreate,
  executeMockTestsQuestionUpdate,
} = await import("@/lib/tools/mock-tests-handlers")

const PHASE_2B_ACTION_KEYS = [
  "question.create",
  "question.update",
  "question.create-batch",
  "assessment.add-questions",
  "assessment.reorder-questions",
  "assessment.update",
  "assessment.create-with-questions",
  "assessment.apply-paper-changes",
  "assessment.validate",
] as const

const PHASE_2B_CAPABILITY_GRANTS = [
  { id: "assessment.inventory.read", major: 1 },
  { id: "assessment.draft.create", major: 1 },
  { id: "assessment.bank.author", major: 1 },
  { id: "assessment.bank.batch", major: 1 },
  { id: "assessment.draft.author", major: 1 },
  { id: "assessment.draft.compose", major: 1 },
  { id: "assessment.readiness.read", major: 1 },
] as const

const FORBIDDEN_DESTRUCTIVE_AND_PHASE3 = [
  "assessment.publish",
  "assessment.delete",
  "question.delete",
  "assessment.remove-question",
  "assessment.rename",
  "assessment.clone",
  "assessment.create-question",
  "attempt.abandon",
] as const

function installationForVersion(version: "1.4.0" | "1.5.0"): AccessInstallation {
  const release = getTrustedToolRelease("core.mock-tests", version)!
  return {
    id: INSTALLATION_ID,
    toolKey: "core.mock-tests",
    definitionEnabled: true,
    status: "ACTIVE",
    releaseStatus: "PUBLISHED",
    version,
    manifest: release.manifest,
    grants: release.manifest.defaultGrants,
  }
}

function validMcq(stem: string, targets?: Array<{ blockId: string; weight: number }>) {
  return {
    stem,
    kind: "SINGLE_CHOICE",
    difficulty: 2,
    options: [
      { key: "A", content: "Option A", position: 0 },
      { key: "B", content: "Option B", position: 1 },
    ],
    answerKeys: ["A"],
    explanation: "Worked solution explanation stays server-only during validation.",
    ...(targets ? { targets } : {}),
  }
}

describe("Phase 2B Mock Tests authoring capabilities, bounds, and domain invariants", () => {
  beforeEach(() => {
    resetMockDb()
  })

  test("binds all 28 core.mock-tests@1.5.0 actions and preserves 12/20/63 legacy profiles", () => {
    expect(mockTestsAuthoringManifest.actions).toHaveLength(28)
    for (const action of mockTestsAuthoringManifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.5.0")
      ).toBe(true)
    }

    // Legacy 12/20/63 authorization stays intact while Developer-key profile toolCounts reflect reviewed presets on the compact surface.
    const profiles = listDeveloperKeyProfiles()
    expect(profiles.map((p) => [p.key, p.toolCount])).toEqual([
      ["read_only", 15],
      ["oauth_workspace", 21],
      ["non_destructive_authoring", 44],
      ["full_workbench", 51],
    ])

    const allReleases = listTrustedToolReleases({ includePaused: false })
    const countLegacy = (
      mode: "oauth-read" | "oauth-write" | "developer-key",
      version: "1.4.0" | "1.5.0"
    ) => {
      const grants =
        mode === "oauth-read"
          ? getLegacyOAuthReadGrants()
          : mode === "oauth-write"
            ? getLegacyOAuthWriteGrants()
            : getLegacyDeveloperKeyGrants()
      let total = 0
      for (const { manifest } of allReleases) {
        if (manifest.tool.key === "core.exam-prep" && manifest.release.version !== "1.12.0") {
          continue
        }
        if (manifest.tool.key === "core.mock-tests" && manifest.release.version !== version) {
          continue
        }
        const resolved = resolveInstalledRelease(manifest.tool.key, {
          id: `inst-${manifest.tool.key}`,
          toolKey: manifest.tool.key,
          definitionEnabled: true,
          status: "ACTIVE",
          releaseStatus: "PUBLISHED",
          version: manifest.release.version,
          manifest,
          grants: manifest.defaultGrants,
        })
        for (const action of manifest.actions) {
          const decision = evaluateToolAccess(
            resolved,
            action.key,
            {
              role: "OWNER",
              surface: "mcp",
              credential: mode,
              credentialGrantModel: "LEGACY_COMPAT",
              capabilityGrants: grants,
            },
            hasTrustedToolActionHandler
          )
          if (decision.reason === null) total += 1
        }
      }
      return total
    }

    expect(countLegacy("oauth-read", "1.4.0")).toBe(12)
    expect(countLegacy("oauth-read", "1.5.0")).toBe(12)
    expect(countLegacy("oauth-write", "1.4.0")).toBe(20)
    expect(countLegacy("oauth-write", "1.5.0")).toBe(20)
    expect(countLegacy("developer-key", "1.4.0")).toBe(63)
    expect(countLegacy("developer-key", "1.5.0")).toBe(63)
  })

  test("authorizes all 9 Phase 2B operations only on explicit CAPABILITY_GRANTS, 1.5.0, and non-VIEWER", () => {
    const resolved140 = resolveInstalledRelease(
      "core.mock-tests",
      installationForVersion("1.4.0")
    )
    const resolved150 = resolveInstalledRelease(
      "core.mock-tests",
      installationForVersion("1.5.0")
    )

    // 1.4.0 refuses OAuth authoring capabilities before controlled cutover to 1.5.0.
    for (const actionKey of PHASE_2B_ACTION_KEYS) {
      const decision140 = evaluateToolAccess(
        resolved140,
        actionKey,
        {
          role: "OWNER",
          surface: "mcp",
          credential: "oauth-write",
          credentialGrantModel: "CAPABILITY_GRANTS",
          capabilityGrants: PHASE_2B_CAPABILITY_GRANTS,
        },
        hasTrustedToolActionHandler
      )
      expect(decision140.reason).not.toBeNull()
    }

    // 1.5.0 authorizes all 9 for OWNER/EDITOR with CAPABILITY_GRANTS, and blocks VIEWER.
    for (const actionKey of PHASE_2B_ACTION_KEYS) {
      const ownerDecision = evaluateToolAccess(
        resolved150,
        actionKey,
        {
          role: "OWNER",
          surface: "mcp",
          credential: "oauth-write",
          credentialGrantModel: "CAPABILITY_GRANTS",
          capabilityGrants: PHASE_2B_CAPABILITY_GRANTS,
        },
        hasTrustedToolActionHandler
      )
      expect(ownerDecision.reason).toBeNull()

      const viewerDecision = evaluateToolAccess(
        resolved150,
        actionKey,
        {
          role: "VIEWER",
          surface: "mcp",
          credential: "oauth-write",
          credentialGrantModel: "CAPABILITY_GRANTS",
          capabilityGrants: PHASE_2B_CAPABILITY_GRANTS,
        },
        hasTrustedToolActionHandler
      )
      expect(viewerDecision.reason).toBe("membership_role_read_only")
    }

    // Publication, deletions, rename, clone, create-question, abandon remain excluded from OAuth authoring grants.
    for (const actionKey of FORBIDDEN_DESTRUCTIVE_AND_PHASE3) {
      const decision = evaluateToolAccess(
        resolved150,
        actionKey,
        {
          role: "OWNER",
          surface: "mcp",
          credential: "oauth-write",
          credentialGrantModel: "CAPABILITY_GRANTS",
          capabilityGrants: PHASE_2B_CAPABILITY_GRANTS,
        },
        hasTrustedToolActionHandler
      )
      expect(decision.reason).toBe("capability_not_granted")
    }

    // OAuth read mode cannot accept mutate authoring grants; readiness read requires writer role on consent.
    expect(
      parseCapabilityGrants(
        [{ id: "assessment.bank.batch", major: 1 }],
        { surface: "oauth", oauthMode: "read" }
      ).valid
    ).toBe(false)
    expect(
      parseCapabilityGrants(
        [
          { id: "assessment.inventory.read", major: 1 },
          { id: "assessment.readiness.read", major: 1 },
        ],
        { surface: "oauth", oauthMode: "read" }
      ).valid
    ).toBe(true)

    const consentGroups = listOAuthConsentCapabilities()
    for (const id of [
      "assessment.bank.author",
      "assessment.bank.batch",
      "assessment.draft.author",
      "assessment.draft.compose",
    ]) {
      const group = consentGroups.find((entry) => entry.id === id)
      expect(group).toBeDefined()
      expect(group!.defaultSelectedForWrite).toBe(true)
      expect(group!.defaultSelectedForRead).toBe(false)
    }
    const readinessGroup = consentGroups.find(
      (entry) => entry.id === "assessment.readiness.read"
    )
    expect(readinessGroup?.minimumRole).toBe("writer")
    expect(readinessGroup?.defaultSelectedForRead).toBe(true)
    expect(readinessGroup?.defaultSelectedForWrite).toBe(true)
  })

  test("enforces schema bounds, 256 KiB payload limits, and blocks governance fields", () => {
    const emptyBatch = validateToolActionInput(
      mockTestsAuthoringManifest,
      "question.create-batch",
      { items: [] }
    )
    expect(emptyBatch.success).toBe(false)

    const tooManyBatch = validateToolActionInput(
      mockTestsAuthoringManifest,
      "question.create-batch",
      { items: Array.from({ length: 21 }, (_, idx) => validMcq(`Q${idx}`)) }
    )
    expect(tooManyBatch.success).toBe(false)

    // Governance fields on 1.5.0 schema are strictly rejected.
    for (const payload of [
      {
        assessmentId: randomUUID(),
        expectedRevision: 1,
        title: "Test",
        allowAgentAccess: false,
      },
      {
        assessmentId: randomUUID(),
        expectedRevision: 1,
        title: "Test",
        visibility: "public",
      },
      {
        assessmentId: randomUUID(),
        expectedRevision: 1,
        title: "Test",
        allowCloning: true,
      },
      {
        assessmentId: randomUUID(),
        expectedRevision: 1,
        title: "Test",
        blueprint: { visibility: "public" },
      },
      {
        assessmentId: randomUUID(),
        expectedRevision: 1,
        title: "Test",
        blueprint: { allowCloning: false },
      },
      {
        assessmentId: randomUUID(),
        expectedRevision: 1,
        title: "Test",
        status: "PUBLISHED",
      },
    ]) {
      expect(
        validateToolActionInput(
          mockTestsAuthoringManifest,
          "assessment.update",
          payload
        ).success
      ).toBe(false)
    }

    // Exceeding 256 KiB triggers INVALID_INPUT cleanly.
    const hugeStem = "x".repeat(40000)
    const oversizedItems = Array.from({ length: 8 }, (_, idx) =>
      validMcq(`${hugeStem} ${idx}`)
    )
    expect(
      JSON.stringify({ items: oversizedItems }).length
    ).toBeGreaterThan(MAX_AUTHORING_PAYLOAD_BYTES)
    expect(() =>
      createQuestionBatchService(
        txMock as never,
        {
          workspaceId: WORKSPACE_ID,
          actorId: ACTOR_ID,
          items: oversizedItems,
        },
        {
          actorId: ACTOR_ID,
          workspaceId: WORKSPACE_ID,
          invocationSource: "mcp",
        }
      )
    ).toThrow(/byte limit/)
  })

  test("executes atomic question.create-batch, assessment.create-with-questions, apply-paper-changes, config update, and readiness validate without leaking solutions", async () => {
    const agentPrincipal = {
      actorId: ACTOR_ID,
      workspaceId: WORKSPACE_ID,
      invocationSource: "mcp" as const,
      credential: { id: randomUUID(), source: "oauth" as const },
    }

    // Invalid item mid-batch fails before inserting any question.
    await expect(
      createQuestionBatchService(
        txMock as never,
        {
          workspaceId: WORKSPACE_ID,
          actorId: ACTOR_ID,
          items: [
            { ...validMcq("Valid Q1"), clientItemKey: "k1" },
            {
              stem: "Bad numeric",
              kind: "NUMERIC",
              clientItemKey: "k2",
              numericAnswer: null,
            },
          ],
        },
        agentPrincipal
      )
    ).rejects.toThrow(/numericAnswer/)
    expect(createdQuestionsStore).toHaveLength(0)

    const batchResult = await createQuestionBatchService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        actorId: ACTOR_ID,
        items: [
          {
            ...validMcq("Batch Q1", [{ blockId: VISIBLE_STUDY_ID, weight: 100 }]),
            clientItemKey: "item_1",
          },
          { ...validMcq("Batch Q2"), clientItemKey: "item_2" },
        ],
      },
      agentPrincipal
    )
    expect(batchResult.createdCount).toBe(2)
    expect(Object.keys(batchResult.idMap)).toEqual(["item_1", "item_2"])
    expect(createdQuestionsStore).toHaveLength(2)

    // Create assessment with 1 existing bank item + 1 inline new item.
    const composite = await createAssessmentWithQuestionsService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        runId: randomUUID(),
        actorId: ACTOR_ID,
        input: {
          title: "Phase 2B Mock Paper",
          durationMinutes: 60,
          totalMarks: 6,
          blueprint: {
            sections: [
              { key: "sec_a", title: "Section A" },
              { key: "sec_b", title: "Section B" },
            ],
            calculatorAllowed: true,
          },
          items: [
            {
              questionId: batchResult.idMap.item_1,
              section: "sec_a",
              position: 0,
              marks: 4,
              negativeMarks: -1,
            },
            {
              newQuestion: {
                ...validMcq("Inline Q3"),
                clientItemKey: "inline_1",
              },
              section: "sec_b",
              position: 1,
              marks: 2,
              negativeMarks: 0,
            },
          ],
        },
      },
      agentPrincipal
    )
    expect(composite.assessment.questionCount).toBe(2)
    expect(composite.assessment.allocatedMarks).toBe(6)
    expect(composite.assessment.revision).toBe(1)
    expect(composite.idMap.inline_1).toBeDefined()

    const assessmentId = composite.assessment.id

    // Preset visibility/cloning stays preserved across agent update while agent cannot change it.
    assessmentsStore.get(assessmentId)!.blueprint.visibility = "unlisted"
    assessmentsStore.get(assessmentId)!.blueprint.allowCloning = false

    await expect(
      updateAssessmentConfigService(
        txMock as never,
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          assessmentId,
          expectedRevision: 1,
          input: {
            title: "Phase 2B Mock Paper",
            blueprint: { visibility: "public" },
          } as never,
        },
        agentPrincipal
      )
    ).rejects.toThrow(/Visibility/)

    // Removing a section still assigned to a question fails cleanly.
    await expect(
      updateAssessmentConfigService(
        txMock as never,
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          assessmentId,
          expectedRevision: 1,
          input: {
            title: "Phase 2B Mock Paper Updated",
            blueprint: { sections: [{ key: "sec_a", title: "Section A" }] },
          },
        },
        agentPrincipal
      )
    ).rejects.toThrow(/sec_b/)

    const updated = await updateAssessmentConfigService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        assessmentId,
        expectedRevision: 1,
        input: {
          title: "Phase 2B Mock Paper Updated",
          durationMinutes: 90,
          totalMarks: 10,
          blueprint: {
            sections: [
              { key: "sec_a", title: "Section A" },
              { key: "sec_b", title: "Section B" },
            ],
            calculatorAllowed: false,
          },
        },
      },
      agentPrincipal
    )
    expect(updated.revision).toBe(2)
    expect(assessmentsStore.get(assessmentId)!.blueprint.visibility).toBe("unlisted")
    expect(assessmentsStore.get(assessmentId)!.blueprint.allowCloning).toBe(false)

    // Apply composite paper changes: add existing item_2, update item_1 marks to 6, reorder [inline_1, item_2, item_1].
    const applied = await applyAssessmentPaperChangesService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        actorId: ACTOR_ID,
        assessmentId,
        expectedRevision: 2,
        operations: [
          {
            op: "add_existing",
            questionId: batchResult.idMap.item_2,
            section: "sec_a",
            marks: 2,
            negativeMarks: 0,
          },
          {
            op: "update_allocation",
            questionId: batchResult.idMap.item_1,
            marks: 6,
          },
          {
            op: "reorder",
            questionIds: [
              composite.idMap.inline_1,
              batchResult.idMap.item_2,
              batchResult.idMap.item_1,
            ],
          },
        ],
      },
      agentPrincipal
    )
    expect(applied.assessment.revision).toBe(3)
    expect(applied.assessment.questionCount).toBe(3)
    expect(applied.assessment.allocatedMarks).toBe(10)

    // Readiness validation passes cleanly and NEVER leaks solution secrets.
    const readiness = await validateAssessmentReadinessService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        assessmentId,
        expectedRevision: 3,
      },
      agentPrincipal
    )
    expect(readiness.assessment.valid).toBe(true)
    expect(readiness.assessment.errorCount).toBe(0)
    expect(readiness.issues).toHaveLength(0)
    const serializedReadiness = JSON.stringify(readiness)
    expect(serializedReadiness).not.toContain("Secret solution hint")
    expect(serializedReadiness).not.toContain("answerKeys")

    // Disabling allowAgentAccess blocks further agent validate & apply-paper-changes.
    assessmentsStore.get(assessmentId)!.allowAgentAccess = false
    await expect(
      validateAssessmentReadinessService(
        txMock as never,
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          assessmentId,
        },
        agentPrincipal
      )
    ).rejects.toThrow(/external agents/)

    // Agent action access guard blocks hidden study block targets inside nested batch items / composite ops.
    await expect(
      assertAgentActionAccess(
        {
          block: {
            findMany: async ({
              where,
            }: {
              where: { OR?: Array<{ id?: { in?: string[] } }> }
            }) => {
              const ids = where.OR?.flatMap((b) => b.id?.in ?? []) ?? []
              return ids
                .map((id) => activeStudyBlocks.get(id))
                .filter((b): b is NonNullable<typeof b> => Boolean(b && b.allowAgentAccess))
                .map((b) => ({ id: b.id }))
            },
          },
        } as never,
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          toolKey: "core.mock-tests",
          actionKey: "question.create-batch",
          input: {
            items: [validMcq("Hidden target", [{ blockId: HIDDEN_STUDY_ID, weight: 100 }])],
          },
        },
        agentPrincipal
      )
    ).rejects.toThrow(/not available to this agent/)

    // Cross-credential replay check blocks mismatched credential identity.
    const secondCred = randomUUID()
    expect(() =>
      assertRunCredential(
        { credentialId: agentPrincipal.credential.id, credentialSource: "oauth" },
        { ...agentPrincipal, credential: { id: secondCred, source: "oauth" } }
      )
    ).toThrow(/current credential/)
  })

  test("enforces paper lock on attempted assessments, preserves bank items on remove_from_paper, and reports readiness issues accurately", async () => {
    const agentPrincipal = {
      actorId: ACTOR_ID,
      workspaceId: WORKSPACE_ID,
      invocationSource: "mcp" as const,
    }

    const batch = await createQuestionBatchService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        actorId: ACTOR_ID,
        items: [
          { ...validMcq("Paper Q1"), clientItemKey: "q1" },
          { ...validMcq("Paper Q2"), clientItemKey: "q2" },
        ],
      },
      agentPrincipal
    )

    const emptyPaper = await createAssessmentWithQuestionsService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        runId: randomUUID(),
        actorId: ACTOR_ID,
        input: {
          title: "Validation & Unlink Draft",
          totalMarks: 10,
          blueprint: { sections: [{ key: "s1", title: "S1" }] },
          items: [],
        },
      },
      agentPrincipal
    )
    const emptyValidation = await validateAssessmentReadinessService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        assessmentId: emptyPaper.assessment.id,
      },
      agentPrincipal
    )
    expect(emptyValidation.assessment.valid).toBe(false)
    expect(emptyValidation.issues.map((i) => i.code)).toContain(
      "MISSING_QUESTIONS"
    )

    // Add 2 questions -> marks=0 on q1 + mismatch against totalMarks=10 triggers warnings.
    const afterAdd = await applyAssessmentPaperChangesService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        actorId: ACTOR_ID,
        assessmentId: emptyPaper.assessment.id,
        expectedRevision: 1,
        operations: [
          {
            op: "add_existing",
            questionId: batch.idMap.q1,
            section: "s1",
            marks: 0,
            negativeMarks: 0,
          },
          {
            op: "add_existing",
            questionId: batch.idMap.q2,
            section: "s1",
            marks: 4,
            negativeMarks: -1,
          },
        ],
      },
      agentPrincipal
    )
    expect(afterAdd.assessment.revision).toBe(2)

    const warningCheck = await validateAssessmentReadinessService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        assessmentId: emptyPaper.assessment.id,
        expectedRevision: 2,
      },
      agentPrincipal
    )
    expect(warningCheck.assessment.valid).toBe(true)
    expect(warningCheck.issues.map((i) => i.code)).toEqual([
      "ZERO_MARKS_QUESTION",
      "TOTAL_MARKS_MISMATCH",
    ])

    // Stale expectedRevision rejects cleanly with REVISION_CONFLICT.
    await expect(
      validateAssessmentReadinessService(
        txMock as never,
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          assessmentId: emptyPaper.assessment.id,
          expectedRevision: 1,
        },
        agentPrincipal
      )
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" })

    // Unlink q1 via remove_from_paper -> bank question q1 remains intact.
    const afterRemove = await applyAssessmentPaperChangesService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        actorId: ACTOR_ID,
        assessmentId: emptyPaper.assessment.id,
        expectedRevision: 2,
        operations: [{ op: "remove_from_paper", questionId: batch.idMap.q1 }],
      },
      agentPrincipal
    )
    expect(afterRemove.assessment.questionCount).toBe(1)
    expect(
      createdQuestionsStore.some((item) => item.id === batch.idMap.q1)
    ).toBe(true)

    // Attempted assessment blocks paper changes via requireUnusedPaper.
    assessmentsStore.get(emptyPaper.assessment.id)!.hasAttempts = true
    await expect(
      applyAssessmentPaperChangesService(
        txMock as never,
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          actorId: ACTOR_ID,
          assessmentId: emptyPaper.assessment.id,
          expectedRevision: 3,
          operations: [{ op: "reorder", questionIds: [batch.idMap.q2] }],
        },
        agentPrincipal
      )
    ).rejects.toThrow(/attempts/)
  })

  test("supports partial assessment.update benchmarks, aligns fractional benchmark handling, and rejects duplicate option positions & oversized single questions pre-transaction", async () => {
    const agentPrincipal = {
      actorId: ACTOR_ID,
      workspaceId: WORKSPACE_ID,
      invocationSource: "mcp" as const,
      credential: { id: randomUUID(), source: "oauth" as const },
    }

    // Seed draft assessment with passingBenchmark: 40, distinctionBenchmark: 90.
    const created = await createAssessmentWithQuestionsService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        runId: randomUUID(),
        actorId: ACTOR_ID,
        input: {
          title: "Benchmark Partial Update Paper",
          passingBenchmark: 40,
          distinctionBenchmark: 90,
          items: [
            {
              newQuestion: validMcq("Benchmark Q1"),
              marks: 4,
              negativeMarks: 0,
            },
          ],
        },
      },
      agentPrincipal
    )
    const assessmentId = created.assessment.id

    // Partial passingBenchmark: 75 (> default 70, < stored distinction 90) succeeds via executeMockTestsAssessmentUpdateV2.
    const passingOnlyUpdate = await executeMockTestsAssessmentUpdateV2.execute(
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.update",
        idempotencyKey: "partial-passing-75",
        input: {
          assessmentId,
          expectedRevision: 1,
          title: "Benchmark Partial Update Paper",
          passingBenchmark: 75,
        },
      },
      agentPrincipal,
      "mock-tests.assessment.update.v2"
    )
    expect(passingOnlyUpdate.status).toBe("succeeded")
    expect(assessmentsStore.get(assessmentId)?.properties).toMatchObject({
      passingBenchmark: 75,
      distinctionBenchmark: 90,
    })

    // Seed lower passingBenchmark (20) & distinction (60), then apply partial distinctionBenchmark: 30 (< default 33, > stored 20).
    assessmentsStore.get(assessmentId)!.properties = {
      passingBenchmark: 20,
      distinctionBenchmark: 60,
    }
    const distinctionOnlyUpdate =
      await executeMockTestsAssessmentUpdateV2.execute(
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          toolKey: "core.mock-tests",
          actionKey: "assessment.update",
          idempotencyKey: "partial-distinction-30",
          input: {
            assessmentId,
            expectedRevision: 2,
            title: "Benchmark Partial Update Paper",
            distinctionBenchmark: 30,
          },
        },
        agentPrincipal,
        "mock-tests.assessment.update.v2"
      )
    expect(distinctionOnlyUpdate.status).toBe("succeeded")
    expect(assessmentsStore.get(assessmentId)?.properties).toMatchObject({
      passingBenchmark: 20,
      distinctionBenchmark: 30,
    })

    // Stored fractional benchmarks (saved from web UI) remain valid on partial updates & readiness checks.
    assessmentsStore.get(assessmentId)!.properties = {
      passingBenchmark: 33.5,
      distinctionBenchmark: 75.5,
    }
    const fractionalPreservingUpdate =
      await executeMockTestsAssessmentUpdateV2.execute(
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          toolKey: "core.mock-tests",
          actionKey: "assessment.update",
          idempotencyKey: "partial-fractional-keep",
          input: {
            assessmentId,
            expectedRevision: 3,
            title: "Benchmark Fractional Preserved",
          },
        },
        agentPrincipal,
        "mock-tests.assessment.update.v2"
      )
    expect(fractionalPreservingUpdate.status).toBe("succeeded")
    const readiness = await validateAssessmentReadinessService(
      txMock as never,
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        assessmentId,
      },
      agentPrincipal
    )
    expect(readiness.issues.some((i) => i.code === "BENCHMARKS_INVALID")).toBe(
      false
    )

    // Invalid partial update against stored threshold (distinction=75.5, passing=80) still rejects with INVALID_INPUT.
    await expect(
      executeMockTestsAssessmentUpdateV2.execute(
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          toolKey: "core.mock-tests",
          actionKey: "assessment.update",
          idempotencyKey: "partial-invalid-vs-stored",
          input: {
            assessmentId,
            expectedRevision: 4,
            title: "Benchmark Fractional Preserved",
            passingBenchmark: 80,
          },
        },
        agentPrincipal,
        "mock-tests.assessment.update.v2"
      )
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("higher than passingBenchmark"),
    })

    // Duplicate options[].position rejects pre-transaction with INVALID_INPUT without reserving a ToolRun.
    const runsBeforeDupPos = toolRunsStore.size
    expect(() =>
      validateQuestionPayload({
        stem: "Duplicate option position",
        kind: "SINGLE_CHOICE",
        options: [
          { key: "A", content: "First", position: 0 },
          { key: "B", content: "Second", position: 0 },
        ],
        answerKeys: ["A"],
      })
    ).toThrow(/duplicate position 0/)

    await expect(
      executeMockTestsQuestionCreate.execute(
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          toolKey: "core.mock-tests",
          actionKey: "question.create",
          idempotencyKey: "dup-pos-create",
          input: {
            stem: "Duplicate option position",
            kind: "SINGLE_CHOICE",
            options: [
              { key: "A", content: "First", position: 1 },
              { key: "B", content: "Second" },
            ],
            answerKeys: ["A"],
          },
        },
        agentPrincipal,
        "mock-tests.question.create.v1"
      )
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("duplicate position 1"),
    })
    expect(toolRunsStore.size).toBe(runsBeforeDupPos)

    // Single question.create and question.update enforce MAX_AUTHORING_PAYLOAD_BYTES pre-transaction.
    const oversizedSingleQuestion = {
      stem: "Stem",
      kind: "SINGLE_CHOICE",
      options: Array.from({ length: 26 }, (_, idx) => ({
        key: String.fromCharCode(65 + idx),
        content: "y".repeat(11000),
        position: idx,
      })),
      answerKeys: ["A"],
    }
    expect(
      Buffer.byteLength(JSON.stringify(oversizedSingleQuestion), "utf8")
    ).toBeGreaterThan(MAX_AUTHORING_PAYLOAD_BYTES)

    await expect(
      executeMockTestsQuestionCreate.execute(
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          toolKey: "core.mock-tests",
          actionKey: "question.create",
          idempotencyKey: "oversized-single-create",
          input: oversizedSingleQuestion,
        },
        agentPrincipal,
        "mock-tests.question.create.v1"
      )
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("byte limit"),
    })

    await expect(
      executeMockTestsQuestionUpdate.execute(
        {
          workspaceId: WORKSPACE_ID,
          installationId: INSTALLATION_ID,
          toolKey: "core.mock-tests",
          actionKey: "question.update",
          idempotencyKey: "oversized-single-update",
          input: {
            questionId: createdQuestionsStore[0]!.id,
            ...oversizedSingleQuestion,
          },
        },
        agentPrincipal,
        "mock-tests.question.update.v1"
      )
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("byte limit"),
    })
    expect(toolRunsStore.size).toBe(runsBeforeDupPos)

    // 1.4.0 executeMockTestsAssessmentCreate normalizes blueprint via pickAuthoringBlueprintFields for non-web callers.
    const legacyCreated = await executeMockTestsAssessmentCreate.execute(
      {
        workspaceId: WORKSPACE_ID,
        installationId: INSTALLATION_ID,
        toolKey: "core.mock-tests",
        actionKey: "assessment.create",
        idempotencyKey: "legacy-create-blueprint-sanitize",
        input: {
          title: "Legacy Agent Create",
          blueprint: {
            sections: [{ key: "s1", title: "Section 1" }],
            calculatorAllowed: 1,
            unexpectedExtra: "drop-me",
          },
        },
      },
      agentPrincipal,
      "mock-tests.assessment.create.v1"
    )
    expect(legacyCreated.status).toBe("succeeded")
    const legacyId = (
      legacyCreated.data as { assessment: { id: string } }
    ).assessment.id
    expect(assessmentsStore.get(legacyId)?.blueprint).toEqual({
      sections: [{ key: "s1", title: "Section 1" }],
      calculatorAllowed: true,
    })
  })
})
