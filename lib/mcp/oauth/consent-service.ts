import { randomUUID } from "node:crypto"
import type {
  AuthOAuthAuthorizationDetailsResponse,
  AuthOAuthConsentResponse,
  AuthOAuthRevokeGrantResponse,
} from "@supabase/supabase-js"
import type { SessionClaims } from "@/lib/auth/session"
import { isAuthServiceUnavailable } from "@/lib/auth/verification-errors"
import type { PrismaClient } from "@/generated/prisma/client"
import { getMcpOAuthConfig } from "./config"
import {
  buildConsentError,
  classifySupabaseOAuthError,
  consentReturnPath,
  type ConsentMembershipOption,
  type ExistingConsentConnection,
  type McpConsentActionState,
  type McpConsentError,
  type McpConsentLoadResult,
} from "./consent-state"
import {
  parseAuthorizationId,
  parseProviderRedirectUrl,
  parseRegisteredClientId,
  parseSafeClientUri,
} from "./identifiers"

export type OAuthProviderClient = {
  getAuthorizationDetails: (
    authorizationId: string
  ) => Promise<AuthOAuthAuthorizationDetailsResponse>
  approveAuthorization: (
    authorizationId: string,
    options?: { skipBrowserRedirect?: boolean }
  ) => Promise<AuthOAuthConsentResponse>
  denyAuthorization: (
    authorizationId: string,
    options?: { skipBrowserRedirect?: boolean }
  ) => Promise<AuthOAuthConsentResponse>
  revokeGrant: (options: {
    clientId: string
  }) => Promise<AuthOAuthRevokeGrantResponse>
}

export type ConsentServiceDependencies = {
  getConfig: typeof getMcpOAuthConfig
  resolveClaims: () => Promise<SessionClaims | null>
  getOAuthClient: () => Promise<OAuthProviderClient>
  prisma: PrismaClient
  redirect: (destination: string) => never
  generateGrantVersion?: () => string
}

type ResolvedContext =
  | {
      ok: true
      authorizationId: string
      userId: string
      accountEmail: string | null
      accountName: string | null
      oauth: OAuthProviderClient
      clientId: string
      clientName: string
      hasClientSuppliedName: boolean
      clientOrigin: string | null
      callbackUrl: URL
      requestedScopes: string[]
    }
  | { ok: false; error: McpConsentError }

function sortMemberships(memberships: ConsentMembershipOption[]) {
  const rank = (kind: string) =>
    kind === "PERSONAL" ? 0 : kind === "SHARED" ? 1 : 2
  return [...memberships].sort((a, b) => rank(a.workspace.kind) - rank(b.workspace.kind))
}

async function resolveConsentContext(
  rawAuthorizationId: unknown,
  deps: ConsentServiceDependencies
): Promise<ResolvedContext> {
  if (!deps.getConfig()) {
    return { ok: false, error: buildConsentError("oauth_unavailable") }
  }
  const authorizationId = parseAuthorizationId(rawAuthorizationId)
  if (!authorizationId) {
    return { ok: false, error: buildConsentError("invalid_request") }
  }

  let claims: SessionClaims | null
  try {
    claims = await deps.resolveClaims()
  } catch {
    return { ok: false, error: buildConsentError("provider_unavailable") }
  }

  if (!claims) {
    deps.redirect(`/login?next=${encodeURIComponent(consentReturnPath(authorizationId))}`)
  }

  const userId = parseRegisteredClientId(claims.sub)
  if (!userId) {
    return { ok: false, error: buildConsentError("invalid_request") }
  }

  let oauth: OAuthProviderClient
  let detailsResult: AuthOAuthAuthorizationDetailsResponse
  try {
    oauth = await deps.getOAuthClient()
    detailsResult = await oauth.getAuthorizationDetails(authorizationId)
  } catch (error) {
    return {
      ok: false,
      error: buildConsentError(classifySupabaseOAuthError(error)),
    }
  }

  if (detailsResult.error || !detailsResult.data) {
    return {
      ok: false,
      error: buildConsentError(classifySupabaseOAuthError(detailsResult.error)),
    }
  }

  const data = detailsResult.data
  if ("redirect_url" in data) {
    const destination = parseProviderRedirectUrl(data.redirect_url)
    if (!destination) {
      return { ok: false, error: buildConsentError("invalid_request") }
    }
    deps.redirect(destination.href)
  }

  if (data.authorization_id !== authorizationId) {
    return { ok: false, error: buildConsentError("invalid_request") }
  }
  if (!data.user?.id || data.user.id !== userId) {
    return { ok: false, error: buildConsentError("account_mismatch") }
  }
  const clientId = parseRegisteredClientId(data.client?.id)
  if (!clientId) {
    return { ok: false, error: buildConsentError("invalid_request") }
  }
  const callbackUrl = parseProviderRedirectUrl(data.redirect_uri)
  if (!callbackUrl) {
    return { ok: false, error: buildConsentError("invalid_request") }
  }

  const rawClientName = data.client.name?.trim() ?? ""
  const metadata =
    claims.user_metadata && typeof claims.user_metadata === "object"
      ? claims.user_metadata
      : undefined
  const fullName =
    metadata && typeof metadata.full_name === "string"
      ? metadata.full_name.trim() || null
      : null

  return {
    ok: true,
    authorizationId,
    userId,
    accountEmail: typeof claims.email === "string" ? claims.email : null,
    accountName: fullName,
    oauth,
    clientId,
    clientName: rawClientName.slice(0, 120) || "External AI application",
    hasClientSuppliedName: rawClientName.length > 0,
    clientOrigin: parseSafeClientUri(data.client.uri),
    callbackUrl,
    requestedScopes:
      typeof data.scope === "string"
        ? data.scope.split(/\s+/).filter(Boolean)
        : [],
  }
}

