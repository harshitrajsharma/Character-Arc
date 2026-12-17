// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"

mock.module("@/lib/mcp/oauth/connection-actions", () => ({
  getMcpOAuthConnections: async () => ({
    enabled: true,
    endpoint: "https://study.example/api/mcp",
    connections: [],
  }),
  revokeMcpOAuthConnection: async () => ({ providerDisconnected: true }),
  reduceMcpOAuthConnectionAccess: async () => ({
    updated: true,
    canWrite: false,
    effectiveToolCount: 12,
  }),
}))

const { AiConnections } = await import("@/components/settings/ai-connections")

function renderAiConnections(opts: {
  enabled: boolean
  endpoint?: string
  connections?: Array<{
    id: string
    clientId: string
    clientName: string
    redirectOrigin: string
    canWrite: boolean
    approvedAt: string
    revokedAt: string | null
    lastUsedAt: string | null
  }>
}) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  client.setQueryData(["mcp-oauth-connections", "alex@example.com", "ws-1"], {
    enabled: opts.enabled,
    endpoint: opts.endpoint ?? "https://custom.deploy.test/api/mcp",
    connections: opts.connections ?? [],
  })

  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <AiConnections
        workspaceId="ws-1"
        workspaceName="Personal GATE Prep"
        viewerKey="alex@example.com"
        endpoint="https://fallback.test/api/mcp"
        copied={false}
        onCopy={() => {}}
        onDeveloper={() => {}}
        active
      />
    </QueryClientProvider>
  )
}

describe("AI Connections Onboarding UX", () => {
  test("renders required consumer hierarchy, official assistant logos, single Connect CTAs, copy fallbacks, and collapsed guides", () => {
    const html = renderAiConnections({ enabled: true })

    expect(html).toContain("Personal GATE Prep")
    expect(html).toContain("https://custom.deploy.test/api/mcp")
    expect(html).toContain("ChatGPT")
    expect(html).toContain("Claude")
    expect(html).toContain("Gemini")
    expect(html).toContain("/brand/assistants/chatgpt.svg")
    expect(html).toContain("/brand/assistants/claude.svg")
    expect(html).toContain("/brand/assistants/gemini.svg")
    expect(html).toContain('aria-label="Connect ChatGPT"')
    expect(html).toContain('aria-label="Connect Claude"')
    expect(html).toContain('aria-label="Connect Gemini"')
    expect(html).toContain("Other assistants &amp; coding agents")
    expect(html).toContain("Copy Prompt")
    expect(html).toContain("No connected applications yet")
    expect(html).toContain("Starter Workflows")
    expect(html).toContain("Set up my exam &amp; syllabus")
    expect(html).toContain("Generate &amp; publish a timed mock test")
    expect(html).toContain("Analyze my last mock test")
    expect(html).toContain("Log an external test score &amp; plan next week")
    expect(html).toContain('aria-label="Copy prompt: Set up my exam &amp; syllabus"')
    expect(html).toContain(
      'aria-label="Copy prompt: Generate &amp; publish a timed mock test"'
    )
    expect(html).toContain('aria-label="Copy prompt: Analyze my last mock test"')
    expect(html).toContain(
      'aria-label="Copy prompt: Log an external test score &amp; plan next week"'
    )
    expect(html).toContain("Manual setup &amp; CLI guides")
    expect(html).not.toMatch(/<details[^>]*open=/)

    // Assert exact page section ordering.
    const urlIdx = html.indexOf("MCP Connection URL")
    const cardsIdx = html.indexOf("Connect with an assistant")
    const otherIdx = html.indexOf("Other assistants &amp; coding agents")
    const appsIdx = html.indexOf("Connected applications")
    const workflowsIdx = html.indexOf("Starter Workflows")
    const guidesIdx = html.indexOf("Manual setup &amp; CLI guides")
    expect(urlIdx).toBeGreaterThan(-1)
    expect(cardsIdx).toBeGreaterThan(urlIdx)
    expect(otherIdx).toBeGreaterThan(cardsIdx)
    expect(appsIdx).toBeGreaterThan(otherIdx)
    expect(workflowsIdx).toBeGreaterThan(appsIdx)
    expect(guidesIdx).toBeGreaterThan(workflowsIdx)
  })

  test("renders populated active and pending-disconnect backend connections with permission badges and last-used dates", () => {
    const html = renderAiConnections({
      enabled: true,
      connections: [
        {
          id: "conn-1",
          clientId: "client-1",
          clientName: "Claude Desktop",
          redirectOrigin: "https://claude.ai",
          canWrite: true,
          approvedAt: "2026-12-10T10:00:00.000Z",
          revokedAt: null,
          lastUsedAt: "2026-12-14T10:00:00.000Z",
        },
        {
          id: "conn-2",
          clientId: "client-2",
          clientName: "Local MCP",
          redirectOrigin: "http://127.0.0.1:45991",
          canWrite: false,
          approvedAt: "2026-12-11T10:00:00.000Z",
          revokedAt: "2026-12-12T10:00:00.000Z",
          lastUsedAt: null,
        },
      ],
    })

    expect(html).toContain("2 authorized")
    expect(html).toContain("Claude Desktop")
    expect(html).toContain("Connected")
    expect(html).toContain("Read &amp; Write")
    expect(html).toContain("Last used")
    expect(html).toContain('aria-label="Revoke Claude Desktop"')
    expect(html).toContain("Local MCP")
    expect(html).toContain("Disconnect pending")
    expect(html).toContain("Read-only")
    expect(html).toContain("Not used yet")
    expect(html).toContain("Retry disconnect")
  })

  test("surfaces Developer API key fallback and hides OAuth launch onboarding when OAuth is disabled", () => {
    const html = renderAiConnections({ enabled: false })

    expect(html).toContain("Assistant sign-in is unavailable on this deployment")
    expect(html).toContain("Open Developer settings")
    expect(html).not.toContain('aria-label="Connect ChatGPT"')
    expect(html).not.toContain("Manual setup &amp; CLI guides")
  })
})
