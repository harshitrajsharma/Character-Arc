import type { ToolExecutionPrincipal } from "./contracts"
import { isToolPaused } from "./availability"
import {
  isCapabilityDeveloperKeyEligible,
  isCapabilityOAuthEligible,
} from "./capabilities"
import {
  SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  buildActiveCapabilityCatalog,
  formatCapabilityKey,
  isTrustedReleaseCapabilitySupported,
  isValidCapabilityIdSyntax,
  isValidCapabilityMajor,
  type CapabilityGrantRef,
  type McpGrantModelValue,
} from "./capability-catalog"
import { matchesTrustedManifest } from "./manifest-identity"
import { evaluateToolPermissions, type ToolGrantLike } from "./permissions"
import { getTrustedToolRelease } from "./registry"

export type AccessInstallation = {
  id: string
  toolKey: string
  definitionEnabled: boolean
  status: string
  releaseStatus: string
  version: string
  manifest: unknown
  grants: ToolGrantLike[]
}

export type AccessPrincipal = {
  role: "OWNER" | "EDITOR" | "VIEWER" | null
  surface: ToolExecutionPrincipal["invocationSource"]
  credential:
    "oauth-read" | "oauth-write" | "developer-key" | "member" | "invalid"
  /** Only server-verified delegation may populate an explicit capability set. */
  capabilityGrants?: readonly CapabilityGrantRef[]
  credentialGrantModel?: McpGrantModelValue
  credentialRuntimeFloor?: number
}

export type EvaluateToolAccessOptions = {
  /** Optional catalog override for testing future capability majors without hardcoding major === 1. */
  supportedCapabilities?: readonly CapabilityGrantRef[]
}

export function resolveInstalledRelease(
  toolKey: string,
  installation?: AccessInstallation
) {
  if (isToolPaused(toolKey)) return { reason: "module_paused" } as const
  if (!installation || installation.toolKey !== toolKey)
    return { reason: "installation_missing" } as const
  if (!installation.definitionEnabled)
    return { reason: "definition_disabled" } as const
  if (installation.status !== "ACTIVE")
    return { reason: "installation_inactive" } as const
  if (installation.releaseStatus !== "PUBLISHED")
    return { reason: "installed_release_not_published" } as const
  const release = getTrustedToolRelease(toolKey, installation.version)
  if (!release) return { reason: "installed_release_version_mismatch" } as const
  if (!matchesTrustedManifest(installation.manifest, release.manifest)) {
    return { reason: "stored_manifest_mismatch" } as const
  }
  return { reason: null, release, installation } as const
}

