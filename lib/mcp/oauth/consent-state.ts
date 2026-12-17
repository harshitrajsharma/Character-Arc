import { isAuthServiceUnavailable } from "@/lib/auth/verification-errors"
import type {
  CapabilityGrantRef,
  ConsentCapabilityGroup,
  McpGrantModelValue,
} from "@/lib/tools/capability-catalog"

export type McpConsentErrorCode =
  | "oauth_unavailable"
  | "invalid_request"
  | "expired_request"
  | "auth_required"
  | "provider_unavailable"
  | "account_mismatch"
  | "permission_conflict"

export type McpConsentError = {
  code: McpConsentErrorCode
  title: string
  message: string
  recovery: string
}

export type ConsentMembershipOption = {
  workspace: {
    id: string
    name: string
    slug: string
    kind: string
  }
  role: "OWNER" | "EDITOR" | "VIEWER"
}

export type ExistingConsentConnection = {
  state: "active" | "pending_provider_disconnect"
  workspaceId: string
  workspaceName: string | null
  canWrite: boolean
  redirectOrigin: string
  grantModel?: McpGrantModelValue
  capabilityGrants?: readonly CapabilityGrantRef[]
  purpose?: string | null
  expiresAt?: string | null
  isExpired?: boolean
}

export type McpOAuthConsentDetails = {
  authorizationId: string
  clientName: string
  hasClientSuppliedName: boolean
  clientOrigin: string | null
  accountEmail: string | null
  accountName: string | null
  origin: string
  callbackHost: string
  isLoopbackCallback: boolean
  requestedScopes: string[]
  memberships: ConsentMembershipOption[]
  existingConnection: ExistingConsentConnection | null
  availableCapabilities?: readonly ConsentCapabilityGroup[]
  issuanceFloorAllowed?: boolean
}

export type McpConsentLoadResult =
  | { status: "ready"; consent: McpOAuthConsentDetails }
  | { status: "error"; error: McpConsentError }

export type McpConsentActionState =
  | { status: "idle" }
  | { status: "error"; error: McpConsentError }

const CONSENT_ERRORS: Record<McpConsentErrorCode, McpConsentError> = {
  oauth_unavailable: {
    code: "oauth_unavailable",
    title: "Assistant sign-in is unavailable",
    message:
      "OAuth connections are not enabled on this Character Arc deployment.",
    recovery:
      "Compatible developer clients can still connect using a workspace API key in Settings → Developer, or contact your deployment administrator.",
  },
  invalid_request: {
    code: "invalid_request",
    title: "Invalid authorization request",
    message:
      "This authorization request is invalid, incomplete, or no longer active.",
    recovery:
      "No workspace access was granted. Return to your AI assistant and restart the Character Arc connection.",
  },
  expired_request: {
    code: "expired_request",
    title: "Authorization request expired",
    message: "This authorization link has expired or was already used.",
    recovery:
      "No workspace access was changed. Return to your AI assistant and start the connection again.",
  },
  auth_required: {
    code: "auth_required",
    title: "Sign in to continue",
    message: "Your Character Arc session expired or is no longer active.",
    recovery:
      "Sign in again to review permissions and finish connecting this application.",
  },
  provider_unavailable: {
    code: "provider_unavailable",
    title: "Authorization server temporarily unavailable",
    message:
      "Character Arc could not verify this authorization request right now.",
    recovery:
      "No workspace permissions were granted or changed. Wait a moment and try again, or restart the connection from your AI assistant.",
  },
  account_mismatch: {
    code: "account_mismatch",
    title: "Signed-in account mismatch",
    message:
      "This authorization request belongs to a different Character Arc account than the one currently signed in.",
    recovery:
      "Switch to the matching Character Arc account, or return to your AI assistant and restart the connection.",
  },
  permission_conflict: {
    code: "permission_conflict",
    title: "Connection permission conflict",
    message:
      "This application already has an existing connection or the selected workspace does not allow the requested access.",
    recovery:
      "Review your selection or revoke the existing connection in Settings → AI Connections before trying again.",
  },
}

/** Builds a safe user-facing consent error without leaking provider messages or IDs. */
export function buildConsentError(
  code: McpConsentErrorCode,
  overrides?: Partial<Pick<McpConsentError, "title" | "message" | "recovery">>
): McpConsentError {
  return {
    ...CONSENT_ERRORS[code],
    ...overrides,
  }
}

/**
 * Classifies a Supabase OAuth error into a safe UI error category without
 * forwarding internal provider diagnostics or sensitive identifiers.
 */
export function classifySupabaseOAuthError(error: unknown): McpConsentErrorCode {
  if (isAuthServiceUnavailable(error)) return "provider_unavailable"
  if (!error || typeof error !== "object") return "invalid_request"
  const candidate = error as {
    name?: unknown
    status?: unknown
    code?: unknown
    message?: unknown
  }
  const name = typeof candidate.name === "string" ? candidate.name : ""
  const code = typeof candidate.code === "string" ? candidate.code : ""
  const message =
    typeof candidate.message === "string" ? candidate.message : ""
  const status =
    typeof candidate.status === "number" ? candidate.status : undefined

  if (
    name === "AuthSessionMissingError" ||
    status === 401 ||
    code === "session_not_found" ||
    code === "session_expired" ||
    code === "bad_jwt" ||
    code === "no_authorization"
  ) {
    return "auth_required"
  }
  if (
    status === 410 ||
    /expired/i.test(code) ||
    /\bexpired\b/i.test(message)
  ) {
    return "expired_request"
  }
  return "invalid_request"
}

export function consentReturnPath(authorizationId: string) {
  return `/integrations/consent?authorization_id=${encodeURIComponent(authorizationId)}`
}

export function getDefaultConsentCapabilityKeys(
  availableCapabilities: readonly ConsentCapabilityGroup[],
  targetMode: "read" | "write"
): string[] {
  return availableCapabilities
    .filter((entry) =>
      targetMode === "write"
        ? entry.defaultSelectedForWrite
        : entry.defaultSelectedForRead
    )
    .map((entry) => entry.key)
}

/**
 * Resolves selected capability keys when switching consent mode.
 * Preserves the user's current read/write selections when non-empty; when
 * entering write mode with no write capabilities checked yet, selects all
 * `defaultSelectedForWrite` write capabilities (all OAuth-eligible non-destructive
 * `mutate` capabilities).
 */
export function resolveConsentCapabilityKeysForModeChange(args: {
  availableCapabilities: readonly ConsentCapabilityGroup[]
  selectedCapabilityKeys: readonly string[]
  nextMode: "read" | "write"
}): string[] {
  const capabilityByKey = new Map(
    args.availableCapabilities.map((entry) => [entry.key, entry])
  )
  const currentReads = args.selectedCapabilityKeys.filter(
    (key) => capabilityByKey.get(key)?.effect === "read"
  )
  if (args.nextMode === "read") {
    return currentReads.length > 0
      ? currentReads
      : getDefaultConsentCapabilityKeys(args.availableCapabilities, "read")
  }
  const currentWrites = args.selectedCapabilityKeys.filter(
    (key) => capabilityByKey.get(key)?.effect === "mutate"
  )
  const defaultWriteKeys = getDefaultConsentCapabilityKeys(
    args.availableCapabilities,
    "write"
  ).filter((key) => capabilityByKey.get(key)?.effect === "mutate")

  return Array.from(
    new Set([
      ...(currentReads.length > 0
        ? currentReads
        : getDefaultConsentCapabilityKeys(args.availableCapabilities, "read")),
      ...(currentWrites.length > 0 ? currentWrites : defaultWriteKeys),
    ])
  )
}
