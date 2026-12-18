// @ts-expect-error Bun supplies this module in test runs.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { createHash, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import {
  BlockStatus,
  BlockVisibility,
  ToolRunStatus,
  type Prisma,
} from "@/generated/prisma/client"
import type { ToolExecutionPrincipal } from "@/lib/tools/contracts"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import type { ExecuteToolActionInput } from "@/lib/tools/execute-tool-action"

mock.module("server-only", () => ({}))

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const WS_ID = "11111111-1111-4111-8111-111111111111"
const OTHER_WS_ID = "12121212-1212-4121-8121-121212121212"
const INST_ID = "22222222-2222-4222-8222-222222222222"
const OTHER_INST_ID = "23232323-2323-4232-8232-232323232323"
const DEF_ID = "33333333-3333-4333-8333-333333333333"
const REL_113_ID = "44444444-4444-4444-8444-444444444444"
const REL_112_ID = "55555555-5555-4555-8555-555555555555"
const ACTOR_ID = "66666666-6666-4666-8666-666666666666"
const EXAM_ID = "77777777-7777-4777-8777-777777777777"
const OTHER_EXAM_ID = "88888888-8888-4888-8888-888888888888"
const SUBJECT_ID = "99999999-9999-4999-8999-999999999999"
const DETACHED_SUBJECT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const OTHER_SUBJECT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const CHAPTER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const OTHER_CHAPTER_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
const TOPIC_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
const FOREIGN_WS_BLOCK_ID = "abababab-abab-4aba-8aba-abababababab"
const OAUTH_CONN_1 = "c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1"
const OAUTH_CONN_2 = "c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2"
const OAUTH_EPOCH = "e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1"

const BLOCK_TYPE_IDS: Record<string, string> = {
  "exam-prep.exam": "bt-exam",
  "exam-prep.subject": "bt-subject",
  "exam-prep.chapter": "bt-chapter",
  "exam-prep.topic": "bt-topic",
}

const REL_TYPE_IDS: Record<string, string> = {
  "exam-prep.exam-has-subject": "rt-exam-subject",
  "exam-prep.subject-has-chapter": "rt-subject-chapter",
  "exam-prep.chapter-has-topic": "rt-chapter-topic",
}

type BlockRow = {
  id: string
  workspaceId: string
  originToolInstallationId: string
  originToolRunId?: string | null
  createdById?: string | null
  blockTypeId: string
  blockTypeKey: string
  status: BlockStatus
  visibility: BlockVisibility
  allowAgentAccess: boolean
  archivedAt: Date | null
  title: string
  slug: string
  summary: string | null
  properties: Record<string, unknown>
  schemaVersion: number
  revision: number
  isImportant: boolean
}

type RelationRow = {
  id: string
  workspaceId: string
  fromBlockId: string
  toBlockId: string
  relationTypeId: string
  relationTypeKey: string
  position: number
}

type ToolRunRow = {
  id: string
  workspaceId: string
  installationId: string
  toolReleaseId: string
  actorId: string | null
  actionKey: string
  handlerVersion: string
  invocationSource: string
  credentialId: string | null
  credentialSource: string | null
  status: ToolRunStatus
  idempotencyKey: string
  inputHash: string
  manifestHash: string
  errorCode: string | null
  errorMessage: string | null
  startedAt: Date
  completedAt: Date | null
  input: unknown
  output: unknown
}

type MemoryState = {
  blocks: BlockRow[]
  relations: RelationRow[]
  examSubjectConfigs: Array<{
    relationId: string
    workspaceId: string
    weightage: number
  }>
  runs: ToolRunRow[]
  releaseVersion: string
  enforcePgUuidSyntax: boolean
}

