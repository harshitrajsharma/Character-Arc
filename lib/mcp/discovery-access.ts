import type { AuthenticatedMcpPrincipal } from "./auth"
import type { AccessPrincipal } from "@/lib/tools/effective-access"

export function mcpAccessPrincipal(
  principal: AuthenticatedMcpPrincipal
): AccessPrincipal {
  return {
    role: principal.role,
    surface: "mcp",
    credential:
      principal.credential?.source === "oauth"
        ? principal.oauthCanWrite
          ? "oauth-write"
          : "oauth-read"
        : (principal.credential?.source ?? "member"),
  }
}
