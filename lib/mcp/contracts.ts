export type McpJsonRpcRequest = {
  jsonrpc: "2.0"
  id?: string | number
  method: string
  params?: Record<string, unknown>
}

export type McpJsonRpcError = {
  code: number
  message: string
  data?: unknown
}

export type McpJsonRpcResponse = {
  jsonrpc: "2.0"
  id: string | number | null
  result?: unknown
  error?: McpJsonRpcError
}

export type McpTool = {
  name: string
  title?: string
  description: string
  inputSchema: Record<string, unknown>
  outputSchema?: Record<string, unknown>
  annotations?: {
    readOnlyHint: boolean
    destructiveHint: boolean
    idempotentHint: boolean
    openWorldHint: boolean
  }
}

export type McpTextContent = {
  type: "text"
  text: string
}

export type McpToolCallResult = {
  content: McpTextContent[]
  isError?: boolean
  structuredContent?: Record<string, unknown>
}

export const MCP_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
] as const
export const MCP_PROTOCOL_VERSION = MCP_PROTOCOL_VERSIONS[0]
export const MCP_IDEMPOTENCY_FIELD = "_idempotencyKey"

export type McpToolSurface = "compact" | "full"

/**
 * Maps strictly superseded single-item / fine-grained actions (`${toolKey}:${actionKey}`)
 * to the batch, safe, or consolidated action(s) that supersede them.
 *
 * All superseded actions remain 100% callable via `handleMcpToolCall` for backward
 * compatibility and remain discoverable via `surface: "full"` (`?surface=full`
 * on `/api/mcp`). In default `"compact"` discovery, a redundant action is hidden
 * only when at least one of its replacements is actually accessible to the caller.
 */
export const MCP_ACTION_REPLACEMENTS: Readonly<
  Record<string, readonly string[]>
