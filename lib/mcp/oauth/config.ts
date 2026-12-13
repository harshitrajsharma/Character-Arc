export function getMcpOAuthConfig() {
  const hookSecret = process.env.MCP_OAUTH_HOOK_SECRET
  if (process.env.MCP_OAUTH_ENABLED !== "1" || !hookSecret) return null
  try {
    const site = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "")
    const auth = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")
    if (
      [site, auth].some(
        (url) => url.protocol !== "https:" || url.href !== `${url.origin}/`
      )
    )
      return null
    return {
      issuer: `${auth.origin}/auth/v1`,
      resource: `${site.origin}/api/mcp`,
      metadata: `${site.origin}/.well-known/oauth-protected-resource/api/mcp`,
      hookSecret,
    }
  } catch {
    return null
  }
}

export function getMcpProtectedResourceMetadata() {
  const config = getMcpOAuthConfig()
  return config
    ? {
        resource: config.resource,
        resource_name: "Character Arc",
        authorization_servers: [config.issuer],
        bearer_methods_supported: ["header"],
      }
    : null
}
