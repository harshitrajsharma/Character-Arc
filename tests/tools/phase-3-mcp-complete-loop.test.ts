// @ts-expect-error Bun supplies this module in test runs.
import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"
import {
  BlockStatus,
  BlockVisibility,
  ScheduledTestScope,
  ToolRunStatus,
} from "@/generated/prisma/client"
import type { ToolExecutionPrincipal } from "@/lib/tools/contracts"

mock.module("server-only", () => ({}))

function decimalValue(val: number) {
  return {
    toNumber: () => val,
    toString: () => String(val),
    valueOf: () => val,
    [Symbol.toPrimitive]: () => val,
  }
}

type WorkspaceRecord = {
  id: string
  kind: "PERSONAL" | "SHARED" | "SYSTEM"
  slug: string
  archivedAt: Date | null
}

type MembershipRecord = {
  workspaceId: string
  userId: string
  role: "OWNER" | "EDITOR" | "VIEWER"
}

type InstallationRecord = {
  id: string
  workspaceId: string
  toolDefinitionId: string
  toolKey: string
  toolReleaseId: string
  version: string
  manifest: unknown
  status: "ACTIVE" | "DISABLED"
  definitionEnabled: boolean
  releaseStatus: "PUBLISHED" | "DEPRECATED"
  grants: Array<{
    permissionKey: string
    effect: "ALLOW" | "DENY"
    constraints?: unknown
  }>
}

type BlockRecord = {
  id: string
  workspaceId: string
  originToolInstallationId: string
  originToolRunId?: string | null
  createdById?: string | null
  blockTypeKey: string
  status: BlockStatus
  visibility: BlockVisibility
  allowAgentAccess: boolean
  archivedAt: Date | null
  title: string
  slug: string
  summary: string | null
  properties: Record<string, unknown>
  revision: bigint
  isImportant: boolean
}

type RelationRecord = {
  id: string
  workspaceId: string
  fromBlockId: string
  toBlockId: string
  relationTypeKey: string
  position: number
}

type AssessmentRecord = {
  blockId: string
  workspaceId: string
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
  durationMinutes: number | null
  totalMarks: ReturnType<typeof decimalValue> | null
  instructions: string | null
  examBlockId: string | null
  blueprint: Record<string, unknown>
  publishedAt: Date | null
}

type AssessmentVersionRecord = {
  id: string
  assessmentId: string
  revision: bigint
  resultReleaseAt: Date | null
  revealSolutions: boolean
  title: string
  durationMinutes: number | null
  instructions: string | null
  blueprint: Record<string, unknown>
  benchmarks: Record<string, unknown>
  gradingRules: Record<string, unknown>
  createdAt: Date
}

type QuestionRecord = {
  id: string
  workspaceId: string
  kind: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE" | "NUMERIC" | "SHORT_ANSWER"
  stem: string
  difficulty: number | null
  status: "ACTIVE" | "ARCHIVED"
}

type QuestionOptionRecord = {
  id: string
  questionId: string
  key: string
  content: string
  position: number
}

type QuestionSolutionRecord = {
  questionId: string
  numericAnswer: ReturnType<typeof decimalValue> | null
  textAnswer: string | null
  explanation: string | null
  gradingConfig: Record<string, unknown>
  correctOptions: Array<{ questionOptionId: string }>
}

type AssessmentQuestionRecord = {
  id: string
  workspaceId: string
  assessmentId: string
  questionId: string
  section: string | null
  position: number
  marks: ReturnType<typeof decimalValue>
  negativeMarks: ReturnType<typeof decimalValue>
  isRequired: boolean
}

type TestRecordRow = {
  id: string
  workspaceId: string
  userId: string
  examId: string
  subjectId: string | null
  chapterId: string | null
  scheduledTestId: string | null
  scope: ScheduledTestScope
  attemptedAt: Date
  title: string
  marksObtained: ReturnType<typeof decimalValue>
  totalMarks: ReturnType<typeof decimalValue>
  summary: string | null
  createdAt: Date
  updatedAt: Date
  targetChapters: Array<{ chapterId: string; position: number }>
}

type OAuthConnectionRecord = {
  id: string
  workspaceId: string
  userId: string
  grantVersion: string
  canWrite: boolean
  approvedAt: Date | null
  revokedAt: Date | null
  providerRevokedAt: Date | null
  grantModel: "LEGACY_COMPAT" | "CAPABILITY_GRANTS"
  capabilityGrants: unknown
  minRuntimeFloor: number
  expiresAt: Date | null
}

type McpTokenRecord = {
  id: string
  workspaceId: string
  createdById: string
  revokedAt: Date | null
  grantModel: "LEGACY_COMPAT" | "CAPABILITY_GRANTS"
  capabilityGrants: unknown
  minRuntimeFloor: number
  expiresAt: Date | null
}

type ToolRunRecord = {
  id: string
  workspaceId: string
  installationId: string
  toolReleaseId: string
  actorId: string | null
  actionKey: string
  handlerVersion: string
  invocationSource: string
  idempotencyKey: string
  inputHash: string
  manifestHash: string
  status: ToolRunStatus
  errorCode: string | null
  errorMessage: string | null
  startedAt: Date
  completedAt: Date | null
  input: unknown
  output: unknown
}

const state = {
  workspaces: new Map<string, WorkspaceRecord>(),
  memberships: new Map<string, MembershipRecord>(),
  installations: new Map<string, InstallationRecord>(),
  oauthConnections: new Map<string, OAuthConnectionRecord>(),
  mcpTokens: new Map<string, McpTokenRecord>(),
  blocks: new Map<string, BlockRecord>(),
  relations: [] as RelationRecord[],
  examSubjectConfigs: [] as Array<{
    relationId: string
    workspaceId: string
    weightage: number
    isRequired: boolean
  }>,
  assessments: new Map<string, AssessmentRecord>(),
  assessmentVersions: [] as AssessmentVersionRecord[],
  assessmentVersionQuestions: [] as Array<Record<string, unknown>>,
  questions: new Map<string, QuestionRecord>(),
  questionOptions: [] as QuestionOptionRecord[],
  questionSolutions: new Map<string, QuestionSolutionRecord>(),
  questionTargets: [] as Array<{ workspaceId: string; questionId: string; blockId: string; weight: ReturnType<typeof decimalValue> }>,
  assessmentQuestions: [] as AssessmentQuestionRecord[],
  attempts: [] as Array<{ id: string; workspaceId: string; userId: string; assessmentId: string }>,
  testRecords: new Map<string, TestRecordRow>(),
  toolRuns: [] as ToolRunRecord[],
}

const REL_TYPE_IDS: Record<string, string> = {
  "exam-prep.exam-has-subject": "rel-type-exam-has-subject",
  "exam-prep.subject-has-chapter": "rel-type-subject-has-chapter",
  "exam-prep.chapter-has-topic": "rel-type-chapter-has-topic",
}

function resetState() {
  state.workspaces.clear()
  state.memberships.clear()
  state.installations.clear()
  state.oauthConnections.clear()
  state.mcpTokens.clear()
  state.blocks.clear()
  state.relations.length = 0
  state.examSubjectConfigs.length = 0
  state.assessments.clear()
  state.assessmentVersions.length = 0
  state.assessmentVersionQuestions.length = 0
  state.questions.clear()
  state.questionOptions.length = 0
  state.questionSolutions.clear()
  state.questionTargets.length = 0
  state.assessmentQuestions.length = 0
  state.attempts.length = 0
  state.testRecords.clear()
  state.toolRuns.length = 0
}

function matchBlockWhere(
  block: BlockRecord,
  where: Record<string, unknown> | undefined
): boolean {
  if (!where) return true
  if (Array.isArray(where.OR)) {
    return (where.OR as Array<Record<string, unknown>>).some((branch) =>
      matchBlockWhere(block, branch)
    )
  }
  if (typeof where.id === "string" && block.id !== where.id) return false
  if (
    where.id &&
    typeof where.id === "object" &&
    Array.isArray((where.id as { in?: string[] }).in) &&
    !(where.id as { in: string[] }).in.includes(block.id)
  ) {
    return false
  }
  if (typeof where.workspaceId === "string" && block.workspaceId !== where.workspaceId) {
    return false
  }
  if (
    typeof where.originToolInstallationId === "string" &&
    block.originToolInstallationId !== where.originToolInstallationId
  ) {
    return false
  }
  if (typeof where.status === "string" && block.status !== where.status) {
    return false
  }
  if (where.archivedAt === null && block.archivedAt !== null) {
    return false
  }
  if (
    typeof where.allowAgentAccess === "boolean" &&
    block.allowAgentAccess !== where.allowAgentAccess
  ) {
    return false
  }
  const blockType = where.blockType as { key?: string } | undefined
  if (blockType?.key && block.blockTypeKey !== blockType.key) {
    return false
  }
  if (where.assessmentDetails && (where.assessmentDetails as { isNot?: null }).isNot === null) {
    if (!state.assessments.has(block.id)) return false
  }
  if (where.incomingRelations && typeof where.incomingRelations === "object") {
    const some = (where.incomingRelations as { some?: Record<string, unknown> }).some
    if (some) {
      const relKey = (some.relationType as { key?: string } | undefined)?.key
      const fromWhere = some.fromBlock as Record<string, unknown> | undefined
      const matched = state.relations.some((rel) => {
        if (rel.toBlockId !== block.id) return false
        if (typeof some.workspaceId === "string" && rel.workspaceId !== some.workspaceId) {
          return false
        }
        if (relKey && rel.relationTypeKey !== relKey) return false
        if (fromWhere) {
          const parentBlock = state.blocks.get(rel.fromBlockId)
          if (!parentBlock || !matchBlockWhere(parentBlock, fromWhere)) return false
        }
        return true
      })
      if (!matched) return false
    }
  }
  return true
}

