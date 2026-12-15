import type { McpTool } from "./contracts"
import { formatMcpToolName, MCP_IDEMPOTENCY_FIELD } from "./contracts"
import type { ToolManifest } from "@/lib/tools/contracts"
import {
  getTrustedToolRelease,
  type TrustedToolRelease,
} from "@/lib/tools/registry"

const inventoryTools = new Set([
  "core_exam_prep__exam_list",
  "core_exam_prep__subject_list",
  "core_mock_tests__assessment_list",
  "core_mock_tests__attempt_list",
  "core_mock_tests__question_list",
])

const inventoryOutputSchema = {
  type: "object",
  required: ["status"],
  properties: {
    status: { enum: ["queued", "running", "succeeded", "failed", "cancelled"] },
    data: {
      type: "object",
      required: ["items", "nextCursor"],
      properties: {
        items: {
          type: "array",
          maxItems: 50,
          items: {
            type: "object",
            required: ["id"],
            properties: { id: { type: "string" } },
          },
        },
        nextCursor: {
          type: ["string", "null"],
          description: "Pass as cursor with the same filters when non-null.",
        },
      },
    },
  },
  if: { properties: { status: { const: "succeeded" } } },
  then: { required: ["data"] },
}

/**
 * Transforms a Character Arc Tool Manifest into a collection of MCP tool definitions.
 */
export function manifestToMcpTools(
  manifest: ToolManifest,
  release: TrustedToolRelease | undefined = getTrustedToolRelease(
    manifest.tool.key,
    manifest.release.version
  )
): McpTool[] {
  return manifest.actions.flatMap((action) => {
    const mcpName = formatMcpToolName(manifest.tool.key, action.key)
    const capability = release?.capabilities[action.key]
    if (!capability) return []
    const readOnly = capability.effect === "read"
    const description =
      `[${manifest.tool.name}] ${action.name} - ${action.description}` +
      (readOnly
        ? ""
        : " Use a unique _idempotencyKey for each intended change; retain it unchanged when retrying that change.")

    // Input schema validation & cleanup
    const rawSchema = action.inputSchema as Record<string, unknown>
    // Preserve composition, limits and all other validation keywords from the trusted manifest.
    const inputSchema: Record<string, unknown> = structuredClone(rawSchema)
    if (!readOnly) {
      inputSchema.properties = {
        ...((inputSchema.properties as Record<string, unknown>) ?? {}),
        [MCP_IDEMPOTENCY_FIELD]: {
          type: "string",
          minLength: 8,
          maxLength: 128,
          pattern: "^[!-~]+$",
          description:
            "Unique operation key. Reuse this exact key and arguments after an uncertain response; use a new key for a new change.",
        },
      }
      inputSchema.required = [
        ...((inputSchema.required as string[]) ?? []),
        MCP_IDEMPOTENCY_FIELD,
      ]
    }

    return [
      {
        name: mcpName,
        title: `${manifest.tool.name}: ${action.name}`,
        description,
        inputSchema,
        ...(inventoryTools.has(mcpName) && {
          outputSchema: inventoryOutputSchema,
        }),
        annotations: {
          readOnlyHint: readOnly,
          destructiveHint:
            !readOnly && /delete|remove|abandon|cancel/.test(action.key),
          idempotentHint: !readOnly,
          openWorldHint: false,
        },
      },
    ]
  })
}

/**
 * Transforms multiple Tool Manifests into a flat array of MCP tools.
 */
export function manifestsToMcpTools(manifests: ToolManifest[]): McpTool[] {
  return manifests.flatMap((manifest) => manifestToMcpTools(manifest))
}