> = {
  // Exam Prep — 13 prior single-item actions superseded by batch actions:
  "core.exam-prep:chapter.create": ["core.exam-prep:syllabus.apply"],
  "core.exam-prep:chapter.update": ["core.exam-prep:syllabus.apply"],
  "core.exam-prep:chapter.reorder": ["core.exam-prep:syllabus.apply"],
  "core.exam-prep:topic.create": ["core.exam-prep:syllabus.apply"],
  "core.exam-prep:topic.update": ["core.exam-prep:syllabus.apply"],
  "core.exam-prep:topic.reorder": ["core.exam-prep:syllabus.apply"],
  "core.exam-prep:exam.attach-subject": ["core.exam-prep:syllabus.apply"],
  "core.exam-prep:exam.reorder-subjects": ["core.exam-prep:syllabus.apply"],
  "core.exam-prep:topic.set-learning": ["core.exam-prep:progress.apply"],
  "core.exam-prep:topic.set-progress": ["core.exam-prep:progress.apply"],
  "core.exam-prep:topic.record-revision": ["core.exam-prep:progress.apply"],
  "core.exam-prep:topic.record-practice": ["core.exam-prep:progress.apply"],
  "core.exam-prep:topic.record-test": ["core.exam-prep:progress.apply"],
  // Exam Prep — 25 fine-grained actions superseded by 1.15.0 consolidated tools:
  "core.exam-prep:exam.list": ["core.exam-prep:study.query"],
  "core.exam-prep:exam.get-context": ["core.exam-prep:study.query"],
  "core.exam-prep:exam.get-weak-topics": ["core.exam-prep:study.query"],
  "core.exam-prep:subject.list": ["core.exam-prep:study.query"],
  "core.exam-prep:subject.get-context": ["core.exam-prep:study.query"],
  "core.exam-prep:subject.get-progress": ["core.exam-prep:study.query"],
  "core.exam-prep:exam.create": ["core.exam-prep:study.create"],
  "core.exam-prep:subject.create": ["core.exam-prep:study.create"],
  "core.exam-prep:exam.update": ["core.exam-prep:study.update"],
  "core.exam-prep:exam.update-settings": ["core.exam-prep:study.update"],
  "core.exam-prep:subject.update": ["core.exam-prep:study.update"],
  "core.exam-prep:subject.update-settings": ["core.exam-prep:study.update"],
  "core.exam-prep:exam.detach-subject": ["core.exam-prep:study.update"],
  "core.exam-prep:scheduled-test.create": [
    "core.exam-prep:scheduled-test.manage",
  ],
  "core.exam-prep:scheduled-test.update": [
    "core.exam-prep:scheduled-test.manage",
  ],
  "core.exam-prep:scheduled-test.cancel": [
    "core.exam-prep:scheduled-test.manage",
  ],
  "core.exam-prep:scheduled-test.restore": [
    "core.exam-prep:scheduled-test.manage",
  ],
  "core.exam-prep:scheduled-test.complete": [
    "core.exam-prep:scheduled-test.manage",
  ],
  "core.exam-prep:scheduled-test.reopen": [
    "core.exam-prep:scheduled-test.manage",
  ],
  "core.exam-prep:test-record.create": ["core.exam-prep:test-record.manage"],
  "core.exam-prep:test-record.update": ["core.exam-prep:test-record.manage"],
  "core.exam-prep:exam.delete": ["core.exam-prep:study.delete"],
  "core.exam-prep:subject.delete": ["core.exam-prep:study.delete"],
  "core.exam-prep:chapter.delete": ["core.exam-prep:study.delete"],
  "core.exam-prep:topic.delete": ["core.exam-prep:study.delete"],
  "core.exam-prep:scheduled-test.delete": ["core.exam-prep:study.delete"],
  "core.exam-prep:test-record.delete": ["core.exam-prep:study.delete"],
  // Mock Tests — 8 prior single-item / legacy actions superseded by batch/safe actions:
  "core.mock-tests:assessment.create": [
    "core.mock-tests:assessment.create-with-questions",
  ],
  "core.mock-tests:assessment.create-question": [
    "core.mock-tests:assessment.apply-paper-changes",
  ],
  "core.mock-tests:assessment.add-questions": [
    "core.mock-tests:assessment.apply-paper-changes",
  ],
  "core.mock-tests:assessment.remove-question": [
    "core.mock-tests:assessment.apply-paper-changes",
  ],
  "core.mock-tests:assessment.reorder-questions": [
    "core.mock-tests:assessment.apply-paper-changes",
  ],
  "core.mock-tests:question.create": ["core.mock-tests:question.create-batch"],
  "core.mock-tests:assessment.publish": [
    "core.mock-tests:assessment.publish-private",
    "core.mock-tests:assessment.publish-workspace",
  ],
  "core.mock-tests:attempt.record-answer": [
    "core.mock-tests:attempt.record-answers",
    "core.mock-tests:attempt.manage",
  ],
  // Mock Tests — 15 fine-grained actions superseded by 1.7.0 / 1.9.0 consolidated tools:
  "core.mock-tests:assessment.list": ["core.mock-tests:assessment.query"],
  "core.mock-tests:assessment.get-detail": ["core.mock-tests:assessment.query"],
  "core.mock-tests:assessment.get-questions": [
    "core.mock-tests:assessment.query",
  ],
  "core.mock-tests:assessment.get-launch-url": [
    "core.mock-tests:assessment.query",
  ],
  "core.mock-tests:question.list": ["core.mock-tests:assessment.query"],
  "core.mock-tests:attempt.list": ["core.mock-tests:attempt.query"],
  "core.mock-tests:attempt.get-analysis": ["core.mock-tests:attempt.query"],
  "core.mock-tests:assessment.get-weak-topics": [
    "core.mock-tests:attempt.query",
  ],
  "core.mock-tests:assessment.rename": [
    "core.mock-tests:assessment.manage-draft",
  ],
  "core.mock-tests:assessment.clone": [
    "core.mock-tests:assessment.manage-draft",
  ],
  "core.mock-tests:attempt.create": ["core.mock-tests:attempt.manage"],
  "core.mock-tests:attempt.record-answers": ["core.mock-tests:attempt.manage"],
  "core.mock-tests:attempt.submit": ["core.mock-tests:attempt.manage"],
  "core.mock-tests:assessment.delete": ["core.mock-tests:mock-tests.delete"],
  "core.mock-tests:question.delete": ["core.mock-tests:mock-tests.delete"],
}

export const REDUNDANT_MCP_ACTIONS: ReadonlySet<string> = new Set(
  Object.keys(MCP_ACTION_REPLACEMENTS)
)

/**
 * Returns true when an action belongs to the compact MCP discovery surface.
 * When `accessibleActions` is provided, a superseded action stays visible unless
 * at least one of its replacement actions is accessible in that same surface.
 */
export function isCompactMcpAction(
  toolKey: string,
  actionKey: string,
  accessibleActions?: ReadonlySet<string>
): boolean {
  const replacements = MCP_ACTION_REPLACEMENTS[`${toolKey}:${actionKey}`]
  if (!replacements) return true
  if (!accessibleActions) return false
  return !replacements.some((replacement) => accessibleActions.has(replacement))
}

