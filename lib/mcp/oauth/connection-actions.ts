"use server"

import { randomUUID } from "node:crypto"
import { redirect } from "next/navigation"
import { z } from "zod"
import { feedbackPath } from "@/lib/auth/urls"
import { requireVerifiedClaims, resolveVerifiedClaims } from "@/lib/auth/session"
import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { createServerSupabaseClient } from "@/lib/supabase/server"
import {
  SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  areCapabilityGrantSetsEqual,
  countToolsForCapabilityGrants,
  formatCapabilityKey,
  getCapabilityIssuanceFloorStatus,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  isCapabilitySubset,
  listOAuthConsentCapabilities,
  parseCapabilityGrants,
  type CapabilityGrantRef,
} from "@/lib/tools/capability-catalog"
import { getMcpOAuthConfig } from "./config"
import { parseRegisteredClientId } from "./identifiers"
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
  if (!oauth) {
    return {
      enabled: false,
      endpoint: null,
      workspaceRole: null,
      availableCapabilities: [],
      connections: [],
    }
  }
  const claims = await requireVerifiedClaims()
  const validWorkspaceId = z.uuid().parse(workspaceId)
  const [membership, rows] = await Promise.all([
    prisma.workspaceMember.findFirst({
      where: {
        userId: claims.sub,
        workspaceId: validWorkspaceId,
        workspace: { archivedAt: null },
      },
      select: { role: true },
    }),
    prisma.mcpConnection.findMany({
      where: {
        userId: claims.sub,
        workspaceId: validWorkspaceId,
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
        grantModel: true,
        capabilityGrants: true,
        purpose: true,
        expiresAt: true,
        approvedAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
      take: 50,
      orderBy: { approvedAt: "desc" },
    }),
  ])

  const availableCapabilities = listOAuthConsentCapabilities()
  const capabilityMetaByKey = new Map(
    availableCapabilities.map((entry) => [entry.key, entry])
  )
  const now = Date.now()
  const workspaceRole = membership?.role ?? null

  return {
    enabled: true,
    endpoint: oauth.resource,
    workspaceRole,
    availableCapabilities,
    connections: rows.flatMap((row) => {
      if (!row.approvedAt) return []
      const grantModel =
        row.grantModel === "CAPABILITY_GRANTS"
          ? ("CAPABILITY_GRANTS" as const)
          : ("LEGACY_COMPAT" as const)
      const parsed =
        row.capabilityGrants !== null && row.capabilityGrants !== undefined
          ? parseCapabilityGrants(row.capabilityGrants, {
              surface: "oauth",
              oauthMode: row.canWrite ? "write" : "read",
              allowEmpty: false,
            })
          : null
      const effectiveGrants: CapabilityGrantRef[] = parsed?.valid
        ? parsed.grants
        : grantModel === "LEGACY_COMPAT"
          ? row.canWrite
            ? getLegacyOAuthWriteGrants()
            : getLegacyOAuthReadGrants()
          : []
      const isExpired =
        row.expiresAt !== null && row.expiresAt.getTime() <= now
      return [
        {
          id: row.id,
          clientName: row.clientName,
          redirectOrigin: row.redirectOrigin,
          canWrite: row.canWrite,
          grantModel,
          isLegacy: grantModel === "LEGACY_COMPAT",
          capabilityGrants: effectiveGrants,
          capabilityLabels: effectiveGrants.map((grant) => {
            const key = formatCapabilityKey(grant)
            const entry = capabilityMetaByKey.get(key)
            return {
              id: grant.id,
              major: grant.major,
              key,
              title: entry?.title ?? key,
              effect: entry?.effect ?? "read",
            }
          }),
          effectiveToolCount: isExpired
            ? 0
            : countToolsForCapabilityGrants(effectiveGrants, {
                surface: "oauth",
                role: workspaceRole ?? "VIEWER",
              }),
          purpose: row.purpose ?? null,
          expiresAt: row.expiresAt?.toISOString() ?? null,
          isExpired,
          approvedAt: row.approvedAt.toISOString(),
          lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
          revokedAt: row.revokedAt?.toISOString() ?? null,
        },
      ]
    }),
  }
}

