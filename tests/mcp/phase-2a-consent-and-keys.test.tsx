// @ts-expect-error Bun supplies this module in test runtime.
import { describe, expect, mock, test } from "bun:test"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createHash, randomUUID } from "node:crypto"
import { renderToStaticMarkup } from "react-dom/server"
import type { PrismaClient } from "@/generated/prisma/client"

mock.module("server-only", () => ({}))

const {
  decideMcpOAuthConsentWithDeps,
  loadMcpOAuthConsent,
} = await import("@/lib/mcp/oauth/consent-service")
const {
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
} = await import("@/lib/tools/capability-catalog")
const { McpSettingsPanel } = await import(
  "@/components/settings/mcp-settings-panel"
)
import type {
  ConsentServiceDependencies,
  OAuthProviderClient,
} from "@/lib/mcp/oauth/consent-service"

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
      expect(loaded.consent.availableCapabilities?.length).toBe(7)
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
    expect(created.effectiveToolCount).toBe(13)
    expect(created.purpose).toBe("Nightly summary script")
    expect(created.expiresAt).not.toBeNull()
    const createdStored = keyStore.get(created.id)!
    expect(createdStored.keyHash).toBe(
      createHash("sha256").update(created.rawSecret).digest("hex")
    )

    // Rotating the legacy key preserves its exact 63 reviewed grants atomically while revoking the old key.
    const rotated = await rotateMcpToken({
      workspaceId,
      tokenId: legacyId,
      expiresInDays: 90,
    })
    expect(rotated.rotatedFromId).toBe(legacyId)
    expect(rotated.effectiveToolCount).toBe(63)
    expect(keyStore.get(legacyId)?.revokedAt).toBeInstanceOf(Date)
    expect(rotated.rawSecret).not.toContain("legacy-hash")

    const listed = await listMcpTokens(workspaceId)
    expect(listed).toHaveLength(2)
    expect(JSON.stringify(listed)).not.toContain(created.rawSecret)
    expect(JSON.stringify(listed)).not.toContain(rotated.rawSecret)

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
    expect(panelHtml).toContain("13 tools")
    expect(panelHtml).toContain("Legacy CI Key")
    expect(panelHtml).toContain("Rotated")
    expect(panelHtml).toContain("Effective authority")
  })
})
