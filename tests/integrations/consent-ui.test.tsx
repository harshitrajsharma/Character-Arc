// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { renderToStaticMarkup } from "react-dom/server"
import {
  buildConsentError,
  type McpConsentErrorCode,
  type McpOAuthConsentDetails,
} from "@/lib/mcp/oauth/consent-state"

mock.module("@/lib/mcp/oauth/connection-actions", () => ({
  decideMcpOAuthConsent: async () => ({ status: "idle" as const }),
  switchConsentAccount: async () => undefined,
}))

const { ConsentShell } = await import("@/components/integrations/consent-shell")
const { ConsentErrorView } = await import(
  "@/components/integrations/consent-error-view"
)
const { ConsentFlow } = await import("@/components/integrations/consent-flow")

function makeConsent(
  overrides?: Partial<McpOAuthConsentDetails>
): McpOAuthConsentDetails {
  return {
    authorizationId: "authz_01JQ9W7M2K8B3P4X",
    clientName: "Claude Desktop",
    hasClientSuppliedName: true,
    clientOrigin: "https://claude.ai",
    accountEmail: "alex@example.com",
    accountName: "Alex Sharma",
    origin: "https://claude.ai",
    callbackHost: "claude.ai",
    isLoopbackCallback: false,
    requestedScopes: ["openid", "email", "profile", "offline_access"],
    memberships: [
      {
        workspace: {
          id: randomUUID(),
          name: "Personal Study",
          slug: "personal-study",
          kind: "PERSONAL",
        },
        role: "OWNER",
      },
      {
        workspace: {
          id: randomUUID(),
          name: "Team Prep",
          slug: "team-prep",
          kind: "SHARED",
        },
        role: "VIEWER",
      },
    ],
    existingConnection: null,
    ...overrides,
  }
}

describe("Standalone MCP OAuth consent UI components", () => {
  test("ConsentShell uses CSS-first light and dark theme switching without mount flash artifacts", () => {
    const html = renderToStaticMarkup(
      <ConsentShell>
        <div>Consent Body</div>
      </ConsentShell>
    )

    expect(html).toContain("Character Arc")
    expect(html).toContain("Authorization")
    expect(html).toContain("Skip to authorization details")
    expect(html).toContain("Consent Body")
    // Sun shown only under .dark and Moon hidden under .dark, avoiding hydration flash or state.
    expect(html).toContain("hidden dark:block")
    expect(html).toContain("block dark:hidden")
    expect(html).toContain("sr-only dark:hidden")
    expect(html).toContain("sr-only hidden dark:block")
    expect(html).toContain("Switch to dark mode")
    expect(html).toContain("Switch to light mode")
    expect(html).not.toContain("opacity-0")
  })

  test("ConsentFlow preselects Read & Write access for eligible memberships and shows unverified name warning, verified origin, scopes, and actions", () => {
    const html = renderToStaticMarkup(<ConsentFlow consent={makeConsent()} />)

    expect(html).toContain("Connect Claude Desktop to Character Arc")
    expect(html).toContain("Application name is self-reported by the client")
    expect(html).toContain("Alex Sharma")
    expect(html).toContain("alex@example.com")
    expect(html).toContain("Switch account")
    expect(html).toContain("Verified callback origin")
    expect(html).toContain("Provider verified")
    expect(html).toContain("https://claude.ai")
    expect(html).toContain("Read &amp; Write access")
    expect(html).toContain("Default")
    expect(html).toContain("Read-only access")
    expect(html.indexOf("Read &amp; Write access")).toBeLessThan(
      html.indexOf("Read-only access")
    )
    expect(html).toContain("Requested account permissions (4)")
    expect(html).toContain("Settings → AI Connections")
    expect(html).toContain("Deny")
    expect(html).toContain("Allow access")
    // Eligible OWNER membership preselects Read & Write (write) by default.
    expect(html).toMatch(
      /<input(?=[^>]*value="write")(?=[^>]*checked="")[^>]*>/
    )
    expect(html).not.toMatch(
      /<input(?=[^>]*value="read")(?=[^>]*checked="")[^>]*>/
    )
  })

  test("ConsentFlow handles loopback callbacks, no-workspace users, VIEWER read-only enforcement, and existing conflicts", () => {
    const loopbackHtml = renderToStaticMarkup(
      <ConsentFlow
        consent={makeConsent({
          origin: "http://localhost:6274",
          callbackHost: "localhost:6274",
          isLoopbackCallback: true,
        })}
      />
    )
    expect(loopbackHtml).toContain("Verified local callback on this device")

    const viewerId = randomUUID()
    const viewerOnlyHtml = renderToStaticMarkup(
      <ConsentFlow
        consent={makeConsent({
          memberships: [
            {
              workspace: {
                id: viewerId,
                name: "Shared Board",
                slug: "shared-board",
                kind: "SHARED",
              },
              role: "VIEWER",
            },
          ],
        })}
      />
    )
    expect(viewerOnlyHtml).toContain("Viewer role")
    expect(viewerOnlyHtml).toContain("Restricted")
    expect(viewerOnlyHtml).toMatch(
      /<input(?=[^>]*value="write")(?=[^>]*disabled="")[^>]*>/
    )
    expect(viewerOnlyHtml).toMatch(
      /<input(?=[^>]*value="read")(?=[^>]*checked="")[^>]*>/
    )

    const noWsHtml = renderToStaticMarkup(
      <ConsentFlow consent={makeConsent({ memberships: [] })} />
    )
    expect(noWsHtml).toContain("No accessible workspaces")
    expect(noWsHtml).toContain("Open Workspace")

    const pendingDisconnectHtml = renderToStaticMarkup(
      <ConsentFlow
        consent={makeConsent({
          existingConnection: {
            state: "pending_provider_disconnect",
            workspaceId: viewerId,
            workspaceName: "Shared Board",
            canWrite: false,
            redirectOrigin: "https://claude.ai",
          },
        })}
      />
    )
    expect(pendingDisconnectHtml).toContain("Disconnect pending completion")
  })

  test("ConsentErrorView renders safe contextual feedback and recovery actions for all 7 failure modes", () => {
    const codes: McpConsentErrorCode[] = [
      "oauth_unavailable",
      "invalid_request",
      "expired_request",
      "auth_required",
      "provider_unavailable",
      "account_mismatch",
      "permission_conflict",
    ]
    const rawOpaqueId = "authz_opaque_sensitive_999"

    for (const code of codes) {
      const error = buildConsentError(code)
      const html = renderToStaticMarkup(
        <ConsentErrorView error={error} authorizationId={rawOpaqueId} />
      )
      expect(html).toContain(error.title)
      expect(html).toContain(error.message)
      expect(html).toContain(error.recovery)
      expect(html).toContain("What to do next")
      expect(html).toContain("Go to Workspace")
      if (code === "auth_required") {
        expect(html).toContain("Sign in to continue")
        expect(html).toContain(encodeURIComponent(rawOpaqueId))
      }
      if (code === "provider_unavailable") {
        expect(html).toContain("Try again")
        expect(html).toContain(encodeURIComponent(rawOpaqueId))
      }
      if (code === "account_mismatch") {
        expect(html).toContain("Switch account")
      }
    }
  })
})
