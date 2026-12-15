// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"
import type { PrismaClient } from "@/generated/prisma/client"
import {
  decideMcpOAuthConsentWithDeps,
  loadMcpOAuthConsent,
  revokeMcpOAuthConnectionWithDeps,
  type ConsentServiceDependencies,
  type OAuthProviderClient,
} from "./consent-service"

const CONFIG = {
  issuer: "https://auth.example/auth/v1",
  resource: "https://study.example/api/mcp",
  metadata: "https://study.example/.well-known/oauth-protected-resource/api/mcp",
  hookSecret: "whsec_secret",
}

const REDIRECT_SIGNAL = "__TEST_REDIRECT__"

function createMockRedirect(captured: { url?: string }) {
  return (destination: string): never => {
    captured.url = destination
    throw new Error(`${REDIRECT_SIGNAL}:${destination}`)
  }
}

async function expectRedirect(
  fn: () => Promise<unknown>,
  captured: { url?: string }
) {
  let thrown: unknown
  try {
    await fn()
  } catch (error) {
    thrown = error
  }
  expect(thrown).toBeInstanceOf(Error)
  expect((thrown as Error).message).toStartWith(`${REDIRECT_SIGNAL}:`)
  return captured.url!
}

function makeHarness(overrides?: {
  userId?: string
  clientId?: string
  authorizationId?: string
  memberships?: Array<{
    workspace: { id: string; name: string; slug: string; kind: string }
    role: "OWNER" | "EDITOR" | "VIEWER"
  }>
  existingConnection?: {
    id: string
    userId: string
    clientId: string
    workspaceId: string
    canWrite: boolean
    redirectOrigin: string
    grantVersion: string
    approvedAt: Date | null
    revokedAt: Date | null
    providerRevokedAt: Date | null
    workspace: { name: string; archivedAt: Date | null }
  } | null
  oauth?: Partial<OAuthProviderClient>
  getConfig?: ConsentServiceDependencies["getConfig"]
  resolveClaims?: ConsentServiceDependencies["resolveClaims"]
}) {
  const userId = overrides?.userId ?? randomUUID()
  const clientId = overrides?.clientId ?? randomUUID()
  const authorizationId =
    overrides?.authorizationId ?? "authz_01JQ9W7M2K8B3P4X_opaque"
  const captured: { url?: string } = {}

  let connectionRow = overrides?.existingConnection
    ? { ...overrides.existingConnection }
    : null
  const memberships = overrides?.memberships ?? [
    {
      workspace: {
        id: randomUUID(),
        name: "GATE Prep",
        slug: "gate-prep",
        kind: "PERSONAL",
      },
      role: "OWNER" as const,
    },
  ]

  const oauth: OAuthProviderClient = {
    getAuthorizationDetails: mock(async (id: string) => ({
      data: {
        authorization_id: id,
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        scope: "openid email profile offline_access",
        user: { id: userId, email: "alex@example.com" },
        client: {
          id: clientId,
          name: "Claude Desktop",
          uri: "https://claude.ai/docs",
          logo_uri: "",
        },
      },
      error: null,
    })) as OAuthProviderClient["getAuthorizationDetails"],
    approveAuthorization: mock(async () => ({
      data: {
        redirect_url:
          "https://claude.ai/api/mcp/auth_callback?code=opaque-code&state=s1",
      },
      error: null,
    })) as OAuthProviderClient["approveAuthorization"],
    denyAuthorization: mock(async () => ({
      data: {
        redirect_url:
          "https://claude.ai/api/mcp/auth_callback?error=access_denied&state=s1",
      },
      error: null,
    })) as OAuthProviderClient["denyAuthorization"],
    revokeGrant: mock(async () => ({ error: null })) as OAuthProviderClient["revokeGrant"],
    ...overrides?.oauth,
  }

  const prismaModels = {
    workspaceMember: {
      findMany: mock(async () => memberships),
      findFirst: mock(async ({ where }: { where: { workspaceId?: string } }) => {
        const hit = memberships.find(
          (item) => !where.workspaceId || item.workspace.id === where.workspaceId
        )
        return hit ? { role: hit.role } : null
      }),
    },
    mcpConnection: {
      findUnique: mock(async () => connectionRow),
      findFirst: mock(async () =>
        connectionRow
          ? {
              id: connectionRow.id,
              clientId: connectionRow.clientId,
              revokedAt: connectionRow.revokedAt,
            }
          : null
      ),
      upsert: mock(
        async ({
          create,
          update,
        }: {
          create: {
            workspaceId: string
            clientName: string
            redirectOrigin: string
            grantVersion: string
            canWrite: boolean
            userId: string
            clientId: string
          }
          update: {
            workspaceId: string
            clientName: string
            redirectOrigin: string
            grantVersion: string
            canWrite: boolean
            approvedAt: Date | null
            revokedAt: Date | null
            providerRevokedAt: Date | null
          }
        }) => {
          const wsName =
            memberships.find((m) => m.workspace.id === create.workspaceId)
              ?.workspace.name ?? "Workspace"
          connectionRow = connectionRow
            ? {
                ...connectionRow,
                workspaceId: update.workspaceId,
                canWrite: update.canWrite,
                redirectOrigin: update.redirectOrigin,
                grantVersion: update.grantVersion,
                approvedAt: update.approvedAt,
                revokedAt: update.revokedAt,
                providerRevokedAt: update.providerRevokedAt,
                workspace: { name: wsName, archivedAt: null },
              }
            : {
                id: randomUUID(),
                userId: create.userId,
                clientId: create.clientId,
                workspaceId: create.workspaceId,
                canWrite: create.canWrite,
                redirectOrigin: create.redirectOrigin,
                grantVersion: create.grantVersion,
                approvedAt: null,
                revokedAt: null,
                providerRevokedAt: null,
                workspace: { name: wsName, archivedAt: null },
              }
          return connectionRow
        }
      ),
      updateMany: mock(
        async ({
          where,
          data,
        }: {
          where: { grantVersion?: string }
          data: { approvedAt?: Date; revokedAt?: Date }
        }) => {
          if (
            connectionRow &&
            (!where.grantVersion ||
              connectionRow.grantVersion === where.grantVersion)
          ) {
            connectionRow = { ...connectionRow, ...data }
            return { count: 1 }
          }
          return { count: 0 }
        }
      ),
      update: mock(async ({ data }: { data: { providerRevokedAt?: Date } }) => {
        if (connectionRow) {
          connectionRow = { ...connectionRow, ...data }
        }
        return connectionRow
      }),
    },
  }

  const fakePrisma = {
    ...prismaModels,
    $transaction: async <T>(
      cb: (tx: typeof prismaModels) => Promise<T>
    ): Promise<T> => cb(prismaModels),
  }

  const deps: ConsentServiceDependencies = {
    getConfig: overrides?.getConfig ?? (() => CONFIG),
    resolveClaims:
      overrides?.resolveClaims ??
      (async () => ({
        sub: userId,
        email: "alex@example.com",
        user_metadata: { full_name: "Alex Sharma" },
      })),
    getOAuthClient: async () => oauth,
    prisma: fakePrisma as unknown as PrismaClient,
    redirect: createMockRedirect(captured),
  }

  return {
    userId,
    clientId,
    authorizationId,
    memberships,
    captured,
    oauth,
    deps,
    getConnection: () => connectionRow,
  }
}

