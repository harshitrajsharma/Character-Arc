// @ts-expect-error Bun supplies this module in test runs.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"

mock.module("server-only", () => ({}))

const { getTrustedToolRelease } = await import("@/lib/tools/registry")
const { listDeveloperKeyCapabilities, SUPPORTED_CAPABILITY_RUNTIME_FLOOR } =
  await import("@/lib/tools/capability-catalog")

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const EXAM_INST_ID = "33333333-3333-4333-8333-333333333333"
const DEV_TOKEN_ID = "44444444-4444-4444-8444-444444444444"
const LEGACY_DEV_TOKEN_ID = "55555555-5555-4555-8555-555555555555"
const EXAM_A_ID = "66666666-6666-4666-8666-666666666666"
const EXAM_B_ID = "77777777-7777-4777-8777-777777777777"
const SUBJECT_ID = "88888888-8888-4888-8888-888888888888"
const CHAPTER_ID = "99999999-9999-4999-8999-999999999999"
const TOPIC_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const SCHED_PLANNED_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const SCHED_DONE_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

const examRelease116 = getTrustedToolRelease("core.exam-prep", "1.16.0")!

type BlockRecord = {
  id: string
  workspaceId: string
  originToolInstallationId: string
  blockTypeKey: "exam-prep.exam" | "exam-prep.subject" | "exam-prep.chapter" | "exam-prep.topic"
  status: "ACTIVE" | "ARCHIVED"
  archivedAt: Date | null
  allowAgentAccess: boolean
  title: string
  summary: string | null
  revision: number
}

type RelationRecord = {
  id: string
  workspaceId: string
  relationTypeKey:
    | "exam-prep.exam-has-subject"
    | "exam-prep.subject-has-chapter"
    | "exam-prep.chapter-has-topic"
  fromBlockId: string
  toBlockId: string
}

type ScheduledTestRecord = {
  id: string
  workspaceId: string
  installationId: string
  subjectId: string
  status: "PLANNED" | "SCHEDULED" | "CANCELLED" | "COMPLETED"
  cancelledAt: Date | null
  cancellationReason: string | null
  revision: number
}

type ToolRunRecord = {
  id: string
  workspaceId: string
  installationId: string
  toolReleaseId: string
  actorId: string
  actionKey: string
  handlerVersion: string
  invocationSource: string
  credentialId: string | null
  credentialSource: string | null
  status: "RUNNING" | "SUCCEEDED"
  idempotencyKey: string
  inputHash: string
  manifestHash: string
  toolRelease: { version: string; manifest: unknown }
  payload: { input: unknown; output?: unknown }
}

const REL_TYPE_IDS: Record<RelationRecord["relationTypeKey"], string> = {
  "exam-prep.exam-has-subject": "rel-exam-subject",
  "exam-prep.subject-has-chapter": "rel-subject-chapter",
  "exam-prep.chapter-has-topic": "rel-chapter-topic",
}
const REL_KEY_BY_ID = Object.fromEntries(
  Object.entries(REL_TYPE_IDS).map(([k, v]) => [v, k as RelationRecord["relationTypeKey"]])
)

let blocks = new Map<string, BlockRecord>()
let relations: RelationRecord[] = []
let examSubjectConfigs = new Map<string, number>()
let scheduledTests: ScheduledTestRecord[] = []
let toolRuns: ToolRunRecord[] = []

