import type { ToolExecutionPrincipal } from "./contracts"
import { isToolPaused } from "./availability"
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
  capabilityGrants?: readonly { id: string; major: number }[]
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
  ) => boolean
) {
  if (resolved.reason !== null) return { reason: resolved.reason } as const
  const { release, installation } = resolved
  const action = release.manifest.actions.find((item) => item.key === actionKey)
  const capability = release.capabilities[actionKey]
  if (!action || !capability || capability.major !== 1)
    return { reason: "unsupported_capability" } as const
  if (!capability.surfaces.includes(principal.surface))
    return { reason: "unsupported_surface" } as const
  if (!hasBinding(installation.toolKey, actionKey, installation.version))
    return { reason: "trusted_handler_missing" } as const
  if (!principal.role || principal.credential === "invalid")
    return { reason: "credential_or_membership_inactive" } as const
  const roleAllowed =
    principal.role !== "VIEWER" || capability.minimumRole === "member"
  const oauthAllowed =
    (principal.credential !== "oauth-read" &&
      principal.credential !== "oauth-write") ||
    capability.legacyOAuth === "read" ||
    (principal.credential === "oauth-write" &&
      capability.legacyOAuth === "write")
  const capabilityAllowed =
    oauthAllowed &&
    (principal.surface !== "mcp" ||
      principal.credential === "oauth-read" ||
      principal.credential === "oauth-write" ||
      capability.legacyDeveloperKey) &&
    (!principal.capabilityGrants ||
      principal.capabilityGrants.some(
        ({ id, major }) => id === capability.id && major === capability.major
      ))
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