export async function loadMcpOAuthConsent(
  rawAuthorizationId: unknown,
  deps: ConsentServiceDependencies
): Promise<McpConsentLoadResult> {
  const context = await resolveConsentContext(rawAuthorizationId, deps)
  if (!context.ok) {
    return { status: "error", error: context.error }
  }

  let memberships: ConsentMembershipOption[]
  let existingRow: {
    workspaceId: string
    canWrite: boolean
    redirectOrigin: string
    approvedAt: Date | null
    revokedAt: Date | null
    providerRevokedAt: Date | null
    workspace: { name: string; archivedAt: Date | null }
  } | null

  try {
    const [rawMemberships, existing] = await Promise.all([
      deps.prisma.workspaceMember.findMany({
        where: { userId: context.userId, workspace: { archivedAt: null } },
        select: {
          workspace: {
            select: { id: true, name: true, slug: true, kind: true },
          },
          role: true,
        },
        orderBy: { joinedAt: "asc" },
        take: 50,
      }),
      deps.prisma.mcpConnection.findUnique({
        where: {
          userId_clientId: {
            userId: context.userId,
            clientId: context.clientId,
          },
        },
        select: {
          workspaceId: true,
          canWrite: true,
          redirectOrigin: true,
          approvedAt: true,
          revokedAt: true,
          providerRevokedAt: true,
          workspace: { select: { name: true, archivedAt: true } },
        },
      }),
    ])
    memberships = sortMemberships(rawMemberships)
    existingRow = existing
  } catch {
    return { status: "error", error: buildConsentError("provider_unavailable") }
  }

  let existingConnection: ExistingConsentConnection | null = null
  if (existingRow?.revokedAt && !existingRow.providerRevokedAt) {
    existingConnection = {
      state: "pending_provider_disconnect",
      workspaceId: existingRow.workspaceId,
      workspaceName: existingRow.workspace.archivedAt
        ? null
        : existingRow.workspace.name,
      canWrite: existingRow.canWrite,
      redirectOrigin: existingRow.redirectOrigin,
    }
  } else if (existingRow && !existingRow.revokedAt && existingRow.approvedAt) {
    existingConnection = {
      state: "active",
      workspaceId: existingRow.workspaceId,
      workspaceName: existingRow.workspace.archivedAt
        ? null
        : existingRow.workspace.name,
      canWrite: existingRow.canWrite,
      redirectOrigin: existingRow.redirectOrigin,
    }
  }

  const isLoopbackCallback =
    context.callbackUrl.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(context.callbackUrl.hostname)

  return {
    status: "ready",
    consent: {
      authorizationId: context.authorizationId,
      clientName: context.clientName,
      hasClientSuppliedName: context.hasClientSuppliedName,
      clientOrigin: context.clientOrigin,
      accountEmail: context.accountEmail,
      accountName: context.accountName,
      origin: context.callbackUrl.origin,
      callbackHost: context.callbackUrl.host,
      isLoopbackCallback,
      requestedScopes: context.requestedScopes,
      memberships,
      existingConnection,
    },
  }
}