function resetStore() {
  blocks = new Map([
    [
      EXAM_A_ID,
      {
        id: EXAM_A_ID,
        workspaceId: WORKSPACE_ID,
        originToolInstallationId: EXAM_INST_ID,
        blockTypeKey: "exam-prep.exam",
        status: "ACTIVE",
        archivedAt: null,
        allowAgentAccess: true,
        title: "GATE CS 2027",
        summary: null,
        revision: 1,
      },
    ],
    [
      EXAM_B_ID,
      {
        id: EXAM_B_ID,
        workspaceId: WORKSPACE_ID,
        originToolInstallationId: EXAM_INST_ID,
        blockTypeKey: "exam-prep.exam",
        status: "ACTIVE",
        archivedAt: null,
        allowAgentAccess: true,
        title: "ISRO CS",
        summary: null,
        revision: 1,
      },
    ],
    [
      SUBJECT_ID,
      {
        id: SUBJECT_ID,
        workspaceId: WORKSPACE_ID,
        originToolInstallationId: EXAM_INST_ID,
        blockTypeKey: "exam-prep.subject",
        status: "ACTIVE",
        archivedAt: null,
        allowAgentAccess: true,
        title: "Operating Systems",
        summary: "Processes & memory",
        revision: 2,
      },
    ],
    [
      CHAPTER_ID,
      {
        id: CHAPTER_ID,
        workspaceId: WORKSPACE_ID,
        originToolInstallationId: EXAM_INST_ID,
        blockTypeKey: "exam-prep.chapter",
        status: "ACTIVE",
        archivedAt: null,
        allowAgentAccess: true,
        title: "Scheduling",
        summary: null,
        revision: 1,
      },
    ],
    [
      TOPIC_ID,
      {
        id: TOPIC_ID,
        workspaceId: WORKSPACE_ID,
        originToolInstallationId: EXAM_INST_ID,
        blockTypeKey: "exam-prep.topic",
        status: "ACTIVE",
        archivedAt: null,
        allowAgentAccess: true,
        title: "EDF & RMS",
        summary: null,
        revision: 1,
      },
    ],
  ])
  relations = [
    {
      id: "rel-a-subj",
      workspaceId: WORKSPACE_ID,
      relationTypeKey: "exam-prep.exam-has-subject",
      fromBlockId: EXAM_A_ID,
      toBlockId: SUBJECT_ID,
    },
    {
      id: "rel-b-subj",
      workspaceId: WORKSPACE_ID,
      relationTypeKey: "exam-prep.exam-has-subject",
      fromBlockId: EXAM_B_ID,
      toBlockId: SUBJECT_ID,
    },
    {
      id: "rel-subj-chap",
      workspaceId: WORKSPACE_ID,
      relationTypeKey: "exam-prep.subject-has-chapter",
      fromBlockId: SUBJECT_ID,
      toBlockId: CHAPTER_ID,
    },
    {
      id: "rel-chap-top",
      workspaceId: WORKSPACE_ID,
      relationTypeKey: "exam-prep.chapter-has-topic",
      fromBlockId: CHAPTER_ID,
      toBlockId: TOPIC_ID,
    },
  ]
  examSubjectConfigs = new Map([
    ["rel-a-subj", 20],
    ["rel-b-subj", 35],
  ])
  scheduledTests = [
    {
      id: SCHED_PLANNED_ID,
      workspaceId: WORKSPACE_ID,
      installationId: EXAM_INST_ID,
      subjectId: SUBJECT_ID,
      status: "SCHEDULED",
      cancelledAt: null,
      cancellationReason: null,
      revision: 1,
    },
    {
      id: SCHED_DONE_ID,
      workspaceId: WORKSPACE_ID,
      installationId: EXAM_INST_ID,
      subjectId: SUBJECT_ID,
      status: "COMPLETED",
      cancelledAt: null,
      cancellationReason: null,
      revision: 1,
    },
  ]
  toolRuns = []
}

function matchesBlockWhere(
  block: BlockRecord,
  where: Record<string, unknown> | undefined
): boolean {
  if (!where) return true
  if (typeof where.id === "string" && block.id !== where.id) return false
  if (
    where.id &&
    typeof where.id === "object" &&
    Array.isArray((where.id as { in?: string[] }).in) &&
    !(where.id as { in: string[] }).in.includes(block.id)
  ) {
    return false
  }
  if (where.workspaceId && block.workspaceId !== where.workspaceId) return false
  if (
    where.originToolInstallationId &&
    block.originToolInstallationId !== where.originToolInstallationId
  ) {
    return false
  }
  if (where.status && block.status !== where.status) return false
  if (where.archivedAt === null && block.archivedAt !== null) return false
  if (
    typeof where.allowAgentAccess === "boolean" &&
    block.allowAgentAccess !== where.allowAgentAccess
  ) {
    return false
  }
  if (
    where.blockType &&
    block.blockTypeKey !== (where.blockType as { key: string }).key
  ) {
    return false
  }
  if (where.examDetails && block.blockTypeKey !== "exam-prep.exam") return false
  if (where.subjectDetails && block.blockTypeKey !== "exam-prep.subject")
    return false
  if (where.chapterDetails && block.blockTypeKey !== "exam-prep.chapter")
    return false
  if (where.topicDetails && block.blockTypeKey !== "exam-prep.topic")
    return false
  if (where.OR && Array.isArray(where.OR)) {
    if (
      !(where.OR as Record<string, unknown>[]).some((clause) =>
        matchesBlockWhere(block, clause)
      )
    ) {
      return false
    }
  }
  if (where.incomingRelations) {
    const some = (
      where.incomingRelations as { some?: Record<string, unknown> }
    ).some
    if (some) {
      const relKey = (some.relationType as { key?: string } | undefined)?.key
      const relTypeId = some.relationTypeId as string | undefined
      const matched = relations.some((rel) => {
        if (rel.toBlockId !== block.id) return false
        if (relKey && rel.relationTypeKey !== relKey) return false
        if (relTypeId && REL_TYPE_IDS[rel.relationTypeKey] !== relTypeId)
          return false
        if (some.workspaceId && rel.workspaceId !== some.workspaceId)
          return false
        if (some.fromBlock) {
          const parent = blocks.get(rel.fromBlockId)
          if (
            !parent ||
            !matchesBlockWhere(
              parent,
              some.fromBlock as Record<string, unknown>
            )
          ) {
            return false
          }
        }
        return true
      })
      if (!matched) return false
    }
  }
  return true
}

