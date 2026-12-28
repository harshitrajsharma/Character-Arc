// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, mock, test } from "bun:test"
mock.module("server-only", () => ({}))

import {
  COMPACT_MCP_WIRE_NAMES,
  MCP_IDEMPOTENCY_FIELD,
  formatCompactMcpToolName,
  formatMcpToolName,
  isCompactMcpAction,
  parseMcpToolName,
  resolveMcpToolWireNames,
} from "./contracts"
import { manifestsToMcpTools } from "./schema-adapter"
import type { McpServerDependencies, McpToolSurface } from "./server"
const {
  REDUNDANT_MCP_ACTIONS,
  handleMcpToolCall,
  listMcpToolsForWorkspace,
  processMcpJsonRpcRequest,
} = await import("./server")
import {
  SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  countToolsForCapabilityGrants,
  getLegacyDeveloperKeyGrants,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  listDeveloperKeyCapabilities,
  listDeveloperKeyProfiles,
  listOAuthConsentCapabilities,
} from "@/lib/tools/capability-catalog"
import {
  getTrustedToolRelease,
  listFirstPartyToolManifests,
} from "@/lib/tools/registry"

const manifests = listFirstPartyToolManifests()
const workspaceId = "30c56bf7-bd9e-46dc-975e-c37a83ddb7ae"
const userId = "9625ade5-1f2f-41d4-bbe1-2d2c13a330c2"

const fullScopedDevPrincipal = {
  userId,
  workspaceId,
  role: "OWNER" as const,
  credential: { id: "scoped-dev-key", source: "developer-key" as const },
  credentialGrantModel: "CAPABILITY_GRANTS" as const,
  credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  capabilityGrants: listDeveloperKeyCapabilities().map(({ id, major }) => ({
    id,
    major,
  })),
}

function makeDeps(
  overrides: Partial<McpServerDependencies> = {}
): McpServerDependencies {
  return {
    installations: async () =>
      manifests.map((manifest, index) => ({
        id: `installation-${index}`,
        toolKey: manifest.tool.key,
        definitionEnabled: true,
        status: "ACTIVE",
        releaseStatus: "PUBLISHED",
        version: manifest.release.version,
        manifest,
        grants: manifest.defaultGrants,
      })),
    execute: async () => ({
      runId: "run-1",
      status: "succeeded",
      createdBlockIds: [],
      evidenceIds: [],
      data: { ok: true },
    }),
    ...overrides,
  }
}

async function listAllViaRpc(
  principal: Parameters<typeof processMcpJsonRpcRequest>[1],
  deps: McpServerDependencies,
  surface?: McpToolSurface
) {
  const names: string[] = []
  const pageSizes: number[] = []
  let cursor: string | undefined
  do {
    const response = await processMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: `list-${pageSizes.length}`,
        method: "tools/list",
        params: cursor ? { cursor } : {},
      },
      principal,
      deps,
      surface ? { surface } : undefined
    )
    expect(response?.error).toBeUndefined()
    const result = response?.result as {
      tools: Array<{ name: string }>
      nextCursor?: string
    }
    pageSizes.push(result.tools.length)
    names.push(...result.tools.map((tool) => tool.name))
    cursor = result.nextCursor
  } while (cursor)
  return { names, pageSizes }
}

describe("MCP Tool Formatting & Translation", () => {
  test("formats tool and action keys correctly", () => {
    const formatted = formatMcpToolName("core.exam-prep", "exam.create")
    expect(formatted).toBe("core_exam_prep__exam_create")
  })

  test("parses formatted MCP tool name back to original keys", () => {
    const parsed = parseMcpToolName("core_exam_prep__exam_create", manifests)
    expect(parsed).not.toBeNull()
    expect(parsed?.toolKey).toBe("core.exam-prep")
    expect(parsed?.actionKey).toBe("exam.create")
  })

  test("transforms tool manifests to MCP tool format", () => {
    const mcpTools = manifestsToMcpTools(manifests)
    expect(mcpTools.length).toBeGreaterThan(0)

    const examCreateTool = mcpTools.find(
      (t) => t.name === "core_exam_prep__exam_create"
    )
    expect(examCreateTool).toBeDefined()
    expect(examCreateTool?.description).toContain("Exam Prep")
    expect(examCreateTool?.inputSchema.type).toBe("object")
  })
})