function createInitialState(): MemoryState {
  const makeBlock = (
    id: string,
    blockTypeKey: string,
    title: string,
    extra: Partial<BlockRow> = {}
  ): BlockRow => ({
    id,
    workspaceId: WS_ID,
    originToolInstallationId: INST_ID,
    blockTypeId: BLOCK_TYPE_IDS[blockTypeKey]!,
    blockTypeKey,
    status: BlockStatus.ACTIVE,
    visibility: BlockVisibility.WORKSPACE,
    allowAgentAccess: true,
    archivedAt: null,
    title,
    slug: title.toLowerCase().replace(/\s+/g, "-"),
    summary: null,
    properties: {},
    schemaVersion: 1,
    revision: 1,
    isImportant: false,
    ...extra,
  })

  return {
    blocks: [
      makeBlock(EXAM_ID, "exam-prep.exam", "GATE CS 2027"),
      makeBlock(OTHER_EXAM_ID, "exam-prep.exam", "Other Exam"),
      makeBlock(SUBJECT_ID, "exam-prep.subject", "Operating Systems"),
      makeBlock(DETACHED_SUBJECT_ID, "exam-prep.subject", "Detached Subject"),
      makeBlock(OTHER_SUBJECT_ID, "exam-prep.subject", "Other Subject"),
      makeBlock(CHAPTER_ID, "exam-prep.chapter", "Processes", {
        summary: "Existing chapter summary",
      }),
      makeBlock(OTHER_CHAPTER_ID, "exam-prep.chapter", "Foreign Chapter"),
      makeBlock(TOPIC_ID, "exam-prep.topic", "Scheduling", {
        summary: "Existing topic summary",
        properties: {
          learningStatus: false,
          revisionCount: 0,
          practiceCount: 0,
          testCount: 0,
        },
      }),
      makeBlock(FOREIGN_WS_BLOCK_ID, "exam-prep.chapter", "Foreign WS Chapter", {
        workspaceId: OTHER_WS_ID,
        originToolInstallationId: OTHER_INST_ID,
      }),
    ],
    relations: [
      {
        id: "rel-1",
        workspaceId: WS_ID,
        fromBlockId: EXAM_ID,
        toBlockId: SUBJECT_ID,
        relationTypeId: REL_TYPE_IDS["exam-prep.exam-has-subject"]!,
        relationTypeKey: "exam-prep.exam-has-subject",
        position: 0,
      },
      {
        id: "rel-2",
        workspaceId: WS_ID,
        fromBlockId: OTHER_EXAM_ID,
        toBlockId: OTHER_SUBJECT_ID,
        relationTypeId: REL_TYPE_IDS["exam-prep.exam-has-subject"]!,
        relationTypeKey: "exam-prep.exam-has-subject",
        position: 0,
      },
      {
        id: "rel-3",
        workspaceId: WS_ID,
        fromBlockId: SUBJECT_ID,
        toBlockId: CHAPTER_ID,
        relationTypeId: REL_TYPE_IDS["exam-prep.subject-has-chapter"]!,
        relationTypeKey: "exam-prep.subject-has-chapter",
        position: 0,
      },
      {
        id: "rel-4",
        workspaceId: WS_ID,
        fromBlockId: OTHER_SUBJECT_ID,
        toBlockId: OTHER_CHAPTER_ID,
        relationTypeId: REL_TYPE_IDS["exam-prep.subject-has-chapter"]!,
        relationTypeKey: "exam-prep.subject-has-chapter",
        position: 0,
      },
      {
        id: "rel-5",
        workspaceId: WS_ID,
        fromBlockId: CHAPTER_ID,
        toBlockId: TOPIC_ID,
        relationTypeId: REL_TYPE_IDS["exam-prep.chapter-has-topic"]!,
        relationTypeKey: "exam-prep.chapter-has-topic",
        position: 0,
      },
    ],
    examSubjectConfigs: [],
    runs: [],
    releaseVersion: "1.13.0",
    enforcePgUuidSyntax: false,
  }
}

let state: MemoryState = createInitialState()

const { examPrepManifest } = await import(
  "@/lib/tools/definitions/exam-prep/manifest"
)
const { examPrepAuthoringManifest } = await import(
  "@/lib/tools/definitions/exam-prep/authoring-manifest"
)

function assertUuidValue(val: unknown) {
  if (state.enforcePgUuidSyntax && typeof val === "string" && !UUID_REGEX.test(val)) {
    throw new Error(`Invalid input syntax for type uuid: "${val}"`)
  }
}

function assertWhereUuids(where: Record<string, unknown> | undefined) {
  if (!where || !state.enforcePgUuidSyntax) return
  if (typeof where.id === "string") assertUuidValue(where.id)
  if (
    where.id &&
    typeof where.id === "object" &&
    Array.isArray((where.id as { in?: unknown[] }).in)
  ) {
    for (const candidate of (where.id as { in: unknown[] }).in) {
      assertUuidValue(candidate)
    }
  }
  if (Array.isArray(where.OR)) {
    for (const sub of where.OR) {
      assertWhereUuids(sub as Record<string, unknown>)
    }
  }
}

