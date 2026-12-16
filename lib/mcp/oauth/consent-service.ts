import { randomUUID } from "node:crypto"
import type {
  AuthOAuthAuthorizationDetailsResponse,
  AuthOAuthConsentResponse,
  AuthOAuthRevokeGrantResponse,
} from "@supabase/supabase-js"
import type { SessionClaims } from "@/lib/auth/session"
import { isAuthServiceUnavailable } from "@/lib/auth/verification-errors"
import type { Prisma, PrismaClient } from "@/generated/prisma/client"
import { evaluateStoredOAuthPolicy } from "@/lib/mcp/credential-policy"
import {
  SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  areCapabilityGrantSetsEqual,
  buildActiveCapabilityCatalog,
  diffCapabilityGrants,
  formatCapabilityKey,
  getCapabilityIssuanceFloorStatus,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  listOAuthConsentCapabilities,
  normalizeCapabilityGrantRefs,
  normalizeCredentialPurpose,
  parseCapabilityGrants,
  type CapabilityGrantRef,
  type McpGrantModelValue,
} from "@/lib/tools/capability-catalog"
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
    grantModel?: McpGrantModelValue | string
    capabilityGrants?: unknown
    purpose?: string | null
    expiresAt?: Date | null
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
          grantModel: true,
          capabilityGrants: true,
          purpose: true,
          expiresAt: true,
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
  if (existingRow) {
    const grantModel: McpGrantModelValue =
      existingRow.grantModel === "CAPABILITY_GRANTS"
        ? "CAPABILITY_GRANTS"
        : "LEGACY_COMPAT"
    const resolvedExistingGrants = resolveConnectionEffectiveGrants(existingRow)
    const common = {
      workspaceId: existingRow.workspaceId,
      workspaceName: existingRow.workspace.archivedAt
        ? null
        : existingRow.workspace.name,
      canWrite: existingRow.canWrite,
      redirectOrigin: existingRow.redirectOrigin,
      grantModel,
      ...(resolvedExistingGrants
        ? { capabilityGrants: resolvedExistingGrants }
        : {}),
      purpose: existingRow.purpose ?? null,
      expiresAt: existingRow.expiresAt?.toISOString() ?? null,
      isExpired: Boolean(
        existingRow.expiresAt &&
          existingRow.expiresAt.getTime() <= Date.now()
      ),
    }
    if (existingRow.revokedAt && !existingRow.providerRevokedAt) {
      existingConnection = { state: "pending_provider_disconnect", ...common }
    } else if (!existingRow.revokedAt && existingRow.approvedAt) {
      existingConnection = { state: "active", ...common }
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
      availableCapabilities: listOAuthConsentCapabilities(),
      issuanceFloorAllowed: getCapabilityIssuanceFloorStatus().allowed,
    },
  }
}

function resolveConnectionEffectiveGrants(row: {
  canWrite: boolean
  grantModel?: McpGrantModelValue | string
  capabilityGrants?: unknown
}): CapabilityGrantRef[] | null {
  const oauthMode = row.canWrite ? "write" : "read"
  if (row.capabilityGrants !== undefined && row.capabilityGrants !== null) {
    const parsed = parseCapabilityGrants(row.capabilityGrants, {
      surface: "oauth",
      oauthMode,
      allowEmpty: false,
    })
    return parsed.valid ? [...parsed.grants] : null
  }
  if (row.grantModel === "CAPABILITY_GRANTS") return null
  return row.canWrite ? getLegacyOAuthWriteGrants() : getLegacyOAuthReadGrants()
}

