import { createHash, randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import {
  executeToolActionForPrincipal,
  hasTrustedToolActionHandler,
} from "@/lib/tools/execute-tool-action"
import { listTrustedToolReleases } from "@/lib/tools/registry"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import type { AuthenticatedMcpPrincipal } from "./auth"
import {
  evaluateToolAccess,
  resolveInstalledRelease,
  type AccessInstallation,
} from "@/lib/tools/effective-access"
import { mcpAccessPrincipal } from "./discovery-access"
import type {
  McpJsonRpcResponse,
  McpToolCallResult,
  McpToolSurface,
} from "./contracts"
import {
  COMPACT_MCP_WIRE_NAMES,
  MCP_ERROR_CODES,
  MCP_ACTION_REPLACEMENTS,
  REDUNDANT_MCP_ACTIONS,
  formatCompactMcpToolName,
  isCompactMcpAction,
  resolveMcpToolWireNames,
  MCP_IDEMPOTENCY_FIELD,
  MCP_PROTOCOL_VERSION,
  MCP_PROTOCOL_VERSIONS,
  McpProtocolError,
} from "./contracts"
import { manifestToMcpTools } from "./schema-adapter"

export {
  COMPACT_MCP_WIRE_NAMES,
  MCP_ACTION_REPLACEMENTS,
  REDUNDANT_MCP_ACTIONS,
  formatCompactMcpToolName,
  isCompactMcpAction,
  resolveMcpToolWireNames,
}
export type { McpToolSurface }

export type McpServerOptions = {
  surface?: McpToolSurface
}

export type McpServerDependencies = {
  installations: (
    workspaceId: string,
    toolKey?: string
  ) => Promise<AccessInstallation[]>
  execute: typeof executeToolActionForPrincipal
}
const dependencies: McpServerDependencies = {
  installations: async (workspaceId, toolKey) => {
    const rows = await prisma.toolInstallation.findMany({
      where: {
        workspaceId,
        workspace: { archivedAt: null },
        ...(toolKey ? { toolDefinition: { key: toolKey } } : {}),
      },
      select: {
        id: true,
        status: true,
        toolDefinitionId: true,
        toolDefinition: { select: { key: true, enabled: true } },
        toolRelease: {
          select: {
            toolDefinitionId: true,
            version: true,
            manifest: true,
            status: true,
          },
        },
        grants: {
          where: { workspaceId },
          select: { permissionKey: true, effect: true, constraints: true },
        },
      },
    })
    return rows.map((row) => ({
      id: row.id,
      toolKey: row.toolDefinition.key,
      status: row.status,
      definitionEnabled: row.toolDefinition.enabled,
      releaseStatus:
        row.toolDefinitionId === row.toolRelease.toolDefinitionId
          ? row.toolRelease.status
          : "INVALID",
      version: row.toolRelease.version,
      manifest: row.toolRelease.manifest,
      grants: row.grants,
    }))
  },
  execute: executeToolActionForPrincipal,
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return !!input && typeof input === "object" && !Array.isArray(input)
}
const CONSOLIDATED_MARKER_ACTION: Readonly<Record<string, string>> = {
  "core.exam-prep": "study.query",
  "core.mock-tests": "assessment.query",
}

function supportsCompactWireNames(
  toolKey: string,
  actions: readonly { key: string }[]
): boolean {
  const marker = CONSOLIDATED_MARKER_ACTION[toolKey]
  return marker ? actions.some((action) => action.key === marker) : false
}

const wireNames = new Map<string, { toolKey: string; actionKey: string }>()
for (const { manifest } of listTrustedToolReleases()) {
  for (const { key: actionKey } of manifest.actions) {
    const toolKey = manifest.tool.key
    for (const name of resolveMcpToolWireNames(toolKey, actionKey)) {
      const prior = wireNames.get(name)
      if (prior && (prior.toolKey !== toolKey || prior.actionKey !== actionKey)) {
        throw new Error(`Conflicting MCP tool name: ${name}`)
      }
      wireNames.set(name, { toolKey, actionKey })
    }
  }
}

export async function listMcpToolsForWorkspace(
  principal: AuthenticatedMcpPrincipal,
  deps: McpServerDependencies = dependencies,
  options?: McpServerOptions
) {
  const surface = options?.surface ?? "compact"
  const installed = await deps.installations(principal.workspaceId)
  const accessPrincipal = mcpAccessPrincipal(principal)
  const usesShortWireNames =
    surface === "compact" &&
    accessPrincipal.credentialGrantModel === "CAPABILITY_GRANTS"
  const permittedTools = installed.flatMap((installation) => {
    const resolved = resolveInstalledRelease(
      installation.toolKey,
      installation
    )
    if (resolved.reason !== null) return []
    const { release } = resolved
    const releaseSupportsShortNames =
      usesShortWireNames &&
      supportsCompactWireNames(
        release.manifest.tool.key,
        release.manifest.actions
      )
    return manifestToMcpTools(release.manifest, release).flatMap((tool) => {
      const target = wireNames.get(tool.name)!
      const allowed =
        evaluateToolAccess(
          resolved,
          target.actionKey,
          accessPrincipal,
          hasTrustedToolActionHandler
        ).reason === null
      return allowed ? [{ tool, target, releaseSupportsShortNames }] : []
    })
  })

  if (surface === "full") {
    return permittedTools
      .map(({ tool }) => tool)
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  const accessibleActions = new Set(
    permittedTools.map(({ target }) => `${target.toolKey}:${target.actionKey}`)
  )
  return permittedTools
    .filter(({ target }) =>
      isCompactMcpAction(target.toolKey, target.actionKey, accessibleActions)
    )
    .map(({ tool, target, releaseSupportsShortNames }) => {
      if (!releaseSupportsShortNames) return tool
      const shortName = formatCompactMcpToolName(
        target.toolKey,
        target.actionKey
      )
      return shortName === tool.name ? tool : { ...tool, name: shortName }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function handleMcpToolCall(
  params: Record<string, unknown>,
  principal: AuthenticatedMcpPrincipal,
  deps: McpServerDependencies = dependencies
): Promise<McpToolCallResult> {
  if (
    typeof params.name !== "string" ||
    !params.name ||
    params.name.length > 128 ||
    (params.arguments !== undefined && !isRecord(params.arguments))
  ) {
    throw new McpProtocolError(
      MCP_ERROR_CODES.INVALID_PARAMS,
      "tools/call requires a tool name and object arguments."
    )
  }
  const target = wireNames.get(params.name)
  if (!target)
    throw new McpProtocolError(
      MCP_ERROR_CODES.INVALID_PARAMS,
      "Unknown tool name."
    )

  const installed = await deps.installations(
    principal.workspaceId,
    target.toolKey
  )
  const installation = installed.find((row) => row.toolKey === target.toolKey)
  const resolved = resolveInstalledRelease(target.toolKey, installation)
  const access = evaluateToolAccess(
    resolved,
    target.actionKey,
    mcpAccessPrincipal(principal),
    hasTrustedToolActionHandler
  )
  if (!installation || access.reason !== null)
    return toolError(
      "FORBIDDEN",
      "The tool is not enabled and permitted in this workspace."
    )

  const args = {
    ...((params.arguments as Record<string, unknown> | undefined) ?? {}),
  }
  const operationKey = args[MCP_IDEMPOTENCY_FIELD]
  delete args[MCP_IDEMPOTENCY_FIELD]
  if (
    access.capability.effect !== "read" &&
    (typeof operationKey !== "string" ||
      operationKey.length < 8 ||
      operationKey.length > 128 ||
      !/^[\x21-\x7e]+$/.test(operationKey))
  ) {
    return toolError(
      "INVALID_INPUT",
      "Provide _idempotencyKey (8–128 visible ASCII characters) for this change. Reuse the same key and arguments when retrying it."
    )
  }
  const idempotencyKey =
    access.capability.effect === "read"
      ? `mcp-read-${randomUUID()}`
      : `mcp-${createHash("sha256")
          .update(
            JSON.stringify([
              principal.userId,
              principal.workspaceId,
              params.name,
              operationKey,
            ])
          )
          .digest("hex")}`
  try {
    const result = await deps.execute(
      {
        workspaceId: principal.workspaceId,
        installationId: installation.id,
        toolKey: target.toolKey,
        actionKey: target.actionKey,
        idempotencyKey,
        input: args,
        expectedManifestVersion: installation.version,
      },
      {
        actorId: principal.userId,
        workspaceId: principal.workspaceId,
        invocationSource: "mcp",
        ...(principal.credential ? { credential: principal.credential } : {}),
        ...(principal.oauthGrantVersion
          ? { oauthGrantVersion: principal.oauthGrantVersion }
          : {}),
      }
    )
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: result as unknown as Record<string, unknown>,
      isError: result.status === "failed" || result.status === "cancelled",
    }
  } catch (error) {
    if (error instanceof ToolActionExecutionError) {
      const safe = [
        "INVALID_INPUT",
        "FORBIDDEN",
        "NOT_AVAILABLE",
        "REVISION_CONFLICT",
        "ATTEMPT_EXPIRED",
        "ATTEMPT_CLOSED",
        "RUN_IN_PROGRESS",
        "HANDLER_MISSING",
        "RELEASE_MISMATCH",
      ].includes(error.code)
      return toolError(
        error.code,
        safe
          ? error.message
          : "The action could not be completed. Retry with the same operation key if its outcome is uncertain."
      )
    }
    // Unknown exceptions may contain SQL, tokens or connection strings. Never send them to clients.
    return toolError(
      "INTERNAL_ERROR",
      "The action could not be completed. Retry with the same operation key if its outcome is uncertain."
    )
  }
}
function toolError(code: string, message: string): McpToolCallResult {
  const data = { status: "failed", code, message }
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
    structuredContent: data,
    isError: true,
  }
}

export async function processMcpJsonRpcRequest(
  body: unknown,
  principal: AuthenticatedMcpPrincipal,
  deps: McpServerDependencies = dependencies,
  options?: McpServerOptions
): Promise<McpJsonRpcResponse | null> {
  const id =
    isRecord(body) &&
    (typeof body.id === "string" ||
      (typeof body.id === "number" && Number.isInteger(body.id)))
      ? body.id
      : null
  const invalid = (
    message = "Invalid JSON-RPC 2.0 request."
  ): McpJsonRpcResponse => ({
    jsonrpc: "2.0",
    id,
    error: { code: MCP_ERROR_CODES.INVALID_REQUEST, message },
  })
  if (
    !isRecord(body) ||
    body.jsonrpc !== "2.0" ||
    typeof body.method !== "string" ||
    ("id" in body && id === null) ||
    (body.params !== undefined && !isRecord(body.params))
  )
    return invalid()
  // Only a validated message without id is a notification; it never invokes mutating tools.
  if (!("id" in body)) return null
  const params = (body.params ?? {}) as Record<string, unknown>
  try {
    switch (body.method) {
      case "initialize": {
        if (
          typeof params.protocolVersion !== "string" ||
          !isRecord(params.clientInfo) ||
          typeof params.clientInfo.name !== "string" ||
          typeof params.clientInfo.version !== "string" ||
          !isRecord(params.capabilities)
        ) {
          throw new McpProtocolError(
            MCP_ERROR_CODES.INVALID_PARAMS,
            "initialize requires protocolVersion, capabilities and clientInfo."
          )
        }
        const protocolVersion = MCP_PROTOCOL_VERSIONS.includes(
          params.protocolVersion as (typeof MCP_PROTOCOL_VERSIONS)[number]
        )
          ? params.protocolVersion
          : MCP_PROTOCOL_VERSION
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: {
              name: "character-arc-mcp-server",
              version: "1.1.0",
              icons: [
                {
                  src: "https://www.characterarc.xyz/icons/icon-192.png?v=2",
                  mimeType: "image/png",
                  sizes: ["192x192"],
                },
              ],
            },
            instructions: [
              "Character Arc MCP Server — follow tools/list (and nextCursor if present) for available actions.",
              'Discovery & IDs: Start with exam_query (view: "exam_list"), mock_query (view: "assessment_list"), or mock_attempt_query (view: "attempt_list"). Read structuredContent and follow data.nextCursor for more pages.',
              "Minimum-call Mock Test flow: Call mock_create_paper (up to 20 inline newQuestion items; pass examBlockId and per-question targets from exam_query to link progress), then call mock_publish_private (personal workspace) or mock_publish_workspace (shared workspace) and share the returned playable CBT launchUrl (no separate launch_url or mock_validate call needed on the happy path).",
              "Large papers (>20 new questions): Append batches of up to 20 via mock_edit_paper (op: \"create_and_add\") using the returned revision before publishing.",
              "Practice Room (untimed daily drills, separate from Mock Tests/Attempts): Start with practice_query (view: \"recent_activity\", opt date, month, fromDate/toDate <=366d, days 1–366 default 14, kind, limit <=200) for range, streaks, totals, dailyBreakdown, events, touched/stale topics & attempts (or \"insights\" | \"session_list\" | \"session_detail\"), then call practice_create_session (explicit questionIds or multi-subject blockIds + tags/PYQ/historyStatus filters) and share the returned launchUrl.",
              "Tagging hygiene: NEVER duplicate Exam Prep subject/chapter/topic names inside question tags — use targets/blockIds for syllabus hierarchy and tags strictly for cross-cutting labels (e.g. nptel-mock, tricky, formula-based).",
              "Student-first guardrail: Do NOT use mock_attempt_manage to answer a test on the student's behalf unless they explicitly ask to take it in chat. Normally publish the test, share launchUrl for the CBT exam room, and call mock_attempt_query (view: \"analysis\") after submission.",
              "Mutations & concurrency: Review mutations with the user. Always pass a unique _idempotencyKey (reuse the exact key and arguments on retry) and honor expectedRevision optimistic locking.",
              "Access scope: All study and assessment data are bounded by workspace grants and item-level allowAgentAccess settings.",
            ].join("\n"),
          },
        }
      }
      case "ping":
        return { jsonrpc: "2.0", id, result: {} }
      case "tools/list": {
        const tools = await listMcpToolsForWorkspace(principal, deps, options)
        let start = 0
        if (params.cursor !== undefined) {
          try {
            if (typeof params.cursor !== "string" || params.cursor.length > 512)
              throw new Error()
            const cursor = JSON.parse(
              Buffer.from(params.cursor, "base64url").toString()
            )
            if (!isRecord(cursor) || typeof cursor.after !== "string")
              throw new Error()
            const index = tools.findIndex((tool) => tool.name === cursor.after)
            if (index < 0) throw new Error()
            start = index + 1
          } catch {
            throw new McpProtocolError(
              MCP_ERROR_CODES.INVALID_PARAMS,
              "Invalid or expired tools cursor. Restart tools/list."
            )
          }
        }
        const page = tools.slice(start, start + 40)
        const nextCursor =
          start + page.length < tools.length
            ? Buffer.from(
                JSON.stringify({ after: page.at(-1)!.name })
              ).toString("base64url")
            : undefined
        return {
          jsonrpc: "2.0",
          id,
          result: { tools: page, ...(nextCursor ? { nextCursor } : {}) },
        }
      }
      case "tools/call":
        return {
          jsonrpc: "2.0",
          id,
          result: await handleMcpToolCall(params, principal, deps),
        }
      default:
        throw new McpProtocolError(
          MCP_ERROR_CODES.METHOD_NOT_FOUND,
          "Method not supported by this server."
        )
    }
  } catch (error) {
    return {
      jsonrpc: "2.0",
      id,
      error:
        error instanceof McpProtocolError
          ? { code: error.code, message: error.message }
          : {
              code: MCP_ERROR_CODES.INTERNAL_ERROR,
              message: "MCP request failed. Please retry later.",
            },
    }
  }
}
