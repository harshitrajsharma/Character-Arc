import { prisma } from "@/lib/prisma"
import { evaluateStoredOAuthPolicy } from "@/lib/mcp/credential-policy"
import { getMcpOAuthConfig } from "@/lib/mcp/oauth/config"
import {
  MAX_TOKEN_HOOK_BODY_BYTES,
  verifyTokenHookRequest,
} from "@/lib/mcp/oauth/token-hook"

export const runtime = "nodejs"

export async function POST(request: Request) {
  const config = getMcpOAuthConfig()
  const headers = { "Cache-Control": "no-store" }
  const reader = request.body?.getReader()
  if (!config || !reader || !request.headers.has("webhook-signature"))
    return new Response(null, { status: 404, headers })

  const body = new Uint8Array(MAX_TOKEN_HOOK_BODY_BYTES)
  let received = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (received + value.length > body.length) {
        await reader.cancel()
        return new Response(null, { status: 413, headers })
      }
      body.set(value, received)
      received += value.length
    }
    const event = verifyTokenHookRequest(
      body.subarray(0, received),
      request.headers,
      config.hookSecret
    )
    if (!event) return new Response(null, { status: 401, headers })
    const claims = { ...event.claims }
    const userId = event.user_id
    const clientId =
      typeof claims.client_id === "string" && claims.client_id.length > 0
        ? claims.client_id
        : null
    if (clientId) {
      const grant = await prisma.mcpConnection.findUnique({
        where: {
          userId_clientId: { userId, clientId },
          approvedAt: { not: null },
          revokedAt: null,
          providerRevokedAt: null,
          workspace: { archivedAt: null, members: { some: { userId } } },
        },
        select: {
          grantVersion: true,
          canWrite: true,
          approvedAt: true,
          revokedAt: true,
          providerRevokedAt: true,
          grantModel: true,
          capabilityGrants: true,
          minRuntimeFloor: true,
          expiresAt: true,
        },
      })
      if (grant && evaluateStoredOAuthPolicy(grant, { requireApprovedAt: true }).valid) {
        claims.aud = config.resource
        claims.character_arc_mcp_grant = grant.grantVersion
      }
    }
    return Response.json({ claims }, { headers })
  } catch {
    return new Response(null, { status: 503, headers })
  } finally {
    reader.releaseLock()
  }
}