export async function decideMcpOAuthConsentWithDeps(
  rawAuthorizationId: unknown,
  input: FormData,
  deps: ConsentServiceDependencies
): Promise<McpConsentActionState> {
  const decision = input.get("decision")
  if (decision !== "approve" && decision !== "deny") {
    return {
      status: "error",
      error: buildConsentError("invalid_request", {
        message: "Choose Deny or Allow access to respond to this request.",
      }),
    }
  }

  const context = await resolveConsentContext(rawAuthorizationId, deps)
  if (!context.ok) {
    return { status: "error", error: context.error }
  }

  if (decision === "deny") {
    let denyResult: AuthOAuthConsentResponse
    try {
      denyResult = await context.oauth.denyAuthorization(
        context.authorizationId,
        { skipBrowserRedirect: true }
      )
    } catch (error) {
      return {
        status: "error",
        error: buildConsentError(classifySupabaseOAuthError(error)),
      }
    }
    if (denyResult.error || !denyResult.data) {
      const code = classifySupabaseOAuthError(denyResult.error)
      return {
        status: "error",
        error: buildConsentError(
          code,
          code === "invalid_request"
            ? {
                message: "The connection could not be denied.",
                recovery:
                  "No workspace access was granted. Return to your AI assistant and restart the connection.",
              }
            : undefined
        ),
      }
    }
    const destination = parseProviderRedirectUrl(denyResult.data.redirect_url)
    if (!destination || destination.origin !== context.callbackUrl.origin) {
      return {
        status: "error",
        error: buildConsentError("invalid_request", {
          message: "The registered client callback is unavailable.",
        }),
      }
    }
    deps.redirect(destination.href)
  }

  const workspaceId = parseRegisteredClientId(input.get("workspace"))
  if (!workspaceId) {
    return {
      status: "error",
      error: buildConsentError("permission_conflict", {
        title: "Select an active workspace",
        message: "Choose an accessible workspace before allowing access.",
        recovery: "Select a workspace from the list and try again.",
      }),
    }
  }
  const canWrite = input.get("mode") === "write"

  let transactionResult:
    | { ok: true; grantVersion: string }
    | { ok: false; error: McpConsentError }

  try {
    transactionResult = await deps.prisma.$transaction(
      async (tx) => {
        const membership = await tx.workspaceMember.findFirst({
          where: {
            workspaceId,
            userId: context.userId,
            workspace: { archivedAt: null },
          },
          select: { role: true },
        })
        if (!membership) {
          return {
            ok: false as const,
            error: buildConsentError("permission_conflict", {
              title: "Workspace access unavailable",
              message:
                "You do not have active membership in the selected workspace.",
              recovery:
                "Choose another active workspace or deny this authorization request.",
            }),
          }
        }
        if (canWrite && membership.role === "VIEWER") {
          return {
            ok: false as const,
            error: buildConsentError("permission_conflict", {
              title: "Read-only workspace role",
              message:
                "Your role in this workspace is Viewer, so write access cannot be authorized.",
              recovery:
                "Select Read-only access or switch to a workspace where you are an Editor or Owner.",
            }),
          }
        }

        const scope = {
          userId_clientId: {
            userId: context.userId,
            clientId: context.clientId,
          },
        }
        const existing = await tx.mcpConnection.findUnique({ where: scope })
        if (existing?.revokedAt && !existing.providerRevokedAt) {
          return {
            ok: false as const,
            error: buildConsentError("permission_conflict", {
              title: "Disconnect pending",
              message:
                "This application was disconnected in Character Arc, but provider revocation did not finish yet.",
              recovery:
                "Open Settings → AI Connections to retry disconnecting this application before reconnecting.",
            }),
          }
        }
        if (existing && !existing.revokedAt && existing.approvedAt) {
          if (
            existing.workspaceId !== workspaceId ||
            existing.canWrite !== canWrite ||
            existing.redirectOrigin !== context.callbackUrl.origin
          ) {
            return {
              ok: false as const,
              error: buildConsentError("permission_conflict", {
                title: "Existing connection conflict",
                message:
                  "Revoke the existing connection before changing its workspace, permission level, or callback origin.",
                recovery:
                  "Open Settings → AI Connections to revoke the current connection, or keep its existing workspace and permissions.",
              }),
            }
          }
          return { ok: true as const, grantVersion: existing.grantVersion }
        }

        const grant = {
          workspaceId,
          clientName: context.clientName,
          redirectOrigin: context.callbackUrl.origin,
          grantVersion: (deps.generateGrantVersion ?? randomUUID)(),
          canWrite,
        }
        await tx.mcpConnection.upsert({
          where: scope,
          create: { ...grant, userId: context.userId, clientId: context.clientId },
          update: {
            ...grant,
            approvedAt: null,
            revokedAt: null,
            providerRevokedAt: null,
            lastUsedAt: null,
          },
        })
        return { ok: true as const, grantVersion: grant.grantVersion }
      },
      { isolationLevel: "Serializable" }
    )
  } catch {
    return {
      status: "error",
      error: buildConsentError("provider_unavailable"),
    }
  }

  if (!transactionResult.ok) {
    return { status: "error", error: transactionResult.error }
  }

  let approveResult: AuthOAuthConsentResponse
  try {
    approveResult = await context.oauth.approveAuthorization(
      context.authorizationId,
      { skipBrowserRedirect: true }
    )
  } catch (error) {
    return {
      status: "error",
      error: buildConsentError(classifySupabaseOAuthError(error)),
    }
  }

  if (approveResult.error || !approveResult.data) {
    const code = classifySupabaseOAuthError(approveResult.error)
    return {
      status: "error",
      error: buildConsentError(
        code,
        code === "invalid_request"
          ? {
              message:
                "The authorization server could not approve this connection.",
              recovery:
                "No access was granted. Return to your AI assistant and restart the connection.",
            }
          : undefined
      ),
    }
  }

  const destination = parseProviderRedirectUrl(approveResult.data.redirect_url)
  if (!destination || destination.origin !== context.callbackUrl.origin) {
    return {
      status: "error",
      error: buildConsentError("invalid_request", {
        message: "The registered client callback has changed or is unavailable.",
      }),
    }
  }

  try {
    const approved = await deps.prisma.mcpConnection.updateMany({
      where: {
        userId: context.userId,
        clientId: context.clientId,
        grantVersion: transactionResult.grantVersion,
        revokedAt: null,
        workspace: { archivedAt: null, members: { some: { userId: context.userId } } },
      },
      data: { approvedAt: new Date() },
    })
    if (!approved.count) {
      return {
        status: "error",
        error: buildConsentError("permission_conflict", {
          title: "Connection unavailable",
          message: "This connection or workspace membership is no longer active.",
        }),
      }
    }
  } catch {
    return {
      status: "error",
      error: buildConsentError("provider_unavailable"),
    }
  }

  deps.redirect(destination.href)
}

