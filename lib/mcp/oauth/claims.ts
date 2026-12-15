import { z } from "zod"

const resourceToken = z.object({
  sub: z.uuid(),
  client_id: z.uuid(),
  session_id: z.uuid(),
  character_arc_mcp_grant: z.uuid(),
  aud: z.string(),
  iss: z.string(),
  role: z.literal("authenticated"),
  is_anonymous: z.literal(false),
  iat: z.number().int(),
  exp: z.number().int(),
})

export function readMcpOAuthClaims(
  claims: unknown,
  target: { issuer: string; resource: string },
  now = Math.floor(Date.now() / 1000)
) {
  const parsed = resourceToken.safeParse(claims)
  if (!parsed.success) return null
  const token = parsed.data
  if (
    token.iss !== target.issuer ||
    token.aud !== target.resource ||
    token.exp <= now ||
    token.iat > now + 30 ||
    token.exp - token.iat > 3600 ||
    token.exp <= token.iat
  )
    return null
  return {
    userId: token.sub,
    clientId: token.client_id,
    grantVersion: token.character_arc_mcp_grant,
  }
}

/** Unverified claims are used only to require the stricter path. */
export function isOAuthCredential(token: string) {
  try {
    const parts = token.split(".")
    if (parts.length !== 3) return false
    const value = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    )
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return false
    }
    const hasClientId =
      "client_id" in value &&
      value.client_id !== null &&
      value.client_id !== undefined &&
      value.client_id !== ""
    const hasGrant =
      "character_arc_mcp_grant" in value &&
      value.character_arc_mcp_grant !== null &&
      value.character_arc_mcp_grant !== undefined &&
      value.character_arc_mcp_grant !== ""
    return (
      hasClientId ||
      hasGrant ||
      ("aud" in value && value.aud !== "authenticated")
    )
  } catch {
    return false
  }
}
