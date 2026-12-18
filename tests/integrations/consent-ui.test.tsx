// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { renderToStaticMarkup } from "react-dom/server"
import {
  buildConsentError,
  getDefaultConsentCapabilityKeys,
  resolveConsentCapabilityKeysForModeChange,
  type McpConsentErrorCode,
  type McpOAuthConsentDetails,
} from "@/lib/mcp/oauth/consent-state"
import {
  buildActiveCapabilityCatalog,
  countToolsForCapabilityGrants,
  listOAuthConsentCapabilities,
  type CapabilityCatalogEntry,
} from "@/lib/tools/capability-catalog"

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

  test("Read and Write defaults select all OAuth-eligible read and non-destructive mutate groups while keeping hypothetical deletes disabled and preserving custom toggles", () => {
    const caps = listOAuthConsentCapabilities()
    const parseRef = (key: string) => {
      const [id, majorStr] = key.split("@")
      return { id, major: Number(majorStr) }
    }

    // Read mode selects all 5 OAuth-eligible read capabilities (5 consolidated OWNER tools, 4 VIEWER tools).
    const readDefaults = getDefaultConsentCapabilityKeys(caps, "read")
    expect(readDefaults).toEqual(
      caps.filter((c) => c.effect === "read").map((c) => c.key)
    )
    expect(readDefaults).toHaveLength(5)
    expect(
      countToolsForCapabilityGrants(readDefaults.map(parseRef), {
        surface: "oauth",
        role: "OWNER",
      })
    ).toBe(5)

    // Write mode selects all 21 OAuth-eligible read + mutate capabilities (19 compact OWNER tools).
    const initialWrite = getDefaultConsentCapabilityKeys(caps, "write")
    expect(initialWrite).toEqual(caps.map((c) => c.key))
    expect(initialWrite).toHaveLength(21)

    const afterRead = resolveConsentCapabilityKeysForModeChange({
      availableCapabilities: caps,
      selectedCapabilityKeys: initialWrite,
      nextMode: "read",
    })
    expect(afterRead).toEqual(readDefaults)
    expect(
      countToolsForCapabilityGrants(afterRead.map(parseRef), {
        surface: "oauth",
        role: "OWNER",
      })
    ).toBe(5)

    const backToWrite = resolveConsentCapabilityKeysForModeChange({
      availableCapabilities: caps,
      selectedCapabilityKeys: afterRead,
      nextMode: "write",
    })
    expect(backToWrite).toEqual(initialWrite)
    expect(
      countToolsForCapabilityGrants(backToWrite.map(parseRef), {
        surface: "oauth",
        role: "OWNER",
      })
    ).toBe(19)

    for (const defaultEnabledKey of [
      "assessment.bank.author@1",
      "assessment.bank.batch@1",
      "assessment.draft.author@1",
      "assessment.draft.compose@1",
      "assessment.readiness.read@1",
      "assessment.publish.private@1",
      "assessment.publish.workspace@1",
      "study.recommendations.read@1",
      "study.records.edit@1",
      "study.syllabus.edit@1",
      "study.syllabus.apply@1",
      "study.progress.record@1",
      "study.progress.apply@1",
      "study.schedule.edit@1",
    ]) {
      expect(backToWrite).toContain(defaultEnabledKey)
    }

    // Even if a future delete-effect entry were marked oauthEligible, strict effect === "read" / "mutate"
    // checks ensure it would never default-select in either Read or Write mode.
    const hypotheticalDeleteEntry = {
      ...buildActiveCapabilityCatalog()[0]!,
      id: "study.hypothetical.delete",
      key: "study.hypothetical.delete@1",
      effect: "delete" as unknown as CapabilityCatalogEntry["effect"],
      boundary: "destructive",
      oauthEligible: true,
    } satisfies CapabilityCatalogEntry
    const withHypotheticalDelete = listOAuthConsentCapabilities([
      ...buildActiveCapabilityCatalog(),
      hypotheticalDeleteEntry,
    ])
    const deleteConsentGroup = withHypotheticalDelete.find(
      (c) => c.id === "study.hypothetical.delete"
    )
    expect(deleteConsentGroup?.defaultSelectedForRead).toBe(false)
    expect(deleteConsentGroup?.defaultSelectedForWrite).toBe(false)

    // Starting in read mode with a customized subset preserves read choices without duplicating
    // or auto-enabling unchecked reads, while selecting all defaultSelectedForWrite mutate groups.
    const expectedMutateKeys = caps
      .filter((c) => c.effect === "mutate")
      .map((c) => c.key)
    const customReadToWrite = resolveConsentCapabilityKeysForModeChange({
      availableCapabilities: caps,
      selectedCapabilityKeys: ["study.context.read@1"],
      nextMode: "write",
    })
    expect(customReadToWrite).toEqual([
      "study.context.read@1",
      ...expectedMutateKeys,
    ])
    expect(new Set(customReadToWrite).size).toBe(customReadToWrite.length)

    // When write selections are already customized, entering write mode preserves them
    // instead of overwriting unchecked groups.
    const preservedCustomWrites = resolveConsentCapabilityKeysForModeChange({
      availableCapabilities: caps,
      selectedCapabilityKeys: ["study.context.read@1", "study.create@1"],
      nextMode: "write",
    })
    expect(preservedCustomWrites).toEqual([
      "study.context.read@1",
      "study.create@1",
    ])

    // Fresh ConsentFlow in Write mode pre-selects all 21 OAuth-eligible groups (19 compact tools)
    // and continues excluding legacy/destructive scopes.
    const freshWriteHtml = renderToStaticMarkup(
      <ConsentFlow consent={makeConsent({ availableCapabilities: caps })} />
    )
    const freshSubmitted = [
      ...freshWriteHtml.matchAll(
        /<input type="hidden" name="capability" value="([^"]+)"/g
      ),
    ].map((m) => m[1])
    expect(freshSubmitted).toEqual(initialWrite)
    expect(freshSubmitted).toContain("assessment.publish.private@1")
    expect(freshSubmitted).not.toContain("assessment.publish.legacy@1")
    expect(freshSubmitted).not.toContain("assessment.remove@1")
    expect(freshSubmitted).not.toContain("study.remove@1")
    expect(freshWriteHtml).toContain("21 groups · 19 tools")

    // Existing read-only connection rendered by ConsentFlow starts with Read defaults only.
    const existingReadConsent = makeConsent({ availableCapabilities: caps })
    const existingReadHtml = renderToStaticMarkup(
      <ConsentFlow
        consent={{
          ...existingReadConsent,
          existingConnection: {
            state: "active",
            workspaceId: existingReadConsent.memberships[0]!.workspace.id,
            workspaceName: "Personal Study",
            canWrite: false,
            redirectOrigin: "https://claude.ai",
          },
        }}
      />
    )
    expect(existingReadHtml).not.toContain('value="assessment.draft.author@1"')
    expect(existingReadHtml).toContain("5 groups · 5 tools")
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
    expect(viewerOnlyHtml).toContain("4 groups · 4 tools")
    expect(viewerOnlyHtml).not.toContain('value="assessment.readiness.read@1"')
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