export function evaluateToolAccess(
  resolved: ReturnType<typeof resolveInstalledRelease>,
  actionKey: string,
  principal: AccessPrincipal,
  hasBinding: (
    toolKey: string,
    actionKey: string,
    releaseVersion: string
  ) => boolean,
  options?: EvaluateToolAccessOptions
) {
  if (resolved.reason !== null) return { reason: resolved.reason } as const
  const { release, installation } = resolved
  const action = release.manifest.actions.find((item) => item.key === actionKey)
  const capability = release.capabilities[actionKey]
  if (
    !action ||
    !capability ||
    !isValidCapabilityIdSyntax(capability.id) ||
    !isValidCapabilityMajor(capability.major)
  ) {
    return { reason: "unsupported_capability" } as const
  }
  const supported = options?.supportedCapabilities
    ? options.supportedCapabilities.some(
        (entry) =>
          entry.id === capability.id && entry.major === capability.major
      )
    : isTrustedReleaseCapabilitySupported(
        installation.toolKey,
        installation.version,
        actionKey,
        capability
      )
  if (!supported) {
    return { reason: "unsupported_capability" } as const
  }
  if (!capability.surfaces.includes(principal.surface))
    return { reason: "unsupported_surface" } as const
  if (!hasBinding(installation.toolKey, actionKey, installation.version))
    return { reason: "trusted_handler_missing" } as const
  if (!principal.role || principal.credential === "invalid")
    return { reason: "credential_or_membership_inactive" } as const
  if (
    principal.credentialRuntimeFloor !== undefined &&
    (!Number.isInteger(principal.credentialRuntimeFloor) ||
      principal.credentialRuntimeFloor < 1 ||
      principal.credentialRuntimeFloor > SUPPORTED_CAPABILITY_RUNTIME_FLOOR)
  ) {
    return { reason: "unsupported_runtime_floor" } as const
  }

  const grantModel = principal.credentialGrantModel ?? "LEGACY_COMPAT"
  const roleAllowed =
    principal.role !== "VIEWER" || capability.minimumRole === "member"
  const isOAuthCredential =
    principal.credential === "oauth-read" ||
    principal.credential === "oauth-write"
  const capOAuthEligible = isCapabilityOAuthEligible(capability)
  const capDevKeyEligible = isCapabilityDeveloperKeyEligible(capability)
  const oauthAllowed =
    !isOAuthCredential ||
    (grantModel === "CAPABILITY_GRANTS" &&
    principal.capabilityGrants !== undefined
      ? (options?.supportedCapabilities ? true : capOAuthEligible) &&
        (capability.effect === "read" ||
          principal.credential === "oauth-write")
      : options?.supportedCapabilities
        ? capability.effect === "read" ||
          principal.credential === "oauth-write"
        : capability.legacyOAuth === "read" ||
          (principal.credential === "oauth-write" &&
            capability.legacyOAuth === "write"))

  const allowedCatalogKeys = options?.supportedCapabilities
    ? new Set(options.supportedCapabilities.map(formatCapabilityKey))
    : new Set(buildActiveCapabilityCatalog().map((entry) => entry.key))

  let explicitGrantsAllowed = true
  if (principal.capabilityGrants !== undefined) {
    if (
      !Array.isArray(principal.capabilityGrants) ||
      principal.capabilityGrants.length === 0
    ) {
      explicitGrantsAllowed = false
    } else {
      const seen = new Set<string>()
      for (const grant of principal.capabilityGrants) {
        if (
          !grant ||
          typeof grant !== "object" ||
          Array.isArray(grant) ||
          !isValidCapabilityIdSyntax(grant.id) ||
          !isValidCapabilityMajor(grant.major)
        ) {
          explicitGrantsAllowed = false
          break
        }
        const grantKey = formatCapabilityKey(grant)
        if (seen.has(grantKey) || !allowedCatalogKeys.has(grantKey)) {
          explicitGrantsAllowed = false
          break
        }
        seen.add(grantKey)
      }
      if (explicitGrantsAllowed) {
        explicitGrantsAllowed = seen.has(formatCapabilityKey(capability))
      }
    }
  } else if (grantModel === "CAPABILITY_GRANTS") {
    explicitGrantsAllowed = false
  }

  const legacyDeveloperKeyAllowed =
    grantModel !== "LEGACY_COMPAT" ||
    principal.surface !== "mcp" ||
    isOAuthCredential ||
    capability.legacyDeveloperKey

  const scopedDeveloperKeyAllowed =
    grantModel !== "CAPABILITY_GRANTS" ||
    principal.surface !== "mcp" ||
    isOAuthCredential ||
    Boolean(options?.supportedCapabilities) ||
    capDevKeyEligible

  const capabilityAllowed =
    oauthAllowed &&
    legacyDeveloperKeyAllowed &&
    scopedDeveloperKeyAllowed &&
    explicitGrantsAllowed
  const permission = evaluateToolPermissions(
    installation.grants,
    action.requiredPermissions,
    {
      installationId: installation.id,
      originInstallationId: installation.id,
      blockTypeKeys: [
        action.output.rootBlockTypeKey,
        ...action.output.createsBlockTypeKeys,
        ...action.output.writesBlockTypeKeys,
      ],
    }
  )
  const reason = !roleAllowed
    ? "membership_role_read_only"
    : !capabilityAllowed
      ? "capability_not_granted"
      : !permission.allowed
        ? (`grant_${permission.reason}` as const)
        : null
  return {
    reason,
    action,
    capability,
    roleAllowed,
    oauthAllowed,
    capabilityAllowed,
    permission,
  }
}