export async function revokeMcpOAuthConnectionWithDeps(
  workspaceId: string,
  connectionId: string,
  deps: Pick<ConsentServiceDependencies, "resolveClaims" | "getOAuthClient" | "prisma">
) {
  const claims = await deps.resolveClaims()
  if (!claims) throw new Error("Authentication required.")
  const validWorkspaceId = parseRegisteredClientId(workspaceId)
  const validConnectionId = parseRegisteredClientId(connectionId)
  if (!validWorkspaceId || !validConnectionId) {
    throw new Error("The AI connection is no longer available.")
  }

  const connection = await deps.prisma.mcpConnection.findFirst({
    where: {
      id: validConnectionId,
      userId: claims.sub,
      workspaceId: validWorkspaceId,
      providerRevokedAt: null,
    },
    select: { clientId: true, id: true, revokedAt: true },
  })
  if (!connection) throw new Error("The AI connection is no longer available.")
  if (!connection.revokedAt) {
    await deps.prisma.mcpConnection.updateMany({
      where: { id: connection.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }
  const oauth = await deps.getOAuthClient()
  const { error } = await oauth.revokeGrant({
    clientId: connection.clientId,
  })
  if (error) {
    if (isAuthServiceUnavailable(error)) {
      return { providerDisconnected: false }
    }
    return { providerDisconnected: false }
  }
  await deps.prisma.mcpConnection.update({
    where: { id: connection.id },
    data: { providerRevokedAt: new Date() },
  })
  return { providerDisconnected: true }
}