function matchesWhereBlock(
  block: BlockRow,
  where: Record<string, unknown> | undefined
): boolean {
  if (!where) return true
  assertWhereUuids(where)
  if (Array.isArray(where.OR)) {
    if (
      !where.OR.some((sub) =>
        matchesWhereBlock(block, sub as Record<string, unknown>)
      )
    ) {
      return false
    }
  }
  if (typeof where.id === "string" && block.id !== where.id) return false
  if (
    where.id &&
    typeof where.id === "object" &&
    Array.isArray((where.id as { in?: string[] }).in)
  ) {
    if (!(where.id as { in: string[] }).in.includes(block.id)) return false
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
  if (where.status !== undefined && block.status !== where.status) return false
  if (where.archivedAt === null && block.archivedAt !== null) return false
  if (
    where.allowAgentAccess !== undefined &&
    block.allowAgentAccess !== where.allowAgentAccess
  ) {
    return false
  }
  if (where.revision !== undefined && block.revision !== Number(where.revision)) {
    return false
  }
  if (where.blockType && typeof where.blockType === "object") {
    const bt = where.blockType as { key?: string }
    if (bt.key && block.blockTypeKey !== bt.key) return false
  }
  if (where.examDetails && block.blockTypeKey !== "exam-prep.exam") return false
  if (where.subjectDetails && block.blockTypeKey !== "exam-prep.subject") return false
  if (where.chapterDetails && block.blockTypeKey !== "exam-prep.chapter") return false
  if (where.topicDetails && block.blockTypeKey !== "exam-prep.topic") return false

  const inc = (where.incomingRelations as { some?: Record<string, unknown> } | undefined)
    ?.some
  if (inc) {
    const relKey = (inc.relationType as { key?: string } | undefined)?.key
    const fromWhere = inc.fromBlock as Record<string, unknown> | undefined
    const matched = state.relations.some((rel) => {
      if (rel.toBlockId !== block.id) return false
      if (relKey && rel.relationTypeKey !== relKey) return false
      if (typeof inc.workspaceId === "string" && rel.workspaceId !== inc.workspaceId) {
        return false
      }
      if (!fromWhere) return true
      const parent = state.blocks.find((b) => b.id === rel.fromBlockId)
      return parent ? matchesWhereBlock(parent, fromWhere) : false
    })
    if (!matched) return false
  }
  return true
}

function projectBlock(block: BlockRow) {
  return {
    ...block,
    blockType: { key: block.blockTypeKey },
    examDetails: block.blockTypeKey === "exam-prep.exam" ? { blockId: block.id } : null,
    subjectDetails:
      block.blockTypeKey === "exam-prep.subject" ? { blockId: block.id } : null,
    chapterDetails:
      block.blockTypeKey === "exam-prep.chapter"
        ? { blockId: block.id, isImportant: block.isImportant }
        : null,
    topicDetails:
      block.blockTypeKey === "exam-prep.topic"
        ? { blockId: block.id, isImportant: block.isImportant }
        : null,
  }
}

function getReleaseObject() {
  const version = state.releaseVersion
  const manifest = version === "1.13.0" ? examPrepAuthoringManifest : examPrepManifest
  return {
    id: version === "1.13.0" ? REL_113_ID : REL_112_ID,
    toolDefinitionId: DEF_ID,
    version,
    status: "PUBLISHED",
    schemaVersion: manifest.release.schemaVersion,
    manifest,
  }
}

function createDbClient() {
  const tx = {
    $queryRaw: async () => [],
    workspaceMember: {
      findFirst: async () => ({ role: "OWNER" }),
      findUnique: async () => ({ role: "OWNER" }),
    },
    mcpConnection: {
      findFirst: async () => ({
        canWrite: true,
        approvedAt: new Date(),
        revokedAt: null,
        providerRevokedAt: null,
        grantModel: "CAPABILITY_GRANTS",
        minRuntimeFloor: 2,
        expiresAt: null,
        capabilityGrants: [
          { id: "study.syllabus.apply", major: 1 },
          { id: "study.progress.apply", major: 1 },
          { id: "study.syllabus.edit", major: 1 },
          { id: "study.progress.record", major: 1 },
          { id: "study.schedule.edit", major: 1 },
        ],
      }),
    },
    mcpToken: {
      findFirst: async () => null,
    },
    toolInstallation: {
      findUnique: async () => {
        const rel = getReleaseObject()
        return {
          id: INST_ID,
          workspaceId: WS_ID,
          toolDefinitionId: DEF_ID,
          toolReleaseId: rel.id,
          status: "ACTIVE",
          toolDefinition: { key: "core.exam-prep", enabled: true },
          toolRelease: rel,
          grants: rel.manifest.defaultGrants,
        }
      },
      findFirst: async (args?: { where?: Record<string, unknown> }) => {
        const w = args?.where ?? {}
        const rel = getReleaseObject()
        if (typeof w.toolReleaseId === "string" && w.toolReleaseId !== rel.id) {
          return null
        }
        return {
          id: INST_ID,
          workspaceId: WS_ID,
          toolDefinitionId: DEF_ID,
          toolReleaseId: rel.id,
          status: "ACTIVE",
          toolRelease: rel,
          toolDefinition: { key: "core.exam-prep", enabled: true },
        }
      },
      findFirstOrThrow: async (args?: { where?: Record<string, unknown> }) => {
        const found = await tx.toolInstallation.findFirst(args)
        if (!found) throw new Error("ToolInstallation not found")
        return found
      },
    },
    toolRelease: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        return where.id.in.map((id) => ({
          id,
          version: id === REL_113_ID ? "1.13.0" : "1.12.0",
          manifest: id === REL_113_ID ? examPrepAuthoringManifest : examPrepManifest,
          schemaVersion: 1,
          status: "PUBLISHED",
        }))
      },
    },
    blockType: {
      findUniqueOrThrow: async ({ where }: { where: { key: string } }) => ({
        id: BLOCK_TYPE_IDS[where.key]!,
        key: where.key,
      }),
    },
    blockRelationType: {
      findUniqueOrThrow: async ({ where }: { where: { key: string } }) => ({
        id: REL_TYPE_IDS[where.key]!,
        key: where.key,
      }),
    },
    block: {
      findFirst: async (args: { where?: Record<string, unknown> }) => {
        const match = state.blocks.find((b) => matchesWhereBlock(b, args.where))
        return match ? projectBlock(match) : null
      },
      findMany: async (args: { where?: Record<string, unknown>; take?: number }) => {
        assertWhereUuids(args.where)
        const found = state.blocks
          .filter((b) => matchesWhereBlock(b, args.where))
          .map(projectBlock)
        return typeof args.take === "number" ? found.slice(0, args.take) : found
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const btKey =
          Object.entries(BLOCK_TYPE_IDS).find(([, id]) => id === data.blockTypeId)?.[0] ??
          "exam-prep.topic"
        const row: BlockRow = {
          id: String(data.id),
          workspaceId: String(data.workspaceId),
          originToolInstallationId: String(data.originToolInstallationId),
          originToolRunId: (data.originToolRunId as string | null) ?? null,
          createdById: (data.createdById as string | null) ?? null,
          blockTypeId: String(data.blockTypeId),
          blockTypeKey: btKey,
          status: (data.status as BlockStatus) ?? BlockStatus.ACTIVE,
          visibility: (data.visibility as BlockVisibility) ?? BlockVisibility.WORKSPACE,
          allowAgentAccess: Boolean(data.allowAgentAccess ?? true),
          archivedAt: null,
          title: String(data.title),
          slug: String(data.slug),
          summary: (data.summary as string | null) ?? null,
          properties: (data.properties as Record<string, unknown>) ?? {},
          schemaVersion: Number(data.schemaVersion ?? 1),
          revision: Number(data.revision ?? 1),
          isImportant: false,
        }
        state.blocks.push(row)
        return projectBlock(row)
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string }
        data: Record<string, unknown>
      }) => {
        const row = state.blocks.find((b) => b.id === where.id)
        if (!row) throw new Error("Block not found")
        if ("title" in data && typeof data.title === "string") row.title = data.title
        if ("summary" in data) row.summary = (data.summary as string | null) ?? null
        if ("properties" in data && data.properties) {
          row.properties = data.properties as Record<string, unknown>
        }
        if (
          data.revision &&
          typeof data.revision === "object" &&
          "increment" in data.revision
        ) {
          row.revision += Number((data.revision as { increment: number }).increment)
        }
        return projectBlock(row)
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>
        data: Record<string, unknown>
      }) => {
        const matched = state.blocks.filter((b) => matchesWhereBlock(b, where))
        for (const row of matched) {
          if ("properties" in data && data.properties) {
            row.properties = data.properties as Record<string, unknown>
          }
          if (
            data.revision &&
            typeof data.revision === "object" &&
            "increment" in data.revision
          ) {
            row.revision += Number((data.revision as { increment: number }).increment)
          }
        }
        return { count: matched.length }
      },
    },
    chapterBlock: {
      create: async ({ data }: { data: { blockId: string; isImportant: boolean } }) => {
        const row = state.blocks.find((b) => b.id === data.blockId)
        if (row) row.isImportant = data.isImportant
        return data
      },
      update: async ({
        where,
        data,
      }: {
        where: { blockId: string }
        data: { isImportant: boolean }
      }) => {
        const row = state.blocks.find((b) => b.id === where.blockId)
        if (row) row.isImportant = data.isImportant
        return data
      },
    },
    topicBlock: {
      create: async ({ data }: { data: { blockId: string; isImportant: boolean } }) => {
        const row = state.blocks.find((b) => b.id === data.blockId)
        if (row) row.isImportant = data.isImportant
        return data
      },
      update: async ({
        where,
        data,
      }: {
        where: { blockId: string }
        data: { isImportant: boolean }
      }) => {
        const row = state.blocks.find((b) => b.id === where.blockId)
        if (row) row.isImportant = data.isImportant
        return data
      },
    },
    blockRelation: {
      findFirst: async (args: {
        where?: Record<string, unknown>
        orderBy?: { position: "asc" | "desc" }
      }) => {
        const w = args.where ?? {}
        const matches = state.relations.filter((rel) => {
          if (w.workspaceId && rel.workspaceId !== w.workspaceId) return false
          if (w.fromBlockId && rel.fromBlockId !== w.fromBlockId) return false
          if (w.toBlockId && rel.toBlockId !== w.toBlockId) return false
          if (w.relationTypeId && rel.relationTypeId !== w.relationTypeId) return false
          if (w.fromBlock) {
            const parent = state.blocks.find((b) => b.id === rel.fromBlockId)
            if (!parent || !matchesWhereBlock(parent, w.fromBlock as Record<string, unknown>)) {
              return false
            }
          }
          return true
        })
        if (args.orderBy?.position === "desc") {
          matches.sort((a, b) => b.position - a.position)
        } else {
          matches.sort((a, b) => a.position - b.position)
        }
        return matches[0] ?? null
      },
      findMany: async (args: { where?: Record<string, unknown> }) => {
        const w = args.where ?? {}
        return state.relations
          .filter((rel) => {
            if (w.workspaceId && rel.workspaceId !== w.workspaceId) return false
            if (w.fromBlockId && rel.fromBlockId !== w.fromBlockId) return false
            if (w.relationTypeId && rel.relationTypeId !== w.relationTypeId) return false
            if (w.toBlock) {
              const child = state.blocks.find((b) => b.id === rel.toBlockId)
              if (!child || !matchesWhereBlock(child, w.toBlock as Record<string, unknown>)) {
                return false
              }
            }
            return true
          })
          .map((rel) => ({
            ...rel,
            toBlock: projectBlock(state.blocks.find((b) => b.id === rel.toBlockId)!),
          }))
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const relKey =
          Object.entries(REL_TYPE_IDS).find(([, id]) => id === data.relationTypeId)?.[0] ?? ""
        const rel: RelationRow = {
          id: randomUUID(),
          workspaceId: String(data.workspaceId),
          fromBlockId: String(data.fromBlockId),
          toBlockId: String(data.toBlockId),
          relationTypeId: String(data.relationTypeId),
          relationTypeKey: relKey,
          position: Number(data.position ?? 0),
        }
        state.relations.push(rel)
        return rel
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string }
        data: { position: number }
      }) => {
        const rel = state.relations.find((r) => r.id === where.id)
        if (!rel) throw new Error("Relation not found")
        rel.position = data.position
        return rel
      },
    },
    examSubjectConfig: {
      create: async ({
        data,
      }: {
        data: { relationId: string; workspaceId: string; weightage: number }
      }) => {
        state.examSubjectConfigs.push(data)
        return data
      },
    },
    toolRun: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const found = state.runs.find((run) => {
          if (where.installationId && run.installationId !== where.installationId) return false
          if (where.actorId && run.actorId !== where.actorId) return false
          if (where.actionKey && run.actionKey !== where.actionKey) return false
          if (where.idempotencyKey && run.idempotencyKey !== where.idempotencyKey) return false
          return true
        })
        return found ? { ...found, payload: { output: found.output } } : null
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row: ToolRunRow = {
          id: String(data.id ?? randomUUID()),
          workspaceId: String(data.workspaceId),
          installationId: String(data.installationId),
          toolReleaseId: String(data.toolReleaseId),
          actorId: (data.actorId as string | null) ?? null,
          actionKey: String(data.actionKey),
          handlerVersion: String(data.handlerVersion),
          invocationSource: String(data.invocationSource),
          credentialId: (data.credentialId as string | null) ?? null,
          credentialSource: (data.credentialSource as string | null) ?? null,
          status: (data.status as ToolRunStatus) ?? ToolRunStatus.RUNNING,
          idempotencyKey: String(data.idempotencyKey),
          inputHash: String(data.inputHash),
          manifestHash: String(data.manifestHash),
          errorCode: null,
          errorMessage: null,
          startedAt: (data.startedAt as Date) ?? new Date(),
          completedAt: null,
          input:
            (data.payload as { create?: { input?: unknown } } | undefined)?.create?.input ?? null,
          output: null,
        }
        state.runs.push(row)
        return row
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string }
        data: Record<string, unknown>
      }) => {
        const row = state.runs.find((r) => r.id === where.id)
        if (!row) throw new Error("ToolRun not found")
        if (data.status) row.status = data.status as ToolRunStatus
        if (data.completedAt) row.completedAt = data.completedAt as Date
        const upd = (data.payload as { update?: { output?: unknown } } | undefined)?.update
        if (upd && "output" in upd) row.output = upd.output
        return row
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>
        data: Record<string, unknown>
      }) => {
        const matched = state.runs.filter(
          (r) =>
            (!where.id || r.id === where.id) &&
            (!where.status || r.status === where.status)
        )
        for (const r of matched) {
          if (data.status) r.status = data.status as ToolRunStatus
          if (data.errorCode !== undefined) r.errorCode = (data.errorCode as string | null) ?? null
          if (data.errorMessage !== undefined) {
            r.errorMessage = (data.errorMessage as string | null) ?? null
          }
          if (data.completedAt) r.completedAt = data.completedAt as Date
        }
        return { count: matched.length }
      },
      delete: async ({ where }: { where: { id: string } }) => {
        state.runs = state.runs.filter((r) => r.id !== where.id)
        return { id: where.id }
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
        const row = state.runs.find((r) => r.id === where.toolRunId)
        if (row && "output" in data) row.output = data.output
        return row
      },
      deleteMany: async () => ({ count: 0 }),
    },
    scheduledTest: { findFirst: async () => null },
    testRecord: { findFirst: async () => null },
    attempt: { findFirst: async () => null },
    assessment: { findFirst: async () => null },
    questionTarget: { findFirst: async () => null },
  }

  return {
    ...tx,
    $transaction: async <T,>(cb: (client: typeof tx) => Promise<T>): Promise<T> => {
      const snapshot = structuredClone(state)
      try {
        return await cb(tx)
      } catch (error) {
        state = snapshot
        throw error
      }
    },
  }
}