function parseSubmittedConsentCapabilities(
  input: FormData,
  mode: "read" | "write"
):
  | { ok: true; grants: CapabilityGrantRef[] }
  | { ok: false; error: McpConsentError } {
  const catalog = buildActiveCapabilityCatalog()
  const isScopedSubmission = input.get("capabilitiesScoped") === "1"
  if (!isScopedSubmission) {
    return {
      ok: true,
      grants:
        mode === "write"
          ? getLegacyOAuthWriteGrants(catalog)
          : getLegacyOAuthReadGrants(catalog),
    }
  }

  const rawEntries = input.getAll("capability")
  if (!rawEntries.length) {
    return {
      ok: false,
      error: buildConsentError("permission_conflict", {
        title: "Select at least one capability",
        message:
          "Choose at least one workspace capability before allowing access, or deny this request.",
        recovery: "Select one or more permissions above and try again.",
      }),
    }
  }

  const candidateRefs: Array<{ id: string; major: number }> = []
  for (const item of rawEntries) {
    if (typeof item !== "string") {
      return {
        ok: false,
        error: buildConsentError("invalid_request", {
          message: "The submitted permission selection is malformed.",
        }),
      }
    }
    const atIndex = item.lastIndexOf("@")
    if (atIndex <= 0 || atIndex === item.length - 1) {
      return {
        ok: false,
        error: buildConsentError("permission_conflict", {
          title: "Unsupported capability selection",
          message:
            "One or more selected capabilities are invalid or unavailable on this deployment.",
          recovery: "Reload this authorization screen and try again.",
        }),
      }
    }
    const id = item.slice(0, atIndex)
    const majorRaw = item.slice(atIndex + 1)
    if (!/^\d+$/.test(majorRaw)) {
      return {
        ok: false,
        error: buildConsentError("permission_conflict", {
          title: "Unsupported capability selection",
          message:
            "One or more selected capabilities are invalid or unavailable on this deployment.",
          recovery: "Reload this authorization screen and try again.",
        }),
      }
    }
    candidateRefs.push({ id, major: Number(majorRaw) })
  }

  const parsed = parseCapabilityGrants(candidateRefs, {
    surface: "oauth",
    oauthMode: mode,
    allowEmpty: false,
    catalog,
  })
  if (!parsed.valid) {
    return {
      ok: false,
      error: buildConsentError("permission_conflict", {
        title: "Unsupported capability combination",
        message:
          "The requested capability combination is not valid for the selected permission mode.",
        recovery:
          "Review your permission mode and selected capabilities and try again.",
      }),
    }
  }

  return { ok: true, grants: parsed.grants }
}