describe("MCP OAuth consent service", () => {
  test("loads consent for opaque non-UUID authorization identifiers and sorts personal workspace first", async () => {
    const sharedId = randomUUID()
    const personalId = randomUUID()
    const harness = makeHarness({
      authorizationId: "V1StGXR8_Z5jdHi6B-myT",
      memberships: [
        {
          workspace: {
            id: sharedId,
            name: "Study Team",
            slug: "study-team",
            kind: "SHARED",
          },
          role: "VIEWER",
        },
        {
          workspace: {
            id: personalId,
            name: "Personal",
            slug: "personal",
            kind: "PERSONAL",
          },
          role: "OWNER",
        },
      ],
    })

    const result = await loadMcpOAuthConsent(
      harness.authorizationId,
      harness.deps
    )
    expect(result.status).toBe("ready")
    if (result.status !== "ready") return
    expect(result.consent.authorizationId).toBe("V1StGXR8_Z5jdHi6B-myT")
    expect(result.consent.clientName).toBe("Claude Desktop")
    expect(result.consent.hasClientSuppliedName).toBe(true)
    expect(result.consent.clientOrigin).toBe("https://claude.ai")
    expect(result.consent.origin).toBe("https://claude.ai")
    expect(result.consent.isLoopbackCallback).toBe(false)
    expect(result.consent.accountEmail).toBe("alex@example.com")
    expect(result.consent.accountName).toBe("Alex Sharma")
    expect(result.consent.requestedScopes).toEqual([
      "openid",
      "email",
      "profile",
      "offline_access",
    ])
    expect(result.consent.memberships[0]?.workspace.id).toBe(personalId)
    expect(result.consent.memberships[1]?.workspace.id).toBe(sharedId)
  })

  test("returns explicit safe errors for deployment disabled, malformed IDs, expired requests, outages, auth loss, and account mismatch", async () => {
    const disabled = makeHarness({ getConfig: () => null })
    expect(
      await loadMcpOAuthConsent(disabled.authorizationId, disabled.deps)
    ).toMatchObject({
      status: "error",
      error: { code: "oauth_unavailable" },
    })

    const malformed = makeHarness()
    expect(await loadMcpOAuthConsent("../etc/passwd", malformed.deps)).toMatchObject({
      status: "error",
      error: { code: "invalid_request" },
    })
    expect(malformed.oauth.getAuthorizationDetails).not.toHaveBeenCalled()

    const sessionMissing = makeHarness({
      oauth: {
        getAuthorizationDetails: mock(async () => ({
          data: null,
          error: {
            name: "AuthSessionMissingError",
            message: "Auth session missing!",
            status: 400,
          },
        })) as OAuthProviderClient["getAuthorizationDetails"],
      },
    })
    expect(
      await loadMcpOAuthConsent(
        sessionMissing.authorizationId,
        sessionMissing.deps
      )
    ).toMatchObject({
      status: "error",
      error: { code: "auth_required" },
    })

    const expired = makeHarness({
      oauth: {
        getAuthorizationDetails: mock(async () => ({
          data: null,
          error: {
            name: "AuthApiError",
            message: "Authorization request has expired (id=secret)",
            status: 410,
          },
        })) as OAuthProviderClient["getAuthorizationDetails"],
      },
    })
    const expiredResult = await loadMcpOAuthConsent(
      expired.authorizationId,
      expired.deps
    )
    expect(expiredResult).toMatchObject({
      status: "error",
      error: { code: "expired_request" },
    })
    if (expiredResult.status === "error") {
      expect(expiredResult.error.message).not.toContain("secret")
    }

    const outage = makeHarness({
      oauth: {
        getAuthorizationDetails: mock(async () => ({
          data: null,
          error: {
            name: "AuthRetryableFetchError",
            message: "upstream 503",
            status: 503,
          },
        })) as OAuthProviderClient["getAuthorizationDetails"],
      },
    })
    expect(
      await loadMcpOAuthConsent(outage.authorizationId, outage.deps)
    ).toMatchObject({
      status: "error",
      error: { code: "provider_unavailable" },
    })

    const mismatch = makeHarness({
      oauth: {
        getAuthorizationDetails: mock(async (id: string) => ({
          data: {
            authorization_id: id,
            redirect_uri: "https://claude.ai/api/mcp/auth_callback",
            scope: "openid",
            user: { id: randomUUID(), email: "other@example.com" },
            client: {
              id: randomUUID(),
              name: "Claude",
              uri: "",
              logo_uri: "",
            },
          },
          error: null,
        })) as OAuthProviderClient["getAuthorizationDetails"],
      },
    })
    expect(
      await loadMcpOAuthConsent(mismatch.authorizationId, mismatch.deps)
    ).toMatchObject({
      status: "error",
      error: { code: "account_mismatch" },
    })

    const nonUuidClient = makeHarness({
      oauth: {
        getAuthorizationDetails: mock(async (id: string) => ({
          data: {
            authorization_id: id,
            redirect_uri: "https://claude.ai/api/mcp/auth_callback",
            scope: "openid",
            user: { id: mismatch.userId, email: "alex@example.com" },
            client: {
              id: "opaque-client-not-uuid",
              name: "Claude",
              uri: "",
              logo_uri: "",
            },
          },
          error: null,
        })) as OAuthProviderClient["getAuthorizationDetails"],
      },
    })
    nonUuidClient.deps.resolveClaims = async () => ({ sub: mismatch.userId })
    expect(
      await loadMcpOAuthConsent(
        nonUuidClient.authorizationId,
        nonUuidClient.deps
      )
    ).toMatchObject({
      status: "error",
      error: { code: "invalid_request" },
    })
  })

  test("preserves opaque authorization_id when redirecting unauthenticated users to login", async () => {
    const harness = makeHarness({
      authorizationId: "authz_opaque_12345678",
      resolveClaims: async () => null,
    })

    const url = await expectRedirect(
      () => loadMcpOAuthConsent(harness.authorizationId, harness.deps),
      harness.captured
    )
    expect(url).toBe(
      "/login?next=%2Fintegrations%2Fconsent%3Fauthorization_id%3Dauthz_opaque_12345678"
    )
  })

  test("handles already-decided provider redirect_url cleanly after origin validation", async () => {
    const harness = makeHarness({
      oauth: {
        getAuthorizationDetails: mock(async () => ({
          data: {
            redirect_url:
              "http://localhost:6274/oauth/callback?code=already-approved",
          },
          error: null,
        })) as OAuthProviderClient["getAuthorizationDetails"],
      },
    })

    const url = await expectRedirect(
      () => loadMcpOAuthConsent(harness.authorizationId, harness.deps),
      harness.captured
    )
    expect(url).toBe("http://localhost:6274/oauth/callback?code=already-approved")
  })

  test("surfaces no-workspace and existing connection states without failing consent loading", async () => {
    const noWs = makeHarness({ memberships: [] })
    const noWsResult = await loadMcpOAuthConsent(
      noWs.authorizationId,
      noWs.deps
    )
    expect(noWsResult.status).toBe("ready")
    if (noWsResult.status === "ready") {
      expect(noWsResult.consent.memberships).toEqual([])
    }

    const pendingDisconnect = makeHarness({
      existingConnection: {
        id: randomUUID(),
        userId: randomUUID(),
        clientId: randomUUID(),
        workspaceId: randomUUID(),
        canWrite: false,
        redirectOrigin: "https://claude.ai",
        grantVersion: randomUUID(),
        approvedAt: new Date(),
        revokedAt: new Date(),
        providerRevokedAt: null,
        workspace: { name: "GATE Prep", archivedAt: null },
      },
    })
    const pendingResult = await loadMcpOAuthConsent(
      pendingDisconnect.authorizationId,
      pendingDisconnect.deps
    )
    expect(pendingResult.status).toBe("ready")
    if (pendingResult.status === "ready") {
      expect(pendingResult.consent.existingConnection?.state).toBe(
        "pending_provider_disconnect"
      )
    }
  })

  test("blocks VIEWER write requests, pending disconnects, active mismatches, and failed provider approvals safely", async () => {
    const viewerWsId = randomUUID()
    const viewerHarness = makeHarness({
      memberships: [
        {
          workspace: {
            id: viewerWsId,
            name: "Read Only Team",
            slug: "ro-team",
            kind: "SHARED",
          },
          role: "VIEWER",
        },
      ],
    })
    const form = new FormData()
    form.set("decision", "approve")
    form.set("workspace", viewerWsId)
    form.set("mode", "write")

    expect(
      await decideMcpOAuthConsentWithDeps(
        viewerHarness.authorizationId,
        form,
        viewerHarness.deps
      )
    ).toMatchObject({
      status: "error",
      error: { code: "permission_conflict" },
    })
    expect(viewerHarness.oauth.approveAuthorization).not.toHaveBeenCalled()

    const failApprove = makeHarness({
      oauth: {
        approveAuthorization: mock(async () => ({
          data: null,
          error: { name: "AuthApiError", message: "expired", status: 410 },
        })) as OAuthProviderClient["approveAuthorization"],
      },
    })
    const approveForm = new FormData()
    approveForm.set("decision", "approve")
    approveForm.set("workspace", failApprove.memberships[0]!.workspace.id)
    approveForm.set("mode", "read")

    expect(
      await decideMcpOAuthConsentWithDeps(
        failApprove.authorizationId,
        approveForm,
        failApprove.deps
      )
    ).toMatchObject({
      status: "error",
      error: { code: "expired_request" },
    })
    // Grant row stays unapproved when Supabase approveAuthorization fails.
    expect(failApprove.getConnection()?.approvedAt).toBeNull()

    const originMismatch = makeHarness({
      oauth: {
        approveAuthorization: mock(async () => ({
          data: { redirect_url: "https://evil.example/steal?code=x" },
          error: null,
        })) as OAuthProviderClient["approveAuthorization"],
      },
    })
    const mismatchForm = new FormData()
    mismatchForm.set("decision", "approve")
    mismatchForm.set("workspace", originMismatch.memberships[0]!.workspace.id)
    mismatchForm.set("mode", "read")
    expect(
      await decideMcpOAuthConsentWithDeps(
        originMismatch.authorizationId,
        mismatchForm,
        originMismatch.deps
      )
    ).toMatchObject({
      status: "error",
      error: { code: "invalid_request" },
    })
    expect(originMismatch.getConnection()?.approvedAt).toBeNull()
  })

  test("executes approve, deny, and revoke decisions end-to-end with strict grant state transitions", async () => {
    const harness = makeHarness({
      authorizationId: "authz_opaque_approve_01",
    })
    const approveForm = new FormData()
    approveForm.set("decision", "approve")
    approveForm.set("workspace", harness.memberships[0]!.workspace.id)
    approveForm.set("mode", "write")

    const redirectUrl = await expectRedirect(
      () =>
        decideMcpOAuthConsentWithDeps(
          harness.authorizationId,
          approveForm,
          harness.deps
        ),
      harness.captured
    )
    expect(redirectUrl).toBe(
      "https://claude.ai/api/mcp/auth_callback?code=opaque-code&state=s1"
    )
    const conn = harness.getConnection()
    expect(conn).not.toBeNull()
    expect(conn?.canWrite).toBe(true)
    expect(conn?.approvedAt).toBeInstanceOf(Date)
    expect(conn?.revokedAt).toBeNull()

    // Active connection conflict when workspace or mode changes without revocation.
    const conflictForm = new FormData()
    conflictForm.set("decision", "approve")
    conflictForm.set("workspace", harness.memberships[0]!.workspace.id)
    conflictForm.set("mode", "read")
    expect(
      await decideMcpOAuthConsentWithDeps(
        harness.authorizationId,
        conflictForm,
        harness.deps
      )
    ).toMatchObject({
      status: "error",
      error: { code: "permission_conflict" },
    })

    // Revocation marks revokedAt and providerRevokedAt.
    const revoked = await revokeMcpOAuthConnectionWithDeps(
      harness.memberships[0]!.workspace.id,
      conn!.id,
      harness.deps
    )
    expect(revoked).toEqual({ providerDisconnected: true })
    expect(harness.getConnection()?.revokedAt).toBeInstanceOf(Date)
    expect(harness.getConnection()?.providerRevokedAt).toBeInstanceOf(Date)

    // Denial delegates to provider and preserves denied callback redirect.
    const denyHarness = makeHarness({
      authorizationId: "authz_opaque_deny_02",
    })
    const denyForm = new FormData()
    denyForm.set("decision", "deny")
    const denyRedirect = await expectRedirect(
      () =>
        decideMcpOAuthConsentWithDeps(
          denyHarness.authorizationId,
          denyForm,
          denyHarness.deps
        ),
      denyHarness.captured
    )
    expect(denyRedirect).toBe(
      "https://claude.ai/api/mcp/auth_callback?error=access_denied&state=s1"
    )
    expect(denyHarness.getConnection()).toBeNull()
  })
})