export async function reduceMcpOAuthConnectionAccess(input: {
  workspaceId: string
  connectionId: string
  capabilityKeys: string[]
}) {
  const claims = await requireVerifiedClaims()
  const validWorkspaceId = parseRegisteredClientId(input.workspaceId)
  const validConnectionId = parseRegisteredClientId(input.connectionId)
  if (!validWorkspaceId || !validConnectionId) {
    throw new Error("The AI connection is no longer available.")
  }

  const parsedInput = z
    .array(z.string().trim().min(3).max(130))
    .min(1, "Keep at least one capability or revoke the connection instead.")
    .max(100)
    .safeParse(input.capabilityKeys)
  if (!parsedInput.success) {
    throw new Error(
      parsedInput.error.issues[0]?.message ??
        "Choose at least one valid capability."
    )
  }

  const refs: Array<{ id: string; major: number }> = []
  for (const key of parsedInput.data) {
    const atIndex = key.lastIndexOf("@")
    const majorRaw = atIndex > 0 ? key.slice(atIndex + 1) : ""
    if (atIndex <= 0 || !/^\d+$/.test(majorRaw)) {
      throw new Error("One or more selected capabilities are invalid.")
    }
    refs.push({ id: key.slice(0, atIndex), major: Number(majorRaw) })
  }

  const parsedTarget = parseCapabilityGrants(refs, {
    surface: "oauth",
    allowEmpty: false,
  })
  if (!parsedTarget.valid) {
    throw new Error(
      "The selected capabilities are invalid or unavailable on OAuth connections."
    )
  }

  const floor = getCapabilityIssuanceFloorStatus()
  if (!floor.allowed) {
    throw new Error(
      "Capability updates are temporarily paused pending runtime compatibility."
    )
  }

  const catalogByKey = new Map(
    listOAuthConsentCapabilities().map((item) => [item.key, item])
  )

  return prisma.$transaction(
    async (tx) => {
      const [member, connection] = await Promise.all([
        tx.workspaceMember.findFirst({
          where: {
            workspaceId: validWorkspaceId,
            userId: claims.sub,
            workspace: { archivedAt: null },
          },
          select: { role: true },
        }),
        tx.mcpConnection.findFirst({
          where: {
            id: validConnectionId,
            userId: claims.sub,
            workspaceId: validWorkspaceId,
            approvedAt: { not: null },
            revokedAt: null,
            providerRevokedAt: null,
          },
          select: {
            id: true,
            canWrite: true,
            grantModel: true,
            capabilityGrants: true,
            grantVersion: true,
          },
        }),
      ])

      if (!member || !connection) {
        throw new Error("The active AI connection could not be found.")
      }

      const existingGrants = (() => {
        if (
          connection.capabilityGrants !== null &&
          connection.capabilityGrants !== undefined
        ) {
          const currentParsed = parseCapabilityGrants(
            connection.capabilityGrants,
            {
              surface: "oauth",
              oauthMode: connection.canWrite ? "write" : "read",
              allowEmpty: false,
            }
          )
          if (!currentParsed.valid) {
            throw new Error(
              "The existing connection grant cannot be modified safely."
            )
          }
          return currentParsed.grants
        }
        if (connection.grantModel === "CAPABILITY_GRANTS") {
          throw new Error(
            "The existing connection grant cannot be modified safely."
          )
        }
        return connection.canWrite
          ? getLegacyOAuthWriteGrants()
          : getLegacyOAuthReadGrants()
      })()

      if (!isCapabilitySubset(parsedTarget.grants, existingGrants)) {
        throw new Error(
          "Connections cannot be expanded here. Start a fresh authorization from your AI assistant to grant additional access."
        )
      }

      const nextHasWrite = parsedTarget.grants.some(
        (grant) =>
          catalogByKey.get(formatCapabilityKey(grant))?.effect === "mutate"
      )
      if (nextHasWrite && member.role === "VIEWER") {
        throw new Error(
          "Your workspace role is Viewer, so write capabilities cannot be kept."
        )
      }

      if (
        connection.grantModel === "CAPABILITY_GRANTS" &&
        areCapabilityGrantSetsEqual(parsedTarget.grants, existingGrants)
      ) {
        return {
          updated: false,
          canWrite: connection.canWrite,
          effectiveToolCount: countToolsForCapabilityGrants(existingGrants, {
            surface: "oauth",
            role: member.role,
          }),
        }
      }

      const nextGrantVersion = randomUUID()
      const serialized = parsedTarget.grants.map(({ id, major }) => ({
        id,
        major,
      }))
      const updated = await tx.mcpConnection.updateMany({
        where: {
          id: connection.id,
          userId: claims.sub,
          workspaceId: validWorkspaceId,
          grantVersion: connection.grantVersion,
          revokedAt: null,
          providerRevokedAt: null,
          approvedAt: { not: null },
        },
        data: {
          grantModel: "CAPABILITY_GRANTS",
          capabilityGrants: serialized as Prisma.InputJsonValue,
          canWrite: nextHasWrite,
          minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          grantVersion: nextGrantVersion,
        },
      })
      if (!updated.count) {
        throw new Error(
          "This connection was updated concurrently. Refresh and try again."
        )
      }
      return {
        updated: true,
        canWrite: nextHasWrite,
        effectiveToolCount: countToolsForCapabilityGrants(parsedTarget.grants, {
          surface: "oauth",
          role: member.role,
        }),
      }
    },
    { isolationLevel: "Serializable" }
  )
}

export async function revokeMcpOAuthConnection(
  workspaceId: string,
  connectionId: string
) {
  return revokeMcpOAuthConnectionWithDeps(workspaceId, connectionId, buildDeps())
}