function parseOptionalExpiryDays(
  raw: FormDataEntryValue | null
): { ok: true; expiresAt: Date | null; provided: boolean } | { ok: false } {
  if (raw === null || raw === "") {
    return { ok: true, expiresAt: null, provided: false }
  }
  if (typeof raw !== "string") return { ok: false }
  const trimmed = raw.trim()
  if (trimmed === "" || trimmed === "keep") {
    return { ok: true, expiresAt: null, provided: false }
  }
  if (trimmed === "never") {
    return { ok: true, expiresAt: null, provided: true }
  }
  if (!/^\d+$/.test(trimmed)) return { ok: false }
  const days = Number(trimmed)
  if (!Number.isInteger(days) || days < 1 || days > 3650) {
    return { ok: false }
  }
  return {
    ok: true,
    expiresAt: new Date(Date.now() + days * 86_400_000),
    provided: true,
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
  const mode: "read" | "write" = input.get("mode") === "write" ? "write" : "read"
  const submittedCaps = parseSubmittedConsentCapabilities(input, mode)
  if (!submittedCaps.ok) {
    return { status: "error", error: submittedCaps.error }
  }
  const requestedGrants = normalizeCapabilityGrantRefs(submittedCaps.grants)
  const oauthCatalog = listOAuthConsentCapabilities()
  const requestedHasMutate = oauthCatalog
    .filter((entry) => entry.effect === "mutate")
    .some((entry) =>
      requestedGrants.some(
        (grant) => formatCapabilityKey(grant) === entry.key
      )
    )
  const requestedRequiresWriter = oauthCatalog
    .filter(
      (entry) => entry.effect === "mutate" || entry.minimumRole === "writer"
    )
    .some((entry) =>
      requestedGrants.some(
        (grant) => formatCapabilityKey(grant) === entry.key
      )
    )
  const canWrite = mode === "write" && requestedHasMutate
  const purposeProvided = input.has("purpose")
  const purpose = purposeProvided
    ? normalizeCredentialPurpose(input.get("purpose"))
    : undefined
  const expiryParsed = parseOptionalExpiryDays(input.get("expiresInDays"))
  if (!expiryParsed.ok) {
    return {
      status: "error",
      error: buildConsentError("invalid_request", {
        message: "Choose a valid connection expiration window and try again.",
      }),
    }
  }
  const confirmGrantChange = input.get("confirmGrantChange") === "on"
  const confirmExpansion = input.get("confirmExpansion") === "on"

  let transactionResult:
    | {
        ok: true
        mode: "create" | "preserve_existing" | "update_existing"
        grantVersion: string
        expectedPreviousGrantVersion?: string
        canWrite: boolean
        capabilityGrants: Array<{ id: string; major: number }>
        purpose?: string | null
        expiresAt?: Date | null
      }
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
        if (
          (mode === "write" || requestedHasMutate || requestedRequiresWriter) &&
          membership.role === "VIEWER"
        ) {
          return {
            ok: false as const,
            error: buildConsentError("permission_conflict", {
              title: "Read-only workspace role",
              message:
                "Your role in this workspace is Viewer, so write or authoring capabilities cannot be authorized.",
              recovery:
                "Select Read-only member access or switch to a workspace where you are an Editor or Owner.",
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

        const serializedGrants = requestedGrants.map(({ id, major }) => ({
          id,
          major,
        }))

        if (existing && !existing.revokedAt && existing.approvedAt) {
          if (existing.redirectOrigin !== context.callbackUrl.origin) {
            return {
              ok: false as const,
              error: buildConsentError("permission_conflict", {
                title: "Existing connection origin conflict",
                message:
                  "This application is already connected under a different verified callback origin.",
                recovery:
                  "Open Settings → AI Connections to revoke the current connection before connecting from a different origin.",
              }),
            }
          }

          const existingGrants = resolveConnectionEffectiveGrants(existing) ?? []
          const existingPolicy = evaluateStoredOAuthPolicy(existing, {
            requireApprovedAt: true,
          })
          const existingExpired =
            !existingPolicy.valid &&
            existingPolicy.reason === "credential_expired"
          const sameAuthorityGrants =
            existing.workspaceId === workspaceId &&
            existing.canWrite === canWrite &&
            areCapabilityGrantSetsEqual(existingGrants, requestedGrants)
          const purposeChanged =
            purposeProvided && purpose !== (existing.purpose ?? null)
          const expiryChanged =
            expiryParsed.provided &&
            (expiryParsed.expiresAt === null
              ? existing.expiresAt !== null
              : true)
          const sameAuthority =
            existingPolicy.valid &&
            sameAuthorityGrants &&
            !purposeChanged &&
            !expiryChanged

          if (sameAuthority) {
            return {
              ok: true as const,
              mode: "preserve_existing" as const,
              grantVersion: existing.grantVersion,
              canWrite: existing.canWrite,
              capabilityGrants: serializedGrants,
            }
          }

          const diff = diffCapabilityGrants(existingGrants, requestedGrants, {
            previousWorkspaceId: existing.workspaceId,
            nextWorkspaceId: workspaceId,
          })
          // Allow renewing an expired connection or updating optional note/expiry
          // without triggering an authority conflict, while keeping unconfirmed
          // workspace/capability switches and material expansions guarded.
          const requiresGrantChangeConfirmation =
            !sameAuthorityGrants && !existingExpired
          if (
            requiresGrantChangeConfirmation &&
            !confirmGrantChange &&
            !confirmExpansion
          ) {
            return {
              ok: false as const,
              error: buildConsentError("permission_conflict", {
                title: "Existing connection conflict",
                message:
                  "Confirm updating permissions or revoke the existing connection before changing its workspace or capability grants.",
                recovery:
                  "Review the permission comparison below or open Settings → AI Connections to manage this connection.",
              }),
            }
          }
          if (diff.isMaterialExpansion && !confirmExpansion) {
            return {
              ok: false as const,
              error: buildConsentError("permission_conflict", {
                title: "Confirm permission expansion",
                message:
                  "This request expands the application's workspace or capability access beyond its current grant.",
                recovery:
                  "Explicitly confirm the expanded permissions above or click Deny to preserve your existing connection unchanged.",
              }),
            }
          }

          const floor = getCapabilityIssuanceFloorStatus()
          if (!floor.allowed) {
            return {
              ok: false as const,
              error: buildConsentError("permission_conflict", {
                title: "Capability upgrade paused",
                message:
                  "This deployment's compatibility floor currently prevents issuing expanded capability grants.",
                recovery:
                  "Keep your current permissions or try again after the deployment compatibility floor is updated.",
              }),
            }
          }

          const nextGrantVersion = (deps.generateGrantVersion ?? randomUUID)()
          return {
            ok: true as const,
            mode: "update_existing" as const,
            grantVersion: nextGrantVersion,
            expectedPreviousGrantVersion: existing.grantVersion,
            canWrite,
            capabilityGrants: serializedGrants,
            purpose: purposeProvided ? (purpose ?? null) : (existing.purpose ?? null),
            expiresAt: expiryParsed.provided
              ? expiryParsed.expiresAt
              : existingExpired
                ? null
                : (existing.expiresAt ?? null),
          }
        }

        const floor = getCapabilityIssuanceFloorStatus()
        if (!floor.allowed) {
          return {
            ok: false as const,
            error: buildConsentError("permission_conflict", {
              title: "New capability grants paused",
              message:
                "This deployment's compatibility floor currently prevents issuing new capability grants.",
              recovery:
                "Contact your administrator or retry once the deployment rollout completes.",
            }),
          }
        }

        const grant = {
          workspaceId,
          clientName: context.clientName,
          redirectOrigin: context.callbackUrl.origin,
          grantVersion: (deps.generateGrantVersion ?? randomUUID)(),
          canWrite,
          grantModel: "CAPABILITY_GRANTS" as const,
          capabilityGrants: serializedGrants as Prisma.InputJsonValue,
          minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          purpose: purpose ?? null,
          expiresAt: expiryParsed.provided ? expiryParsed.expiresAt : null,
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
        return {
          ok: true as const,
          mode: "create" as const,
          grantVersion: grant.grantVersion,
          canWrite: grant.canWrite,
          capabilityGrants: serializedGrants,
        }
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
                "No access was granted or widened. Return to your AI assistant and restart the connection.",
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
    if (transactionResult.mode === "update_existing") {
      const updated = await deps.prisma.mcpConnection.updateMany({
        where: {
          userId: context.userId,
          clientId: context.clientId,
          grantVersion: transactionResult.expectedPreviousGrantVersion,
          revokedAt: null,
          providerRevokedAt: null,
          approvedAt: { not: null },
          workspace: { archivedAt: null, members: { some: { userId: context.userId } } },
        },
        data: {
          workspaceId,
          clientName: context.clientName,
          grantVersion: transactionResult.grantVersion,
          canWrite: transactionResult.canWrite,
          grantModel: "CAPABILITY_GRANTS",
          capabilityGrants:
            transactionResult.capabilityGrants as Prisma.InputJsonValue,
          minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          purpose: transactionResult.purpose ?? null,
          expiresAt: transactionResult.expiresAt ?? null,
          approvedAt: new Date(),
        },
      })
      if (!updated.count) {
        return {
          status: "error",
          error: buildConsentError("permission_conflict", {
            title: "Connection unavailable",
            message:
              "This connection changed or workspace membership is no longer active.",
          }),
        }
      }
    } else if (transactionResult.mode === "create") {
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