function installationRow() {
  return {
    id: EXAM_INST_ID,
    toolDefinitionId: "def-exam-prep",
    toolReleaseId: "rel-exam-prep-1.16.0",
    status: "ACTIVE",
    toolDefinition: { key: "core.exam-prep", enabled: true },
    toolRelease: {
      toolDefinitionId: "def-exam-prep",
      version: "1.16.0",
      status: "PUBLISHED",
      manifest: examRelease116.manifest,
    },
    grants: examRelease116.manifest.defaultGrants.map((g) => ({
      permissionKey: g.permissionKey,
      effect: g.effect === "deny" ? "DENY" : "ALLOW",
      constraints: g.constraints ?? {},
    })),
  }
}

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
        return {
          id: DEV_TOKEN_ID,
          grantModel: "CAPABILITY_GRANTS",
          capabilityGrants: listDeveloperKeyCapabilities().map(
            ({ id, major }) => ({ id, major })
          ),
          minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          expiresAt: null,
        }
      }
      return null
    },
  },
  toolInstallation: {
    findUnique: async () => installationRow(),
    findFirstOrThrow: async () => installationRow(),
  },
  blockRelationType: {
    findUniqueOrThrow: async ({ where }: { where: { key: string } }) => ({
      id: REL_TYPE_IDS[where.key as RelationRecord["relationTypeKey"]],
      key: where.key,
    }),
  },
  block: {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      for (const b of blocks.values()) {
        if (matchesBlockWhere(b, where)) return { ...b }
      }
      return null
    },
    findMany: async ({ where }: { where: Record<string, unknown> }) =>
      [...blocks.values()]
        .filter((b) => matchesBlockWhere(b, where))
        .map((b) => ({ ...b })),
    update: async ({
      where,
      data,
    }: {
      where: { id: string }
      data: Record<string, unknown>
    }) => {
      const current = blocks.get(where.id)!
      const next: BlockRecord = {
        ...current,
        ...(typeof data.title === "string" ? { title: data.title } : {}),
        ...(data.summary !== undefined
          ? { summary: data.summary as string | null }
          : {}),
        ...(data.status ? { status: data.status as BlockRecord["status"] } : {}),
        ...(data.archivedAt !== undefined
          ? { archivedAt: data.archivedAt as Date | null }
          : {}),
        revision:
          data.revision && typeof data.revision === "object"
            ? current.revision +
              ((data.revision as { increment?: number }).increment ?? 0)
            : current.revision,
      }
      blocks.set(where.id, next)
      return { ...next }
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>
      data: Record<string, unknown>
    }) => {
      let count = 0
      for (const [id, current] of blocks.entries()) {
        if (!matchesBlockWhere(current, where)) continue
        blocks.set(id, {
          ...current,
          ...(data.status
            ? { status: data.status as BlockRecord["status"] }
            : {}),
          ...(data.archivedAt !== undefined
            ? { archivedAt: data.archivedAt as Date | null }
            : {}),
        })
        count++
      }
      return { count }
    },
  },
  blockRelation: {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      const relKey = where.relationTypeId
        ? REL_KEY_BY_ID[where.relationTypeId as string]
        : undefined
      for (const rel of relations) {
        if (where.workspaceId && rel.workspaceId !== where.workspaceId) continue
        if (relKey && rel.relationTypeKey !== relKey) continue
        if (where.fromBlockId && rel.fromBlockId !== where.fromBlockId) continue
        if (where.toBlockId && rel.toBlockId !== where.toBlockId) continue
        if (where.fromBlock) {
          const parent = blocks.get(rel.fromBlockId)
          if (
            !parent ||
            !matchesBlockWhere(parent, where.fromBlock as Record<string, unknown>)
          )
            continue
        }
        return { ...rel }
      }
      return null
    },
    findMany: async ({ where }: { where: Record<string, unknown> }) => {
      const relKey = where.relationTypeId
        ? REL_KEY_BY_ID[where.relationTypeId as string]
        : undefined
      return relations
        .filter((rel) => {
          if (where.workspaceId && rel.workspaceId !== where.workspaceId)
            return false
          if (relKey && rel.relationTypeKey !== relKey) return false
          if (where.fromBlockId) {
            if (typeof where.fromBlockId === "string" && rel.fromBlockId !== where.fromBlockId)
              return false
            if (typeof where.fromBlockId === "object") {
              const obj = where.fromBlockId as { in?: string[]; not?: string; notIn?: string[] }
              if (obj.in && !obj.in.includes(rel.fromBlockId)) return false
              if (obj.not && rel.fromBlockId === obj.not) return false
              if (obj.notIn && obj.notIn.includes(rel.fromBlockId)) return false
            }
          }
          if (where.toBlockId) {
            if (typeof where.toBlockId === "string" && rel.toBlockId !== where.toBlockId)
              return false
            if (typeof where.toBlockId === "object") {
              const obj = where.toBlockId as { in?: string[] }
              if (obj.in && !obj.in.includes(rel.toBlockId)) return false
            }
          }
          if (where.fromBlock) {
            const parent = blocks.get(rel.fromBlockId)
            if (
              !parent ||
              !matchesBlockWhere(parent, where.fromBlock as Record<string, unknown>)
            )
              return false
          }
          return true
        })
        .map((r) => ({ ...r }))
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const relKey = where.relationTypeId
        ? REL_KEY_BY_ID[where.relationTypeId as string]
        : undefined
      const before = relations.length
      relations = relations.filter((rel) => {
        const match =
          (!where.workspaceId || rel.workspaceId === where.workspaceId) &&
          (!relKey || rel.relationTypeKey === relKey) &&
          (!where.toBlockId || rel.toBlockId === where.toBlockId)
        return !match
      })
      return { count: before - relations.length }
    },
  },
  examSubjectConfig: {
    upsert: async ({
      where,
      update,
      create,
    }: {
      where: { relationId: string }
      update: { weightage: number }
      create: { relationId: string; weightage: number }
    }) => {
      const next = examSubjectConfigs.has(where.relationId)
        ? update.weightage
        : create.weightage
      examSubjectConfigs.set(where.relationId, next)
      return { relationId: where.relationId, weightage: next }
    },
  },
  scheduledTest: {
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>
      data: Record<string, unknown>
    }) => {
      const statuses = (where.status as { in?: string[] } | undefined)?.in
      let count = 0
      scheduledTests = scheduledTests.map((t) => {
        if (
          t.workspaceId === where.workspaceId &&
          t.subjectId === where.subjectId &&
          (!statuses || statuses.includes(t.status))
        ) {
          count++
          return {
            ...t,
            status: data.status as ScheduledTestRecord["status"],
            cancelledAt: data.cancelledAt as Date | null,
            cancellationReason: data.cancellationReason as string | null,
            revision: t.revision + 1,
          }
        }
        return t
      })
      return { count }
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const statuses = (where.status as { in?: string[] } | undefined)?.in
      const before = scheduledTests.length
      scheduledTests = scheduledTests.filter(
        (t) =>
          !(
            t.workspaceId === where.workspaceId &&
            t.subjectId === where.subjectId &&
            (!statuses || statuses.includes(t.status))
          )
      )
      return { count: before - scheduledTests.length }
    },
  },
  toolRun: {
    findFirst: async ({
      where,
    }: {
      where: { installationId: string; idempotencyKey: string }
    }) =>
      toolRuns.find(
        (r) =>
          r.installationId === where.installationId &&
          r.idempotencyKey === where.idempotencyKey
      ) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const record: ToolRunRecord = {
        id: data.id as string,
        workspaceId: data.workspaceId as string,
        installationId: data.installationId as string,
        toolReleaseId: data.toolReleaseId as string,
        actorId: data.actorId as string,
        actionKey: data.actionKey as string,
        handlerVersion: data.handlerVersion as string,
        invocationSource: data.invocationSource as string,
        credentialId: (data.credentialId as string | null) ?? null,
        credentialSource: (data.credentialSource as string | null) ?? null,
        status: "RUNNING",
        idempotencyKey: data.idempotencyKey as string,
        inputHash: data.inputHash as string,
        manifestHash: data.manifestHash as string,
        toolRelease: {
          version: "1.16.0",
          manifest: examRelease116.manifest,
        },
        payload: {
          input: (data.payload as { create: { input: unknown } }).create.input,
        },
      }
      toolRuns.push(record)
      return record
    },
    update: async ({
      where,
      data,
    }: {
      where: { id: string }
      data: Record<string, unknown>
    }) => {
      const existing = toolRuns.find((r) => r.id === where.id)!
      existing.status = "SUCCEEDED"
      existing.payload.output = (
        data.payload as { update: { output: unknown } }
      ).update.output
      return existing
    },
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
  return {
    installations: async () => [
      {
        id: EXAM_INST_ID,
        toolKey: "core.exam-prep",
        definitionEnabled: true,
        status: "ACTIVE",
        releaseStatus: "PUBLISHED",
        version: "1.16.0",
        manifest: examRelease116.manifest,
        grants: examRelease116.manifest.defaultGrants,
      },
    ],
    execute: executeToolActionForPrincipal,
  }
}