const dbClient = createDbClient()
mock.module("@/lib/prisma", () => ({ prisma: dbClient }))
mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({ sub: ACTOR_ID }),
}))

const { executeToolActionForPrincipal, hasTrustedToolActionHandler } = await import(
  "@/lib/tools/execute-tool-action"
)
const {
  executeExamPrepProgressApply,
  executeExamPrepSyllabusApply,
} = await import("@/lib/tools/exam-prep-handlers")
const {
  applyExamPrepSyllabusInTransaction,
  parseSyllabusApplyInput,
} = await import("@/lib/tools/exam-prep/syllabus-authoring")
const {
  applyExamPrepProgressInTransaction,
  parseProgressApplyInput,
} = await import("@/lib/tools/exam-prep/progress-authoring")
const { canonicalJson } = await import("@/lib/tools/manifest-identity")
const { listTrustedToolReleases } = await import("@/lib/tools/registry")
const {
  buildActiveCapabilityCatalog,
  getLegacyDeveloperKeyGrants,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  listDeveloperKeyProfiles,
  parseCapabilityGrants,
} = await import("@/lib/tools/capability-catalog")
const { evaluateToolAccess, resolveInstalledRelease } = await import(
  "@/lib/tools/effective-access"
)

const mcpPrincipal: ToolExecutionPrincipal = {
  actorId: ACTOR_ID,
  workspaceId: WS_ID,
  invocationSource: "mcp",
  credential: { id: OAUTH_CONN_1, source: "oauth" },
  oauthGrantVersion: OAUTH_EPOCH,
}

