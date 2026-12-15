"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { feedbackPath } from "@/lib/auth/urls"
import { requireVerifiedClaims, resolveVerifiedClaims } from "@/lib/auth/session"
import { prisma } from "@/lib/prisma"
import { createServerSupabaseClient } from "@/lib/supabase/server"
import { getMcpOAuthConfig } from "./config"
import {
  decideMcpOAuthConsentWithDeps,
  loadMcpOAuthConsent,
  revokeMcpOAuthConnectionWithDeps,
  type ConsentServiceDependencies,
} from "./consent-service"
import {
  consentReturnPath,
  type McpConsentActionState,
  type McpConsentLoadResult,
} from "./consent-state"
import { parseAuthorizationId } from "./identifiers"

function buildDeps(): ConsentServiceDependencies {
  return {
    getConfig: getMcpOAuthConfig,
    resolveClaims: resolveVerifiedClaims,
    getOAuthClient: async () => {
      const supabase = await createServerSupabaseClient()
      return supabase.auth.oauth
    },
    prisma,
    redirect,
  }
}

export async function getMcpOAuthConsent(
  authorizationId: unknown
): Promise<McpConsentLoadResult> {
  return loadMcpOAuthConsent(authorizationId, buildDeps())
}

export async function decideMcpOAuthConsent(
  authorizationId: string,
  _previousState: McpConsentActionState,
  input: FormData
): Promise<McpConsentActionState> {
  return decideMcpOAuthConsentWithDeps(authorizationId, input, buildDeps())
}

export async function switchConsentAccount(authorizationId: string) {
  const validId = parseAuthorizationId(authorizationId)
  const next = validId ? consentReturnPath(validId) : "/workspace"
  const supabase = await createServerSupabaseClient()
  await supabase.auth.signOut().catch(() => undefined)
  redirect(
    feedbackPath(
      "/login",
      "notice",
      "Sign in with the Character Arc account you want to connect.",
      next
    )
  )
}

export async function getMcpOAuthConnections(workspaceId: string) {
  const oauth = getMcpOAuthConfig()
  if (!oauth) return { enabled: false, endpoint: null, connections: [] }
  const claims = await requireVerifiedClaims()
  const rows = await prisma.mcpConnection.findMany({
    where: {
      userId: claims.sub,
      workspaceId: z.uuid().parse(workspaceId),
      workspace: {
        archivedAt: null,
        members: { some: { userId: claims.sub } },
      },
      approvedAt: { not: null },
      providerRevokedAt: null,
    },
    select: {
      id: true,
      clientName: true,
      redirectOrigin: true,
      canWrite: true,
      approvedAt: true,
      lastUsedAt: true,
      revokedAt: true,
    },
    take: 50,
    orderBy: { approvedAt: "desc" },
  })
  return {
    enabled: true,
    endpoint: oauth.resource,
    connections: rows.flatMap((row) =>
      row.approvedAt
        ? [
            {
              ...row,
              approvedAt: row.approvedAt.toISOString(),
              lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
              revokedAt: row.revokedAt?.toISOString() ?? null,
            },
          ]
        : []
    ),
  }
}

export async function revokeMcpOAuthConnection(
  workspaceId: string,
  connectionId: string
) {
  return revokeMcpOAuthConnectionWithDeps(workspaceId, connectionId, buildDeps())
}