describe("core.exam-prep@1.16.0 subject.update and subject.delete", () => {
  beforeEach(() => resetStore())

  test("subject.update and consolidated exam_update update shared metadata, per-exam weightage, and enforce revision + validation", async () => {
    const directRes = await executeToolActionForPrincipal(
      {
        workspaceId: WORKSPACE_ID,
        installationId: EXAM_INST_ID,
        toolKey: "core.exam-prep",
        actionKey: "subject.update",
        idempotencyKey: randomUUID(),
        input: {
          subjectId: SUBJECT_ID,
          title: "Operating Systems & Concurrency",
          summary: "CPU scheduling, deadlocks, virtual memory",
          examId: EXAM_A_ID,
          weightage: 30,
          expectedRevision: 2,
        },
      },
      devPrincipal
    )

    expect(directRes.status).toBe("succeeded")
    expect(directRes.data).toEqual({
      subjectId: SUBJECT_ID,
      title: "Operating Systems & Concurrency",
      summary: "CPU scheduling, deadlocks, virtual memory",
      revision: 3,
      weightage: 30,
    })
    expect(blocks.get(SUBJECT_ID)?.title).toBe(
      "Operating Systems & Concurrency"
    )
    expect(blocks.get(SUBJECT_ID)?.revision).toBe(3)
    // Shared Exam B weightage stayed untouched while Exam A weightage updated.
    expect(examSubjectConfigs.get("rel-a-subj")).toBe(30)
    expect(examSubjectConfigs.get("rel-b-subj")).toBe(35)

    // Consolidated exam_update with target: "subject" via MCP tools/call
    const rpcRes = await processMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: "cons-subj-update",
        method: "tools/call",
        params: {
          name: "exam_update",
          arguments: {
            target: "subject",
            subjectId: SUBJECT_ID,
            title: "OS Revised",
            summary: null,
            examId: EXAM_B_ID,
            weightage: 40,
            expectedRevision: 3,
            [MCP_IDEMPOTENCY_FIELD]: "cons-subj-update-1",
          },
        },
      },
      mcpDevPrincipal,
      makeMcpDeps()
    )
    expect((rpcRes?.result as { isError?: boolean }).isError).toBe(false)
    expect(blocks.get(SUBJECT_ID)?.title).toBe("OS Revised")
    expect(blocks.get(SUBJECT_ID)?.summary).toBeNull()
    expect(blocks.get(SUBJECT_ID)?.revision).toBe(4)
    expect(examSubjectConfigs.get("rel-b-subj")).toBe(40)
    expect(examSubjectConfigs.get("rel-a-subj")).toBe(30)

    // Stale revision rejects with REVISION_CONFLICT.
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "subject.update",
          idempotencyKey: randomUUID(),
          input: {
            subjectId: SUBJECT_ID,
            title: "Stale",
            expectedRevision: 2,
          },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" })

    // Weightage without examId or missing updatable fields rejects with INVALID_INPUT.
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "subject.update",
          idempotencyKey: randomUUID(),
          input: { subjectId: SUBJECT_ID, weightage: 15 },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "subject.update",
          idempotencyKey: randomUUID(),
          input: { subjectId: SUBJECT_ID },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  test("subject.delete and consolidated exam_delete archive subject tree, unlink exams, enforce allowAgentAccess, and isolate LEGACY_COMPAT", async () => {
    // 1. Hidden topic/chapter descendant blocks subject.delete via MCP.
    blocks.get(TOPIC_ID)!.allowAgentAccess = false
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "subject.delete",
          idempotencyKey: randomUUID(),
          input: { subjectId: SUBJECT_ID, expectedRevision: 2 },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect(blocks.get(SUBJECT_ID)?.status).toBe("ACTIVE")

    blocks.get(TOPIC_ID)!.allowAgentAccess = true
    blocks.get(SUBJECT_ID)!.allowAgentAccess = false
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "subject.update",
          idempotencyKey: randomUUID(),
          input: { subjectId: SUBJECT_ID, title: "Should Be Blocked" },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    blocks.get(SUBJECT_ID)!.allowAgentAccess = true

    // 2. LEGACY_COMPAT remains denied on 1.16.0 subject.update and subject.delete.
    for (const [actionKey, input] of [
      ["subject.update", { subjectId: SUBJECT_ID, title: "Legacy Blocked" }],
      ["subject.delete", { subjectId: SUBJECT_ID }],
    ] as const) {
      await expect(
        executeToolActionForPrincipal(
          {
            workspaceId: WORKSPACE_ID,
            installationId: EXAM_INST_ID,
            toolKey: "core.exam-prep",
            actionKey,
            idempotencyKey: randomUUID(),
            input,
          },
          legacyDevPrincipal
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })
    }

    // 3. Stale revision rejects before archiving.
    await expect(
      executeToolActionForPrincipal(
        {
          workspaceId: WORKSPACE_ID,
          installationId: EXAM_INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "subject.delete",
          idempotencyKey: randomUUID(),
          input: { subjectId: SUBJECT_ID, expectedRevision: 1 },
        },
        devPrincipal
      )
    ).rejects.toMatchObject({ code: "REVISION_CONFLICT" })

    // 4. Consolidated exam_delete with entity: "subject" archives subject, chapter, topic, unlinks exams, and cleans incomplete plans.
    const compactTools = await listMcpToolsForWorkspace(
      mcpDevPrincipal,
      makeMcpDeps()
    )
    expect(compactTools).toHaveLength(9)
    expect(compactTools.map((t) => t.name)).toContain("exam_update")
    expect(compactTools.map((t) => t.name)).toContain("exam_delete")

    const deleteKey = "cons-subj-delete-1"
    const deleteRpc = await processMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: "cons-subj-delete",
        method: "tools/call",
        params: {
          name: "exam_delete",
          arguments: {
            entity: "subject",
            subjectId: SUBJECT_ID,
            expectedRevision: 2,
            [MCP_IDEMPOTENCY_FIELD]: deleteKey,
          },
        },
      },
      mcpDevPrincipal,
      makeMcpDeps()
    )
    expect((deleteRpc?.result as { isError?: boolean }).isError).toBe(false)
    expect(blocks.get(SUBJECT_ID)?.status).toBe("ARCHIVED")
    expect(blocks.get(SUBJECT_ID)?.archivedAt).not.toBeNull()
    expect(blocks.get(CHAPTER_ID)?.status).toBe("ARCHIVED")
    expect(blocks.get(TOPIC_ID)?.status).toBe("ARCHIVED")
    expect(
      relations.filter((r) => r.relationTypeKey === "exam-prep.exam-has-subject")
    ).toHaveLength(0)
    expect(scheduledTests.map((t) => t.id)).toEqual([SCHED_DONE_ID])

    // Same idempotency key replays cleanly even though subject is now archived.
    const replayRpc = await processMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: "cons-subj-delete-replay",
        method: "tools/call",
        params: {
          name: "exam_delete",
          arguments: {
            entity: "subject",
            subjectId: SUBJECT_ID,
            expectedRevision: 2,
            [MCP_IDEMPOTENCY_FIELD]: deleteKey,
          },
        },
      },
      mcpDevPrincipal,
      makeMcpDeps()
    )
    expect((replayRpc?.result as { isError?: boolean }).isError).toBe(false)
  })
})
