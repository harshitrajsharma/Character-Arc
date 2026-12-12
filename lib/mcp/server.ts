import { createHash, randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import {
  executeToolActionForPrincipal,
  hasTrustedToolActionHandler,
} from "@/lib/tools/execute-tool-action"
import { listFirstPartyToolManifests } from "@/lib/tools/registry"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import {
  evaluateToolPermissions,
  type ToolGrantLike,
} from "@/lib/tools/permissions"
import { parseToolManifest, type ToolManifest } from "@/lib/tools/contracts"
import type { AuthenticatedMcpPrincipal } from "./auth"
import type { McpJsonRpcResponse, McpToolCallResult } from "./contracts"
import {
  MCP_ERROR_CODES,
  MCP_IDEMPOTENCY_FIELD,
  MCP_PROTOCOL_VERSION,
  MCP_PROTOCOL_VERSIONS,
  McpProtocolError,
} from "./contracts"
import { manifestToMcpTools } from "./schema-adapter"

type Installation = {
  id: string
  toolKey: string
  version: string
  manifest: unknown
  grants: ToolGrantLike[]
}
export type McpServerDependencies = {
  installations: (
    workspaceId: string,
    toolKey?: string
  ) => Promise<Installation[]>
  execute: typeof executeToolActionForPrincipal
}
const dependencies: McpServerDependencies = {
  installations: async (workspaceId, toolKey) => {
    const rows = await prisma.toolInstallation.findMany({
      where: {
        workspaceId,
        status: "ACTIVE",
        workspace: { archivedAt: null },
        toolDefinition: { enabled: true, ...(toolKey ? { key: toolKey } : {}) },
        toolRelease: { status: "PUBLISHED" },
      },
      select: {
        id: true,
        toolDefinition: { select: { key: true } },
        toolRelease: { select: { version: true, manifest: true } },
        grants: {
          select: { permissionKey: true, effect: true, constraints: true },
        },
      },
    })
    return rows.map((row) => ({
      id: row.id,
      toolKey: row.toolDefinition.key,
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
function isReadOnly(action: ToolManifest["actions"][number]) {
  return action.requiredPermissions.every((permission) =>
    permission.startsWith("blocks.read")
  )
}
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`)
      .join(",")}}`
  }
  return JSON.stringify(value) ?? "null"
}
const catalog = listFirstPartyToolManifests().map((manifest) => {
  const canonicalManifest = canonicalJson(manifest)
  const actions = manifestToMcpTools(manifest).map((tool, index) => ({
    action: manifest.actions[index],
    tool,
    trustedHandler: hasTrustedToolActionHandler(
      manifest.tool.key,
      manifest.actions[index].key
    ),
  }))
  return {
    key: manifest.tool.key,
    version: manifest.release.version,
    canonicalManifest,
    actions,
  }
})
const catalogByToolName = new Map(
  catalog.flatMap((release) =>
    release.actions.map(
      (entry) => [entry.tool.name, { release, ...entry }] as const
    )
  )
)

function selectTrustedInstallation(
  installed: Installation[],
  release: (typeof catalog)[number]
) {
  const installation = installed.find(
    (item) => item.toolKey === release.key && item.version === release.version
  )
  if (!installation) return null
  try {
    return canonicalJson(parseToolManifest(installation.manifest)) ===
      release.canonicalManifest
      ? installation
      : null
  } catch {
    return null
  }
}
function actionAllowed(
  installation: Installation,
  action: ToolManifest["actions"][number],
  role: AuthenticatedMcpPrincipal["role"]
) {
  if (role === "VIEWER" && !isReadOnly(action)) return false
  return evaluateToolPermissions(
    installation.grants,
    action.requiredPermissions,
    {
      installationId: installation.id,
      originInstallationId: installation.id,
      blockTypeKeys: [
        ...new Set([
          action.output.rootBlockTypeKey,
          ...action.output.createsBlockTypeKeys,
          ...action.output.writesBlockTypeKeys,
        ]),
      ],
    }
  ).allowed
}
export async function listMcpToolsForWorkspace(
  principal: AuthenticatedMcpPrincipal,
  deps = dependencies
) {
  // Discovery is read-only and fail-closed. Installation/grant changes require the normal web UI.
  const installed = await deps.installations(principal.workspaceId)
  return catalog
    .flatMap((release) => {
      const installation = selectTrustedInstallation(installed, release)
      if (!installation) return []
      return release.actions
        .filter(
          ({ action, trustedHandler }) =>
            trustedHandler &&
            actionAllowed(installation, action, principal.role)
        )
        .map(({ tool }) => tool)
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
  const target = catalogByToolName.get(params.name)
  if (!target)
    throw new McpProtocolError(
      MCP_ERROR_CODES.INVALID_PARAMS,
      "Unknown tool name."
    )
  // Resolve the requested capability before reading any workspace-specific releases.
  const installation = selectTrustedInstallation(
    await deps.installations(principal.workspaceId, target.release.key),
    target.release
  )
  if (
    !installation ||
    !target.trustedHandler ||
    !actionAllowed(installation, target.action, principal.role)
  )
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
    !isReadOnly(target.action) &&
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
  const idempotencyKey = isReadOnly(target.action)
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
        toolKey: target.release.key,
        actionKey: target.action.key,
        idempotencyKey,
        input: args,
      },
      {
        actorId: principal.userId,
        workspaceId: principal.workspaceId,
        invocationSource: "mcp",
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
  deps: McpServerDependencies = dependencies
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
        const tools = await listMcpToolsForWorkspace(principal, deps)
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
