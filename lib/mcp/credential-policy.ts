import {
  CAPABILITY_RUNTIME_FLOORS,
  SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  getLegacyDeveloperKeyGrants,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  parseCapabilityGrants,
  type CapabilityGrantRef,
  type McpGrantModelValue,
} from "@/lib/tools/capability-catalog"

export type StoredOAuthPolicyInput = {
  canWrite: boolean
  approvedAt?: Date | null
  revokedAt?: Date | null
  providerRevokedAt?: Date | null
  grantModel?: McpGrantModelValue | string
  capabilityGrants?: unknown
  minRuntimeFloor?: number
  expiresAt?: Date | string | null
}

export type StoredDeveloperKeyPolicyInput = {
  grantModel?: McpGrantModelValue | string
  capabilityGrants?: unknown
  minRuntimeFloor?: number
  expiresAt?: Date | string | null
  revokedAt?: Date | null
}

export type ResolvedCredentialPolicy =
  | {
      valid: true
      credential: "oauth-read" | "oauth-write" | "developer-key"
      grantModel: McpGrantModelValue
      runtimeFloor: number
      capabilityGrants?: readonly CapabilityGrantRef[]
    }
  | {
      valid: false
      reason: string
    }

function isExpired(
  expiresAt: Date | string | null | undefined,
  now: Date
): boolean {
  if (expiresAt === undefined || expiresAt === null) return false
  const date = expiresAt instanceof Date ? expiresAt : new Date(expiresAt)
  return !Number.isFinite(date.getTime()) || date.getTime() <= now.getTime()
}

function resolveRuntimeFloor(rawFloor: number | undefined): number | null {
  const floor = rawFloor ?? CAPABILITY_RUNTIME_FLOORS.PHASE_1_LEGACY
  if (
    typeof floor !== "number" ||
    !Number.isInteger(floor) ||
    floor < CAPABILITY_RUNTIME_FLOORS.PHASE_1_LEGACY ||
    floor > SUPPORTED_CAPABILITY_RUNTIME_FLOOR
  ) {
    return null
  }
  return floor
}

/**
 * Single authoritative credential-policy evaluator shared by MCP request auth,
 * OAuth token hook issuance, discovery projection, transactional action
 * authorization, and replay checks.
 */
export function evaluateStoredOAuthPolicy(
  row: StoredOAuthPolicyInput,
  options?: { requireApprovedAt?: boolean; now?: Date }
): ResolvedCredentialPolicy {
  const now = options?.now ?? new Date()
  if (row.revokedAt !== undefined && row.revokedAt !== null) {
    return { valid: false, reason: "credential_revoked" }
  }
  if (row.providerRevokedAt !== undefined && row.providerRevokedAt !== null) {
    return { valid: false, reason: "provider_revoked" }
  }
  if (
    options?.requireApprovedAt &&
    row.approvedAt !== undefined &&
    row.approvedAt === null
  ) {
    return { valid: false, reason: "connection_unapproved" }
  }
  if (isExpired(row.expiresAt, now)) {
    return { valid: false, reason: "credential_expired" }
  }

  const runtimeFloor = resolveRuntimeFloor(row.minRuntimeFloor)
  if (runtimeFloor === null) {
    return { valid: false, reason: "unsupported_runtime_floor" }
  }

  const grantModel = row.grantModel ?? "LEGACY_COMPAT"
  if (grantModel !== "LEGACY_COMPAT" && grantModel !== "CAPABILITY_GRANTS") {
    return { valid: false, reason: "unknown_grant_model" }
  }

  const oauthMode = row.canWrite ? "write" : "read"
  const credential: "oauth-read" | "oauth-write" = row.canWrite
    ? "oauth-write"
    : "oauth-read"

  if (grantModel === "LEGACY_COMPAT") {
    if (row.capabilityGrants !== undefined && row.capabilityGrants !== null) {
      const parsed = parseCapabilityGrants(row.capabilityGrants, {
        surface: "oauth",
        oauthMode,
        allowEmpty: false,
      })
      if (!parsed.valid) {
        return { valid: false, reason: parsed.reason }
      }
      return {
        valid: true,
        credential,
        grantModel: "LEGACY_COMPAT",
        runtimeFloor,
        capabilityGrants: parsed.grants,
      }
    }
    return {
      valid: true,
      credential,
      grantModel: "LEGACY_COMPAT",
      runtimeFloor,
      // When Phase 2A schema columns are omitted on partial mocks, omit explicit
      // grants only if none were present so legacy equality remains intact.
      ...(row.grantModel !== undefined || row.capabilityGrants !== undefined
        ? {
            capabilityGrants: row.canWrite
              ? getLegacyOAuthWriteGrants()
              : getLegacyOAuthReadGrants(),
          }
        : {}),
    }
  }

  const parsed = parseCapabilityGrants(row.capabilityGrants, {
    surface: "oauth",
    oauthMode,
    allowEmpty: false,
  })
  if (!parsed.valid) {
    return { valid: false, reason: parsed.reason }
  }

  return {
    valid: true,
    credential,
    grantModel: "CAPABILITY_GRANTS",
    runtimeFloor,
    capabilityGrants: parsed.grants,
  }
}

export function evaluateStoredDeveloperKeyPolicy(
  row: StoredDeveloperKeyPolicyInput,
  options?: { now?: Date }
): ResolvedCredentialPolicy {
  const now = options?.now ?? new Date()
  if (row.revokedAt !== undefined && row.revokedAt !== null) {
    return { valid: false, reason: "credential_revoked" }
  }
  if (isExpired(row.expiresAt, now)) {
    return { valid: false, reason: "credential_expired" }
  }

  const runtimeFloor = resolveRuntimeFloor(row.minRuntimeFloor)
  if (runtimeFloor === null) {
    return { valid: false, reason: "unsupported_runtime_floor" }
  }

  const grantModel = row.grantModel ?? "LEGACY_COMPAT"
  if (grantModel !== "LEGACY_COMPAT" && grantModel !== "CAPABILITY_GRANTS") {
    return { valid: false, reason: "unknown_grant_model" }
  }

  if (grantModel === "LEGACY_COMPAT") {
    if (row.capabilityGrants !== undefined && row.capabilityGrants !== null) {
      const parsed = parseCapabilityGrants(row.capabilityGrants, {
        surface: "developer-key",
        allowEmpty: false,
      })
      if (!parsed.valid) {
        return { valid: false, reason: parsed.reason }
      }
      return {
        valid: true,
        credential: "developer-key",
        grantModel: "LEGACY_COMPAT",
        runtimeFloor,
        capabilityGrants: parsed.grants,
      }
    }
    return {
      valid: true,
      credential: "developer-key",
      grantModel: "LEGACY_COMPAT",
      runtimeFloor,
      ...(row.grantModel !== undefined || row.capabilityGrants !== undefined
        ? { capabilityGrants: getLegacyDeveloperKeyGrants() }
        : {}),
    }
  }

  const parsed = parseCapabilityGrants(row.capabilityGrants, {
    surface: "developer-key",
    allowEmpty: false,
  })
  if (!parsed.valid) {
    return { valid: false, reason: parsed.reason }
  }

  return {
    valid: true,
    credential: "developer-key",
    grantModel: "CAPABILITY_GRANTS",
    runtimeFloor,
    capabilityGrants: parsed.grants,
  }
}