function hydrateBlock(block: BlockRecord) {
  const assessment = state.assessments.get(block.id)
  return {
    id: block.id,
    workspaceId: block.workspaceId,
    originToolInstallationId: block.originToolInstallationId,
    status: block.status,
    visibility: block.visibility,
    allowAgentAccess: block.allowAgentAccess,
    archivedAt: block.archivedAt,
    title: block.title,
    slug: block.slug,
    summary: block.summary,
    properties: block.properties,
    revision: block.revision,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    blockType: { key: block.blockTypeKey },
    topicDetails:
      block.blockTypeKey === "exam-prep.topic"
        ? { blockId: block.id, isImportant: block.isImportant }
        : null,
    subjectDetails:
      block.blockTypeKey === "exam-prep.subject"
        ? { foundationLevel: "BEGINNER" as const }
        : null,
    examDetails:
      block.blockTypeKey === "exam-prep.exam"
        ? { blockId: block.id, targetDate: null }
        : null,
    chapterDetails:
      block.blockTypeKey === "exam-prep.chapter"
        ? { blockId: block.id }
        : null,
    assessmentDetails: assessment
      ? {
          blockId: assessment.blockId,
          workspaceId: assessment.workspaceId,
          status: assessment.status,
          durationMinutes: assessment.durationMinutes,
          totalMarks: assessment.totalMarks,
          instructions: assessment.instructions,
          examBlockId: assessment.examBlockId,
          blueprint: assessment.blueprint,
          publishedAt: assessment.publishedAt,
        }
      : null,
  }
}

function hydrateAssessment(assessment: AssessmentRecord) {
  const block = state.blocks.get(assessment.blockId)
  const versions = state.assessmentVersions
    .filter((v) => v.assessmentId === assessment.blockId)
    .sort((a, b) => Number(b.revision) - Number(a.revision))
  const questions = state.assessmentQuestions
    .filter(
      (aq) =>
        aq.assessmentId === assessment.blockId &&
        aq.workspaceId === assessment.workspaceId
    )
    .sort((a, b) => a.position - b.position)
    .map((aq) => {
      const q = state.questions.get(aq.questionId)!
      const options = state.questionOptions
        .filter((o) => o.questionId === aq.questionId)
        .sort((a, b) => a.position - b.position)
      const sol = state.questionSolutions.get(aq.questionId) ?? null
      const targets = state.questionTargets.filter(
        (t) =>
          t.questionId === aq.questionId &&
          t.workspaceId === assessment.workspaceId
      )
      return {
        ...aq,
        question: {
          ...q,
          options,
          solution: sol,
          targets,
        },
      }
    })
  return {
    ...assessment,
    block: block ? hydrateBlock(block) : null,
    versions,
    questions,
  }
}

function matchTestRecordWhere(row: TestRecordRow, where: Record<string, unknown>): boolean {
  if (typeof where.id === "string" && row.id !== where.id) return false
  if (typeof where.workspaceId === "string" && row.workspaceId !== where.workspaceId) {
    return false
  }
  if (typeof where.userId === "string" && row.userId !== where.userId) return false
  if (typeof where.examId === "string" && row.examId !== where.examId) return false
  if (
    where.subjectId &&
    typeof where.subjectId === "object" &&
    Array.isArray((where.subjectId as { in?: string[] }).in) &&
    (!row.subjectId || !(where.subjectId as { in: string[] }).in.includes(row.subjectId))
  ) {
    return false
  }
  return true
}

