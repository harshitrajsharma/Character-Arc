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
  MCP_ERROR_CODES,
  formatMcpToolName,
  MCP_IDEMPOTENCY_FIELD,
  MCP_PROTOCOL_VERSION,
  MCP_PROTOCOL_VERSIONS,
  McpProtocolError,
} from "./contracts"
import { manifestToMcpTools } from "./schema-adapter"

export type { McpToolSurface }

export type McpServerOptions = {
  surface?: McpToolSurface
}

/**
 * Strictly superseded single-item / legacy actions omitted from default `"compact"`
 * `tools/list` discovery to reduce model tool-catalog bloat without sacrificing any
 * app capability or destructive operation.
 *
 * Keys follow `${toolKey}:${actionKey}`. All 21 actions remain 100% callable via
 * `handleMcpToolCall` for backward compatibility and remain discoverable via
 * `surface: "full"` (`?surface=full` on `/api/mcp`).
 */
export const REDUNDANT_MCP_ACTIONS: ReadonlySet<string> = new Set([
  // Exam Prep (13): superseded by `syllabus.apply`
  "core.exam-prep:chapter.create",
  "core.exam-prep:chapter.update",
  "core.exam-prep:chapter.reorder",
  "core.exam-prep:topic.create",
  "core.exam-prep:topic.update",
  "core.exam-prep:topic.reorder",
  "core.exam-prep:exam.attach-subject",
  "core.exam-prep:exam.reorder-subjects",
  // Exam Prep (13): superseded by `progress.apply`
  "core.exam-prep:topic.set-learning",
  "core.exam-prep:topic.set-progress",
  "core.exam-prep:topic.record-revision",
  "core.exam-prep:topic.record-practice",
  "core.exam-prep:topic.record-test",
  // Mock Tests (8): superseded by `assessment.create-with-questions` / `assessment.apply-paper-changes`
  "core.mock-tests:assessment.create",
  "core.mock-tests:assessment.create-question",
  "core.mock-tests:assessment.add-questions",
  "core.mock-tests:assessment.remove-question",
  "core.mock-tests:assessment.reorder-questions",
  // Mock Tests (8): superseded by `question.create-batch`
  "core.mock-tests:question.create",
  // Mock Tests (8): superseded by `assessment.publish-private` / `assessment.publish-workspace`
  "core.mock-tests:assessment.publish",
  // Mock Tests (8): superseded by `attempt.record-answers`
  "core.mock-tests:attempt.record-answer",
])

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
const wireNames = new Map<string, { toolKey: string; actionKey: string }>()
for (const { manifest } of listTrustedToolReleases()) {
  for (const { key: actionKey } of manifest.actions) {
    const toolKey = manifest.tool.key
    const name = formatMcpToolName(toolKey, actionKey)
    const prior = wireNames.get(name)
    if (prior && (prior.toolKey !== toolKey || prior.actionKey !== actionKey)) {
      throw new Error(`Conflicting MCP tool name: ${name}`)
    }
    wireNames.set(name, { toolKey, actionKey })
  }
}

export async function listMcpToolsForWorkspace(
  principal: AuthenticatedMcpPrincipal,
  deps: McpServerDependencies = dependencies,
  options?: McpServerOptions
) {
  const surface = options?.surface ?? "compact"
  const installed = await deps.installations(principal.workspaceId)
  return installed
    .flatMap((installation) => {
      const resolved = resolveInstalledRelease(
        installation.toolKey,
        installation
      )
      if (resolved.reason !== null) return []
      const { release } = resolved
      return manifestToMcpTools(release.manifest, release).filter((tool) => {
        const target = wireNames.get(tool.name)!
        if (
          surface !== "full" &&
          REDUNDANT_MCP_ACTIONS.has(`${target.toolKey}:${target.actionKey}`)
        ) {
          return false
        }
        return (
          evaluateToolAccess(
            resolved,
            target.actionKey,
            mcpAccessPrincipal(principal),
            hasTrustedToolActionHandler
          ).reason === null
        )
      })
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
            serverInfo: { name: "character-arc-mcp-server", version: "1.1.0" },
            instructions:
              "Use tools/list and follow nextCursor for available actions. Start with core_exam_prep__exam_list, core_mock_tests__assessment_list, or core_mock_tests__attempt_list to find accessible IDs. Read the structuredContent result and follow data.nextCursor for more inventory. Review mutations with the user. Each change requires a unique _idempotencyKey; keep it and the arguments unchanged on retries. Study and assessment data are subject to workspace grants and agent-access settings.",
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
