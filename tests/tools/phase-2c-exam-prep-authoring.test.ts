// @ts-expect-error Bun supplies this module in test runs.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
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
mock.module("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/integrations/consent",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {
    throw new Error("redirect")
  },
  notFound: () => {
    throw new Error("notFound")
  },
}))
mock.module("@/lib/mcp/oauth/connection-actions", () => ({
  decideMcpOAuthConsent: async () => ({ status: "idle" as const }),
  switchConsentAccount: async () => undefined,
}))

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
  memberRole: "OWNER" | "EDITOR" | "VIEWER"
  installationStatus: "ACTIVE" | "DISABLED"
  releaseVersion: string
  releaseStatus: "PUBLISHED" | "DEPRECATED"
  examBlockUpdates: number
  failNextBlockUpdate: boolean
  blockUpdateCountCalls: number
  forbiddenDomainTouches: string[]
}

const WS_ID = "11111111-1111-4111-8111-111111111111"
const INST_ID = "22222222-2222-4222-8222-222222222222"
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
const OTHER_TOPIC_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff"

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
      makeBlock(OTHER_TOPIC_ID, "exam-prep.topic", "Foreign Topic", {
        properties: {
          learningStatus: true,
          revisionCount: 2,
          practiceCount: 1,
          testCount: 0,
        },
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
      {
        id: "rel-6",
        workspaceId: WS_ID,
        fromBlockId: OTHER_CHAPTER_ID,
        toBlockId: OTHER_TOPIC_ID,
        relationTypeId: REL_TYPE_IDS["exam-prep.chapter-has-topic"]!,
        relationTypeKey: "exam-prep.chapter-has-topic",
        position: 0,
      },
    ],
    examSubjectConfigs: [],
    runs: [],
    memberRole: "OWNER",
    installationStatus: "ACTIVE",
    releaseVersion: "1.13.0",
    releaseStatus: "PUBLISHED",
    examBlockUpdates: 0,
    failNextBlockUpdate: false,
    blockUpdateCountCalls: 0,
    forbiddenDomainTouches: [],
  }
}

let state: MemoryState = createInitialState()

function cloneSnapshot(s: MemoryState): MemoryState {
  return structuredClone(s)
}

const { examPrepManifest } = await import(
  "@/lib/tools/definitions/exam-prep/manifest"
)
const { examPrepAuthoringManifest } = await import(
  "@/lib/tools/definitions/exam-prep/authoring-manifest"
)
const { examPrepAuthoringCapabilities } = await import(
  "@/lib/tools/definitions/exam-prep/capabilities"
)
const { getTrustedToolRelease, listTrustedToolReleases } = await import(
  "@/lib/tools/registry"
)