const txMock = {
  $queryRaw: async () => [],
  workspace: {
    findFirst: async ({ where }: { where: { id?: string; archivedAt?: null } }) => {
      for (const ws of state.workspaces.values()) {
        if (where.id && ws.id !== where.id) continue
        if (where.archivedAt === null && ws.archivedAt !== null) continue
        return { id: ws.id, kind: ws.kind, slug: ws.slug, archivedAt: ws.archivedAt }
      }
      return null
    },
  },
  workspaceMember: {
    findUnique: async ({
      where,
    }: {
      where: {
        workspaceId_userId: { workspaceId: string; userId: string }
        workspace?: { archivedAt?: null }
      }
    }) => {
      const m = state.memberships.get(
        `${where.workspaceId_userId.workspaceId}:${where.workspaceId_userId.userId}`
      )
      if (!m) return null
      const ws = state.workspaces.get(m.workspaceId)
      if (!ws) return null
      if (where.workspace?.archivedAt === null && ws.archivedAt !== null) return null
      return {
        role: m.role,
        workspace: { id: ws.id, kind: ws.kind, slug: ws.slug, archivedAt: ws.archivedAt },
      }
    },
  },
  mcpConnection: {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      const conn = state.oauthConnections.get(String(where.id))
      if (!conn) return null
      if (conn.workspaceId !== where.workspaceId || conn.userId !== where.userId) return null
      if (conn.grantVersion !== where.grantVersion) return null
      if (!conn.approvedAt || conn.revokedAt || conn.providerRevokedAt) return null
      return conn
    },
  },
  mcpToken: {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      const tok = state.mcpTokens.get(String(where.id))
      if (!tok) return null
      if (tok.workspaceId !== where.workspaceId || tok.createdById !== where.createdById) {
        return null
      }
      if (tok.revokedAt) return null
      return tok
    },
  },
  toolInstallation: {
    findUnique: async ({
      where,
    }: {
      where: { id: string; workspaceId: string }
    }) => {
      const inst = state.installations.get(where.id)
      if (!inst || inst.workspaceId !== where.workspaceId) return null
      return {
        id: inst.id,
        workspaceId: inst.workspaceId,
        toolDefinitionId: inst.toolDefinitionId,
        toolReleaseId: inst.toolReleaseId,
        status: inst.status,
        toolDefinition: { key: inst.toolKey, enabled: inst.definitionEnabled },
        toolRelease: {
          toolDefinitionId: inst.toolDefinitionId,
          version: inst.version,
          status: inst.releaseStatus,
          manifest: inst.manifest,
        },
        grants: inst.grants,
      }
    },
    findFirst: async ({
      where,
    }: {
      where: { id: string; workspaceId: string; status?: string }
    }) => {
      const inst = state.installations.get(where.id)
      if (
        !inst ||
        inst.workspaceId !== where.workspaceId ||
        (where.status && inst.status !== where.status)
      ) {
        return null
      }
      return {
        id: inst.id,
        toolDefinitionId: inst.toolDefinitionId,
        toolReleaseId: inst.toolReleaseId,
        toolRelease: { manifest: inst.manifest },
      }
    },
    findFirstOrThrow: async (args: {
      where: { id: string; workspaceId: string; status?: string }
    }) => {
      const row = await txMock.toolInstallation.findFirst(args)
      if (!row) throw new Error("Installation not found")
      return row
    },
  },
  toolRun: {
    findFirst: async ({
      where,
    }: {
      where: { installationId?: string; actionKey?: string; idempotencyKey?: string }
    }) => {
      const hit = state.toolRuns.find(
        (r) =>
          (!where.installationId || r.installationId === where.installationId) &&
          (!where.actionKey || r.actionKey === where.actionKey) &&
          (!where.idempotencyKey || r.idempotencyKey === where.idempotencyKey)
      )
      if (!hit) return null
      return { ...hit, payload: { output: hit.output } }
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const payloadCreate = (data.payload as { create?: { input?: unknown; output?: unknown } } | undefined)?.create
      const row: ToolRunRecord = {
        id: String(data.id),
        workspaceId: String(data.workspaceId),
        installationId: String(data.installationId),
        toolReleaseId: String(data.toolReleaseId),
        actorId: (data.actorId as string | null) ?? null,
        actionKey: String(data.actionKey),
        handlerVersion: String(data.handlerVersion),
        invocationSource: String(data.invocationSource),
        idempotencyKey: String(data.idempotencyKey),
        inputHash: String(data.inputHash),
        manifestHash: String(data.manifestHash),
        status: data.status as ToolRunStatus,
        errorCode: null,
        errorMessage: null,
        startedAt: (data.startedAt as Date) ?? new Date(),
        completedAt: (data.completedAt as Date | null) ?? null,
        input: payloadCreate?.input ?? null,
        output: payloadCreate?.output ?? null,
      }
      state.toolRuns.push(row)
      return row
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string }
      data: {
        status?: ToolRunStatus
        completedAt?: Date
        payload?: { update?: { output?: unknown } }
      }
    }) => {
      const row = state.toolRuns.find((r) => r.id === where.id)
      if (row) {
        if (data.status) row.status = data.status
        if (data.completedAt) row.completedAt = data.completedAt
        if (data.payload?.update?.output !== undefined) {
          row.output = data.payload.update.output
        }
      }
      return row ?? { id: where.id }
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: { id: string; status?: ToolRunStatus }
      data: { status?: ToolRunStatus; errorMessage?: string }
    }) => {
      const row = state.toolRuns.find(
        (r) => r.id === where.id && (!where.status || r.status === where.status)
      )
      if (!row) return { count: 0 }
      if (data.status) row.status = data.status
      if (data.errorMessage !== undefined) row.errorMessage = data.errorMessage
      return { count: 1 }
    },
  },
  toolRunPayload: {
    update: async ({
      where,
      data,
    }: {
      where: { toolRunId: string }
      data: { output?: unknown }
    }) => {
      const row = state.toolRuns.find((r) => r.id === where.toolRunId)
      if (row && data.output !== undefined) row.output = data.output
      return row ?? {}
    },
    deleteMany: async () => ({ count: 0 }),
  },
  blockType: {
    findFirstOrThrow: async ({ where }: { where: { key: string } }) => ({
      id: `bt-${where.key}`,
      key: where.key,
    }),
  },
  blockRelationType: {
    findUnique: async ({ where }: { where: { key: string } }) => {
      const id = REL_TYPE_IDS[where.key]
      return id ? { id } : null
    },
  },
  blockRelation: {
    findFirst: async ({
      where,
    }: {
      where: {
        workspaceId?: string
        fromBlockId?: string
        toBlockId?: string
        relationType?: { key: string }
      }
    }) => {
      const match = state.relations.find(
        (r) =>
          (!where.workspaceId || r.workspaceId === where.workspaceId) &&
          (!where.fromBlockId || r.fromBlockId === where.fromBlockId) &&
          (!where.toBlockId || r.toBlockId === where.toBlockId) &&
          (!where.relationType?.key || r.relationTypeKey === where.relationType.key)
      )
      return match ?? null
    },
    findMany: async ({ where }: { where: Record<string, unknown> }) => {
      return state.relations
        .filter((r) => {
          if (where.workspaceId && r.workspaceId !== where.workspaceId) return false
          if (where.fromBlockId) {
            if (typeof where.fromBlockId === "string" && r.fromBlockId !== where.fromBlockId) {
              return false
            }
            if (
              typeof where.fromBlockId === "object" &&
              Array.isArray((where.fromBlockId as { in?: string[] }).in) &&
              !(where.fromBlockId as { in: string[] }).in.includes(r.fromBlockId)
            ) {
              return false
            }
          }
          if (
            typeof where.relationTypeId === "string" &&
            REL_TYPE_IDS[r.relationTypeKey] !== where.relationTypeId
          ) {
            return false
          }
          return true
        })
        .map((r) => {
          const cfg = state.examSubjectConfigs.find((c) => c.relationId === r.id)
          return {
            ...r,
            examSubject: cfg
              ? { weightage: cfg.weightage, isRequired: cfg.isRequired }
              : null,
          }
        })
    },
  },
  block: {
    count: async ({ where }: { where: Record<string, unknown> }) =>
      [...state.blocks.values()].filter((b) => matchBlockWhere(b, where)).length,
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      for (const b of state.blocks.values()) {
        if (matchBlockWhere(b, where)) return hydrateBlock(b)
      }
      return null
    },
    findMany: async ({ where }: { where: Record<string, unknown> }) =>
      [...state.blocks.values()]
        .filter((b) => matchBlockWhere(b, where))
        .map((b) => hydrateBlock(b)),
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const id = String(data.id ?? randomUUID())
      const record: BlockRecord = {
        id,
        workspaceId: String(data.workspaceId),
        originToolInstallationId: String(data.originToolInstallationId),
        originToolRunId: (data.originToolRunId as string | null) ?? null,
        createdById: (data.createdById as string | null) ?? null,
        blockTypeKey: "mock-tests.assessment",
        status: (data.status as BlockStatus) ?? BlockStatus.ACTIVE,
        visibility: (data.visibility as BlockVisibility) ?? BlockVisibility.PRIVATE,
        allowAgentAccess: Boolean(data.allowAgentAccess ?? true),
        archivedAt: null,
        title: String(data.title),
        slug: String(data.slug ?? id),
        summary: (data.summary as string | null) ?? null,
        properties: (data.properties as Record<string, unknown>) ?? {},
        revision: BigInt(1),
        isImportant: false,
      }
      state.blocks.set(id, record)
      return hydrateBlock(record)
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: { id: string; revision?: bigint }
      data: { revision?: { increment?: number } }
    }) => {
      const row = state.blocks.get(where.id)
      if (!row || (where.revision !== undefined && row.revision !== where.revision)) {
        return { count: 0 }
      }
      row.revision += BigInt(data.revision?.increment ?? 1)
      return { count: 1 }
    },
  },
  assessment: {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      for (const a of state.assessments.values()) {
        if (typeof where.blockId === "string" && a.blockId !== where.blockId) continue
        if (typeof where.workspaceId === "string" && a.workspaceId !== where.workspaceId) {
          continue
        }
        const block = state.blocks.get(a.blockId)
        if (
          where.block &&
          (!block || !matchBlockWhere(block, where.block as Record<string, unknown>))
        ) {
          continue
        }
        return hydrateAssessment(a)
      }
      return null
    },
    findFirstOrThrow: async (args: { where: Record<string, unknown> }) => {
      const row = await txMock.assessment.findFirst(args)
      if (!row) throw new Error("Assessment not found")
      return row
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const record: AssessmentRecord = {
        blockId: String(data.blockId),
        workspaceId: String(data.workspaceId),
        status: "DRAFT",
        durationMinutes: (data.durationMinutes as number | null) ?? null,
        totalMarks:
          typeof data.totalMarks === "number" ? decimalValue(data.totalMarks) : null,
        instructions: (data.instructions as string | null) ?? null,
        examBlockId: (data.examBlockId as string | null) ?? null,
        blueprint: (data.blueprint as Record<string, unknown>) ?? { visibility: "private" },
        publishedAt: null,
      }
      state.assessments.set(record.blockId, record)
      return record
    },
    update: async ({
      where,
      data,
    }: {
      where: { blockId: string }
      data: Partial<AssessmentRecord>
    }) => {
      const row = state.assessments.get(where.blockId)!
      Object.assign(row, data)
      return row
    },
  },
  assessmentVersion: {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const record: AssessmentVersionRecord = {
        id: randomUUID(),
        assessmentId: String(data.assessmentId),
        revision: data.revision as bigint,
        resultReleaseAt: (data.resultReleaseAt as Date | null) ?? null,
        revealSolutions: Boolean(data.revealSolutions ?? true),
        title: String(data.title),
        durationMinutes: (data.durationMinutes as number | null) ?? null,
        instructions: (data.instructions as string | null) ?? null,
        blueprint: (data.blueprint as Record<string, unknown>) ?? {},
        benchmarks: (data.benchmarks as Record<string, unknown>) ?? {},
        gradingRules: (data.gradingRules as Record<string, unknown>) ?? {},
        createdAt: new Date(),
      }
      state.assessmentVersions.push(record)
      return { id: record.id }
    },
  },
  assessmentVersionQuestion: {
    createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
      state.assessmentVersionQuestions.push(...data)
      return { count: data.length }
    },
  },
  question: {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const q: QuestionRecord = {
        id: String(data.id),
        workspaceId: String(data.workspaceId),
        kind: data.kind as QuestionRecord["kind"],
        stem: String(data.stem),
        difficulty: (data.difficulty as number | null) ?? null,
        status: (data.status as QuestionRecord["status"]) ?? "ACTIVE",
      }
      state.questions.set(q.id, q)
      return q
    },
    findMany: async ({
      where,
    }: {
      where: { id: { in: string[] }; workspaceId: string }
    }) =>
      [...state.questions.values()].filter(
        (q) => where.id.in.includes(q.id) && q.workspaceId === where.workspaceId
      ),
  },
  questionOption: {
    findMany: async ({
      where,
    }: {
      where: { questionId: string }
    }) =>
      state.questionOptions
        .filter((o) => o.questionId === where.questionId)
        .map((o) => ({ ...o, _count: { selectedResponses: 0 } })),
    update: async ({
      where,
      data,
    }: {
      where: { id: string }
      data: { content?: string; position?: number }
    }) => {
      const opt = state.questionOptions.find((o) => o.id === where.id)!
      if (data.content !== undefined) opt.content = data.content
      if (data.position !== undefined) opt.position = data.position
      return opt
    },
    deleteMany: async ({
      where,
    }: {
      where: { questionId: string; id?: { in: string[] } }
    }) => {
      const ids = where.id?.in
      const before = state.questionOptions.length
      for (let i = state.questionOptions.length - 1; i >= 0; i--) {
        const opt = state.questionOptions[i]!
        if (
          opt.questionId === where.questionId &&
          (!ids || ids.includes(opt.id))
        ) {
          state.questionOptions.splice(i, 1)
        }
      }
      return { count: before - state.questionOptions.length }
    },
    createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
      for (const item of data) {
        state.questionOptions.push({
          id: String(item.id),
          questionId: String(item.questionId),
          key: String(item.key),
          content: String(item.content),
          position: Number(item.position),
        })
      }
      return { count: data.length }
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const opt: QuestionOptionRecord = {
        id: String(data.id ?? randomUUID()),
        questionId: String(data.questionId),
        key: String(data.key),
        content: String(data.content),
        position: Number(data.position),
      }
      state.questionOptions.push(opt)
      return opt
    },
  },
  questionSolution: {
    deleteMany: async ({ where }: { where: { questionId: string } }) => {
      const existed = state.questionSolutions.delete(where.questionId)
      return { count: existed ? 1 : 0 }
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const correctCreate = (data.correctOptions as { create?: Array<{ questionOptionId: string }> } | undefined)?.create
      const sol: QuestionSolutionRecord = {
        questionId: String(data.questionId),
        numericAnswer:
          typeof data.numericAnswer === "number" ? decimalValue(data.numericAnswer) : null,
        textAnswer: (data.textAnswer as string | null) ?? null,
        explanation: (data.explanation as string | null) ?? null,
        gradingConfig: (data.gradingConfig as Record<string, unknown>) ?? {},
        correctOptions: correctCreate ?? [],
      }
      state.questionSolutions.set(sol.questionId, sol)
      return sol
    },
  },
  questionSolutionOption: {
    deleteMany: async ({ where }: { where: { questionId: string } }) => {
      const sol = state.questionSolutions.get(where.questionId)
      if (!sol) return { count: 0 }
      const count = sol.correctOptions.length
      sol.correctOptions = []
      return { count }
    },
    create: async ({
      data,
    }: {
      data: { questionId: string; questionOptionId: string }
    }) => {
      const sol = state.questionSolutions.get(data.questionId)
      if (sol) {
        sol.correctOptions.push({ questionOptionId: data.questionOptionId })
      }
      return data
    },
    createMany: async ({
      data,
    }: {
      data: Array<{ questionId?: string; questionSolutionId?: string; questionOptionId: string }>
    }) => ({ count: data.length }),
  },
  questionTarget: {
    deleteMany: async ({ where }: { where: { questionId: string } }) => {
      const before = state.questionTargets.length
      for (let i = state.questionTargets.length - 1; i >= 0; i--) {
        if (state.questionTargets[i]!.questionId === where.questionId) {
          state.questionTargets.splice(i, 1)
        }
      }
      return { count: before - state.questionTargets.length }
    },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const row = {
        workspaceId: String(data.workspaceId),
        questionId: String(data.questionId),
        blockId: String(data.blockId),
        weight: decimalValue(Number(data.weight ?? 1)),
      }
      state.questionTargets.push(row)
      return row
    },
    createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
      for (const t of data) {
        state.questionTargets.push({
          workspaceId: String(t.workspaceId),
          questionId: String(t.questionId),
          blockId: String(t.blockId),
          weight: decimalValue(Number(t.weight ?? 1)),
        })
      }
      return { count: data.length }
    },
  },
  assessmentQuestion: {
    count: async ({
      where,
    }: {
      where: { assessmentId: string; workspaceId: string }
    }) =>
      state.assessmentQuestions.filter(
        (aq) =>
          aq.assessmentId === where.assessmentId &&
          aq.workspaceId === where.workspaceId
      ).length,
    findMany: async ({
      where,
    }: {
      where: { assessmentId: string; workspaceId: string; section?: { not: null } }
    }) =>
      state.assessmentQuestions
        .filter(
          (aq) =>
            aq.assessmentId === where.assessmentId &&
            aq.workspaceId === where.workspaceId &&
            (!where.section || aq.section !== null)
        )
        .sort((a, b) => a.position - b.position)
        .map((aq) => {
          const q = state.questions.get(aq.questionId)!
          return {
            ...aq,
            question: {
              ...q,
              options: state.questionOptions
                .filter((o) => o.questionId === q.id)
                .sort((a, b) => a.position - b.position),
              solution: state.questionSolutions.get(q.id) ?? null,
              targets: state.questionTargets.filter(
                (t) => t.questionId === q.id && t.workspaceId === aq.workspaceId
              ),
            },
          }
        }),
    createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
      for (const row of data) {
        state.assessmentQuestions.push({
          id: String(row.id ?? randomUUID()),
          workspaceId: String(row.workspaceId),
          assessmentId: String(row.assessmentId),
          questionId: String(row.questionId),
          section: (row.section as string | null) ?? null,
          position: Number(row.position),
          marks: decimalValue(Number(row.marks)),
          negativeMarks: decimalValue(Number(row.negativeMarks ?? 0)),
          isRequired: Boolean(row.isRequired ?? true),
        })
      }
      return { count: data.length }
    },
    deleteMany: async ({
      where,
    }: {
      where: { assessmentId: string; workspaceId: string }
    }) => {
      const before = state.assessmentQuestions.length
      for (let i = state.assessmentQuestions.length - 1; i >= 0; i--) {
        const item = state.assessmentQuestions[i]!
        if (
          item.assessmentId === where.assessmentId &&
          item.workspaceId === where.workspaceId
        ) {
          state.assessmentQuestions.splice(i, 1)
        }
      }
      return { count: before - state.assessmentQuestions.length }
    },
  },
  attempt: {
    findFirst: async ({ where }: { where: Record<string, unknown> }) =>
      state.attempts.find(
        (a) =>
          (!where.id || a.id === where.id) &&
          (!where.workspaceId || a.workspaceId === where.workspaceId) &&
          (!where.userId || a.userId === where.userId) &&
          (!where.assessmentId || a.assessmentId === where.assessmentId)
      ) ?? null,
  },
  scheduledTest: {
    findFirst: async () => null,
    findMany: async () => [],
  },
  testRecord: {
    count: async ({ where }: { where: Record<string, unknown> }) =>
      [...state.testRecords.values()].filter((r) => matchTestRecordWhere(r, where)).length,
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      for (const r of state.testRecords.values()) {
        if (matchTestRecordWhere(r, where)) return r
      }
      return null
    },
    findMany: async ({ where }: { where: Record<string, unknown> }) =>
      [...state.testRecords.values()].filter((r) => matchTestRecordWhere(r, where)),
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const id = randomUUID()
      const now = new Date()
      const targetCreate = (
        data.targetChapters as
          | { create?: { chapterId: string; position: number } }
          | undefined
      )?.create
      const row: TestRecordRow = {
        id,
        workspaceId: String(data.workspaceId),
        userId: String(data.userId),
        examId: String(data.examId),
        subjectId: (data.subjectId as string | null) ?? null,
        chapterId: (data.chapterId as string | null) ?? null,
        scheduledTestId: null,
        scope: data.scope as ScheduledTestScope,
        attemptedAt: (data.attemptedAt as Date) ?? now,
        title: String(data.title),
        marksObtained: decimalValue(Number(data.marksObtained)),
        totalMarks: decimalValue(Number(data.totalMarks)),
        summary: (data.summary as string | null) ?? null,
        createdAt: now,
        updatedAt: now,
        targetChapters: targetCreate
          ? [{ chapterId: targetCreate.chapterId, position: targetCreate.position }]
          : [],
      }
      state.testRecords.set(id, row)
      return row
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string }
      data: {
        title?: string
        marksObtained?: number
        totalMarks?: number
        summary?: string | null
      }
    }) => {
      const row = state.testRecords.get(where.id)!
      if (data.title !== undefined) row.title = data.title
      if (data.marksObtained !== undefined) {
        row.marksObtained = decimalValue(Number(data.marksObtained))
      }
      if (data.totalMarks !== undefined) {
        row.totalMarks = decimalValue(Number(data.totalMarks))
      }
      if (data.summary !== undefined) row.summary = data.summary
      row.updatedAt = new Date()
      return row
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

const { executeToolActionForPrincipal, hasTrustedToolActionHandler } = await import(
  "@/lib/tools/execute-tool-action"
)
const {
  canChangeInstalledRelease,
  getFirstPartyToolManifest,
  getTrustedToolRelease,
} = await import("@/lib/tools/registry")
const {
  listDeveloperKeyCapabilities,
  listOAuthConsentCapabilities,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  getLegacyDeveloperKeyGrants,
  parseCapabilityGrants,
} = await import("@/lib/tools/capability-catalog")
const { evaluateToolAccess, resolveInstalledRelease } = await import(
  "@/lib/tools/effective-access"
)
const { validateToolActionInput } = await import("@/lib/tools/action-contract")
const { mockTestsCompleteLoopManifest } = await import(
  "@/lib/tools/definitions/mock-tests/manifest"
)
const { examPrepCompleteLoopManifest } = await import(
  "@/lib/tools/definitions/exam-prep/authoring-manifest"
)
const { examPrepManifest } = await import(
  "@/lib/tools/definitions/exam-prep/manifest"
)

const ORIGINAL_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL

function seedWorkspace(opts?: {
  workspaceId?: string
  kind?: "PERSONAL" | "SHARED"
  slug?: string
  role?: "OWNER" | "EDITOR" | "VIEWER"
  mockVersion?: "1.4.0" | "1.5.0" | "1.6.0"
  examVersion?: "1.12.0" | "1.13.0" | "1.14.0"
}) {
  const workspaceId = opts?.workspaceId ?? randomUUID()
  const userId = randomUUID()
  const mockInstId = randomUUID()
  const examInstId = randomUUID()
  const oauthConnId = randomUUID()
  const mockRelease = getTrustedToolRelease(
    "core.mock-tests",
    opts?.mockVersion ?? "1.6.0"
  )!
  const examRelease = getTrustedToolRelease(
    "core.exam-prep",
    opts?.examVersion ?? "1.14.0"
  )!

  state.workspaces.set(workspaceId, {
    id: workspaceId,
    kind: opts?.kind ?? "PERSONAL",
    slug: opts?.slug ?? "alex-ws",
    archivedAt: null,
  })
  state.memberships.set(`${workspaceId}:${userId}`, {
    workspaceId,
    userId,
    role: opts?.role ?? "OWNER",
  })
  state.installations.set(mockInstId, {
    id: mockInstId,
    workspaceId,
    toolDefinitionId: "def-mock-tests",
    toolKey: "core.mock-tests",
    toolReleaseId: `rel-mock-${mockRelease.manifest.release.version}`,
    version: mockRelease.manifest.release.version,
    manifest: mockRelease.manifest,
    status: "ACTIVE",
    definitionEnabled: true,
    releaseStatus: "PUBLISHED",
    grants: mockRelease.manifest.defaultGrants.map((g) => ({
      permissionKey: g.permissionKey,
      effect: g.effect === "deny" ? "DENY" : "ALLOW",
      constraints: g.constraints,
    })),
  })
  state.installations.set(examInstId, {
    id: examInstId,
    workspaceId,
    toolDefinitionId: "def-exam-prep",
    toolKey: "core.exam-prep",
    toolReleaseId: `rel-exam-${examRelease.manifest.release.version}`,
    version: examRelease.manifest.release.version,
    manifest: examRelease.manifest,
    status: "ACTIVE",
    definitionEnabled: true,
    releaseStatus: "PUBLISHED",
    grants: examRelease.manifest.defaultGrants.map((g) => ({
      permissionKey: g.permissionKey,
      effect: g.effect === "deny" ? "DENY" : "ALLOW",
      constraints: g.constraints,
    })),
  })

  return { workspaceId, userId, mockInstId, examInstId, oauthConnId }
}

function registerOAuthConnection(params: {
  id: string
  workspaceId: string
  userId: string
  grantModel: "LEGACY_COMPAT" | "CAPABILITY_GRANTS"
  canWrite?: boolean
  grants?: Array<{ id: string; major: number }>
}): ToolExecutionPrincipal {
  state.oauthConnections.set(params.id, {
    id: params.id,
    workspaceId: params.workspaceId,
    userId: params.userId,
    grantVersion: "gv-1",
    canWrite: params.canWrite ?? true,
    approvedAt: new Date(),
    revokedAt: null,
    providerRevokedAt: null,
    grantModel: params.grantModel,
    capabilityGrants: params.grants ?? [],
    minRuntimeFloor: 2,
    expiresAt: null,
  })
  return {
    actorId: params.userId,
    workspaceId: params.workspaceId,
    invocationSource: "mcp",
    credential: { id: params.id, source: "oauth" },
    oauthGrantVersion: "gv-1",
  }
}

function seedStudyHierarchy(params: {
  workspaceId: string
  examInstId: string
  allowAgentAccess?: boolean
  archived?: boolean
}) {
  const examId = randomUUID()
  const subjectId = randomUUID()
  const chapterId = randomUUID()
  const topicId = randomUUID()
  const allow = params.allowAgentAccess ?? true
  const archivedAt = params.archived ? new Date() : null

  const makeBlock = (id: string, typeKey: string, title: string): BlockRecord => ({
    id,
    workspaceId: params.workspaceId,
    originToolInstallationId: params.examInstId,
    blockTypeKey: typeKey,
    status: BlockStatus.ACTIVE,
    visibility: BlockVisibility.PRIVATE,
    allowAgentAccess: allow,
    archivedAt,
    title,
    slug: id,
    summary: null,
    properties: {
      learningStatus: true,
      revisionCount: 1,
      practiceCount: 0,
      testCount: 0,
      revisionTarget: 3,
      practiceTarget: 2,
    },
    revision: BigInt(1),
    isImportant: false,
  })

  state.blocks.set(examId, makeBlock(examId, "exam-prep.exam", "GATE CS 2027"))
  state.blocks.set(subjectId, makeBlock(subjectId, "exam-prep.subject", "Operating Systems"))
  state.blocks.set(chapterId, makeBlock(chapterId, "exam-prep.chapter", "Processes & Threads"))
  state.blocks.set(topicId, makeBlock(topicId, "exam-prep.topic", "CPU Scheduling"))

  const rel1 = randomUUID()
  state.relations.push(
    {
      id: rel1,
      workspaceId: params.workspaceId,
      fromBlockId: examId,
      toBlockId: subjectId,
      relationTypeKey: "exam-prep.exam-has-subject",
      position: 0,
    },
    {
      id: randomUUID(),
      workspaceId: params.workspaceId,
      fromBlockId: subjectId,
      toBlockId: chapterId,
      relationTypeKey: "exam-prep.subject-has-chapter",
      position: 0,
    },
    {
      id: randomUUID(),
      workspaceId: params.workspaceId,
      fromBlockId: chapterId,
      toBlockId: topicId,
      relationTypeKey: "exam-prep.chapter-has-topic",
      position: 0,
    }
  )
  state.examSubjectConfigs.push({
    relationId: rel1,
    workspaceId: params.workspaceId,
    weightage: 10,
    isRequired: true,
  })

  return { examId, subjectId, chapterId, topicId }
}

describe("Milestone 3 Phase 3 MCP Complete Loop", () => {
  beforeEach(() => {
    resetState()
    process.env.NEXT_PUBLIC_SITE_URL = "https://app.characterarc.test/"
  })

  afterEach(() => {
    if (ORIGINAL_SITE_URL === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = ORIGINAL_SITE_URL
    }
  })

  test("cuts over new-workspace defaults to 1.13.0 & 1.17.0 while preserving immutable priors and reviewed switcher transitions", () => {
    expect(getFirstPartyToolManifest("core.mock-tests")?.release.version).toBe("1.13.0")
    expect(getFirstPartyToolManifest("core.exam-prep")?.release.version).toBe("1.17.0")

    expect(mockTestsCompleteLoopManifest.release.version).toBe("1.6.0")
    expect(mockTestsCompleteLoopManifest.actions).toHaveLength(31)
    for (const action of mockTestsCompleteLoopManifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.6.0")
      ).toBe(true)
    }

    expect(examPrepCompleteLoopManifest.release.version).toBe("1.14.0")
    expect(examPrepCompleteLoopManifest.actions).toHaveLength(41)
    for (const action of examPrepCompleteLoopManifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.exam-prep", action.key, "1.14.0")
      ).toBe(true)
    }

    const exam115 = getTrustedToolRelease("core.exam-prep", "1.15.0")!
    const exam116 = getTrustedToolRelease("core.exam-prep", "1.16.0")!
    const exam117 = getTrustedToolRelease("core.exam-prep", "1.17.0")!
    const mock170 = getTrustedToolRelease("core.mock-tests", "1.7.0")!
    const mock180 = getTrustedToolRelease("core.mock-tests", "1.8.0")!
    const mock190 = getTrustedToolRelease("core.mock-tests", "1.9.0")!
    const mock1100 = getTrustedToolRelease("core.mock-tests", "1.10.0")!
    const mock1110 = getTrustedToolRelease("core.mock-tests", "1.11.0")!
    const mock1120 = getTrustedToolRelease("core.mock-tests", "1.12.0")!
    const mock1130 = getTrustedToolRelease("core.mock-tests", "1.13.0")!
    expect(exam115.manifest.actions).toHaveLength(47)
    expect(exam116.manifest.actions).toHaveLength(49)
    expect(exam117.manifest.actions).toHaveLength(49)
    expect(mock170.manifest.actions).toHaveLength(36)
    expect(mock180.manifest.actions).toHaveLength(36)
    expect(mock190.manifest.actions).toHaveLength(37)
    expect(mock1100.manifest.actions).toHaveLength(37)
    expect(mock1110.manifest.actions).toHaveLength(39)
    expect(mock1120.manifest.actions).toHaveLength(39)
    expect(mock1130.manifest.actions).toHaveLength(39)
    for (const action of exam115.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.exam-prep", action.key, "1.15.0")
      ).toBe(true)
    }
    for (const action of exam116.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.exam-prep", action.key, "1.16.0")
      ).toBe(true)
    }
    for (const action of exam117.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.exam-prep", action.key, "1.17.0")
      ).toBe(true)
    }
    for (const action of mock170.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.7.0")
      ).toBe(true)
    }
    for (const action of mock180.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.8.0")
      ).toBe(true)
    }
    for (const action of mock190.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.9.0")
      ).toBe(true)
    }
    for (const action of mock1100.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.10.0")
      ).toBe(true)
    }
    for (const action of mock1110.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.11.0")
      ).toBe(true)
    }
    for (const action of mock1120.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.12.0")
      ).toBe(true)
    }
    for (const action of mock1130.manifest.actions) {
      expect(
        hasTrustedToolActionHandler("core.mock-tests", action.key, "1.13.0")
      ).toBe(true)
    }

    const rec112 = examPrepManifest.actions.find(
      (a) => a.key === "exam.get-subject-recommendations"
    )!
    const rec114 = examPrepCompleteLoopManifest.actions.find(
      (a) => a.key === "exam.get-subject-recommendations"
    )!
    expect(rec112.readOnly).toBeUndefined()
    expect(rec112.output.writesBlockTypeKeys).toEqual(["exam-prep.exam"])
    expect(rec114.readOnly).toBe(true)
    expect(rec114.output.writesBlockTypeKeys).toEqual([])

    for (const [toolKey, a, b, expected] of [
      ["core.mock-tests", "1.4.0", "1.4.1", true],
      ["core.mock-tests", "1.4.0", "1.6.0", true],
      ["core.mock-tests", "1.4.1", "1.6.0", true],
      ["core.mock-tests", "1.5.0", "1.6.0", true],
      ["core.mock-tests", "1.6.0", "1.4.0", true],
      ["core.mock-tests", "1.4.0", "1.7.0", true],
      ["core.mock-tests", "1.4.1", "1.7.0", true],
      ["core.mock-tests", "1.5.0", "1.7.0", true],
      ["core.mock-tests", "1.6.0", "1.7.0", true],
      ["core.mock-tests", "1.7.0", "1.6.0", true],
      ["core.mock-tests", "1.4.0", "1.8.0", true],
      ["core.mock-tests", "1.4.1", "1.8.0", true],
      ["core.mock-tests", "1.5.0", "1.8.0", true],
      ["core.mock-tests", "1.6.0", "1.8.0", true],
      ["core.mock-tests", "1.7.0", "1.8.0", true],
      ["core.mock-tests", "1.8.0", "1.7.0", true],
      ["core.mock-tests", "1.4.0", "1.9.0", true],
      ["core.mock-tests", "1.4.1", "1.9.0", true],
      ["core.mock-tests", "1.5.0", "1.9.0", true],
      ["core.mock-tests", "1.6.0", "1.9.0", true],
      ["core.mock-tests", "1.7.0", "1.9.0", true],
      ["core.mock-tests", "1.8.0", "1.9.0", true],
      ["core.mock-tests", "1.9.0", "1.8.0", true],
      ["core.mock-tests", "1.4.0", "1.10.0", true],
      ["core.mock-tests", "1.4.1", "1.10.0", true],
      ["core.mock-tests", "1.5.0", "1.10.0", true],
      ["core.mock-tests", "1.6.0", "1.10.0", true],
      ["core.mock-tests", "1.7.0", "1.10.0", true],
      ["core.mock-tests", "1.8.0", "1.10.0", true],
      ["core.mock-tests", "1.9.0", "1.10.0", true],
      ["core.mock-tests", "1.10.0", "1.9.0", true],
      ["core.mock-tests", "1.4.0", "1.11.0", true],
      ["core.mock-tests", "1.4.1", "1.11.0", true],
      ["core.mock-tests", "1.5.0", "1.11.0", true],
      ["core.mock-tests", "1.6.0", "1.11.0", true],
      ["core.mock-tests", "1.7.0", "1.11.0", true],
      ["core.mock-tests", "1.8.0", "1.11.0", true],
      ["core.mock-tests", "1.9.0", "1.11.0", true],
      ["core.mock-tests", "1.10.0", "1.11.0", true],
      ["core.mock-tests", "1.11.0", "1.10.0", true],
      ["core.mock-tests", "1.4.0", "1.12.0", true],
      ["core.mock-tests", "1.4.1", "1.12.0", true],
      ["core.mock-tests", "1.5.0", "1.12.0", true],
      ["core.mock-tests", "1.6.0", "1.12.0", true],
      ["core.mock-tests", "1.7.0", "1.12.0", true],
      ["core.mock-tests", "1.8.0", "1.12.0", true],
      ["core.mock-tests", "1.9.0", "1.12.0", true],
      ["core.mock-tests", "1.10.0", "1.12.0", true],
      ["core.mock-tests", "1.11.0", "1.12.0", true],
      ["core.mock-tests", "1.12.0", "1.11.0", true],
      ["core.mock-tests", "1.4.0", "1.13.0", true],
      ["core.mock-tests", "1.4.1", "1.13.0", true],
      ["core.mock-tests", "1.5.0", "1.13.0", true],
      ["core.mock-tests", "1.6.0", "1.13.0", true],
      ["core.mock-tests", "1.7.0", "1.13.0", true],
      ["core.mock-tests", "1.8.0", "1.13.0", true],
      ["core.mock-tests", "1.9.0", "1.13.0", true],
      ["core.mock-tests", "1.10.0", "1.13.0", true],
      ["core.mock-tests", "1.11.0", "1.13.0", true],
      ["core.mock-tests", "1.12.0", "1.13.0", true],
      ["core.mock-tests", "1.13.0", "1.12.0", true],
      ["core.mock-tests", "1.4.0", "1.5.0", false],
      ["core.exam-prep", "1.12.0", "1.14.0", true],
      ["core.exam-prep", "1.14.0", "1.12.0", true],
      ["core.exam-prep", "1.13.0", "1.14.0", true],
      ["core.exam-prep", "1.14.0", "1.13.0", true],
      ["core.exam-prep", "1.12.0", "1.15.0", true],
      ["core.exam-prep", "1.13.0", "1.15.0", true],
      ["core.exam-prep", "1.14.0", "1.15.0", true],
      ["core.exam-prep", "1.15.0", "1.14.0", true],
      ["core.exam-prep", "1.12.0", "1.16.0", true],
      ["core.exam-prep", "1.13.0", "1.16.0", true],
      ["core.exam-prep", "1.14.0", "1.16.0", true],
      ["core.exam-prep", "1.15.0", "1.16.0", true],
      ["core.exam-prep", "1.16.0", "1.15.0", true],
      ["core.exam-prep", "1.12.0", "1.17.0", true],
      ["core.exam-prep", "1.13.0", "1.17.0", true],
      ["core.exam-prep", "1.14.0", "1.17.0", true],
      ["core.exam-prep", "1.15.0", "1.17.0", true],
      ["core.exam-prep", "1.16.0", "1.17.0", true],
      ["core.exam-prep", "1.17.0", "1.16.0", true],
      ["core.exam-prep", "1.12.0", "1.13.0", false],
    ] as const) {
      expect(canChangeInstalledRelease(toolKey, a, b)).toBe(expected)
    }

    const id = randomUUID()
    expect(
      validateToolActionInput(
        mockTestsCompleteLoopManifest,
        "assessment.publish-private",
        { assessmentId: id, expectedRevision: 0 }
      ).success
    ).toBe(true)
    expect(
      validateToolActionInput(
        mockTestsCompleteLoopManifest,
        "assessment.publish-workspace",
        { assessmentId: id, expectedRevision: -1 }
      ).success
    ).toBe(false)
    expect(
      validateToolActionInput(
        mockTestsCompleteLoopManifest,
        "assessment.publish-private",
        { assessmentId: id, expectedRevision: 1, visibility: "public" }
      ).success
    ).toBe(false)
    expect(
      validateToolActionInput(
        mockTestsCompleteLoopManifest,
        "assessment.get-launch-url",
        { assessmentId: id, extra: true }
      ).success
    ).toBe(false)

    // Consent UI & Developer Keys catalog check
    const oauthConsent = listOAuthConsentCapabilities()
    const pubPrivate = oauthConsent.find(
      (c) => c.id === "assessment.publish.private"
    )
    const pubWorkspace = oauthConsent.find(
      (c) => c.id === "assessment.publish.workspace"
    )
    expect(pubPrivate?.title).toBe("Publish private practice tests")
    expect(pubPrivate?.categoryLabel).toBe("Mock Tests")
    expect(pubPrivate?.minimumRole).toBe("writer")
    expect(pubPrivate?.defaultSelectedForRead).toBe(false)
    expect(pubPrivate?.defaultSelectedForWrite).toBe(true)

    expect(pubWorkspace?.title).toBe("Publish workspace mock tests")
    expect(pubWorkspace?.categoryLabel).toBe("Mock Tests")
    expect(pubWorkspace?.minimumRole).toBe("writer")
    expect(pubWorkspace?.defaultSelectedForRead).toBe(false)
    expect(pubWorkspace?.defaultSelectedForWrite).toBe(true)

    expect(
      oauthConsent.some((c) => c.id === "assessment.publish.legacy")
    ).toBe(false)
    expect(
      listDeveloperKeyCapabilities().some(
        (c) => c.id === "assessment.publish.private"
      )
    ).toBe(true)
    expect(
      parseCapabilityGrants([{ id: "assessment.publish.legacy", major: 1 }], {
        surface: "oauth",
        oauthMode: "write",
      }).valid
    ).toBe(false)
    expect(
      parseCapabilityGrants(
        [{ id: "assessment.publish.private", major: 1 }],
        { surface: "oauth", oauthMode: "write" }
      ).valid
    ).toBe(true)
  })

  test("preserves zero silent capability inheritance for LEGACY_COMPAT on 1.6.0 & 1.14.0", () => {
    const legacyRead = getLegacyOAuthReadGrants().map(({ id, major }) => ({
      id,
      major,
    }))
    const legacyWrite = getLegacyOAuthWriteGrants().map(({ id, major }) => ({
      id,
      major,
    }))
    const legacyDev = getLegacyDeveloperKeyGrants().map(({ id, major }) => ({
      id,
      major,
    }))

    for (const grantList of [legacyRead, legacyWrite]) {
      expect(
        grantList.some((g) =>
          [
            "assessment.publish.private",
            "assessment.publish.workspace",
            "study.recommendations.read",
            "study.records.edit",
          ].includes(g.id)
        )
      ).toBe(false)
    }
    expect(
      legacyDev.some((g) =>
        [
          "assessment.publish.private",
          "assessment.publish.workspace",
        ].includes(g.id)
      )
    ).toBe(false)

    const mockRel160 = getTrustedToolRelease("core.mock-tests", "1.6.0")!
    const examRel114 = getTrustedToolRelease("core.exam-prep", "1.14.0")!

    const resolvedMock = resolveInstalledRelease("core.mock-tests", {
      id: "i1",
      toolKey: "core.mock-tests",
      definitionEnabled: true,
      status: "ACTIVE",
      releaseStatus: "PUBLISHED",
      version: "1.6.0",
      manifest: mockRel160.manifest,
      grants: mockRel160.manifest.defaultGrants,
    })
    const resolvedExam = resolveInstalledRelease("core.exam-prep", {
      id: "i2",
      toolKey: "core.exam-prep",
      definitionEnabled: true,
      status: "ACTIVE",
      releaseStatus: "PUBLISHED",
      version: "1.14.0",
      manifest: examRel114.manifest,
      grants: examRel114.manifest.defaultGrants,
    })

    for (const [resolved, actionKey] of [
      [resolvedMock, "assessment.publish-private"],
      [resolvedMock, "assessment.publish-workspace"],
      [resolvedExam, "exam.get-subject-recommendations"],
      [resolvedExam, "test-record.create"],
      [resolvedExam, "test-record.update"],
    ] as const) {
      expect(
        evaluateToolAccess(
          resolved,
          actionKey,
          {
            role: "OWNER",
            surface: "mcp",
            credential: "oauth-write",
            credentialGrantModel: "LEGACY_COMPAT",
            capabilityGrants: legacyWrite,
          },
          hasTrustedToolActionHandler
        ).reason
      ).toBe("capability_not_granted")

      expect(
        evaluateToolAccess(
          resolved,
          actionKey,
          {
            role: "OWNER",
            surface: "mcp",
            credential: "developer-key",
            credentialGrantModel: "LEGACY_COMPAT",
            capabilityGrants: legacyDev,
          },
          hasTrustedToolActionHandler
        ).reason
      ).toBe(
        actionKey.startsWith("exam.") || actionKey.startsWith("test-record.")
          ? null
          : "capability_not_granted"
      )
    }

    // Legacy OAuth read connections cannot execute assessment.publish.private/workspace
    expect(
      evaluateToolAccess(
        resolvedMock,
        "assessment.get-launch-url",
        {
          role: "OWNER",
          surface: "mcp",
          credential: "oauth-read",
          credentialGrantModel: "LEGACY_COMPAT",
          capabilityGrants: legacyRead,
        },
        hasTrustedToolActionHandler
      ).reason
    ).toBeNull()
  })

  test("executes full E2E OAuth loop: compose paper -> validate -> publish-private -> canonical startUrl + get-launch-url", async () => {
    const env = seedWorkspace({
      kind: "PERSONAL",
      slug: "personal-loop",
      role: "OWNER",
    })
    const principal = registerOAuthConnection({
      id: env.oauthConnId,
      workspaceId: env.workspaceId,
      userId: env.userId,
      grantModel: "CAPABILITY_GRANTS",
      grants: [
        { id: "assessment.draft.compose", major: 1 },
        { id: "assessment.readiness.read", major: 1 },
        { id: "assessment.publish.private", major: 1 },
        { id: "assessment.inventory.read", major: 1 },
      ],
    })

    // 1. Compose paper with inline question
    const composed = await executeToolActionForPrincipal(
      {
        workspaceId: env.workspaceId,
        installationId: env.mockInstId,
        toolKey: "core.mock-tests",
        actionKey: "assessment.create-with-questions",
        idempotencyKey: `compose-${randomUUID()}`,
        input: {
          title: "Agent Composed Quiz",
          durationMinutes: 30,
          totalMarks: 4,
          items: [
            {
              marks: 4,
              negativeMarks: -1,
              newQuestion: {
                stem: "Which data structure backs BFS?",
                kind: "SINGLE_CHOICE",
                options: [
                  { key: "A", content: "Queue", position: 0 },
                  { key: "B", content: "Stack", position: 1 },
                ],
                answerKeys: ["A"],
              },
            },
          ],
        },
      },
      principal
    )
    const assessmentId = String((composed.data as { assessment: { id: string } }).assessment.id)
    expect((composed.data as { assessment: { revision: number } }).assessment.revision).toBe(1)

    // 2. Check draft launch url before publishing (0 ToolRuns created by pure read)
    const toolRunsBeforeGetUrl = state.toolRuns.length
    const draftLaunch = await executeToolActionForPrincipal(
      {
        workspaceId: env.workspaceId,
        installationId: env.mockInstId,
        toolKey: "core.mock-tests",
        actionKey: "assessment.get-launch-url",
        idempotencyKey: `get-draft-${randomUUID()}`,
        input: { assessmentId },
      },
      principal
    )
    expect(state.toolRuns.length).toBe(toolRunsBeforeGetUrl)
    expect(draftLaunch.data).toEqual({
      assessmentId,
      status: "draft",
      playable: false,
      startUrl: null,
      detailUrl: `https://app.characterarc.test/workspace/personal-loop/assessments/${assessmentId}`,
      editUrl: `https://app.characterarc.test/workspace/personal-loop/assessments/${assessmentId}/edit`,
    })

    // 3. Validate readiness
    const readiness = await executeToolActionForPrincipal(
      {
        workspaceId: env.workspaceId,
        installationId: env.mockInstId,
        toolKey: "core.mock-tests",
        actionKey: "assessment.validate",
        idempotencyKey: `validate-${randomUUID()}`,
        input: { assessmentId, expectedRevision: 1 },
      },
      principal
    )
    expect((readiness.data as { assessment: { valid: boolean } }).assessment.valid).toBe(
      true
    )

    // 4. Publish private without an extra confirmation step -> direct CBT launchUrl
    const published = await executeToolActionForPrincipal(
      {
        workspaceId: env.workspaceId,
        installationId: env.mockInstId,
        toolKey: "core.mock-tests",
        actionKey: "assessment.publish-private",
        idempotencyKey: `pub-priv-${randomUUID()}`,
        input: { assessmentId, expectedRevision: 1 },
      },
      principal
    )
    const pubData = published.data as {
      assessment: {
        id: string
        status: string
        questionCount: number
        versionId: string
        revision: number
        audience: string
      }
      launchUrl: string
      detailUrl: string
    }
    expect(pubData.assessment.id).toBe(assessmentId)
    expect(pubData.assessment.status).toBe("published")
    expect(pubData.assessment.questionCount).toBe(1)
    expect(pubData.assessment.revision).toBe(2)
    expect(pubData.assessment.audience).toBe("private")
    expect(typeof pubData.assessment.versionId).toBe("string")
    expect(pubData.launchUrl).toBe(
      `https://app.characterarc.test/assessments/start/personal-loop/${assessmentId}`
    )
    expect(pubData.detailUrl).toBe(
      `https://app.characterarc.test/workspace/personal-loop/assessments/${assessmentId}`
    )
    expect(state.assessmentVersions).toHaveLength(1)
    expect(state.assessments.get(assessmentId)?.blueprint).toEqual({})

    // 5. get-launch-url on published assessment returns playable=true + startUrl (0 ToolRun writes)
    const toolRunsBeforePublishedUrl = state.toolRuns.length
    const liveLaunch = await executeToolActionForPrincipal(
      {
        workspaceId: env.workspaceId,
        installationId: env.mockInstId,
        toolKey: "core.mock-tests",
        actionKey: "assessment.get-launch-url",
        idempotencyKey: `get-live-${randomUUID()}`,
        input: { assessmentId },
      },
      principal
    )
    expect(state.toolRuns.length).toBe(toolRunsBeforePublishedUrl)
    expect(liveLaunch.data).toEqual({
      assessmentId,
      status: "published",
      playable: true,
      startUrl: `https://app.characterarc.test/assessments/start/personal-loop/${assessmentId}`,
      detailUrl: `https://app.characterarc.test/workspace/personal-loop/assessments/${assessmentId}`,
    })
  })

  test("assessment.publish-private & publish-workspace fail closed on audience, visibility, privacy, empty paper, revision conflict, and policy relaxation", async () => {
    const createPaperInEnv = (opts: {
      kind: "PERSONAL" | "SHARED"
      role?: "OWNER" | "EDITOR" | "VIEWER"
      allowAgentAccess?: boolean
      blueprint?: Record<string, unknown>
      withQuestion?: boolean
      status?: "DRAFT" | "PUBLISHED" | "ARCHIVED"
    }) => {
      const env = seedWorkspace({
        kind: opts.kind,
        slug: opts.kind === "SHARED" ? "team-ws" : "solo-ws",
        role: opts.role ?? "OWNER",
      })
      const assessmentId = randomUUID()
      state.blocks.set(assessmentId, {
        id: assessmentId,
        workspaceId: env.workspaceId,
        originToolInstallationId: env.mockInstId,
        blockTypeKey: "mock-tests.assessment",
        status: BlockStatus.ACTIVE,
        visibility: BlockVisibility.PRIVATE,
        allowAgentAccess: opts.allowAgentAccess ?? true,
        archivedAt: null,
        title: "Security Guard Paper",
        slug: assessmentId,
        summary: null,
        properties: { passingBenchmark: 33, distinctionBenchmark: 70 },
        revision: BigInt(1),
        isImportant: false,
      })
      state.assessments.set(assessmentId, {
        blockId: assessmentId,
        workspaceId: env.workspaceId,
        status: opts.status ?? "DRAFT",
        durationMinutes: 20,
        totalMarks: null,
        instructions: null,
        examBlockId: null,
        blueprint: opts.blueprint ?? { visibility: "private", allowCloning: false },
        publishedAt: null,
      })
      if (opts.withQuestion !== false) {
        const qId = randomUUID()
        const o1 = randomUUID()
        const o2 = randomUUID()
        state.questions.set(qId, {
          id: qId,
          workspaceId: env.workspaceId,
          kind: "SINGLE_CHOICE",
          stem: "Question 1",
          difficulty: 2,
          status: "ACTIVE",
        })
        state.questionOptions.push(
          { id: o1, questionId: qId, key: "A", content: "Yes", position: 0 },
          { id: o2, questionId: qId, key: "B", content: "No", position: 1 }
        )
        state.questionSolutions.set(qId, {
          questionId: qId,
          numericAnswer: null,
          textAnswer: null,
          explanation: null,
          gradingConfig: {},
          correctOptions: [{ questionOptionId: o1 }],
        })
        state.assessmentQuestions.push({
          id: randomUUID(),
          workspaceId: env.workspaceId,
          assessmentId,
          questionId: qId,
          section: null,
          position: 0,
          marks: decimalValue(2),
          negativeMarks: decimalValue(0),
          isRequired: true,
        })
      }
      const principal = registerOAuthConnection({
        id: env.oauthConnId,
        workspaceId: env.workspaceId,
        userId: env.userId,
        grantModel: "CAPABILITY_GRANTS",
        grants: [
          { id: "assessment.publish.private", major: 1 },
          { id: "assessment.publish.workspace", major: 1 },
          { id: "assessment.inventory.read", major: 1 },
        ],
      })
      return { env, assessmentId, principal }
    }

    // 1. SHARED workspace rejected for publish-private
    const shared = createPaperInEnv({ kind: "SHARED" })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: shared.env.workspaceId,
          installationId: shared.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-private",
          idempotencyKey: `s1-${randomUUID()}`,
          input: { assessmentId: shared.assessmentId, expectedRevision: 1 },
        },
        shared.principal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    // 2. Non-private visibilities ("unlisted", "link", "public", "community") rejected
    for (const visibility of ["unlisted", "link", "public", "community"]) {
      const publicPaper = createPaperInEnv({
        kind: "SHARED",
        blueprint: { visibility, allowCloning: true },
      })
      await expect(
        executeToolActionForPrincipal(
          {
            workspaceId: publicPaper.env.workspaceId,
            installationId: publicPaper.env.mockInstId,
            toolKey: "core.mock-tests",
            actionKey: "assessment.publish-workspace",
            idempotencyKey: `vis-${visibility}-${randomUUID()}`,
            input: { assessmentId: publicPaper.assessmentId, expectedRevision: 1 },
          },
          publicPaper.principal
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })
    }

    // 3. allowAgentAccess: false rejected for publish and get-launch-url
    const hidden = createPaperInEnv({ kind: "PERSONAL", allowAgentAccess: false })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: hidden.env.workspaceId,
          installationId: hidden.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-private",
          idempotencyKey: `hid-p-${randomUUID()}`,
          input: { assessmentId: hidden.assessmentId, expectedRevision: 1 },
        },
        hidden.principal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: hidden.env.workspaceId,
          installationId: hidden.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.get-launch-url",
          idempotencyKey: `hid-g-${randomUUID()}`,
          input: { assessmentId: hidden.assessmentId },
        },
        hidden.principal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    // 4. Empty paper rejected (INVALID_INPUT), stale revision rejected (REVISION_CONFLICT), archived rejected (NOT_AVAILABLE)
    const empty = createPaperInEnv({ kind: "PERSONAL", withQuestion: false })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: empty.env.workspaceId,
          installationId: empty.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-private",
          idempotencyKey: `empty-${randomUUID()}`,
          input: { assessmentId: empty.assessmentId, expectedRevision: 1 },
        },
        empty.principal
      )
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })

    const stale = createPaperInEnv({ kind: "PERSONAL" })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: stale.env.workspaceId,
          installationId: stale.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-private",
          idempotencyKey: `stale-${randomUUID()}`,
          input: { assessmentId: stale.assessmentId, expectedRevision: 99 },
        },
        stale.principal
      )
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" })

    const archived = createPaperInEnv({ kind: "PERSONAL", status: "ARCHIVED" })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: archived.env.workspaceId,
          installationId: archived.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-private",
          idempotencyKey: `arch-p-${randomUUID()}`,
          input: { assessmentId: archived.assessmentId, expectedRevision: 1 },
        },
        archived.principal
      )
    ).rejects.toMatchObject({ code: "NOT_AVAILABLE" })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: archived.env.workspaceId,
          installationId: archived.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.get-launch-url",
          idempotencyKey: `arch-g-${randomUUID()}`,
          input: { assessmentId: archived.assessmentId },
        },
        archived.principal
      )
    ).rejects.toMatchObject({ code: "NOT_AVAILABLE" })

    // 5. Draft VIEWER gets editUrl: null and cannot publish
    const viewerPaper = createPaperInEnv({ kind: "SHARED", role: "VIEWER" })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: viewerPaper.env.workspaceId,
          installationId: viewerPaper.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-workspace",
          idempotencyKey: `viewer-pub-${randomUUID()}`,
          input: { assessmentId: viewerPaper.assessmentId, expectedRevision: 1 },
        },
        viewerPaper.principal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    const viewerDraftUrl = await executeToolActionForPrincipal(
      {
        workspaceId: viewerPaper.env.workspaceId,
        installationId: viewerPaper.env.mockInstId,
        toolKey: "core.mock-tests",
        actionKey: "assessment.get-launch-url",
        idempotencyKey: `viewer-url-${randomUUID()}`,
        input: { assessmentId: viewerPaper.assessmentId },
      },
      viewerPaper.principal
    )
    expect(viewerDraftUrl.data).toEqual({
      assessmentId: viewerPaper.assessmentId,
      status: "draft",
      playable: false,
      startUrl: null,
      detailUrl: `https://app.characterarc.test/workspace/team-ws/assessments/${viewerPaper.assessmentId}`,
      editUrl: null,
    })

    // 6. publish-workspace succeeds on authorized SHARED workspace & enforces non-relaxation on re-publish
    const sharedOk = createPaperInEnv({ kind: "SHARED", role: "EDITOR" })
    const futureRelease = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()
    const earlierRelease = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
    const laterRelease = new Date(Date.now() + 96 * 60 * 60 * 1000).toISOString()

    const firstPub = await executeToolActionForPrincipal(
      {
        workspaceId: sharedOk.env.workspaceId,
        installationId: sharedOk.env.mockInstId,
        toolKey: "core.mock-tests",
        actionKey: "assessment.publish-workspace",
        idempotencyKey: `ws-pub-1-${randomUUID()}`,
        input: {
          assessmentId: sharedOk.assessmentId,
          expectedRevision: 1,
          resultReleaseAt: futureRelease,
          revealSolutions: false,
        },
      },
      sharedOk.principal
    )
    expect(firstPub.data).toEqual({
      assessment: expect.objectContaining({
        id: sharedOk.assessmentId,
        status: "published",
        revision: 2,
        audience: "workspace",
      }),
      launchUrl: `https://app.characterarc.test/assessments/start/team-ws/${sharedOk.assessmentId}`,
      detailUrl: `https://app.characterarc.test/workspace/team-ws/assessments/${sharedOk.assessmentId}`,
    })

    // Clearing future resultReleaseAt -> FORBIDDEN
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: sharedOk.env.workspaceId,
          installationId: sharedOk.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-workspace",
          idempotencyKey: `ws-relax-clear-${randomUUID()}`,
          input: {
            assessmentId: sharedOk.assessmentId,
            expectedRevision: 2,
            resultReleaseAt: null,
          },
        },
        sharedOk.principal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    // Advancing future resultReleaseAt earlier -> FORBIDDEN
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: sharedOk.env.workspaceId,
          installationId: sharedOk.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-workspace",
          idempotencyKey: `ws-relax-adv-${randomUUID()}`,
          input: {
            assessmentId: sharedOk.assessmentId,
            expectedRevision: 2,
            resultReleaseAt: earlierRelease,
          },
        },
        sharedOk.principal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    // Flipping revealSolutions false -> true -> FORBIDDEN
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: sharedOk.env.workspaceId,
          installationId: sharedOk.env.mockInstId,
          toolKey: "core.mock-tests",
          actionKey: "assessment.publish-workspace",
          idempotencyKey: `ws-relax-sol-${randomUUID()}`,
          input: {
            assessmentId: sharedOk.assessmentId,
            expectedRevision: 2,
            revealSolutions: true,
          },
        },
        sharedOk.principal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    // Extending future release without revealing solutions succeeds & preserves visibility/allowCloning
    const strengthened = await executeToolActionForPrincipal(
      {
        workspaceId: sharedOk.env.workspaceId,
        installationId: sharedOk.env.mockInstId,
        toolKey: "core.mock-tests",
        actionKey: "assessment.publish-workspace",
        idempotencyKey: `ws-extend-${randomUUID()}`,
        input: {
          assessmentId: sharedOk.assessmentId,
          expectedRevision: 2,
          resultReleaseAt: laterRelease,
        },
      },
      sharedOk.principal
    )
    expect(
      (strengthened.data as { assessment: { revision: number } }).assessment.revision
    ).toBe(3)
    expect(state.assessments.get(sharedOk.assessmentId)?.blueprint).toEqual({
      visibility: "private",
      allowCloning: false,
    })
  })

  test("core.exam-prep@1.14.0 recommendations run pure-read under OAuth with 0 ToolRuns, and test-record create/update enforce allowAgentAccess and archivedAt", async () => {
    const env = seedWorkspace({ examVersion: "1.14.0" })
    const { examId, subjectId, chapterId } = seedStudyHierarchy({
      workspaceId: env.workspaceId,
      examInstId: env.examInstId,
      allowAgentAccess: true,
    })
    const oauthPrincipal = registerOAuthConnection({
      id: env.oauthConnId,
      workspaceId: env.workspaceId,
      userId: env.userId,
      grantModel: "CAPABILITY_GRANTS",
      grants: [
        { id: "study.recommendations.read", major: 1 },
        { id: "study.records.edit", major: 1 },
      ],
    })

    // 1. Create a manual test record via OAuth study.records.edit on 1.14.0
    const created = await executeToolActionForPrincipal(
      {
        workspaceId: env.workspaceId,
        installationId: env.examInstId,
        toolKey: "core.exam-prep",
        actionKey: "test-record.create",
        idempotencyKey: `tr-create-${randomUUID()}`,
        input: {
          workspaceId: env.workspaceId,
          examId,
          subjectId,
          chapterId,
          title: "OS Scheduling Drill",
          marksObtained: 15,
          totalMarks: 25,
        },
      },
      oauthPrincipal
    )
    const testRecordId = String(
      (created.data as { testRecord: { id: string } }).testRecord.id
    )

    // 2. Get subject recommendations via OAuth study.recommendations.read on 1.14.0 -> 0 ToolRun rows added!
    const runsBeforeRecs = state.toolRuns.length
    const recs = await executeToolActionForPrincipal(
      {
        workspaceId: env.workspaceId,
        installationId: env.examInstId,
        toolKey: "core.exam-prep",
        actionKey: "exam.get-subject-recommendations",
        idempotencyKey: `recs-v2-${randomUUID()}`,
        input: { examId },
      },
      oauthPrincipal
    )
    expect(state.toolRuns.length).toBe(runsBeforeRecs)
    expect(
      (recs.data as { examId: string; recommendations: unknown }).examId
    ).toBe(examId)
    expect(
      (recs.data as { recommendations: Record<string, unknown> }).recommendations
    ).toBeDefined()

    // 3. Update the test record while visible/active succeeds
    const updated = await executeToolActionForPrincipal(
      {
        workspaceId: env.workspaceId,
        installationId: env.examInstId,
        toolKey: "core.exam-prep",
        actionKey: "test-record.update",
        idempotencyKey: `tr-upd-${randomUUID()}`,
        input: {
          workspaceId: env.workspaceId,
          testRecordId,
          title: "OS Scheduling Drill Revised",
          marksObtained: 20,
          totalMarks: 25,
          summary: "Improved score",
        },
      },
      oauthPrincipal
    )
    expect(
      (updated.data as { testRecord: { marksObtained: number } }).testRecord
        .marksObtained
    ).toBe(20)

    // 4. Hiding the chapter block (allowAgentAccess = false) blocks test-record.update & new test-record.create
    state.blocks.get(chapterId)!.allowAgentAccess = false
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: env.workspaceId,
          installationId: env.examInstId,
          toolKey: "core.exam-prep",
          actionKey: "test-record.update",
          idempotencyKey: `tr-upd-hid-${randomUUID()}`,
          input: {
            workspaceId: env.workspaceId,
            testRecordId,
            title: "Should fail",
            marksObtained: 21,
            totalMarks: 25,
          },
        },
        oauthPrincipal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: env.workspaceId,
          installationId: env.examInstId,
          toolKey: "core.exam-prep",
          actionKey: "test-record.create",
          idempotencyKey: `tr-crt-hid-${randomUUID()}`,
          input: {
            workspaceId: env.workspaceId,
            examId,
            subjectId,
            chapterId,
            title: "Should fail",
            marksObtained: 10,
            totalMarks: 20,
          },
        },
        oauthPrincipal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    // 5. Archiving the subject block fails closed on test-record.update and test-record.create
    state.blocks.get(chapterId)!.allowAgentAccess = true
    state.blocks.get(subjectId)!.archivedAt = new Date()
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: env.workspaceId,
          installationId: env.examInstId,
          toolKey: "core.exam-prep",
          actionKey: "test-record.update",
          idempotencyKey: `tr-upd-arch-${randomUUID()}`,
          input: {
            workspaceId: env.workspaceId,
            testRecordId,
            title: "Archived subject fail",
            marksObtained: 18,
            totalMarks: 25,
          },
        },
        oauthPrincipal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: env.workspaceId,
          installationId: env.examInstId,
          toolKey: "core.exam-prep",
          actionKey: "test-record.create",
          idempotencyKey: `tr-crt-arch-${randomUUID()}`,
          input: {
            workspaceId: env.workspaceId,
            examId,
            subjectId,
            title: "Archived subject create fail",
            marksObtained: 10,
            totalMarks: 20,
          },
        },
        oauthPrincipal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    // 6. Hiding exam blocks recommendations on 1.14.0
    state.blocks.get(examId)!.allowAgentAccess = false
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: env.workspaceId,
          installationId: env.examInstId,
          toolKey: "core.exam-prep",
          actionKey: "exam.get-subject-recommendations",
          idempotencyKey: `recs-hid-${randomUUID()}`,
          input: { examId },
        },
        oauthPrincipal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
  })
})