describe("Compact Default MCP Tool Surface", () => {
  test("REDUNDANT_MCP_ACTIONS enumerates the exact 63 superseded actions in active manifests", () => {
    expect(REDUNDANT_MCP_ACTIONS.size).toBe(63)

    const activeActionIds = new Set(
      manifests.flatMap((manifest) =>
        manifest.actions.map((action) => `${manifest.tool.key}:${action.key}`)
      )
    )
    for (const actionId of REDUNDANT_MCP_ACTIONS) {
      expect(activeActionIds.has(actionId)).toBe(true)
    }

    const redundantWireNames = [...REDUNDANT_MCP_ACTIONS].map((entry) => {
      const [toolKey, actionKey] = entry.split(":")
      return formatMcpToolName(toolKey!, actionKey!)
    })
    expect(new Set(redundantWireNames).size).toBe(63)
  })

  test("default tools/list exposes the 25 consolidated workbench tools on a single page and excludes all 63 redundant actions", async () => {
    const deps = makeDeps()
    const compactDirect = await listMcpToolsForWorkspace(
      fullScopedDevPrincipal,
      deps
    )
    const compactRpc = await listAllViaRpc(fullScopedDevPrincipal, deps)

    expect(compactRpc.names).toEqual(compactDirect.map((t) => t.name))
    expect(compactDirect).toHaveLength(25)
    expect(compactRpc.pageSizes).toEqual([25])
    expect([...compactRpc.names].sort((a, b) => a.localeCompare(b))).toEqual(
      compactRpc.names
    )

    const examPrepCompact = compactRpc.names.filter((n) =>
      n.startsWith("exam_")
    )
    const mockTestsCompact = compactRpc.names.filter(
      (n) => n.startsWith("mock_") || n.startsWith("practice_")
    )
    expect(examPrepCompact).toHaveLength(9)
    expect(mockTestsCompact).toHaveLength(16)
    for (const name of compactRpc.names) {
      expect(name).toMatch(/^[a-zA-Z0-9_-]{1,24}$/)
      expect(name.length).toBeLessThanOrEqual(24)
    }
    expect(Object.keys(COMPACT_MCP_WIRE_NAMES)).toHaveLength(25)
    expect(new Set(Object.values(COMPACT_MCP_WIRE_NAMES)).size).toBe(25)
    expect(formatCompactMcpToolName("core.exam-prep", "study.query")).toBe(
      "exam_query"
    )
    expect(formatCompactMcpToolName("core.exam-prep", "exam.list")).toBe(
      "core_exam_prep__exam_list"
    )
    expect(resolveMcpToolWireNames("core.exam-prep", "study.query")).toEqual([
      "exam_query",
      "core_exam_prep__study_query",
    ])
    expect(resolveMcpToolWireNames("core.exam-prep", "exam.list")).toEqual([
      "core_exam_prep__exam_list",
    ])

    const redundantWireNames = [...REDUNDANT_MCP_ACTIONS].map((entry) => {
      const [toolKey, actionKey] = entry.split(":")
      return formatMcpToolName(toolKey!, actionKey!)
    })
    for (const hiddenName of redundantWireNames) {
      expect(compactRpc.names).not.toContain(hiddenName)
    }

    const requiredConsolidatedAndBatchTools = [
      "exam_create",
      "exam_delete",
      "exam_progress_apply",
      "exam_query",
      "exam_recommendations",
      "exam_record_manage",
      "exam_schedule_manage",
      "exam_syllabus_apply",
      "exam_update",
      "mock_attempt_abandon",
      "mock_attempt_manage",
      "mock_attempt_query",
      "mock_create_paper",
      "mock_delete",
      "mock_draft_manage",
      "mock_edit_paper",
      "mock_publish_private",
      "mock_publish_workspace",
      "mock_query",
      "mock_question_batch",
      "mock_question_update",
      "mock_update",
      "mock_validate",
      "practice_create_session",
      "practice_query",
    ]
    expect(compactRpc.names).toEqual(requiredConsolidatedAndBatchTools)
  })

  test("initialize advertises serverInfo.icons and updated compact discovery instructions", async () => {
    const response = await processMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: "init-metadata",
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "Gemini", version: "1.0.0" },
        },
      },
      fullScopedDevPrincipal,
      makeDeps()
    )
    expect(response?.error).toBeUndefined()
    const result = response?.result as {
      serverInfo: {
        name: string
        version: string
        icons?: Array<{ src: string; mimeType?: string; sizes?: string[] }>
      }
      instructions: string
    }
    expect(result.serverInfo.icons).toEqual([
      {
        src: "https://www.characterarc.xyz/icons/icon-192.png?v=2",
        mimeType: "image/png",
        sizes: ["192x192"],
      },
    ])
    expect(result.instructions).toContain("exam_query")
    expect(result.instructions).toContain('view: "exam_list"')
    expect(result.instructions).toContain("mock_query")
    expect(result.instructions).toContain('view: "assessment_list"')
    expect(result.instructions).toContain("mock_attempt_query")
    expect(result.instructions).toContain('view: "attempt_list"')
    expect(result.instructions).toContain("mock_create_paper")
    expect(result.instructions).toContain("mock_publish_private")
    expect(result.instructions).toContain("mock_publish_workspace")
    expect(result.instructions).toContain("launchUrl")
    expect(result.instructions).toContain("mock_edit_paper")
    expect(result.instructions).toContain("mock_attempt_manage")
    expect(result.instructions).toContain("_idempotencyKey")
    expect(result.instructions).toContain("expectedRevision")
    expect(result.instructions).not.toContain("core_exam_prep__exam_list")
    expect(result.instructions).not.toContain(
      "core_mock_tests__assessment_list"
    )
    expect(result.instructions).not.toContain("core_mock_tests__attempt_list")
  })

  test("surface: 'full' returns the complete unfiltered set with identical deterministic ordering and pagination", async () => {
    const deps = makeDeps()
    const compactDirect = await listMcpToolsForWorkspace(
      fullScopedDevPrincipal,
      deps
    )
    const fullDirect = await listMcpToolsForWorkspace(
      fullScopedDevPrincipal,
      deps,
      { surface: "full" }
    )
    const fullRpc = await listAllViaRpc(fullScopedDevPrincipal, deps, "full")

    expect(fullDirect).toHaveLength(88)
    expect(fullRpc.names).toEqual(fullDirect.map((t) => t.name))
    expect(fullRpc.pageSizes).toEqual([40, 40, 8])
    expect([...fullRpc.names].sort((a, b) => a.localeCompare(b))).toEqual(
      fullRpc.names
    )

    expect(compactDirect).toHaveLength(25)
    const canonicalCompactSet = new Set(
      Object.keys(COMPACT_MCP_WIRE_NAMES).map((actionId) => {
        const [toolKey, actionKey] = actionId.split(":")
        return formatMcpToolName(toolKey!, actionKey!)
      })
    )
    const hiddenOnly = fullRpc.names.filter(
      (name) => !canonicalCompactSet.has(name)
    )
    const expectedHidden = [...REDUNDANT_MCP_ACTIONS]
      .map((entry) => {
        const [toolKey, actionKey] = entry.split(":")
        return formatMcpToolName(toolKey!, actionKey!)
      })
      .sort((a, b) => a.localeCompare(b))
    expect(hiddenOnly).toEqual(expectedHidden)
  })

  test("handleMcpToolCall remains 100% backward-compatible for hidden legacy actions while honoring normal permissions", async () => {
    const executedCalls: Array<{
      toolKey: string
      actionKey: string
      input: unknown
    }> = []
    const deps = makeDeps({
      execute: async (input) => {
        executedCalls.push({
          toolKey: input.toolKey,
          actionKey: input.actionKey,
          input: input.input,
        })
        return {
          runId: "run-legacy",
          status: "succeeded",
          createdBlockIds: [],
          evidenceIds: [],
        }
      },
    })

    const chapterCreateResult = await handleMcpToolCall(
      {
        name: "core_exam_prep__chapter_create",
        arguments: {
          subjectId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          title: "Legacy Chapter",
          important: false,
          [MCP_IDEMPOTENCY_FIELD]: "legacy-chapter-create-1",
        },
      },
      fullScopedDevPrincipal,
      deps
    )
    expect(chapterCreateResult.isError).toBe(false)

    const assessmentCreateResult = await handleMcpToolCall(
      {
        name: "core_mock_tests__assessment_create",
        arguments: {
          title: "Legacy Paper",
          [MCP_IDEMPOTENCY_FIELD]: "legacy-assessment-create-1",
        },
      },
      fullScopedDevPrincipal,
      deps
    )
    expect(assessmentCreateResult.isError).toBe(false)

    const shortStudyQuery = await handleMcpToolCall(
      {
        name: "exam_query",
        arguments: { view: "exam_list" },
      },
      fullScopedDevPrincipal,
      deps
    )
    expect(shortStudyQuery.isError).toBe(false)

    const canonicalStudyQuery = await handleMcpToolCall(
      {
        name: "core_exam_prep__study_query",
        arguments: { view: "exam_list" },
      },
      fullScopedDevPrincipal,
      deps
    )
    expect(canonicalStudyQuery.isError).toBe(false)

    expect(executedCalls).toEqual([
      {
        toolKey: "core.exam-prep",
        actionKey: "chapter.create",
        input: {
          subjectId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          title: "Legacy Chapter",
          important: false,
        },
      },
      {
        toolKey: "core.mock-tests",
        actionKey: "assessment.create",
        input: {
          title: "Legacy Paper",
        },
      },
      {
        toolKey: "core.exam-prep",
        actionKey: "study.query",
        input: {
          view: "exam_list",
        },
      },
      {
        toolKey: "core.exam-prep",
        actionKey: "study.query",
        input: {
          view: "exam_list",
        },
      },
    ])

    // Hidden legacy actions still fail closed for VIEWER / insufficient permissions.
    const viewerDenied = await handleMcpToolCall(
      {
        name: "core_exam_prep__chapter_create",
        arguments: {
          subjectId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          title: "Blocked",
          important: false,
          [MCP_IDEMPOTENCY_FIELD]: "viewer-blocked-1",
        },
      },
      { ...fullScopedDevPrincipal, role: "VIEWER" },
      deps
    )
    expect(viewerDenied.isError).toBe(true)
    expect(viewerDenied.structuredContent?.code).toBe("FORBIDDEN")
    expect(executedCalls).toHaveLength(4)
  })

  test("capability catalog UI toolCounts match compact tools/list counts across Developer Key profiles and OAuth Consent", async () => {
    const deps = makeDeps()
    for (const actionId of REDUNDANT_MCP_ACTIONS) {
      const [toolKey, actionKey] = actionId.split(":")
      expect(isCompactMcpAction(toolKey!, actionKey!)).toBe(false)
    }
    expect(isCompactMcpAction("core.exam-prep", "syllabus.apply")).toBe(true)

    const profiles = listDeveloperKeyProfiles()
    expect(profiles.map((p) => [p.key, p.toolCount])).toEqual([
      ["read_only", 6],
      ["oauth_workspace", 8],
      ["non_destructive_authoring", 23],
      ["full_workbench", 25],
    ])
    for (const profile of profiles) {
      const discovered = await listMcpToolsForWorkspace(
        {
          userId,
          workspaceId,
          role: "OWNER",
          credential: { id: `dev-${profile.key}`, source: "developer-key" },
          credentialGrantModel: "CAPABILITY_GRANTS",
          credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          capabilityGrants: profile.grants,
        },
        deps
      )
      expect(profile.toolCount).toBe(discovered.length)
    }

    // Legacy compatibility credentials also maintain 1:1 parity between UI counts and compact tools/list.
    const legacyDevDiscovered = await listMcpToolsForWorkspace(
      {
        userId,
        workspaceId,
        role: "OWNER",
        credential: { id: "legacy-dev", source: "developer-key" },
        credentialGrantModel: "LEGACY_COMPAT",
        capabilityGrants: getLegacyDeveloperKeyGrants(),
      },
      deps
    )
    expect(
      countToolsForCapabilityGrants(getLegacyDeveloperKeyGrants(), {
        surface: "developer-key",
        role: "OWNER",
        grantModel: "LEGACY_COMPAT",
      })
    ).toBe(legacyDevDiscovered.length)

    const legacyOAuthReadDiscovered = await listMcpToolsForWorkspace(
      {
        userId,
        workspaceId,
        role: "OWNER",
        credential: { id: "legacy-oauth-r", source: "oauth" },
        oauthCanWrite: false,
        credentialGrantModel: "LEGACY_COMPAT",
        capabilityGrants: getLegacyOAuthReadGrants(),
      },
      deps
    )
    expect(
      countToolsForCapabilityGrants(getLegacyOAuthReadGrants(), {
        surface: "oauth",
        role: "OWNER",
        grantModel: "LEGACY_COMPAT",
        oauthMode: "read",
      })
    ).toBe(legacyOAuthReadDiscovered.length)

    const legacyOAuthWriteDiscovered = await listMcpToolsForWorkspace(
      {
        userId,
        workspaceId,
        role: "OWNER",
        credential: { id: "legacy-oauth-w", source: "oauth" },
        oauthCanWrite: true,
        credentialGrantModel: "LEGACY_COMPAT",
        capabilityGrants: getLegacyOAuthWriteGrants(),
      },
      deps
    )
    expect(
      countToolsForCapabilityGrants(getLegacyOAuthWriteGrants(), {
        surface: "oauth",
        role: "OWNER",
        grantModel: "LEGACY_COMPAT",
        oauthMode: "write",
      })
    ).toBe(legacyOAuthWriteDiscovered.length)

    const oauthGroups = listOAuthConsentCapabilities()
    const readGrants = oauthGroups
      .filter((entry) => entry.defaultSelectedForRead)
      .map(({ id, major }) => ({ id, major }))
    const writeGrants = oauthGroups
      .filter((entry) => entry.defaultSelectedForWrite)
      .map(({ id, major }) => ({ id, major }))

    const oauthReadDiscovered = await listMcpToolsForWorkspace(
      {
        userId,
        workspaceId,
        role: "OWNER",
        credential: { id: "oauth-read", source: "oauth" },
        oauthCanWrite: false,
        credentialGrantModel: "CAPABILITY_GRANTS",
        credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
        capabilityGrants: readGrants,
      },
      deps
    )
    expect(
      countToolsForCapabilityGrants(readGrants, {
        surface: "oauth",
        role: "OWNER",
      })
    ).toBe(oauthReadDiscovered.length)

    const oauthWriteDiscovered = await listMcpToolsForWorkspace(
      {
        userId,
        workspaceId,
        role: "OWNER",
        credential: { id: "oauth-write", source: "oauth" },
        oauthCanWrite: true,
        credentialGrantModel: "CAPABILITY_GRANTS",
        credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
        capabilityGrants: writeGrants,
      },
      deps
    )
    expect(
      countToolsForCapabilityGrants(writeGrants, {
        surface: "oauth",
        role: "OWNER",
      })
    ).toBe(oauthWriteDiscovered.length)
  })

  test("full_workbench and oauth_workspace presets include reviewed batch tools while legacy keys fall back safely in compact mode", async () => {
    const deps = makeDeps()
    const profiles = new Map(
      listDeveloperKeyProfiles().map((profile) => [profile.key, profile])
    )

    // 1. full_workbench includes all reviewed consolidated, batch, and delete tools while hiding all 62 redundant duplicates.
    const fullWorkbench = profiles.get("full_workbench")!
    const fullWorkbenchTools = (
      await listMcpToolsForWorkspace(
        {
          userId,
          workspaceId,
          role: "OWNER",
          credential: { id: "dev-full", source: "developer-key" },
          credentialGrantModel: "CAPABILITY_GRANTS",
          credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          capabilityGrants: fullWorkbench.grants,
        },
        deps
      )
    ).map((t) => t.name)
    expect(fullWorkbenchTools).toHaveLength(25)
    for (const expectedConsolidatedOrBatch of [
      "exam_query",
      "exam_create",
      "exam_update",
      "exam_syllabus_apply",
      "exam_progress_apply",
      "exam_schedule_manage",
      "exam_record_manage",
      "exam_delete",
      "mock_query",
      "mock_attempt_query",
      "mock_create_paper",
      "mock_edit_paper",
      "mock_question_batch",
      "mock_publish_private",
      "mock_publish_workspace",
      "mock_draft_manage",
      "mock_attempt_manage",
      "mock_delete",
    ]) {
      expect(fullWorkbenchTools).toContain(expectedConsolidatedOrBatch)
    }
    for (const actionId of REDUNDANT_MCP_ACTIONS) {
      const [toolKey, actionKey] = actionId.split(":")
      expect(fullWorkbenchTools).not.toContain(
        formatMcpToolName(toolKey!, actionKey!)
      )
    }

    // 2. oauth_workspace includes consolidated tools & batch replacements (8 compact tools), hides superseded fine-grained actions, and keeps assessment_create.
    const oauthWorkspace = profiles.get("oauth_workspace")!
    const oauthWorkspaceTools = (
      await listMcpToolsForWorkspace(
        {
          userId,
          workspaceId,
          role: "OWNER",
          credential: { id: "dev-oauth-ws", source: "developer-key" },
          credentialGrantModel: "CAPABILITY_GRANTS",
          credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          capabilityGrants: oauthWorkspace.grants,
        },
        deps
      )
    ).map((t) => t.name)
    expect(oauthWorkspaceTools).toHaveLength(8)
    expect(oauthWorkspaceTools).toContain("exam_query")
    expect(oauthWorkspaceTools).toContain("exam_create")
    expect(oauthWorkspaceTools).toContain("exam_syllabus_apply")
    expect(oauthWorkspaceTools).toContain("exam_progress_apply")
    expect(oauthWorkspaceTools).toContain("core_mock_tests__assessment_create")
    expect(oauthWorkspaceTools).toContain("mock_attempt_manage")
    expect(oauthWorkspaceTools).toContain("mock_query")
    expect(oauthWorkspaceTools).toContain("mock_attempt_query")
    expect(oauthWorkspaceTools).not.toContain("core_exam_prep__topic_set_progress")
    expect(oauthWorkspaceTools).not.toContain("core_mock_tests__attempt_record_answer")
    expect(oauthWorkspaceTools).not.toContain("core_mock_tests__attempt_create")

    // 3. Legacy Developer Key without batch or consolidated capabilities keeps its granted legacy write tools visible in compact mode.
    const legacyDevTools = (
      await listMcpToolsForWorkspace(
        {
          userId,
          workspaceId,
          role: "OWNER",
          credential: { id: "legacy-dev-key", source: "developer-key" },
          credentialGrantModel: "LEGACY_COMPAT",
          capabilityGrants: getLegacyDeveloperKeyGrants(),
        },
        deps
      )
    ).map((t) => t.name)
    expect(legacyDevTools).toHaveLength(63)
    for (const keptLegacyTool of [
      "core_exam_prep__chapter_create",
      "core_exam_prep__topic_set_learning",
      "core_exam_prep__topic_set_progress",
      "core_mock_tests__question_create",
      "core_mock_tests__assessment_create",
      "core_mock_tests__assessment_publish",
    ]) {
      expect(legacyDevTools).toContain(keptLegacyTool)
    }
    expect(legacyDevTools).not.toContain("core_mock_tests__attempt_record_answer")
    expect(legacyDevTools).not.toContain("core_exam_prep__syllabus_apply")
    expect(legacyDevTools).not.toContain("core_exam_prep__study_query")
    expect(legacyDevTools).not.toContain("core_mock_tests__attempt_manage")

    // 4. Scoped key with study.syllabus.edit alone keeps chapter_create; adding study.syllabus.apply hides chapter_create.
    const editOnly = (
      await listMcpToolsForWorkspace(
        {
          userId,
          workspaceId,
          role: "OWNER",
          credential: { id: "dev-edit-only", source: "developer-key" },
          credentialGrantModel: "CAPABILITY_GRANTS",
          credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          capabilityGrants: [{ id: "study.syllabus.edit", major: 1 }],
        },
        deps
      )
    ).map((t) => t.name)
    expect(editOnly).toContain("core_exam_prep__chapter_create")
    expect(editOnly).toContain("exam_update")
    expect(editOnly).toHaveLength(9)

    const editPlusApply = (
      await listMcpToolsForWorkspace(
        {
          userId,
          workspaceId,
          role: "OWNER",
          credential: { id: "dev-edit-apply", source: "developer-key" },
          credentialGrantModel: "CAPABILITY_GRANTS",
          credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          capabilityGrants: [
            { id: "study.syllabus.edit", major: 1 },
            { id: "study.syllabus.apply", major: 1 },
          ],
        },
        deps
      )
    ).map((t) => t.name)
    expect(editPlusApply).not.toContain("core_exam_prep__chapter_create")
    expect(editPlusApply).not.toContain("core_exam_prep__exam_detach_subject")
    expect(editPlusApply).toContain("exam_syllabus_apply")
    expect(editPlusApply).toContain("exam_update")
    expect(editPlusApply).toHaveLength(2)

    // Older pre-consolidation releases (1.13.0 + 1.5.0) keep canonical wire names even with CAPABILITY_GRANTS.
    const preConsolidatedReleases = [
      getTrustedToolRelease("core.exam-prep", "1.13.0")!.manifest,
      getTrustedToolRelease("core.mock-tests", "1.5.0")!.manifest,
    ]
    const preConsolidatedTools = (
      await listMcpToolsForWorkspace(
        fullScopedDevPrincipal,
        makeDeps({
          installations: async () =>
            preConsolidatedReleases.map((manifest, index) => ({
              id: `pre-inst-${index}`,
              toolKey: manifest.tool.key,
              definitionEnabled: true,
              status: "ACTIVE",
              releaseStatus: "PUBLISHED",
              version: manifest.release.version,
              manifest,
              grants: manifest.defaultGrants,
            })),
        })
      )
    ).map((t) => t.name)
    expect(preConsolidatedTools).toContain("core_exam_prep__syllabus_apply")
    expect(preConsolidatedTools).toContain("core_mock_tests__question_update")
    expect(preConsolidatedTools).not.toContain("exam_syllabus_apply")

    // 5. Prior 1.12.0 + 1.4.0 installations without batch actions retain legacy tools in compact mode.
    const oldReleases = [
      getTrustedToolRelease("core.exam-prep", "1.12.0")!.manifest,
      getTrustedToolRelease("core.mock-tests", "1.4.0")!.manifest,
    ]
    const oldDeps = makeDeps({
      installations: async () =>
        oldReleases.map((manifest, index) => ({
          id: `old-inst-${index}`,
          toolKey: manifest.tool.key,
          definitionEnabled: true,
          status: "ACTIVE",
          releaseStatus: "PUBLISHED",
          version: manifest.release.version,
          manifest,
          grants: manifest.defaultGrants,
        })),
    })
    const oldCompact = (
      await listMcpToolsForWorkspace(
        {
          userId,
          workspaceId,
          role: "OWNER",
          credential: { id: "old-legacy-dev", source: "developer-key" },
          credentialGrantModel: "LEGACY_COMPAT",
          capabilityGrants: getLegacyDeveloperKeyGrants(),
        },
        oldDeps
      )
    ).map((t) => t.name)
    expect(oldCompact).toHaveLength(62)
    expect(oldCompact).toContain("core_exam_prep__chapter_create")
    expect(oldCompact).toContain("core_mock_tests__assessment_create")
    expect(oldCompact).not.toContain("core_mock_tests__attempt_record_answer")
  })
})