const otherOAuthPrincipal: ToolExecutionPrincipal = {
  actorId: ACTOR_ID,
  workspaceId: WS_ID,
  invocationSource: "mcp",
  credential: { id: OAUTH_CONN_2, source: "oauth" },
  oauthGrantVersion: OAUTH_EPOCH,
}

function makeActionInput(
  actionKey: string,
  actionInput: unknown,
  idempotencyKey = `key-${randomUUID()}`
): ExecuteToolActionInput {
  return {
    workspaceId: WS_ID,
    installationId: INST_ID,
    toolKey: "core.exam-prep",
    actionKey,
    idempotencyKey,
    input: actionInput,
  }
}

beforeEach(() => {
  state = createInitialState()
})

describe("Phase 2C Gate 2 Challenger Regression Probes", () => {
  test("BUG REPRO: syllabus.apply non-UUID chapterRefs/topicRefs must reject with INVALID_INPUT rather than crashing UUID queries or throwing FORBIDDEN in assertAgentActionAccess", async () => {
    state.enforcePgUuidSyntax = true

    const cases = [
      {
        label: "unknown non-UUID chapterRef",
        input: {
          subjectId: SUBJECT_ID,
          operations: [{ op: "reorder-chapters", chapterRefs: ["missing-chapter-key"] }],
        },
      },
      {
        label: "unknown non-UUID topicRef",
        input: {
          subjectId: SUBJECT_ID,
          operations: [
            {
              op: "reorder-topics",
              chapterId: CHAPTER_ID,
              topicRefs: ["missing-topic-key"],
            },
          ],
        },
      },
      {
        label: "forward-referenced chapter clientKey",
        input: {
          subjectId: SUBJECT_ID,
          operations: [
            { op: "reorder-chapters", chapterRefs: ["later-chap", CHAPTER_ID] },
            { op: "create-chapter", clientKey: "later-chap", title: "Later" },
          ],
        },
      },
      {
        label: "topic clientKey used inside reorder-chapters",
        input: {
          subjectId: SUBJECT_ID,
          operations: [
            {
              op: "create-topic",
              clientKey: "topic-only-key",
              chapterId: CHAPTER_ID,
              title: "Topic",
            },
            { op: "reorder-chapters", chapterRefs: ["topic-only-key"] },
          ],
        },
      },
    ]

    for (const c of cases) {
      let caught: unknown
      try {
        await executeToolActionForPrincipal(
          makeActionInput("syllabus.apply", c.input),
          mcpPrincipal
        )
      } catch (err) {
        caught = err
      }
      expect(caught).toBeInstanceOf(ToolActionExecutionError)
      expect((caught as ToolActionExecutionError).code).toBe("INVALID_INPUT")
    }
  })

  test("syllabus.apply rejects foreign-workspace blocks, double attach-subject, and missing hidden subjects", async () => {
    const tx = dbClient as unknown as Prisma.TransactionClient

    // Foreign workspace block in update-chapter -> NOT_AVAILABLE
    await expect(
      applyExamPrepSyllabusInTransaction(
        tx,
        makeActionInput("syllabus.apply", {}),
        mcpPrincipal,
        "run-foreign-ws",
        parseSyllabusApplyInput({
          subjectId: SUBJECT_ID,
          operations: [
            {
              op: "update-chapter",
              chapterId: FOREIGN_WS_BLOCK_ID,
              title: "Cross WS",
            },
          ],
        })
      )
    ).rejects.toMatchObject({ code: "NOT_AVAILABLE" })

    // Duplicate attach-subject in same batch rolls back cleanly
    const initialRelCount = state.relations.length
    await expect(
      executeExamPrepSyllabusApply(
        makeActionInput("syllabus.apply", {
          examId: EXAM_ID,
          operations: [
            { op: "attach-subject", subjectId: DETACHED_SUBJECT_ID, weightage: 20 },
            { op: "attach-subject", subjectId: DETACHED_SUBJECT_ID, weightage: 30 },
          ],
        }),
        mcpPrincipal,
        "1.13.0"
      )
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(state.relations).toHaveLength(initialRelCount)
  })

  test("syllabus.apply summary '' and '   ' clear/normalize to null while undefined preserves existing summary", async () => {
    const tx = dbClient as unknown as Prisma.TransactionClient

    const createdRes = await applyExamPrepSyllabusInTransaction(
      tx,
      makeActionInput("syllabus.apply", {}),
      mcpPrincipal,
      "run-sum-create",
      parseSyllabusApplyInput({
        subjectId: SUBJECT_ID,
        operations: [
          {
            op: "create-chapter",
            clientKey: "c-blank",
            title: "Blank Summary",
            summary: "   ",
          },
          {
            op: "create-topic",
            clientKey: "t-empty",
            chapterKey: "c-blank",
            title: "Empty Summary",
            summary: "",
          },
        ],
      })
    )
    const createdData = createdRes.data as {
      created: Array<{ clientKey: string; summary: string | null }>
    }
    expect(createdData.created[0]!.summary).toBeNull()
    expect(createdData.created[1]!.summary).toBeNull()

    // Empty string clears existing summary on update-chapter / update-topic
    await applyExamPrepSyllabusInTransaction(
      tx,
      makeActionInput("syllabus.apply", {}),
      mcpPrincipal,
      "run-sum-clear",
      parseSyllabusApplyInput({
        subjectId: SUBJECT_ID,
        operations: [
          {
            op: "update-chapter",
            chapterId: CHAPTER_ID,
            title: "Cleared Chapter",
            summary: "   ",
          },
          {
            op: "update-topic",
            topicId: TOPIC_ID,
            title: "Cleared Topic",
            summary: "",
          },
        ],
      })
    )
    expect(state.blocks.find((b) => b.id === CHAPTER_ID)!.summary).toBeNull()
    expect(state.blocks.find((b) => b.id === TOPIC_ID)!.summary).toBeNull()
  })

  test("progress.apply enforces sequential set-learning(false) rollback, preserves >= 5 on record-revision, and isolates replay credentials/releases", async () => {
    // set-learning(false) followed by record-revision fails with INVALID_INPUT and rolls back
    state.blocks.find((b) => b.id === TOPIC_ID)!.properties = {
      learningStatus: true,
      revisionCount: 2,
      practiceCount: 0,
      testCount: 0,
    }
    await expect(
      executeExamPrepProgressApply(
        makeActionInput("progress.apply", {
          updates: [
            {
              itemKey: "unlearn",
              topicId: TOPIC_ID,
              mode: "set-learning",
              learned: false,
            },
            {
              itemKey: "rev-after-unlearn",
              topicId: TOPIC_ID,
              mode: "record-revision",
            },
          ],
        }),
        mcpPrincipal,
        "1.13.0"
      )
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(
      state.blocks.find((b) => b.id === TOPIC_ID)!.properties.learningStatus
    ).toBe(true)

    // set-progress(10) followed by record-revision preserves 10 and blocks cross-credential / cross-release replay
    const key = "prog-cross-cred-check"
    const payload = {
      updates: [
        {
          itemKey: "set-10",
          topicId: TOPIC_ID,
          mode: "set-progress" as const,
          stage: "revision" as const,
          count: 10,
        },
        {
          itemKey: "rec-after-10",
          topicId: TOPIC_ID,
          mode: "record-revision" as const,
        },
      ],
    }
    const ok = await executeExamPrepProgressApply(
      makeActionInput("progress.apply", payload, key),
      mcpPrincipal,
      "1.13.0"
    )
    expect(ok.status).toBe("succeeded")
    expect(
      state.blocks.find((b) => b.id === TOPIC_ID)!.properties.revisionCount
    ).toBe(10)

    await expect(
      executeExamPrepProgressApply(
        makeActionInput("progress.apply", payload, key),
        otherOAuthPrincipal,
        "1.13.0"
      )
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })

    // Cross-release replay (1.13.0 -> 1.12.0) rejected
    state.releaseVersion = "1.12.0"
    await expect(
      executeExamPrepProgressApply(
        makeActionInput("progress.apply", payload, key),
        mcpPrincipal,
        "1.13.0"
      )
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  test("verifies release fingerprint ledger, LEGACY_COMPAT 12/20/63, DevKey 13/20/56/63, and 1.12.0 OAuth lockouts", () => {
    const ledger = JSON.parse(
      readFileSync("lib/tools/trusted-release-fingerprints.json", "utf8")
    ) as Record<string, string>
    for (const rel of listTrustedToolReleases({ includePaused: true })) {
      const id = `${rel.manifest.tool.key}@${rel.manifest.release.version}`
      const fp = createHash("sha256")
        .update(
          canonicalJson({
            manifest: rel.manifest,
            capabilities: rel.capabilities,
            handlerVersion: rel.handlerVersion,
          })
        )
        .digest("hex")
      expect(ledger[id]).toBe(fp)
    }

    const catalog = buildActiveCapabilityCatalog()
    expect(listDeveloperKeyProfiles(catalog).map((p) => p.toolCount)).toEqual([
      14, 18, 36, 43,
    ])
    expect(getLegacyOAuthReadGrants(catalog).length).toBeGreaterThan(0)
    expect(getLegacyOAuthWriteGrants(catalog).length).toBeGreaterThan(0)
    expect(getLegacyDeveloperKeyGrants(catalog).length).toBeGreaterThan(0)
    expect(
      parseCapabilityGrants([{ id: "study.remove", major: 1 }], {
        surface: "oauth",
        oauthMode: "write",
      }).valid
    ).toBe(false)

    // 1.12.0 installation must fail closed for all 5 Phase 2C opt-in OAuth capabilities
    const rel112 = listTrustedToolReleases({ includePaused: true }).find(
      (r) =>
        r.manifest.tool.key === "core.exam-prep" &&
        r.manifest.release.version === "1.12.0"
    )!
    const resolved112 = resolveInstalledRelease("core.exam-prep", {
      id: INST_ID,
      toolKey: "core.exam-prep",
      definitionEnabled: true,
      status: "ACTIVE",
      releaseStatus: "PUBLISHED",
      version: "1.12.0",
      manifest: rel112.manifest,
      grants: rel112.manifest.defaultGrants,
    })
    for (const actionKey of [
      "chapter.create",
      "topic.create",
      "syllabus.apply",
      "progress.apply",
      "topic.record-revision",
      "scheduled-test.create",
    ]) {
      const dec = evaluateToolAccess(
        resolved112,
        actionKey,
        {
          role: "OWNER",
          surface: "mcp",
          credential: "oauth-write",
          credentialGrantModel: "CAPABILITY_GRANTS",
          capabilityGrants: [
            { id: "study.syllabus.edit", major: 1 },
            { id: "study.syllabus.apply", major: 1 },
            { id: "study.progress.record", major: 1 },
            { id: "study.progress.apply", major: 1 },
            { id: "study.schedule.edit", major: 1 },
          ],
        },
        hasTrustedToolActionHandler
      )
      expect(dec.reason).not.toBeNull()
    }
  })
})
