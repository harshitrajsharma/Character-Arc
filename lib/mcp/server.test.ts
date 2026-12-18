// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, mock, test } from "bun:test"
mock.module("server-only", () => ({}))

import {
  MCP_IDEMPOTENCY_FIELD,
  formatMcpToolName,
  isCompactMcpAction,
  parseMcpToolName,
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
  listDeveloperKeyCapabilities,
  listDeveloperKeyProfiles,
  listOAuthConsentCapabilities,
} from "@/lib/tools/capability-catalog"
import { listFirstPartyToolManifests } from "@/lib/tools/registry"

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
  test("REDUNDANT_MCP_ACTIONS enumerates the exact 21 superseded actions in active manifests", () => {
    expect(REDUNDANT_MCP_ACTIONS.size).toBe(21)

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
    expect(new Set(redundantWireNames).size).toBe(21)
  })

  test("default tools/list excludes all 21 redundant actions and keeps batch replacements, destructive deletes, and unique tools", async () => {
    const deps = makeDeps()
    const compactDirect = await listMcpToolsForWorkspace(
      fullScopedDevPrincipal,
      deps
    )
    const compactRpc = await listAllViaRpc(fullScopedDevPrincipal, deps)

    expect(compactRpc.names).toEqual(compactDirect.map((t) => t.name))
    expect(compactDirect).toHaveLength(51)
    expect(compactRpc.pageSizes).toEqual([40, 11])
    expect([...compactRpc.names].sort((a, b) => a.localeCompare(b))).toEqual(
      compactRpc.names
    )

    const redundantWireNames = [...REDUNDANT_MCP_ACTIONS].map((entry) => {
      const [toolKey, actionKey] = entry.split(":")
      return formatMcpToolName(toolKey!, actionKey!)
    })
    for (const hiddenName of redundantWireNames) {
      expect(compactRpc.names).not.toContain(hiddenName)
    }

    const requiredBatchAndSafeReplacements = [
      "core_exam_prep__syllabus_apply",
      "core_exam_prep__progress_apply",
      "core_mock_tests__assessment_create_with_questions",
      "core_mock_tests__assessment_apply_paper_changes",
      "core_mock_tests__question_create_batch",
      "core_mock_tests__assessment_publish_private",
      "core_mock_tests__assessment_publish_workspace",
      "core_mock_tests__attempt_record_answers",
    ]
    for (const expected of requiredBatchAndSafeReplacements) {
      expect(compactRpc.names).toContain(expected)
    }

    const requiredDestructiveDeleteTools = [
      "core_exam_prep__exam_delete",
      "core_exam_prep__chapter_delete",
      "core_exam_prep__topic_delete",
      "core_exam_prep__scheduled_test_delete",
      "core_exam_prep__test_record_delete",
      "core_mock_tests__question_delete",
      "core_mock_tests__assessment_delete",
    ]
    for (const destructive of requiredDestructiveDeleteTools) {
      expect(compactRpc.names).toContain(destructive)
    }

    const requiredUniqueCapabilities = [
      "core_mock_tests__assessment_clone",
      "core_mock_tests__attempt_abandon",
      "core_exam_prep__exam_detach_subject",
      "core_mock_tests__assessment_rename",
      "core_mock_tests__assessment_validate",
      "core_mock_tests__assessment_get_launch_url",
    ]
    for (const unique of requiredUniqueCapabilities) {
      expect(compactRpc.names).toContain(unique)
    }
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

    expect(fullDirect).toHaveLength(72)
    expect(fullRpc.names).toEqual(fullDirect.map((t) => t.name))
    expect(fullRpc.pageSizes).toEqual([40, 32])
    expect([...fullRpc.names].sort((a, b) => a.localeCompare(b))).toEqual(
      fullRpc.names
    )

    const compactSet = new Set(compactDirect.map((t) => t.name))
    const hiddenOnly = fullRpc.names.filter((name) => !compactSet.has(name))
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
    expect(executedCalls).toHaveLength(2)
  })

  test("capability catalog UI toolCounts match compact tools/list counts across Developer Key profiles and OAuth Consent", async () => {
    const deps = makeDeps()
    for (const actionId of REDUNDANT_MCP_ACTIONS) {
      const [toolKey, actionKey] = actionId.split(":")
      expect(isCompactMcpAction(toolKey!, actionKey!)).toBe(false)
    }
    expect(isCompactMcpAction("core.exam-prep", "syllabus.apply")).toBe(true)

    for (const profile of listDeveloperKeyProfiles()) {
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
})