function matchesWhereBlock(
  block: BlockRow,
  where: Record<string, unknown> | undefined
): boolean {
  if (!where) return true
  if (Array.isArray(where.OR)) {
    if (!where.OR.some((sub) => matchesWhereBlock(block, sub as Record<string, unknown>))) {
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
  if (where.originToolInstallation && state.installationStatus !== "ACTIVE") {
    return false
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
    status: state.releaseStatus,
    schemaVersion: manifest.release.schemaVersion,
    manifest,
  }
}

function createTxClient() {
  const tx = {
    workspaceMember: {
      findFirst: async () => ({ role: state.memberRole }),
      findUnique: async () => ({ role: state.memberRole }),
    },
    toolInstallation: {
      findFirst: async (args?: { where?: Record<string, unknown> }) => {
        const w = args?.where ?? {}
        if (state.installationStatus !== "ACTIVE" && w.status === "ACTIVE") {
          return null
        }
        const rel = getReleaseObject()
        if (w.toolRelease && state.releaseStatus !== "PUBLISHED") return null
        if (
          typeof w.toolReleaseId === "string" &&
          w.toolReleaseId !== rel.id
        ) {
          return null
        }
        return {
          id: INST_ID,
          workspaceId: WS_ID,
          toolDefinitionId: DEF_ID,
          toolReleaseId: rel.id,
          status: state.installationStatus,
          toolRelease: rel,
          toolDefinition: { key: "core.exam-prep", enabled: true },
        }
      },
      findFirstOrThrow: async (args?: { where?: Record<string, unknown> }) => {
        const found = await tx.toolInstallation.findFirst(args)
        if (!found) throw new Error("ToolInstallation not found")
        return found
      },
      findUniqueOrThrow: async () => {
        const rel = getReleaseObject()
        return {
          id: INST_ID,
          workspaceId: WS_ID,
          toolDefinitionId: DEF_ID,
          toolReleaseId: rel.id,
          status: state.installationStatus,
          toolRelease: rel,
        }
      },
    },
    toolRelease: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const rel = getReleaseObject()
        if (where.id === REL_113_ID) {
          return {
            id: REL_113_ID,
            version: "1.13.0",
            manifest: examPrepAuthoringManifest,
            status: state.releaseStatus,
          }
        }
        if (where.id === REL_112_ID) {
          return {
            id: REL_112_ID,
            version: "1.12.0",
            manifest: examPrepManifest,
            status: state.releaseStatus,
          }
        }
        return rel
      },
    },
    blockType: {
      findUniqueOrThrow: async ({
        where,
      }: {
        where: { key: string }
      }) => ({
        id: BLOCK_TYPE_IDS[where.key]!,
        key: where.key,
      }),
    },
    blockRelationType: {
      findUniqueOrThrow: async ({
        where,
      }: {
        where: { key: string }
      }) => ({
        id: REL_TYPE_IDS[where.key]!,
        key: where.key,
      }),
    },
    block: {
      findFirst: async (args: { where?: Record<string, unknown> }) => {
        const match = state.blocks.find((b) => matchesWhereBlock(b, args.where))
        return match ? projectBlock(match) : null
      },
      findFirstOrThrow: async (args: { where?: Record<string, unknown> }) => {
        const match = await tx.block.findFirst(args)
        if (!match) throw new Error("Block not found")
        return match
      },
      findMany: async (args: {
        where?: Record<string, unknown>
        take?: number
      }) => {
        const found = state.blocks
          .filter((b) => matchesWhereBlock(b, args.where))
          .map(projectBlock)
        return typeof args.take === "number" ? found.slice(0, args.take) : found
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const btKey =
          Object.entries(BLOCK_TYPE_IDS).find(
            ([, id]) => id === data.blockTypeId
          )?.[0] ?? "exam-prep.topic"
        const row: BlockRow = {
          id: String(data.id),
          workspaceId: String(data.workspaceId),
          originToolInstallationId: String(data.originToolInstallationId),
          originToolRunId: (data.originToolRunId as string | null) ?? null,
          createdById: (data.createdById as string | null) ?? null,
          blockTypeId: String(data.blockTypeId),
          blockTypeKey: btKey,
          status: (data.status as BlockStatus) ?? BlockStatus.ACTIVE,
          visibility:
            (data.visibility as BlockVisibility) ?? BlockVisibility.WORKSPACE,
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
        if ("title" in data && typeof data.title === "string") {
          row.title = data.title
        }
        if ("summary" in data) {
          row.summary = (data.summary as string | null) ?? null
        }
        if ("allowAgentAccess" in data && typeof data.allowAgentAccess === "boolean") {
          row.allowAgentAccess = data.allowAgentAccess
        }
        if ("visibility" in data && data.visibility) {
          row.visibility = data.visibility as BlockVisibility
        }
        if ("properties" in data && data.properties) {
          row.properties = data.properties as Record<string, unknown>
        }
        if (
          data.revision &&
          typeof data.revision === "object" &&
          "increment" in data.revision
        ) {
          row.revision += Number(
            (data.revision as { increment: number }).increment
          )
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
        state.blockUpdateCountCalls += 1
        if (state.failNextBlockUpdate) {
          state.failNextBlockUpdate = false
          return { count: 0 }
        }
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
            row.revision += Number(
              (data.revision as { increment: number }).increment
            )
          }
        }
        return { count: matched.length }
      },
    },
    chapterBlock: {
      create: async ({
        data,
      }: {
        data: { blockId: string; isImportant: boolean }
      }) => {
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
      create: async ({
        data,
      }: {
        data: { blockId: string; isImportant: boolean }
      }) => {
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
    examBlock: {
      update: async () => {
        state.examBlockUpdates += 1
        return {}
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
          if (w.relationTypeId && rel.relationTypeId !== w.relationTypeId) {
            return false
          }
          if (
            w.relationType &&
            typeof w.relationType === "object" &&
            (w.relationType as { key?: string }).key !== rel.relationTypeKey
          ) {
            return false
          }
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
            if (w.relationTypeId && rel.relationTypeId !== w.relationTypeId) {
              return false
            }
            if (w.toBlock) {
              const child = state.blocks.find((b) => b.id === rel.toBlockId)
              if (!child || !matchesWhereBlock(child, w.toBlock as Record<string, unknown>)) {
                return false
              }
            }
            return true
          })
          .map((rel) => {
            const child = state.blocks.find((b) => b.id === rel.toBlockId)
            return {
              ...rel,
              toBlock: child ? projectBlock(child) : null,
            }
          })
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const relKey =
          Object.entries(REL_TYPE_IDS).find(
            ([, id]) => id === data.relationTypeId
          )?.[0] ?? ""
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
          if (where.installationId && run.installationId !== where.installationId) {
            return false
          }
          if (where.actorId && run.actorId !== where.actorId) return false
          if (where.actionKey && run.actionKey !== where.actionKey) return false
          if (where.idempotencyKey && run.idempotencyKey !== where.idempotencyKey) {
            return false
          }
          return true
        })
        if (!found) return null
        return {
          ...found,
          payload: { output: found.output },
        }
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
            (data.payload as { create?: { input?: unknown } } | undefined)?.create
              ?.input ?? null,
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
        const upd = (data.payload as { update?: { output?: unknown } } | undefined)
          ?.update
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
          if (data.errorCode !== undefined) {
            r.errorCode = (data.errorCode as string | null) ?? null
          }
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
    attempt: {
      findFirst: async () => {
        state.forbiddenDomainTouches.push("attempt")
        return null
      },
      updateMany: async () => {
        state.forbiddenDomainTouches.push("attempt")
        return { count: 0 }
      },
    },
    attemptResponse: {
      create: async () => {
        state.forbiddenDomainTouches.push("attemptResponse")
        return {}
      },
    },
    topicProgress: {
      upsert: async () => {
        state.forbiddenDomainTouches.push("topicProgress")
        return {}
      },
    },
    assessmentGradingJob: {
      create: async () => {
        state.forbiddenDomainTouches.push("assessmentGradingJob")
        return {}
      },
    },
    assessment: { findFirst: async () => null },
    questionTarget: { findFirst: async () => null },
  }
  return tx
}

mock.module("@/lib/prisma", () => ({
  prisma: {
    $transaction: async <T,>(
      cb: (tx: ReturnType<typeof createTxClient>) => Promise<T>
    ): Promise<T> => {
      const snapshot = cloneSnapshot(state)
      try {
        return await cb(createTxClient())
      } catch (error) {
        state = snapshot
        throw error
      }
    },
  },
}))

const {
  applyExamPrepSyllabusInTransaction,
  parseSyllabusApplyInput,
} = await import("@/lib/tools/exam-prep/syllabus-authoring")
const {
  applyExamPrepProgressInTransaction,
  parseProgressApplyInput,
} = await import("@/lib/tools/exam-prep/progress-authoring")
const {
  createExamPrepSyllabusItemExecutor,
  executeExamPrepCreateChapter,
  executeExamPrepCreateTopic,
  executeExamPrepProgressApply,
  executeExamPrepReorderChapters,
  executeExamPrepSyllabusApply,
  executeExamPrepTopicRecordRevision,
  executeExamPrepTopicSetLearning,
  executeExamPrepTopicSetProgress,
} = await import("@/lib/tools/exam-prep-handlers")
const { assertAgentActionAccess, assertAgentResultBlockAccess } = await import(
  "@/lib/tools/agent-action-access"
)
const { saveNativeExamSettings } = await import(
  "@/lib/tools/exam-prep/native-exam-settings"
)
const {
  evaluateToolAccess,
  resolveInstalledRelease,
} = await import("@/lib/tools/effective-access")
const {
  getLegacyDeveloperKeyGrants,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  listDeveloperKeyProfiles,
  listOAuthConsentCapabilities,
  parseCapabilityGrants,
} = await import("@/lib/tools/capability-catalog")
const { hasTrustedToolActionHandler } = await import(
  "@/lib/tools/execute-tool-action"
)
const { validateToolActionInput } = await import("@/lib/tools/action-contract")
const { formatMcpToolName } = await import("@/lib/mcp/contracts")
const { ConsentFlow } = await import("@/components/integrations/consent-flow")

const mcpPrincipal: ToolExecutionPrincipal = {
  actorId: ACTOR_ID,
  workspaceId: WS_ID,
  invocationSource: "mcp",
  credential: { id: "cred-1", source: "oauth" },
}

const webPrincipal: ToolExecutionPrincipal = {
  actorId: ACTOR_ID,
  workspaceId: WS_ID,
  invocationSource: "web",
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

describe("Phase 2C Exam Prep Authoring", () => {
  describe("syllabus.apply", () => {
    test("enforces max 50 operations, non-UUID keys, duplicate clientKey, and duplicate expectedRevisions.blockId", () => {
      const fiftyOps = Array.from({ length: 50 }, (_, index) => ({
        op: "create-chapter" as const,
        clientKey: `ch-${index}`,
        title: `Chapter ${index + 1}`,
      }))
      expect(
        parseSyllabusApplyInput({
          examId: EXAM_ID,
          subjectId: SUBJECT_ID,
          operations: fiftyOps,
        }).operations
      ).toHaveLength(50)

      expect(() =>
        parseSyllabusApplyInput({
          examId: EXAM_ID,
          subjectId: SUBJECT_ID,
          operations: [
            ...fiftyOps,
            { op: "create-chapter", clientKey: "ch-50", title: "Chapter 51" },
          ],
        })
      ).toThrow(ToolActionExecutionError)

      expect(
        validateToolActionInput(examPrepAuthoringManifest, "syllabus.apply", {
          examId: EXAM_ID,
          subjectId: SUBJECT_ID,
          operations: [
            ...fiftyOps,
            { op: "create-chapter", clientKey: "ch-50", title: "Chapter 51" },
          ],
        }).success
      ).toBe(false)

      // UUID clientKey and chapterKey rejected.
      for (const badKeyInput of [
        {
          subjectId: SUBJECT_ID,
          operations: [
            { op: "create-chapter", clientKey: randomUUID(), title: "Bad Key" },
          ],
        },
        {
          subjectId: SUBJECT_ID,
          operations: [
            {
              op: "create-topic",
              chapterKey: randomUUID(),
              title: "Bad Chapter Key",
            },
          ],
        },
      ]) {
        expect(() => parseSyllabusApplyInput(badKeyInput)).toThrow(
          expect.objectContaining({ code: "INVALID_INPUT" })
        )
      }

      // Duplicate clientKey rejected.
      expect(() =>
        parseSyllabusApplyInput({
          subjectId: SUBJECT_ID,
          operations: [
            { op: "create-chapter", clientKey: "dup-key", title: "One" },
            { op: "create-chapter", clientKey: "dup-key", title: "Two" },
          ],
        })
      ).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }))

      // Duplicate expectedRevisions.blockId rejected.
      expect(() =>
        parseSyllabusApplyInput({
          subjectId: SUBJECT_ID,
          expectedRevisions: [
            { blockId: CHAPTER_ID, revision: 1 },
            { blockId: CHAPTER_ID, revision: 1 },
          ],
          operations: [
            { op: "update-chapter", chapterId: CHAPTER_ID, title: "Updated" },
          ],
        })
      ).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }))
    })

    test("enforces strict per-op validation rejecting missing or irrelevant fields", () => {
      const invalidOps: unknown[] = [
        // Missing both examId and subjectId
        { operations: [{ op: "create-chapter", title: "No Scope" }] },
        // Irrelevant field chapterKey on create-chapter
        {
          subjectId: SUBJECT_ID,
          operations: [
            { op: "create-chapter", chapterKey: "c1", title: "Irrelevant" },
          ],
        },
        // create-topic with both chapterId and chapterKey
        {
          subjectId: SUBJECT_ID,
          operations: [
            { op: "create-chapter", clientKey: "c1", title: "C1" },
            {
              op: "create-topic",
              chapterId: CHAPTER_ID,
              chapterKey: "c1",
              title: "Both",
            },
          ],
        },
        // create-topic with neither chapterId nor chapterKey
        {
          subjectId: SUBJECT_ID,
          operations: [{ op: "create-topic", title: "Neither" }],
        },
        // update-chapter / update-topic reject empty or whitespace-only titles when supplied
        {
          subjectId: SUBJECT_ID,
          operations: [
            { op: "update-chapter", chapterId: CHAPTER_ID, title: "   " },
          ],
        },
        {
          subjectId: SUBJECT_ID,
          operations: [{ op: "update-topic", topicId: TOPIC_ID, title: "" }],
        },
        // reorder-subjects with irrelevant weightage
        {
          examId: EXAM_ID,
          operations: [
            {
              op: "reorder-subjects",
              subjectIds: [SUBJECT_ID],
              weightage: 50,
            },
          ],
        },
        // whitespace-only title
        {
          subjectId: SUBJECT_ID,
          operations: [{ op: "create-chapter", title: "   " }],
        },
      ]

      for (const candidate of invalidOps) {
        expect(() => parseSyllabusApplyInput(candidate)).toThrow(
          expect.objectContaining({ code: "INVALID_INPUT" })
        )
      }
    })

    test("chains clientKey across chapter creation, topic creation, and reorders within one transaction", async () => {
      const tx = createTxClient() as unknown as Prisma.TransactionClient
      const parsed = parseSyllabusApplyInput({
        examId: EXAM_ID,
        subjectId: SUBJECT_ID,
        expectedRevisions: [{ blockId: SUBJECT_ID, revision: 1 }],
        operations: [
          {
            op: "create-chapter",
            clientKey: "ch-new",
            title: "  Memory Management  ",
            summary: "  Paging and segmentation  ",
            important: true,
          },
          {
            op: "create-topic",
            clientKey: "tp-a",
            chapterKey: "ch-new",
            title: "Virtual Memory",
            important: true,
          },
          {
            op: "create-topic",
            clientKey: "tp-b",
            chapterKey: "ch-new",
            title: "TLB Caching",
            important: false,
          },
          {
            op: "reorder-chapters",
            chapterRefs: ["ch-new", CHAPTER_ID],
          },
          {
            op: "reorder-topics",
            chapterKey: "ch-new",
            topicRefs: ["tp-b", "tp-a"],
          },
        ],
      })

      const result = await applyExamPrepSyllabusInTransaction(
        tx,
        makeActionInput("syllabus.apply", {}),
        mcpPrincipal,
        "run-chain",
        parsed
      )

      expect(result.rootBlockId).toBe(SUBJECT_ID)
      expect(result.createdBlockIds).toHaveLength(3)
      const data = result.data as {
        created: Array<{
          clientKey: string | null
          blockId: string
          kind: string
          parentId: string
          title: string
          summary: string | null
        }>
      }
      const createdChapter = data.created.find((c) => c.clientKey === "ch-new")!
      const topicA = data.created.find((c) => c.clientKey === "tp-a")!
      const topicB = data.created.find((c) => c.clientKey === "tp-b")!
      expect(createdChapter.title).toBe("Memory Management")
      expect(createdChapter.summary).toBe("Paging and segmentation")
      expect(topicA.parentId).toBe(createdChapter.blockId)
      expect(topicB.parentId).toBe(createdChapter.blockId)

      const topicBRel = state.relations.find((r) => r.toBlockId === topicB.blockId)!
      const topicARel = state.relations.find((r) => r.toBlockId === topicA.blockId)!
      expect(topicBRel.position).toBe(0)
      expect(topicARel.position).toBe(1)

      const newChapRel = state.relations.find(
        (r) => r.toBlockId === createdChapter.blockId
      )!
      const oldChapRel = state.relations.find((r) => r.toBlockId === CHAPTER_ID)!
      expect(newChapRel.position).toBe(0)
      expect(oldChapRel.position).toBe(1)
    })

    test("enforces REVISION_CONFLICT, summary undefined-preserve vs null-clear, and non-important topic count cap <= 3", async () => {
      const tx = createTxClient() as unknown as Prisma.TransactionClient

      // Revision conflict on expectedRevisions
      await expect(
        applyExamPrepSyllabusInTransaction(
          tx,
          makeActionInput("syllabus.apply", {}),
          mcpPrincipal,
          "run-rev",
          parseSyllabusApplyInput({
            subjectId: SUBJECT_ID,
            expectedRevisions: [{ blockId: CHAPTER_ID, revision: 99 }],
            operations: [
              { op: "update-chapter", chapterId: CHAPTER_ID, title: "New" },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "REVISION_CONFLICT" })

      // Make TOPIC_ID have counts > 3 and test summary preserve vs clear + cap <= 3
      const topicBlock = state.blocks.find((b) => b.id === TOPIC_ID)!
      topicBlock.properties = {
        learningStatus: true,
        revisionCount: 5,
        practiceCount: 4,
        testCount: 2,
      }

      // 1) summary omitted (undefined) preserves existing summary
      await applyExamPrepSyllabusInTransaction(
        tx,
        makeActionInput("syllabus.apply", {}),
        mcpPrincipal,
        "run-preserve",
        parseSyllabusApplyInput({
          subjectId: SUBJECT_ID,
          operations: [
            {
              op: "update-chapter",
              chapterId: CHAPTER_ID,
              title: "Processes Updated",
            },
            {
              op: "update-topic",
              topicId: TOPIC_ID,
              title: "Scheduling Updated",
              important: false,
            },
          ],
        })
      )
      expect(state.blocks.find((b) => b.id === CHAPTER_ID)!.summary).toBe(
        "Existing chapter summary"
      )
      const updatedTopic = state.blocks.find((b) => b.id === TOPIC_ID)!
      expect(updatedTopic.summary).toBe("Existing topic summary")
      expect(updatedTopic.properties).toMatchObject({
        important: false,
        revisionCount: 3,
        practiceCount: 3,
        testCount: 2,
      })

      // 2) summary: null clears existing summary
      await applyExamPrepSyllabusInTransaction(
        tx,
        makeActionInput("syllabus.apply", {}),
        mcpPrincipal,
        "run-clear",
        parseSyllabusApplyInput({
          subjectId: SUBJECT_ID,
          operations: [
            {
              op: "update-chapter",
              chapterId: CHAPTER_ID,
              title: "Processes Cleared",
              summary: null,
            },
            {
              op: "update-topic",
              topicId: TOPIC_ID,
              title: "Scheduling Cleared",
              summary: null,
            },
          ],
        })
      )
      expect(state.blocks.find((b) => b.id === CHAPTER_ID)!.summary).toBeNull()
      expect(state.blocks.find((b) => b.id === TOPIC_ID)!.summary).toBeNull()
    })

    test("supports partial update-topic and update-chapter patches and echoes updated fields", async () => {
      const tx = createTxClient() as unknown as Prisma.TransactionClient
      const chapterBefore = state.blocks.find((b) => b.id === CHAPTER_ID)!
      const topicBefore = state.blocks.find((b) => b.id === TOPIC_ID)!
      topicBefore.isImportant = true
      topicBefore.properties = {
        learningStatus: true,
        revisionCount: 5,
        practiceCount: 4,
        testCount: 4,
      }
      const originalChapterTitle = chapterBefore.title
      const originalChapterSummary = chapterBefore.summary
      const originalTopicTitle = topicBefore.title
      const originalTopicSummary = topicBefore.summary

      const { examPrepSchemaErgonomicsManifest } = await import(
        "@/lib/tools/definitions/exam-prep/consolidated-manifest"
      )
      expect(
        validateToolActionInput(
          examPrepSchemaErgonomicsManifest,
          "syllabus.apply",
          {
            subjectId: SUBJECT_ID,
            operations: [
              { op: "update-topic", topicId: TOPIC_ID, important: false },
            ],
          }
        ).success
      ).toBe(true)

      const res = await applyExamPrepSyllabusInTransaction(
        tx,
        makeActionInput("syllabus.apply", {}),
        mcpPrincipal,
        "run-partial-patch",
        parseSyllabusApplyInput({
          subjectId: SUBJECT_ID,
          operations: [
            { op: "update-topic", topicId: TOPIC_ID, important: false },
            { op: "update-chapter", chapterId: CHAPTER_ID, important: true },
          ],
        })
      )

      const topicAfter = state.blocks.find((b) => b.id === TOPIC_ID)!
      expect(topicAfter.title).toBe(originalTopicTitle)
      expect(topicAfter.summary).toBe(originalTopicSummary)
      expect(topicAfter.isImportant).toBe(false)
      expect(topicAfter.properties).toMatchObject({
        important: false,
        revisionCount: 3,
        practiceCount: 3,
        testCount: 3,
      })

      const chapterAfter = state.blocks.find((b) => b.id === CHAPTER_ID)!
      expect(chapterAfter.title).toBe(originalChapterTitle)
      expect(chapterAfter.summary).toBe(originalChapterSummary)
      expect(chapterAfter.isImportant).toBe(true)

      expect(res.data).toMatchObject({
        updated: [
          {
            id: TOPIC_ID,
            type: "topic",
            title: originalTopicTitle,
            summary: originalTopicSummary,
            important: false,
            revision: topicAfter.revision,
          },
          {
            id: CHAPTER_ID,
            type: "chapter",
            title: originalChapterTitle,
            summary: originalChapterSummary,
            important: true,
            revision: chapterAfter.revision,
          },
        ],
        touchedBlockIds: [TOPIC_ID, CHAPTER_ID],
      })

      // Explicit summary: null clears summary while preserving title and important
      const cleared = await applyExamPrepSyllabusInTransaction(
        tx,
        makeActionInput("syllabus.apply", {}),
        mcpPrincipal,
        "run-partial-clear",
        parseSyllabusApplyInput({
          subjectId: SUBJECT_ID,
          operations: [
            { op: "update-topic", topicId: TOPIC_ID, summary: null },
          ],
        })
      )
      expect(cleared.data).toMatchObject({
        updated: [
          {
            id: TOPIC_ID,
            type: "topic",
            title: originalTopicTitle,
            summary: null,
            important: false,
          },
        ],
      })
    })

    test("blocks cross-exam/cross-subject containment violations and hidden child reorders", async () => {
      const tx = createTxClient() as unknown as Prisma.TransactionClient

      // Cross-exam subject containment
      await expect(
        applyExamPrepSyllabusInTransaction(
          tx,
          makeActionInput("syllabus.apply", {}),
          mcpPrincipal,
          "run-xexam",
          parseSyllabusApplyInput({
            examId: EXAM_ID,
            operations: [
              { op: "create-chapter", subjectId: OTHER_SUBJECT_ID, title: "X" },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      // Cross-subject topic update when top-level subjectId is fixed
      await expect(
        applyExamPrepSyllabusInTransaction(
          tx,
          makeActionInput("syllabus.apply", {}),
          mcpPrincipal,
          "run-xsubj",
          parseSyllabusApplyInput({
            subjectId: SUBJECT_ID,
            operations: [
              { op: "update-topic", topicId: OTHER_TOPIC_ID, title: "Hijack" },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      // Mismatched examId + subjectId pair
      await expect(
        applyExamPrepSyllabusInTransaction(
          tx,
          makeActionInput("syllabus.apply", {}),
          mcpPrincipal,
          "run-pair",
          parseSyllabusApplyInput({
            examId: EXAM_ID,
            subjectId: OTHER_SUBJECT_ID,
            operations: [
              {
                op: "update-chapter",
                chapterId: OTHER_CHAPTER_ID,
                title: "Mismatch",
              },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      // Hidden child rejection on reorder-chapters, reorder-topics, reorder-subjects
      state.blocks.find((b) => b.id === CHAPTER_ID)!.allowAgentAccess = false
      await expect(
        applyExamPrepSyllabusInTransaction(
          tx,
          makeActionInput("syllabus.apply", {}),
          mcpPrincipal,
          "run-hid-chap",
          parseSyllabusApplyInput({
            subjectId: SUBJECT_ID,
            operations: [
              { op: "reorder-chapters", chapterRefs: [CHAPTER_ID] },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })

      state.blocks.find((b) => b.id === CHAPTER_ID)!.allowAgentAccess = true
      state.blocks.find((b) => b.id === TOPIC_ID)!.allowAgentAccess = false
      await expect(
        applyExamPrepSyllabusInTransaction(
          tx,
          makeActionInput("syllabus.apply", {}),
          mcpPrincipal,
          "run-hid-top",
          parseSyllabusApplyInput({
            subjectId: SUBJECT_ID,
            operations: [
              {
                op: "reorder-topics",
                chapterId: CHAPTER_ID,
                topicRefs: [TOPIC_ID],
              },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })

      state.blocks.find((b) => b.id === TOPIC_ID)!.allowAgentAccess = true
      state.blocks.find((b) => b.id === SUBJECT_ID)!.allowAgentAccess = false
      await expect(
        applyExamPrepSyllabusInTransaction(
          tx,
          makeActionInput("syllabus.apply", {}),
          mcpPrincipal,
          "run-hid-subj",
          parseSyllabusApplyInput({
            examId: EXAM_ID,
            operations: [
              { op: "reorder-subjects", subjectIds: [SUBJECT_ID] },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })
    })

    test("attach-subject grants detached visible subject parity in assertAgentActionAccess and in-batch chapter creation", async () => {
      const tx = createTxClient() as unknown as Prisma.TransactionClient
      const db = tx as unknown as Parameters<typeof assertAgentActionAccess>[0]

      // Detached subject cannot be authored directly via create-chapter without attach-subject first
      await expect(
        assertAgentActionAccess(
          db,
          {
            workspaceId: WS_ID,
            installationId: INST_ID,
            toolKey: "core.exam-prep",
            actionKey: "syllabus.apply",
            input: {
              examId: EXAM_ID,
              operations: [
                {
                  op: "create-chapter",
                  subjectId: DETACHED_SUBJECT_ID,
                  title: "No Ancestry Yet",
                },
              ],
            },
          },
          mcpPrincipal
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })

      // Hidden detached subject cannot be attached via attach-subject
      state.blocks.find((b) => b.id === DETACHED_SUBJECT_ID)!.allowAgentAccess =
        false
      await expect(
        assertAgentActionAccess(
          db,
          {
            workspaceId: WS_ID,
            installationId: INST_ID,
            toolKey: "core.exam-prep",
            actionKey: "syllabus.apply",
            input: {
              examId: EXAM_ID,
              operations: [
                {
                  op: "attach-subject",
                  subjectId: DETACHED_SUBJECT_ID,
                  weightage: 10,
                },
              ],
            },
          },
          mcpPrincipal
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })
      state.blocks.find((b) => b.id === DETACHED_SUBJECT_ID)!.allowAgentAccess =
        true

      // Attaching detached visible subject first enables subsequent create-chapter & reorder-subjects in the same batch
      const attachThenCreate = {
        examId: EXAM_ID,
        operations: [
          {
            op: "attach-subject" as const,
            subjectId: DETACHED_SUBJECT_ID,
            weightage: 25,
          },
          {
            op: "create-chapter" as const,
            subjectId: DETACHED_SUBJECT_ID,
            title: "Attached Chapter",
          },
          {
            op: "reorder-subjects" as const,
            subjectIds: [DETACHED_SUBJECT_ID, SUBJECT_ID],
          },
        ],
      }
      await assertAgentActionAccess(
        db,
        {
          workspaceId: WS_ID,
          installationId: INST_ID,
          toolKey: "core.exam-prep",
          actionKey: "syllabus.apply",
          input: attachThenCreate,
        },
        mcpPrincipal
      )

      const result = await applyExamPrepSyllabusInTransaction(
        tx,
        makeActionInput("syllabus.apply", attachThenCreate),
        mcpPrincipal,
        "run-attach",
        parseSyllabusApplyInput(attachThenCreate)
      )
      expect(result.createdBlockIds).toHaveLength(1)
      expect(state.examSubjectConfigs).toEqual([
        expect.objectContaining({
          workspaceId: WS_ID,
          weightage: 25,
        }),
      ])
    })

    test("rolls back mid-batch failure atomically and enforces assertAgentResultBlockAccess on replay", async () => {
      const initialBlockCount = state.blocks.length
      const initialRelCount = state.relations.length

      // Op 1 creates a chapter, Op 2 fails (hidden/missing topic) -> entire batch rolls back
      await expect(
        executeExamPrepSyllabusApply(
          makeActionInput("syllabus.apply", {
            subjectId: SUBJECT_ID,
            operations: [
              { op: "create-chapter", title: "Should Rollback" },
              {
                op: "update-topic",
                topicId: randomUUID(),
                title: "Missing Topic",
              },
            ],
          }),
          mcpPrincipal,
          "1.13.0"
        )
      ).rejects.toMatchObject({ code: "NOT_AVAILABLE" })

      expect(state.blocks).toHaveLength(initialBlockCount)
      expect(state.relations).toHaveLength(initialRelCount)
      expect(state.runs[0]?.status).toBe(ToolRunStatus.FAILED)

      // Successful execution followed by idempotent replay + hidden block denial
      const idempKey = "syllabus-replay-check"
      const inputPayload = {
        subjectId: SUBJECT_ID,
        operations: [
          { op: "create-chapter", clientKey: "c-replay", title: "Replay Chap" },
        ],
      }
      const first = await executeExamPrepSyllabusApply(
        makeActionInput("syllabus.apply", inputPayload, idempKey),
        mcpPrincipal,
        "1.13.0"
      )
      expect(first.status).toBe("succeeded")

      // Replay while visible succeeds
      const replayOk = await executeExamPrepSyllabusApply(
        makeActionInput("syllabus.apply", inputPayload, idempKey),
        mcpPrincipal,
        "1.13.0"
      )
      expect(replayOk.runId).toBe(first.runId)

      // Hide created chapter -> non-web replay must deny with FORBIDDEN via assertAgentResultBlockAccess
      const createdId = first.createdBlockIds[0]!
      state.blocks.find((b) => b.id === createdId)!.allowAgentAccess = false
      await expect(
        executeExamPrepSyllabusApply(
          makeActionInput("syllabus.apply", inputPayload, idempKey),
          mcpPrincipal,
          "1.13.0"
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })

      // Cross-credential replay with another credential (e.g. web or second OAuth) is rejected
      await expect(
        executeExamPrepSyllabusApply(
          makeActionInput("syllabus.apply", inputPayload, idempKey),
          webPrincipal,
          "1.13.0"
        )
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      // Web principal's own run replays cleanly even when allowAgentAccess is false
      const webKey = "syllabus-web-replay"
      const webFirst = await executeExamPrepSyllabusApply(
        makeActionInput("syllabus.apply", inputPayload, webKey),
        webPrincipal,
        "1.13.0"
      )
      state.blocks.find((b) => b.id === webFirst.createdBlockIds[0]!)!.allowAgentAccess =
        false
      const webReplay = await executeExamPrepSyllabusApply(
        makeActionInput("syllabus.apply", inputPayload, webKey),
        webPrincipal,
        "1.13.0"
      )
      expect(webReplay.runId).toBe(webFirst.runId)
    })
  })

  describe("progress.apply", () => {
    test("enforces max 50 updates, unique itemKey, and conflicting expectedRevision rejection", () => {
      const fiftyUpdates = Array.from({ length: 50 }, (_, index) => ({
        itemKey: `u-${index}`,
        topicId: TOPIC_ID,
        mode: "set-learning" as const,
        learned: true,
      }))
      expect(parseProgressApplyInput({ updates: fiftyUpdates }).updates).toHaveLength(
        50
      )

      expect(() =>
        parseProgressApplyInput({
          updates: [
            ...fiftyUpdates,
            {
              itemKey: "u-50",
              topicId: TOPIC_ID,
              mode: "set-learning",
              learned: true,
            },
          ],
        })
      ).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }))

      expect(
        validateToolActionInput(examPrepAuthoringManifest, "progress.apply", {
          updates: [
            ...fiftyUpdates,
            {
              itemKey: "u-50",
              topicId: TOPIC_ID,
              mode: "set-learning",
              learned: true,
            },
          ],
        }).success
      ).toBe(false)

      // Duplicate itemKey
      expect(() =>
        parseProgressApplyInput({
          updates: [
            {
              itemKey: "dup",
              topicId: TOPIC_ID,
              mode: "set-learning",
              learned: true,
            },
            {
              itemKey: "dup",
              topicId: TOPIC_ID,
              mode: "record-revision",
            },
          ],
        })
      ).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }))

      // Conflicting expectedRevision across same-topicId items
      expect(() =>
        parseProgressApplyInput({
          updates: [
            {
              itemKey: "a",
              topicId: TOPIC_ID,
              mode: "set-learning",
              learned: true,
              expectedRevision: 1,
            },
            {
              itemKey: "b",
              topicId: TOPIC_ID,
              mode: "record-revision",
              expectedRevision: 2,
            },
          ],
        })
      ).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }))
    })

    test("bumps revision once per touched topic, enforces learningStatus, preserves >= 5 on record-*, computes nextRevision, and never touches grades/attempts", async () => {
      const tx = createTxClient() as unknown as Prisma.TransactionClient

      // learningStatus prerequisite before set-progress (count > 0) and record-*
      await expect(
        applyExamPrepProgressInTransaction(
          tx,
          makeActionInput("progress.apply", {}),
          mcpPrincipal,
          parseProgressApplyInput({
            updates: [
              {
                itemKey: "set-unlearned",
                topicId: TOPIC_ID,
                mode: "set-progress",
                stage: "revision",
                count: 1,
              },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      await expect(
        applyExamPrepProgressInTransaction(
          tx,
          makeActionInput("progress.apply", {}),
          mcpPrincipal,
          parseProgressApplyInput({
            updates: [
              {
                itemKey: "rev-unlearned",
                topicId: TOPIC_ID,
                mode: "record-revision",
              },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      // Multi-update sequence on same topic: set-learning -> set-progress(8) -> record-revision -> record-practice
      const beforeNow = Date.now()
      const res = await applyExamPrepProgressInTransaction(
        tx,
        makeActionInput("progress.apply", {}),
        mcpPrincipal,
        parseProgressApplyInput({
          updates: [
            {
              itemKey: "learn",
              topicId: TOPIC_ID,
              mode: "set-learning",
              learned: true,
              expectedRevision: 1,
            },
            {
              itemKey: "set-rev-8",
              topicId: TOPIC_ID,
              mode: "set-progress",
              stage: "revision",
              count: 8,
              expectedRevision: 1,
            },
            {
              itemKey: "rec-rev",
              topicId: TOPIC_ID,
              mode: "record-revision",
              note: "Preserves 8",
            },
            {
              itemKey: "rec-prac",
              topicId: TOPIC_ID,
              mode: "record-practice",
            },
          ],
        })
      )
      const afterNow = Date.now()

      // Single revision bump per touched topic (pre=1 -> post=2)
      expect(state.blockUpdateCountCalls).toBe(1)
      const topicAfter = state.blocks.find((b) => b.id === TOPIC_ID)!
      expect(topicAfter.revision).toBe(2)

      const data = res.data as {
        appliedCount: number
        results: Array<{
          itemKey: string
          revision: number
          topicProgress: {
            revisionCount: number
            practiceCount: number
            nextRevision: string | null
            lastRevised: string | null
            lastPracticed: string | null
          }
        }>
      }
      expect(data.appliedCount).toBe(4)
      expect(data.results.every((r) => r.revision === 2)).toBe(true)

      // >= 5 preserved on record-revision (stays 8) & nextRevision = now + 8 * 2 * 86_400_000
      const recRev = data.results.find((r) => r.itemKey === "rec-rev")!
      expect(recRev.topicProgress.revisionCount).toBe(8)
      const nextRevMs = Date.parse(recRev.topicProgress.nextRevision!)
      const expectedOffset = 8 * 2 * 86_400_000
      expect(nextRevMs).toBeGreaterThanOrEqual(beforeNow + expectedOffset - 1000)
      expect(nextRevMs).toBeLessThanOrEqual(afterNow + expectedOffset + 1000)
      expect(recRev.topicProgress.lastRevised).toBeTruthy()
      expect(
        data.results.find((r) => r.itemKey === "rec-prac")!.topicProgress
          .practiceCount
      ).toBe(1)

      // Normal record-revision caps at 5 when starting below 5
      await applyExamPrepProgressInTransaction(
        tx,
        makeActionInput("progress.apply", {}),
        mcpPrincipal,
        parseProgressApplyInput({
          updates: [
            { itemKey: "set-4", topicId: OTHER_TOPIC_ID, mode: "set-progress", stage: "revision", count: 4 },
            { itemKey: "to-5", topicId: OTHER_TOPIC_ID, mode: "record-revision" },
            { itemKey: "cap-5", topicId: OTHER_TOPIC_ID, mode: "record-revision" },
          ],
        })
      )
      expect(
        state.blocks.find((b) => b.id === OTHER_TOPIC_ID)!.properties.revisionCount
      ).toBe(5)

      // Official grades/attempts never touched
      expect(state.forbiddenDomainTouches).toEqual([])
    })

    test("enforces REVISION_CONFLICT and replay assertAgentResultBlockAccess", async () => {
      const tx = createTxClient() as unknown as Prisma.TransactionClient

      await expect(
        applyExamPrepProgressInTransaction(
          tx,
          makeActionInput("progress.apply", {}),
          mcpPrincipal,
          parseProgressApplyInput({
            updates: [
              {
                itemKey: "stale",
                topicId: TOPIC_ID,
                mode: "set-learning",
                learned: true,
                expectedRevision: 99,
              },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "REVISION_CONFLICT" })

      state.failNextBlockUpdate = true
      await expect(
        applyExamPrepProgressInTransaction(
          tx,
          makeActionInput("progress.apply", {}),
          mcpPrincipal,
          parseProgressApplyInput({
            updates: [
              {
                itemKey: "cas-race",
                topicId: TOPIC_ID,
                mode: "set-learning",
                learned: true,
              },
            ],
          })
        )
      ).rejects.toMatchObject({ code: "REVISION_CONFLICT" })

      const idempKey = "progress-replay-check"
      const inputPayload = {
        updates: [
          {
            itemKey: "learn-1",
            topicId: TOPIC_ID,
            mode: "set-learning",
            learned: true,
          },
        ],
      }
      const first = await executeExamPrepProgressApply(
        makeActionInput("progress.apply", inputPayload, idempKey),
        mcpPrincipal,
        "1.13.0"
      )
      expect(first.status).toBe("succeeded")

      state.blocks.find((b) => b.id === TOPIC_ID)!.allowAgentAccess = false
      await expect(
        executeExamPrepProgressApply(
          makeActionInput("progress.apply", inputPayload, idempKey),
          mcpPrincipal,
          "1.13.0"
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })
    })
  })

  describe("chapter.create, topic.create & error code preservation", () => {
    test("trims titles, rejects whitespace-only titles, checks active+detail parent, and persists topic.create summary", async () => {
      await expect(
        executeExamPrepCreateChapter(
          makeActionInput("chapter.create", {
            subjectId: SUBJECT_ID,
            title: "   ",
            important: false,
          }),
          mcpPrincipal,
          "1.13.0"
        )
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      await expect(
        executeExamPrepCreateTopic(
          makeActionInput("topic.create", {
            chapterId: CHAPTER_ID,
            title: "\t\n ",
            important: false,
          }),
          mcpPrincipal,
          "1.13.0"
        )
      ).rejects.toMatchObject({ code: "INVALID_INPUT" })

      // Wrong parent block type (exam passed as subjectId) fails active+detail check -> NOT_AVAILABLE
      await expect(
        executeExamPrepCreateChapter(
          makeActionInput("chapter.create", {
            subjectId: EXAM_ID,
            title: "Wrong Parent",
            important: false,
          }),
          mcpPrincipal,
          "1.13.0"
        )
      ).rejects.toMatchObject({ code: "NOT_AVAILABLE" })

      // Archived chapter parent fails active+detail check -> NOT_AVAILABLE
      state.blocks.find((b) => b.id === OTHER_CHAPTER_ID)!.status =
        BlockStatus.ARCHIVED
      await expect(
        executeExamPrepCreateTopic(
          makeActionInput("topic.create", {
            chapterId: OTHER_CHAPTER_ID,
            title: "Archived Parent",
            important: false,
          }),
          mcpPrincipal,
          "1.13.0"
        )
      ).rejects.toMatchObject({ code: "NOT_AVAILABLE" })

      // Successful chapter.create & topic.create with trimmed title & persisted summary
      const chapRes = await executeExamPrepCreateChapter(
        makeActionInput("chapter.create", {
          subjectId: SUBJECT_ID,
          title: "  Concurrency  ",
          summary: "  Mutexes and semaphores  ",
          important: true,
        }),
        mcpPrincipal,
        "1.13.0"
      )
      const createdChap = state.blocks.find((b) => b.id === chapRes.rootBlockId)!
      expect(createdChap.title).toBe("Concurrency")
      expect(createdChap.summary).toBe("Mutexes and semaphores")

      const topicRes = await executeExamPrepCreateTopic(
        makeActionInput("topic.create", {
          chapterId: createdChap.id,
          title: "  Deadlocks  ",
          summary: "  Coffman conditions  ",
          important: true,
        }),
        mcpPrincipal,
        "1.13.0"
      )
      const createdTopic = state.blocks.find((b) => b.id === topicRes.rootBlockId)!
      expect(createdTopic.title).toBe("Deadlocks")
      expect(createdTopic.summary).toBe("Coffman conditions")
    })

    test("preserves ToolActionExecutionError codes across Exam Prep handlers instead of swallowing into RUN_FAILED", async () => {
      const authForbiddenInput = (
        actionKey: string,
        actionInput: Record<string, unknown>
      ): ExecuteToolActionInput => ({
        ...makeActionInput(actionKey, actionInput),
        authorizeTransaction: async () => {
          throw new ToolActionExecutionError("Policy denied", "FORBIDDEN")
        },
      })

      const executors = [
        () =>
          executeExamPrepCreateChapter(
            authForbiddenInput("chapter.create", {
              subjectId: SUBJECT_ID,
              title: "Valid",
              important: false,
            }),
            mcpPrincipal,
            "1.13.0"
          ),
        () =>
          executeExamPrepCreateTopic(
            authForbiddenInput("topic.create", {
              chapterId: CHAPTER_ID,
              title: "Valid",
              important: false,
            }),
            mcpPrincipal,
            "1.13.0"
          ),
        () =>
          executeExamPrepTopicSetLearning(
            authForbiddenInput("topic.set-learning", {
              topicId: TOPIC_ID,
              learned: true,
            }),
            mcpPrincipal,
            "1.13.0"
          ),
        () =>
          executeExamPrepTopicSetProgress(
            authForbiddenInput("topic.set-progress", {
              topicId: TOPIC_ID,
              stage: "revision",
              count: 1,
            }),
            mcpPrincipal,
            "1.13.0"
          ),
        () =>
          executeExamPrepTopicRecordRevision(
            authForbiddenInput("topic.record-revision", { topicId: TOPIC_ID }),
            mcpPrincipal,
            "1.13.0"
          ),
        () =>
          createExamPrepSyllabusItemExecutor("chapter", "update")(
            authForbiddenInput("chapter.update", {
              chapterId: CHAPTER_ID,
              title: "Valid",
            }),
            mcpPrincipal,
            "1.13.0"
          ),
        () =>
          executeExamPrepReorderChapters(
            authForbiddenInput("chapter.reorder", {
              subjectId: SUBJECT_ID,
              chapterIds: [CHAPTER_ID],
            }),
            mcpPrincipal,
            "1.13.0"
          ),
      ]

      for (const run of executors) {
        await expect(run()).rejects.toMatchObject({ code: "FORBIDDEN" })
      }
    })
  })

  describe("scheduled-test.* & governance boundaries", () => {
    test("allows 6 non-destructive scheduled-test actions under study.schedule.edit@1, excludes scheduled-test.delete, and omits governance overrides", () => {
      const lifecycleActions = [
        "scheduled-test.create",
        "scheduled-test.update",
        "scheduled-test.cancel",
        "scheduled-test.restore",
        "scheduled-test.complete",
        "scheduled-test.reopen",
      ] as const

      for (const actionKey of lifecycleActions) {
        const cap = examPrepAuthoringCapabilities[actionKey]
        expect(cap).toMatchObject({
          id: "study.schedule.edit",
          major: 1,
          oauthEligible: true,
          developerKeyEligible: true,
          boundary: "ordinary",
        })
        expect(
          hasTrustedToolActionHandler("core.exam-prep", actionKey, "1.13.0")
        ).toBe(true)
      }

      const deleteCap = examPrepAuthoringCapabilities["scheduled-test.delete"]
      expect(deleteCap).toMatchObject({
        id: "study.remove",
        boundary: "destructive",
        oauthEligible: false,
      })

      // No allowAgentAccess or visibility fields anywhere in examPrepAuthoringManifest
      for (const action of examPrepAuthoringManifest.actions) {
        const props = (action.inputSchema.properties ?? {}) as Record<
          string,
          unknown
        >
        expect("allowAgentAccess" in props).toBe(false)
        expect("visibility" in props).toBe(false)
      }

      expect(
        validateToolActionInput(examPrepAuthoringManifest, "syllabus.apply", {
          subjectId: SUBJECT_ID,
          allowAgentAccess: false,
          operations: [{ op: "create-chapter", title: "X" }],
        }).success
      ).toBe(false)

      expect(
        validateToolActionInput(
          examPrepAuthoringManifest,
          "scheduled-test.create",
          {
            examId: EXAM_ID,
            subjectId: SUBJECT_ID,
            title: "Quiz",
            scope: "subject",
            targetChapterIds: [],
            visibility: "PUBLIC",
          }
        ).success
      ).toBe(false)
    })
  })

  describe("authorization, opt-in gating, consent UI, native parity & legacy profiles", () => {
    const install113 = {
      id: INST_ID,
      toolKey: "core.exam-prep",
      definitionEnabled: true,
      status: "ACTIVE",
      releaseStatus: "PUBLISHED",
      version: "1.13.0",
      manifest: examPrepAuthoringManifest,
      grants: examPrepAuthoringManifest.defaultGrants,
    } as const
    const install112 = {
      id: INST_ID,
      toolKey: "core.exam-prep",
      definitionEnabled: true,
      status: "ACTIVE",
      releaseStatus: "PUBLISHED",
      version: "1.12.0",
      manifest: examPrepManifest,
      grants: examPrepManifest.defaultGrants,
    } as const

    test("enforces VIEWER rejection, allowAgentAccess: false rejection, and OAuth/DevKey CAPABILITY_GRANTS opt-in gating", async () => {
      const resolved113 = resolveInstalledRelease("core.exam-prep", {
        ...install113,
        grants: [...install113.grants],
      })
      const resolved112 = resolveInstalledRelease("core.exam-prep", {
        ...install112,
        grants: [...install112.grants],
      })
      const optInGrants = [
        { id: "study.syllabus.edit", major: 1 },
        { id: "study.syllabus.apply", major: 1 },
        { id: "study.progress.record", major: 1 },
        { id: "study.progress.apply", major: 1 },
        { id: "study.schedule.edit", major: 1 },
      ]

      // VIEWER rejected for all Phase 2C mutating actions
      for (const actionKey of [
        "chapter.create",
        "topic.create",
        "syllabus.apply",
        "progress.apply",
        "scheduled-test.create",
      ]) {
        expect(
          evaluateToolAccess(
            resolved113,
            actionKey,
            {
              role: "VIEWER",
              surface: "mcp",
              credential: "oauth-write",
              credentialGrantModel: "CAPABILITY_GRANTS",
              capabilityGrants: optInGrants,
            },
            hasTrustedToolActionHandler
          ).reason
        ).toBe("membership_role_read_only")
      }

      // oauth-read denied for mutate even with CAPABILITY_GRANTS
      expect(
        evaluateToolAccess(
          resolved113,
          "syllabus.apply",
          {
            role: "OWNER",
            surface: "mcp",
            credential: "oauth-read",
            credentialGrantModel: "CAPABILITY_GRANTS",
            capabilityGrants: optInGrants,
          },
          hasTrustedToolActionHandler
        ).reason
      ).toBe("capability_not_granted")

      expect(
        parseCapabilityGrants(
          [{ id: "study.syllabus.apply", major: 1 }],
          { surface: "oauth", oauthMode: "read" }
        ).valid
      ).toBe(false)

      // OAuth without opt-in grants denied; OAuth WITH opt-in grants allowed on 1.13.0 and denied on 1.12.0
      for (const actionKey of [
        "chapter.create",
        "topic.create",
        "syllabus.apply",
        "progress.apply",
        "topic.record-revision",
        "scheduled-test.create",
        "scheduled-test.cancel",
      ]) {
        expect(
          evaluateToolAccess(
            resolved113,
            actionKey,
            {
              role: "OWNER",
              surface: "mcp",
              credential: "oauth-write",
              credentialGrantModel: "CAPABILITY_GRANTS",
              capabilityGrants: getLegacyOAuthWriteGrants(),
            },
            hasTrustedToolActionHandler
          ).reason
        ).toBe("capability_not_granted")

        expect(
          evaluateToolAccess(
            resolved113,
            actionKey,
            {
              role: "OWNER",
              surface: "mcp",
              credential: "oauth-write",
              credentialGrantModel: "CAPABILITY_GRANTS",
              capabilityGrants: optInGrants,
            },
            hasTrustedToolActionHandler
          ).reason
        ).toBeNull()

        const on112 = evaluateToolAccess(
          resolved112,
          actionKey,
          {
            role: "OWNER",
            surface: "mcp",
            credential: "oauth-write",
            credentialGrantModel: "CAPABILITY_GRANTS",
            capabilityGrants: optInGrants,
          },
          hasTrustedToolActionHandler
        ).reason
        expect(on112).not.toBeNull()
      }

      // Scoped Developer key with opt-in grants works on 1.13.0 and fails on 1.12.0 for composite actions
      expect(
        evaluateToolAccess(
          resolved113,
          "progress.apply",
          {
            role: "OWNER",
            surface: "mcp",
            credential: "developer-key",
            credentialGrantModel: "CAPABILITY_GRANTS",
            capabilityGrants: [{ id: "study.progress.apply", major: 1 }],
          },
          hasTrustedToolActionHandler
        ).reason
      ).toBeNull()

      expect(
        evaluateToolAccess(
          resolved112,
          "progress.apply",
          {
            role: "OWNER",
            surface: "mcp",
            credential: "developer-key",
            credentialGrantModel: "CAPABILITY_GRANTS",
            capabilityGrants: [{ id: "study.progress.apply", major: 1 }],
          },
          hasTrustedToolActionHandler
        ).reason
      ).toBe("unsupported_capability")

      // allowAgentAccess: false rejection on exam / topic
      state.blocks.find((b) => b.id === EXAM_ID)!.allowAgentAccess = false
      const db = createTxClient() as unknown as Parameters<
        typeof assertAgentActionAccess
      >[0]
      await expect(
        assertAgentActionAccess(
          db,
          {
            workspaceId: WS_ID,
            installationId: INST_ID,
            toolKey: "core.exam-prep",
            actionKey: "progress.apply",
            input: {
              updates: [
                { itemKey: "k1", topicId: TOPIC_ID, mode: "set-learning", learned: true },
              ],
            },
          },
          mcpPrincipal
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })

      await expect(
        assertAgentResultBlockAccess(
          db as unknown as Parameters<typeof assertAgentResultBlockAccess>[0],
          {
            workspaceId: WS_ID,
            installationId: INST_ID,
            toolKey: "core.exam-prep",
            actionKey: "progress.apply",
          },
          [TOPIC_ID]
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" })
    })

    test("consent-flow.tsx pre-selects OAuth-eligible Phase 2C capabilities in Write mode while preserving Read-only and non-OAuth exclusions", async () => {
      const oauthCaps = listOAuthConsentCapabilities()
      const phase2cIds = [
        "study.syllabus.edit",
        "study.syllabus.apply",
        "study.progress.record",
        "study.progress.apply",
        "study.schedule.edit",
      ]
      for (const id of phase2cIds) {
        const cap = oauthCaps.find((c) => c.id === id)
        expect(cap).toBeDefined()
        expect(cap!.defaultSelectedForRead).toBe(false)
        expect(cap!.defaultSelectedForWrite).toBe(true)
      }

      const html = renderToStaticMarkup(
        createElement(ConsentFlow, {
          consent: {
            authorizationId: "authz_phase2c_ui",
            clientName: "Cursor",
            hasClientSuppliedName: false,
            clientOrigin: "https://cursor.sh",
            accountEmail: "alex@example.com",
            accountName: "Alex",
            origin: "https://cursor.sh",
            callbackHost: "cursor.sh",
            isLoopbackCallback: false,
            requestedScopes: ["openid", "profile"],
            memberships: [
              {
                workspace: {
                  id: WS_ID,
                  name: "Personal",
                  slug: "personal",
                  kind: "PERSONAL",
                },
                role: "OWNER",
              },
            ],
            existingConnection: null,
            availableCapabilities: oauthCaps,
          },
        })
      )
      const submittedCapabilities = [
        ...html.matchAll(/<input type="hidden" name="capability" value="([^"]+)"/g),
      ].map((m) => m[1])
      expect(submittedCapabilities).toHaveLength(oauthCaps.length)
      for (const id of phase2cIds) {
        expect(submittedCapabilities).toContain(`${id}@1`)
      }
      expect(submittedCapabilities).not.toContain("study.remove@1")
      expect(submittedCapabilities).not.toContain("assessment.remove@1")
      expect(submittedCapabilities).not.toContain("assessment.publish.legacy@1")

      const {
        getDefaultConsentCapabilityKeys,
        resolveConsentCapabilityKeysForModeChange,
      } = await import("@/lib/mcp/oauth/consent-state")
      const readKeys = getDefaultConsentCapabilityKeys(oauthCaps, "read")
      expect(readKeys).toHaveLength(5)
      for (const id of phase2cIds) {
        expect(readKeys).not.toContain(`${id}@1`)
      }
      const writeAfterToggle = resolveConsentCapabilityKeysForModeChange({
        availableCapabilities: oauthCaps,
        selectedCapabilityKeys: readKeys,
        nextMode: "write",
      })
      expect(writeAfterToggle).toHaveLength(oauthCaps.length)
      for (const id of phase2cIds) {
        expect(writeAfterToggle).toContain(`${id}@1`)
      }

      const consentSource = readFileSync(
        "components/integrations/consent-flow.tsx",
        "utf8"
      )
      const modeChangeStart = consentSource.indexOf("function handleModeChange(")
      const modeChangeEnd = consentSource.indexOf(
        "function toggleCapabilityKey(",
        modeChangeStart
      )
      const modeChangeSource = consentSource.slice(modeChangeStart, modeChangeEnd)
      expect(modeChangeSource).toContain("resolveConsentCapabilityKeysForModeChange(")
      expect(modeChangeSource).not.toContain("writeCapabilities.map")
    })

    test("native-exam-settings.ts supports both 1.12.0 and 1.13.0 installations", async () => {
      for (const version of ["1.12.0", "1.13.0"] as const) {
        state = createInitialState()
        state.releaseVersion = version
        const saved = await saveNativeExamSettings({
          workspaceId: WS_ID,
          installationId: INST_ID,
          actorId: ACTOR_ID,
          idempotencyKey: `native-${version}`,
          settings: {
            examId: EXAM_ID,
            examCode: "GATE-27",
            conductingBody: null,
            targetMarks: null,
            targetRank: null,
            scheduleStatus: "EXPECTED",
            expectedStartDate: null,
            expectedEndDate: "2027-02-14",
            patternVersion: 1,
            durationMinutes: 180,
            totalMarks: 100,
            officialUrl: null,
            scoringRules: {
              correctMarks: 1,
              incorrectMarks: -0.33,
              unansweredMarks: 0,
            },
          },
          governance: {
            title: `Updated ${version}`,
            summary: "Native parity",
            allowAgentAccess: true,
            visibility: "WORKSPACE",
          },
        })
        expect(saved.examId).toBe(EXAM_ID)
        expect(state.examBlockUpdates).toBe(1)
      }
    })

    test("preserves exact LEGACY_COMPAT 12/20/63 even on 1.13.0 and scoped developer-key profiles 13/20/56/63", () => {
      const mockTests = getTrustedToolRelease("core.mock-tests", "1.4.0")!
      const examPrep113 = getTrustedToolRelease("core.exam-prep", "1.13.0")!
      const countLegacyTools = (
        credential: "oauth-read" | "oauth-write" | "developer-key",
        capabilityGrants: ReturnType<typeof getLegacyOAuthReadGrants>
      ) => {
        const names: string[] = []
        for (const { manifest } of [examPrep113, mockTests]) {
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
                credential,
                credentialGrantModel: "LEGACY_COMPAT",
                capabilityGrants,
              },
              hasTrustedToolActionHandler
            )
            if (decision.reason === null) {
              names.push(formatMcpToolName(manifest.tool.key, action.key))
            }
          }
        }
        return names
      }

      expect(countLegacyTools("oauth-read", getLegacyOAuthReadGrants())).toHaveLength(
        12
      )
      expect(
        countLegacyTools("oauth-write", getLegacyOAuthWriteGrants())
      ).toHaveLength(20)
      expect(
        countLegacyTools("developer-key", getLegacyDeveloperKeyGrants())
      ).toHaveLength(63)

      expect(
        listDeveloperKeyProfiles().map((p) => [p.key, p.toolCount])
      ).toEqual([
        ["read_only", 5],
        ["oauth_workspace", 8],
        ["non_destructive_authoring", 21],
        ["full_workbench", 23],
      ])
      expect(
        listTrustedToolReleases({ includePaused: false }).some(
          (r) =>
            r.manifest.tool.key === "core.exam-prep" &&
            r.manifest.release.version === "1.13.0"
        )
      ).toBe(true)
    })
  })
})
