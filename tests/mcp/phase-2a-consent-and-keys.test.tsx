// @ts-expect-error Bun supplies this module in test runtime.
import { describe, expect, mock, test } from "bun:test"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createHash, randomUUID } from "node:crypto"
import { renderToStaticMarkup } from "react-dom/server"
import type { PrismaClient } from "@/generated/prisma/client"

mock.module("server-only", () => ({}))
mock.module("@/lib/mcp/oauth/connection-actions", () => ({
  decideMcpOAuthConsent: async () => ({ status: "idle" as const }),
  switchConsentAccount: async () => undefined,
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

const {
  decideMcpOAuthConsentWithDeps,
  loadMcpOAuthConsent,
} = await import("@/lib/mcp/oauth/consent-service")
const {
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
} = await import("@/lib/tools/capability-catalog")
const { ConsentFlow } = await import("@/components/integrations/consent-flow")
const { McpSettingsPanel } = await import(
  "@/components/settings/mcp-settings-panel"
)
import type {
  ConsentServiceDependencies,
  OAuthProviderClient,
} from "@/lib/mcp/oauth/consent-service"

function decodeHtmlEntities(value: string) {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
}

function readAttr(tag: string, attr: string): string | null {
  const match = new RegExp(`\\b${attr}="([^"]*)"`, "i").exec(tag)
  return match ? decodeHtmlEntities(match[1]) : null
}

function hasBoolAttr(tag: string, attr: string): boolean {
  return new RegExp(`(?:^|\\s)${attr}(?:=|\\s|>|$)`, "i").test(tag)
}

function extractConsentDecisionForm(
  html: string,
  decision: "approve" | "deny"
): FormData {
  const formMatch = /<form\b[\s\S]*?<button[^>]*name="decision"[\s\S]*?<\/form>/i.exec(
    html
  )
  if (!formMatch) {
    throw new Error("Could not locate ConsentFlow decision <form> markup.")
  }
  const formHtml = formMatch[0]
  const formData = new FormData()

  for (const inputMatch of formHtml.matchAll(/<input\b[^>]*>/gi)) {
    const tag = inputMatch[0]
    if (hasBoolAttr(tag, "disabled")) continue
    const name = readAttr(tag, "name")
    if (!name) continue
    const type = (readAttr(tag, "type") ?? "text").toLowerCase()
    const value = readAttr(tag, "value") ?? ""
    if (type === "radio" || type === "checkbox") {
      if (hasBoolAttr(tag, "checked")) {
        formData.append(name, value || "on")
      }
    } else {
      formData.append(name, value)
    }
  }

  for (const selectMatch of formHtml.matchAll(
    /<select\b([^>]*)>([\s\S]*?)<\/select>/gi
  )) {
    const selectAttrs = selectMatch[1]
    if (hasBoolAttr(selectAttrs, "disabled")) continue
    const name = readAttr(selectAttrs, "name")
    if (!name) continue
    const options = [...selectMatch[2].matchAll(/<option\b([^>]*)>/gi)]
    const selectedOption =
      options.find((opt) => hasBoolAttr(opt[1], "selected")) ?? options[0]
    if (selectedOption) {
      const value = readAttr(selectedOption[1], "value")
      if (value !== null) formData.append(name, value)
    }
  }

  formData.set("decision", decision)
  return formData
}

describe("Phase 2A consent flows, scoped developer keys, and UI", () => {
  test("consent material expansion requires confirmation, preserves active grant on cancel or provider failure, and narrows cleanly", async () => {
    const userId = randomUUID()
    const wsOwnerId = randomUUID()
    const wsViewerId = randomUUID()
    const clientId = randomUUID()
    const initialGrantVersion = randomUUID()
    const initialApprovedAt = new Date("2026-12-10T10:00:00.000Z")

    let row = {
      id: randomUUID(),
      userId,
      clientId,
      workspaceId: wsOwnerId,
      clientName: "ChatGPT",
      redirectOrigin: "https://chatgpt.com",
      grantVersion: initialGrantVersion,
      canWrite: false,
      grantModel: "LEGACY_COMPAT" as string,
      capabilityGrants: getLegacyOAuthReadGrants() as unknown,
      purpose: "Daily review" as string | null,
      expiresAt: null as Date | null,
      minRuntimeFloor: 1,
      approvedAt: initialApprovedAt as Date | null,
      revokedAt: null as Date | null,
      providerRevokedAt: null as Date | null,
      workspace: { name: "Personal", archivedAt: null as Date | null },
    }

    let approveShouldFail = false
    let redirectDestination: string | null = null

    const oauth: OAuthProviderClient = {
      getAuthorizationDetails: mock(async (id: string) => ({
        data: {
          authorization_id: id,
          redirect_uri: "https://chatgpt.com/connector/oauth",
          scope: "openid profile email",
          user: { id: userId, email: "alex@example.com" },
          client: {
            id: clientId,
            name: "ChatGPT",
            uri: "https://chatgpt.com",
            logo_uri: "",
          },
        },
        error: null,
      })) as OAuthProviderClient["getAuthorizationDetails"],
      approveAuthorization: mock(async () =>
        approveShouldFail
          ? {
              data: null,
              error: {
                name: "AuthRetryableFetchError",
                message: "upstream failure",
                status: 503,
              },
            }
          : {
              data: {
                redirect_url: "https://chatgpt.com/connector/oauth?code=ok",
              },
              error: null,
            }
      ) as OAuthProviderClient["approveAuthorization"],
      denyAuthorization: mock(async () => ({
        data: {
          redirect_url: "https://chatgpt.com/connector/oauth?error=access_denied",
        },
        error: null,
      })) as OAuthProviderClient["denyAuthorization"],
      revokeGrant: mock(async () => ({
        error: null,
      })) as OAuthProviderClient["revokeGrant"],
    }

    const prismaTables = {
      workspaceMember: {
        findMany: async () => [
          {
            workspace: {
              id: wsOwnerId,
              name: "Personal",
              slug: "personal",
              kind: "PERSONAL",
            },
            role: "OWNER",
          },
          {
            workspace: {
              id: wsViewerId,
              name: "Team",
              slug: "team",
              kind: "SHARED",
            },
            role: "VIEWER",
          },
        ],
        findFirst: async ({ where }: { where: { workspaceId?: string } }) => ({
          role: where.workspaceId === wsViewerId ? "VIEWER" : "OWNER",
        }),
      },
      mcpConnection: {
        findUnique: async () => row,
        updateMany: async ({
          where,
          data,
        }: {
          where: { grantVersion?: string }
          data: Partial<typeof row>
        }) => {
          if (where.grantVersion && row.grantVersion !== where.grantVersion) {
            return { count: 0 }
          }
          row = { ...row, ...data }
          return { count: 1 }
        },
      },
    }
    const prismaStub = {
      ...prismaTables,
      $transaction: async <T,>(cb: (tx: typeof prismaTables) => Promise<T>) =>
        cb(prismaTables),
    }

    const deps: ConsentServiceDependencies = {
      getConfig: () => ({
        issuer: "https://auth.example/auth/v1",
        resource: "https://study.example/api/mcp",
        metadata: "https://study.example/.well-known/oauth-protected-resource",
        hookSecret: "whsec_secret",
      }),
      resolveClaims: async () => ({
        sub: userId,
        email: "alex@example.com",
      }),
      getOAuthClient: async () => oauth,
      prisma: prismaStub as unknown as PrismaClient,
      redirect: (dest: string) => {
        redirectDestination = dest
        throw new Error(`__REDIRECT__:${dest}`)
      },
    }

    // 1. Loaded consent exposes reviewed OAuth groups and legacy connection marker.
    const loaded = await loadMcpOAuthConsent("authz_phase2a_1", deps)
    expect(loaded.status).toBe("ready")
    if (loaded.status === "ready") {
      expect(loaded.consent.availableCapabilities?.length).toBe(21)
      for (const expectedId of [
        "assessment.draft.compose",
        "assessment.publish.private",
        "assessment.publish.workspace",
        "study.recommendations.read",
        "study.records.edit",
        "study.syllabus.apply",
        "study.progress.apply",
      ]) {
        expect(
          loaded.consent.availableCapabilities?.some(
            (cap) => cap.id === expectedId
          )
        ).toBe(true)
      }
      expect(loaded.consent.existingConnection?.grantModel).toBe("LEGACY_COMPAT")
    }

    // 2. Material expansion without confirmExpansion is blocked while existing grant stays untouched.
    const unconfirmedExpand = new FormData()
    unconfirmedExpand.set("decision", "approve")
    unconfirmedExpand.set("workspace", wsOwnerId)
    unconfirmedExpand.set("mode", "write")
    unconfirmedExpand.set("confirmGrantChange", "on")
    const blocked = await decideMcpOAuthConsentWithDeps(
      "authz_phase2a_1",
      unconfirmedExpand,
      deps
    )
    expect(blocked).toMatchObject({
      status: "error",
      error: { code: "permission_conflict" },
    })
    expect(row.grantVersion).toBe(initialGrantVersion)
    expect(row.canWrite).toBe(false)
    expect(row.approvedAt).toEqual(initialApprovedAt)

    // 3. Denying (cancelling) expansion preserves existing valid grant and epoch.
    const denyExpand = new FormData()
    denyExpand.set("decision", "deny")
    await expect(
      decideMcpOAuthConsentWithDeps("authz_phase2a_1", denyExpand, deps)
    ).rejects.toThrow("__REDIRECT__:https://chatgpt.com/connector/oauth?error=access_denied")
    expect(row.grantVersion).toBe(initialGrantVersion)
    expect(row.canWrite).toBe(false)
    expect(row.approvedAt).toEqual(initialApprovedAt)

    // 4. Failed provider approval during confirmed expansion preserves prior grant intact.
    approveShouldFail = true
    const confirmedExpand = new FormData()
    confirmedExpand.set("decision", "approve")
    confirmedExpand.set("workspace", wsOwnerId)
    confirmedExpand.set("mode", "write")
    confirmedExpand.set("confirmExpansion", "on")
    const failedProvider = await decideMcpOAuthConsentWithDeps(
      "authz_phase2a_1",
      confirmedExpand,
      deps
    )
    expect(failedProvider).toMatchObject({
      status: "error",
      error: { code: "provider_unavailable" },
    })
    expect(row.grantVersion).toBe(initialGrantVersion)
    expect(row.canWrite).toBe(false)
    expect(row.approvedAt).toEqual(initialApprovedAt)

    // 5. Confirmed expansion when provider succeeds upgrades to CAPABILITY_GRANTS & rotates epoch.
    approveShouldFail = false
    await expect(
      decideMcpOAuthConsentWithDeps("authz_phase2a_1", confirmedExpand, deps)
    ).rejects.toThrow("__REDIRECT__:https://chatgpt.com/connector/oauth?code=ok")
    expect(redirectDestination).toBe(
      "https://chatgpt.com/connector/oauth?code=ok"
    )
    expect(row.grantVersion).not.toBe(initialGrantVersion)
    expect(row.canWrite).toBe(true)
    expect(row.grantModel).toBe("CAPABILITY_GRANTS")
    expect(row.minRuntimeFloor).toBe(2)

    // 6. Narrowing to a subset of capabilities works with confirmGrantChange.
    const reducedVersion = row.grantVersion
    const narrowForm = new FormData()
    narrowForm.set("decision", "approve")
    narrowForm.set("workspace", wsOwnerId)
    narrowForm.set("mode", "write")
    narrowForm.set("capabilitiesScoped", "1")
    narrowForm.append("capability", "study.context.read@1")
    narrowForm.append("capability", "study.create@1")
    narrowForm.set("confirmGrantChange", "on")
    await expect(
      decideMcpOAuthConsentWithDeps("authz_phase2a_2", narrowForm, deps)
    ).rejects.toThrow("__REDIRECT__:https://chatgpt.com/connector/oauth?code=ok")
    expect(row.grantVersion).not.toBe(reducedVersion)
    expect(row.capabilityGrants).toEqual([
      { id: "study.context.read", major: 1 },
      { id: "study.create", major: 1 },
    ])

    // 7. Switching to a VIEWER workspace cannot retain write capabilities even with confirmExpansion.
    const viewerSwitch = new FormData()
    viewerSwitch.set("decision", "approve")
    viewerSwitch.set("workspace", wsViewerId)
    viewerSwitch.set("mode", "write")
    viewerSwitch.set("confirmExpansion", "on")
    const viewerBlocked = await decideMcpOAuthConsentWithDeps(
      "authz_phase2a_3",
      viewerSwitch,
      deps
    )
    expect(viewerBlocked).toMatchObject({
      status: "error",
      error: { code: "permission_conflict" },
    })

    // 8. Rendered ConsentFlow renews an expired connection cleanly without conflict and clears stale expiry.
    const expiredAt = new Date(Date.now() - 86_400_000)
    row = {
      ...row,
      workspaceId: wsOwnerId,
      canWrite: false,
      capabilityGrants: getLegacyOAuthReadGrants(),
      purpose: "Daily review",
      expiresAt: expiredAt,
      grantVersion: randomUUID(),
    }
    const expiredLoaded = await loadMcpOAuthConsent("authz_phase2a_expired", deps)
    expect(expiredLoaded.status).toBe("ready")
    if (expiredLoaded.status !== "ready") return
    expect(expiredLoaded.consent.existingConnection?.isExpired).toBe(true)

    const expiredHtml = renderToStaticMarkup(
      <ConsentFlow
        consent={expiredLoaded.consent}
        defaultOptionsOpen={true}
      />
    )
    expect(expiredHtml).toContain("Previous connection expired")
    expect(expiredHtml).toContain("Expired")
    expect(expiredHtml).not.toContain('name="confirmExpansion"')
    expect(expiredHtml).toMatch(
      /<option\b(?=[^>]*value="never")(?=[^>]*selected(?:=|""|\s|>))[^>]*>/
    )
    expect(expiredHtml).not.toContain('value="keep"')

    const expiredSubmitForm = extractConsentDecisionForm(expiredHtml, "approve")
    const renewedFromVersion = row.grantVersion
    await expect(
      decideMcpOAuthConsentWithDeps(
        "authz_phase2a_expired",
        expiredSubmitForm,
        deps
      )
    ).rejects.toThrow("__REDIRECT__:https://chatgpt.com/connector/oauth?code=ok")
    expect(row.grantVersion).not.toBe(renewedFromVersion)
    expect(row.expiresAt).toBeNull()

    // Also renewing an expired connection with collapsed form (no expiresInDays or confirmGrantChange) succeeds and clears past expiry.
    const secondExpiredAt = new Date(Date.now() - 120_000)
    row = { ...row, expiresAt: secondExpiredAt, grantVersion: randomUUID() }
    const collapsedExpiredLoaded = await loadMcpOAuthConsent(
      "authz_phase2a_expired_collapsed",
      deps
    )
    expect(collapsedExpiredLoaded.status).toBe("ready")
    if (collapsedExpiredLoaded.status !== "ready") return
    const collapsedExpiredHtml = renderToStaticMarkup(
      <ConsentFlow consent={collapsedExpiredLoaded.consent} />
    )
    const collapsedExpiredForm = extractConsentDecisionForm(
      collapsedExpiredHtml,
      "approve"
    )
    collapsedExpiredForm.delete("confirmGrantChange")
    await expect(
      decideMcpOAuthConsentWithDeps(
        "authz_phase2a_expired_collapsed",
        collapsedExpiredForm,
        deps
      )
    ).rejects.toThrow("__REDIRECT__:https://chatgpt.com/connector/oauth?code=ok")
    expect(row.expiresAt).toBeNull()

    // 9. Expired connection STILL blocks unconfirmed material expansion (Read-only -> Write without confirmExpansion).
    row = {
      ...row,
      canWrite: false,
      capabilityGrants: getLegacyOAuthReadGrants(),
      expiresAt: secondExpiredAt,
      grantVersion: randomUUID(),
    }
    const preExpandExpiredVersion = row.grantVersion
    const unconfirmedExpiredExpand = extractConsentDecisionForm(
      expiredHtml,
      "approve"
    )
    unconfirmedExpiredExpand.set("mode", "write")
    unconfirmedExpiredExpand.delete("capability")
    for (const grant of getLegacyOAuthWriteGrants()) {
      unconfirmedExpiredExpand.append("capability", `${grant.id}@${grant.major}`)
    }
    const blockedExpiredExpand = await decideMcpOAuthConsentWithDeps(
      "authz_phase2a_expired_expand",
      unconfirmedExpiredExpand,
      deps
    )
    expect(blockedExpiredExpand).toMatchObject({
      status: "error",
      error: { code: "permission_conflict", title: "Confirm permission expansion" },
    })
    expect(row.grantVersion).toBe(preExpandExpiredVersion)
    expect(row.canWrite).toBe(false)

    // 10. Re-consenting an active unexpired connection while editing purpose and expiresInDays="90" succeeds without false conflict.
    row = {
      ...row,
      canWrite: true,
      capabilityGrants: getLegacyOAuthWriteGrants(),
      purpose: "Daily review",
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
      grantVersion: randomUUID(),
    }
    const activeLoaded = await loadMcpOAuthConsent("authz_phase2a_meta", deps)
    expect(activeLoaded.status).toBe("ready")
    if (activeLoaded.status !== "ready") return
    expect(activeLoaded.consent.existingConnection?.isExpired).toBe(false)

    // Fresh consent without an existing connection selects "never" (Until revoked) by default.
    const freshHtml = renderToStaticMarkup(
      <ConsentFlow
        consent={{ ...activeLoaded.consent, existingConnection: null }}
        defaultOptionsOpen={true}
      />
    )
    expect(freshHtml).toMatch(
      /<option\b(?=[^>]*value="never")(?=[^>]*selected(?:=|""|\s|>))[^>]*>/
    )

    const activeHtml = renderToStaticMarkup(
      <ConsentFlow consent={activeLoaded.consent} defaultOptionsOpen={true} />
    )
    expect(activeHtml).toMatch(
      /<option\b(?=[^>]*value="keep")(?=[^>]*selected(?:=|""|\s|>))[^>]*>/
    )
    const metaForm = extractConsentDecisionForm(activeHtml, "approve")
    expect(metaForm.has("confirmGrantChange")).toBe(false)
    metaForm.set("purpose", "Edited note for 90d window")
    metaForm.set("expiresInDays", "90")
    const beforeMetaVersion = row.grantVersion
    await expect(
      decideMcpOAuthConsentWithDeps("authz_phase2a_meta", metaForm, deps)
    ).rejects.toThrow("__REDIRECT__:https://chatgpt.com/connector/oauth?code=ok")
    expect(row.grantVersion).not.toBe(beforeMetaVersion)
    expect(row.purpose).toBe("Edited note for 90d window")
    expect(row.expiresAt).toBeInstanceOf(Date)
    expect(row.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 80 * 86_400_000)

    // Untouched "never" option on an already non-expiring connection preserves grantVersion without unnecessary rotation.
    row = { ...row, expiresAt: null }
    const noExpiryLoaded = await loadMcpOAuthConsent("authz_phase2a_keep_never", deps)
    expect(noExpiryLoaded.status).toBe("ready")
    if (noExpiryLoaded.status !== "ready") return
    const noExpiryHtml = renderToStaticMarkup(
      <ConsentFlow consent={noExpiryLoaded.consent} defaultOptionsOpen={true} />
    )
    expect(noExpiryHtml).toMatch(
      /<option\b(?=[^>]*value="never")(?=[^>]*selected(?:=|""|\s|>))[^>]*>/
    )
    const noExpiryForm = extractConsentDecisionForm(noExpiryHtml, "approve")
    const preservedEpoch = row.grantVersion
    await expect(
      decideMcpOAuthConsentWithDeps("authz_phase2a_keep_never", noExpiryForm, deps)
    ).rejects.toThrow("__REDIRECT__:https://chatgpt.com/connector/oauth?code=ok")
    expect(row.grantVersion).toBe(preservedEpoch)
  })

  test("scoped developer key creation, rotation, hashing, expiry, and UI metadata preserve boundaries", async () => {
    const workspaceId = randomUUID()
    const userId = randomUUID()
    const keyStore = new Map<
      string,
      {
        id: string
        workspaceId: string
        createdById: string
        name: string
        purpose: string | null
        profileKey: string | null
        keyHash: string
        keyPrefix: string
        grantModel: string
        capabilityGrants: unknown
        grantVersion: string
        minRuntimeFloor: number
        expiresAt: Date | null
        rotatedFromId: string | null
        createdAt: Date
        lastUsedAt: Date | null
        revokedAt: Date | null
      }
    >()

    const legacyId = randomUUID()
    keyStore.set(legacyId, {
      id: legacyId,
      workspaceId,
      createdById: userId,
      name: "Legacy CI Key",
      purpose: null,
      profileKey: null,
      keyHash: "legacy-hash",
      keyPrefix: "mcp_sec_legacy_prefix_secret",
      grantModel: "LEGACY_COMPAT",
      capabilityGrants: null,
      grantVersion: randomUUID(),
      minRuntimeFloor: 1,
      expiresAt: null,
      rotatedFromId: null,
      createdAt: new Date("2026-11-01T00:00:00Z"),
      lastUsedAt: null,
      revokedAt: null,
    })

    const tx = {
      workspaceMember: {
        findFirst: async () => ({ role: "OWNER" }),
      },
      mcpToken: {
        count: async () =>
          [...keyStore.values()].filter((row) => row.revokedAt === null).length,
        create: async ({
          data,
        }: {
          data: {
            workspaceId: string
            createdById: string
            name: string
            purpose?: string | null
            profileKey?: string | null
            keyHash: string
            keyPrefix: string
            grantModel?: string
            capabilityGrants?: unknown
            grantVersion?: string
            minRuntimeFloor?: number
            expiresAt?: Date | null
            rotatedFromId?: string | null
          }
        }) => {
          const id = randomUUID()
          const row = {
            id,
            workspaceId: data.workspaceId,
            createdById: data.createdById,
            name: data.name,
            purpose: data.purpose ?? null,
            profileKey: data.profileKey ?? null,
            keyHash: data.keyHash,
            keyPrefix: data.keyPrefix,
            grantModel: data.grantModel ?? "CAPABILITY_GRANTS",
            capabilityGrants: data.capabilityGrants ?? null,
            grantVersion: data.grantVersion ?? randomUUID(),
            minRuntimeFloor: data.minRuntimeFloor ?? 2,
            expiresAt: data.expiresAt ?? null,
            rotatedFromId: data.rotatedFromId ?? null,
            createdAt: new Date("2026-12-16T00:00:00Z"),
            lastUsedAt: null,
            revokedAt: null,
          }
          keyStore.set(id, row)
          return {
            id: row.id,
            name: row.name,
            keyPrefix: row.keyPrefix,
            createdAt: row.createdAt,
          }
        },
        findFirst: async ({
          where,
        }: {
          where: { id: string; workspaceId: string; revokedAt: null }
        }) => {
          const hit = keyStore.get(where.id)
          return hit && hit.workspaceId === where.workspaceId && !hit.revokedAt
            ? hit
            : null
        },
        findMany: async () =>
          [...keyStore.values()].filter((row) => row.revokedAt === null),
        updateMany: async ({
          where,
          data,
        }: {
          where: { id: string; revokedAt: null }
          data: { revokedAt: Date }
        }) => {
          const hit = keyStore.get(where.id)
          if (!hit || hit.revokedAt !== null) return { count: 0 }
          hit.revokedAt = data.revokedAt
          return { count: 1 }
        },
      },
    }

    mock.module("@/lib/auth/session", () => ({
      requireVerifiedClaims: async () => ({ sub: userId }),
    }))
    mock.module("@/lib/prisma", () => ({
      prisma: {
        ...tx,
        $transaction: async <T,>(cb: (client: typeof tx) => Promise<T>) => cb(tx),
      },
    }))

    const { createMcpToken, listMcpTokens, rotateMcpToken } = await import(
      "@/lib/mcp/token-actions"
    )

    // Scoped read-only key creation stores purpose, expiry, explicit grants, and hash.
    const created = await createMcpToken({
      workspaceId,
      name: "Read Audit",
      purpose: "Nightly summary script",
      profileKey: "read_only",
      expiresInDays: 30,
    })
    expect(created.profileKey).toBe("read_only")
    expect(created.grantModel).toBe("CAPABILITY_GRANTS")
    expect(created.effectiveToolCount).toBe(5)
    expect(created.purpose).toBe("Nightly summary script")
    expect(created.expiresAt).not.toBeNull()
    const createdStored = keyStore.get(created.id)!
    expect(createdStored.keyHash).toBe(
      createHash("sha256").update(created.rawSecret).digest("hex")
    )

    // Rotating the legacy key preserves its legacy grant set without adding opt-in batch/publish scopes (35 compact tools).
    const rotated = await rotateMcpToken({
      workspaceId,
      tokenId: legacyId,
      expiresInDays: 90,
    })
    expect(rotated.rotatedFromId).toBe(legacyId)
    expect(rotated.effectiveToolCount).toBe(35)
    expect(keyStore.get(legacyId)?.revokedAt).toBeInstanceOf(Date)
    expect(rotated.rawSecret).not.toContain("legacy-hash")

    // Rotating an already-expired token without explicit expiresInDays must reject and preserve the existing row.
    const expiredTokenId = randomUUID()
    keyStore.set(expiredTokenId, {
      id: expiredTokenId,
      workspaceId,
      createdById: userId,
      name: "Expired CI Key",
      purpose: "Short-lived task",
      profileKey: "read_only",
      keyHash: "expired-hash",
      keyPrefix: "mcp_sec_expired",
      grantModel: "CAPABILITY_GRANTS",
      capabilityGrants: [{ id: "study.context.read", major: 1 }],
      grantVersion: randomUUID(),
      minRuntimeFloor: 2,
      expiresAt: new Date(Date.now() - 60_000),
      rotatedFromId: null,
      createdAt: new Date("2026-11-01T00:00:00Z"),
      lastUsedAt: null,
      revokedAt: null,
    })
    await expect(
      rotateMcpToken({
        workspaceId,
        tokenId: expiredTokenId,
      })
    ).rejects.toThrow("expired")
    expect(keyStore.get(expiredTokenId)?.revokedAt).toBeNull()

    // Rotating a key whose minRuntimeFloor exceeds SUPPORTED_CAPABILITY_RUNTIME_FLOOR must reject cleanly.
    const futureFloorTokenId = randomUUID()
    keyStore.set(futureFloorTokenId, {
      id: futureFloorTokenId,
      workspaceId,
      createdById: userId,
      name: "Future Floor Key",
      purpose: null,
      profileKey: "read_only",
      keyHash: "future-floor-hash",
      keyPrefix: "mcp_sec_future",
      grantModel: "CAPABILITY_GRANTS",
      capabilityGrants: [{ id: "study.context.read", major: 1 }],
      grantVersion: randomUUID(),
      minRuntimeFloor: 99,
      expiresAt: null,
      rotatedFromId: null,
      createdAt: new Date("2026-12-16T00:00:00Z"),
      lastUsedAt: null,
      revokedAt: null,
    })
    await expect(
      rotateMcpToken({
        workspaceId,
        tokenId: futureFloorTokenId,
        expiresInDays: 30,
      })
    ).rejects.toThrow("runtime floor")
    expect(keyStore.get(futureFloorTokenId)?.revokedAt).toBeNull()

    // Rotating the expired token with an explicit expiration window succeeds with bounded expiry.
    const rotatedExpired = await rotateMcpToken({
      workspaceId,
      tokenId: expiredTokenId,
      expiresInDays: 30,
    })
    expect(rotatedExpired.rotatedFromId).toBe(expiredTokenId)
    expect(rotatedExpired.expiresAt).not.toBeNull()
    expect(keyStore.get(expiredTokenId)?.revokedAt).toBeInstanceOf(Date)

    const listed = await listMcpTokens(workspaceId)
    expect(listed).toHaveLength(4)
    expect(JSON.stringify(listed)).not.toContain(created.rawSecret)
    expect(JSON.stringify(listed)).not.toContain(rotated.rawSecret)
    expect(JSON.stringify(listed)).not.toContain(rotatedExpired.rawSecret)

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity } },
    })
    queryClient.setQueryData(
      ["mcp-oauth-connections", "alex@example.com", workspaceId],
      {
        enabled: true,
        endpoint: "https://study.example/api/mcp",
        connections: [],
      }
    )

    const panelHtml = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <McpSettingsPanel
          endpoint="https://study.example/api/mcp"
          workspaceId={workspaceId}
          viewerKey="alex@example.com"
          canManageKeys={true}
          tokens={listed}
          latestKey={null}
          pending={false}
          loading={false}
          unavailable={false}
          onCreate={() => {}}
          onRevoke={() => {}}
          onCopy={() => {}}
          onDismissKey={() => {}}
        />
      </QueryClientProvider>
    )
    expect(panelHtml).toContain("Read Audit")
    expect(panelHtml).toContain("Nightly summary script")
    expect(panelHtml).toContain("5 tools")
    expect(panelHtml).toContain("Legacy CI Key")
    expect(panelHtml).toContain("Rotated")
    expect(panelHtml).toContain("Effective authority")

    // Newly created full_workbench key includes all reviewed developer-key batch & consolidated capabilities (23 compact tools).
    const fullWorkbench = await createMcpToken({
      workspaceId,
      name: "Full Workbench",
      profileKey: "full_workbench",
      expiresInDays: 30,
    })
    expect(fullWorkbench.effectiveToolCount).toBe(23)
    expect(fullWorkbench.capabilityGrants).toEqual(
      expect.arrayContaining([
        { id: "study.syllabus.apply", major: 1 },
        { id: "study.progress.apply", major: 1 },
        { id: "assessment.bank.batch", major: 1 },
        { id: "assessment.draft.compose", major: 1 },
        { id: "assessment.publish.private", major: 1 },
        { id: "assessment.publish.workspace", major: 1 },
      ])
    )
  })
})