export class McpProtocolError extends Error {
  constructor(
    readonly code: number,
    message: string
  ) {
    super(message)
    this.name = "McpProtocolError"
  }
}

export const MCP_ERROR_CODES = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  UNAUTHORIZED: -32001,
  FORBIDDEN: -32003,
} as const

/**
 * Canonical short wire names (<= 22 chars) advertised on the default compact
 * MCP discovery surface for consolidated releases (`core.exam-prep@1.15.0`
 * and `core.mock-tests@1.7.0` with `CAPABILITY_GRANTS`).
 */
export const COMPACT_MCP_WIRE_NAMES: Readonly<Record<string, string>> = {
  // Exam Prep (9)
  "core.exam-prep:study.query": "exam_query",
  "core.exam-prep:exam.get-subject-recommendations": "exam_recommendations",
  "core.exam-prep:study.create": "exam_create",
  "core.exam-prep:study.update": "exam_update",
  "core.exam-prep:syllabus.apply": "exam_syllabus_apply",
  "core.exam-prep:progress.apply": "exam_progress_apply",
  "core.exam-prep:scheduled-test.manage": "exam_schedule_manage",
  "core.exam-prep:test-record.manage": "exam_record_manage",
  "core.exam-prep:study.delete": "exam_delete",
  // Mock Tests (14)
  "core.mock-tests:assessment.query": "mock_query",
  "core.mock-tests:attempt.query": "mock_attempt_query",
  "core.mock-tests:assessment.validate": "mock_validate",
  "core.mock-tests:question.update": "mock_question_update",
  "core.mock-tests:question.create-batch": "mock_question_batch",
  "core.mock-tests:assessment.update": "mock_update",
  "core.mock-tests:assessment.create-with-questions": "mock_create_paper",
  "core.mock-tests:assessment.apply-paper-changes": "mock_edit_paper",
  "core.mock-tests:assessment.manage-draft": "mock_draft_manage",
  "core.mock-tests:assessment.publish-private": "mock_publish_private",
  "core.mock-tests:assessment.publish-workspace": "mock_publish_workspace",
  "core.mock-tests:attempt.manage": "mock_attempt_manage",
  "core.mock-tests:attempt.abandon": "mock_attempt_abandon",
  "core.mock-tests:mock-tests.delete": "mock_delete",
  "core.mock-tests:practice.create-session": "practice_create_session",
  "core.mock-tests:practice.query": "practice_query",
}

/**
 * Converts Character Arc namespaced tool & action keys into a valid MCP tool name.
 * e.g., toolKey: "core.exam-prep", actionKey: "exam.create" -> "core_exam_prep__exam_create"
 */
export function formatMcpToolName(toolKey: string, actionKey: string): string {
  const sanitizedTool = toolKey.replace(/[^a-zA-Z0-9]/g, "_")
  const sanitizedAction = actionKey.replace(/[^a-zA-Z0-9]/g, "_")
  return `${sanitizedTool}__${sanitizedAction}`
}

/**
 * Returns the short compact MCP wire name when defined, falling back to the
 * canonical full wire name (`formatMcpToolName`) otherwise.
 */
export function formatCompactMcpToolName(
  toolKey: string,
  actionKey: string
): string {
  return (
    COMPACT_MCP_WIRE_NAMES[`${toolKey}:${actionKey}`] ??
    formatMcpToolName(toolKey, actionKey)
  )
}

/**
 * Returns every wire name accepted by `tools/call` for a manifest action
 * (both its compact short name when present and its canonical full name).
 */
export function resolveMcpToolWireNames(
  toolKey: string,
  actionKey: string
): string[] {
  const canonical = formatMcpToolName(toolKey, actionKey)
  const compact = COMPACT_MCP_WIRE_NAMES[`${toolKey}:${actionKey}`]
  return compact && compact !== canonical ? [compact, canonical] : [canonical]
}

/**
 * Parses an MCP tool name back into Character Arc toolKey and actionKey.
 */
export function parseMcpToolName(
  mcpName: string,
  knownManifests: Array<{
    tool: { key: string }
    actions: Array<{ key: string }>
  }>
): { toolKey: string; actionKey: string } | null {
  for (const manifest of knownManifests) {
    const toolKey = manifest.tool.key
    for (const action of manifest.actions) {
      const actionKey = action.key
      if (formatMcpToolName(toolKey, actionKey) === mcpName) {
        return { toolKey, actionKey }
      }
    }
  }
  return null
}
