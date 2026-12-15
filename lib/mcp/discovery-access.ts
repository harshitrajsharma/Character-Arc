import type { ToolManifest } from "@/lib/tools/contracts"
import {
  evaluateToolPermissions,
  type ToolGrantLike,
} from "@/lib/tools/permissions"
import type { AuthenticatedMcpPrincipal } from "./auth"
import { isOAuthActionAllowed } from "./oauth/scopes"

export type McpDiscoveryInstallation = {
  id: string
  toolKey: string
  grants: ToolGrantLike[]
}

export function isMcpReadOnly(action: ToolManifest["actions"][number]) {
  return action.requiredPermissions.every((permission) =>
    permission.startsWith("blocks.read")
  )
}

export function evaluateMcpActionAccess(
  installation: McpDiscoveryInstallation | null,
  toolKey: string,
  action: ToolManifest["actions"][number],
  principal: Pick<
    AuthenticatedMcpPrincipal,
    "role" | "credential" | "oauthCanWrite"
  >
) {
  const roleAllowed = principal.role !== "VIEWER" || isMcpReadOnly(action)
  const oauthAllowed =
    principal.credential?.source !== "oauth" ||
    isOAuthActionAllowed(toolKey, action, Boolean(principal.oauthCanWrite))
  const permission = installation
    ? evaluateToolPermissions(installation.grants, action.requiredPermissions, {
        installationId: installation.id,
        originInstallationId: installation.id,
        blockTypeKeys: [
          ...new Set([
            action.output.rootBlockTypeKey,
            ...action.output.createsBlockTypeKeys,
            ...action.output.writesBlockTypeKeys,
          ]),
        ],
      })
    : null

  return {
    roleAllowed,
    oauthAllowed,
    permission,
    allowed: roleAllowed && oauthAllowed && permission?.allowed === true,
  }
}
