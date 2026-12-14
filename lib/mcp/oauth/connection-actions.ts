"use server"

import { randomUUID } from "node:crypto"
import { notFound, redirect } from "next/navigation"
import { z } from "zod"
import { requireVerifiedClaims } from "@/lib/auth/session"
import { prisma } from "@/lib/prisma"
import { createServerSupabaseClient } from "@/lib/supabase/server"
import { getMcpOAuthConfig } from "./config"

function providerRedirect(value: string) {
  const destination = new URL(value)
  const localClient =
    destination.protocol === "http:" &&
    ["127.0.0.1", "[::1]"].includes(destination.hostname)
  if (
    (!localClient && destination.protocol !== "https:") ||
    destination.username ||
    destination.password ||
    destination.hash
  )
    throw new Error("The registered client callback is unavailable.")
  return destination
}

async function getConsentContext(authorizationId: string) {
  if (!getMcpOAuthConfig() || !z.uuid().safeParse(authorizationId).success)
    notFound()
  const claims = await requireVerifiedClaims(
    `/integrations/consent?authorization_id=${encodeURIComponent(authorizationId)}`
  )
  const supabase = await createServerSupabaseClient()
  const { data, error } =
    await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
  if (error || !data) notFound()
  if ("redirect_url" in data) redirect(providerRedirect(data.redirect_url).href)
  if (
    data.user.id !== claims.sub ||
    data.authorization_id !== authorizationId ||
    !z.uuid().safeParse(data.client.id).success
  )
    notFound()
  return {
    userId: claims.sub,
    accountEmail: typeof claims.email === "string" ? claims.email : null,
    supabase,
    details: data,
    origin: providerRedirect(data.redirect_uri).origin,
  }
}

export async function getMcpOAuthConsent(authorizationId: string) {
  const { userId, accountEmail, details, origin } =
    await getConsentContext(authorizationId)
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId, workspace: { archivedAt: null } },
    select: { workspace: { select: { id: true, name: true } }, role: true },
    orderBy: { joinedAt: "asc" },
    take: 50,
  })
  return {
    clientName: details.client.name?.slice(0, 120) || "AI application",
    accountEmail,
    origin,
    requestedScopes: details.scope.split(/\s+/).filter(Boolean),
    memberships,
  }
}

export async function decideMcpOAuthConsent(
  authorizationId: string,
  input: FormData
) {
  const { userId, supabase, details, origin } =
    await getConsentContext(authorizationId)
  if (input.get("decision") === "deny") {
    const result = await supabase.auth.oauth.denyAuthorization(
      authorizationId,
      { skipBrowserRedirect: true }
    )
    if (result.error || !result.data)
      throw new Error("The connection could not be denied. Try again.")
    redirect(providerRedirect(result.data.redirect_url).href)
  }
  if (input.get("decision") !== "approve")
    throw new Error("Choose whether to approve this connection.")
  const workspaceId = z.uuid().parse(input.get("workspace"))
  const canWrite = input.get("mode") === "write"
  const clientId = details.client.id
  const scope = { userId_clientId: { userId, clientId } }
  const version = await prisma.$transaction(
    async (tx) => {
      const membership = await tx.workspaceMember.findFirst({
        where: { workspaceId, userId, workspace: { archivedAt: null } },
        select: { role: true },
      })
      if (!membership || (canWrite && membership.role === "VIEWER"))
        throw new Error("You do not have the requested workspace access.")
      const existing = await tx.mcpConnection.findUnique({ where: scope })
      if (existing?.revokedAt && !existing.providerRevokedAt)
        throw new Error(
          "Finish disconnecting this application in AI settings before connecting again."
        )
      if (existing && !existing.revokedAt && existing.approvedAt) {
        if (
          existing.workspaceId !== workspaceId ||
          existing.canWrite !== canWrite ||
          existing.redirectOrigin !== origin
        )
          throw new Error(
            "Revoke the existing connection before changing its workspace or permissions."
          )
        return existing.grantVersion
      }
      const grant = {
        workspaceId,
        clientName: details.client.name?.slice(0, 120) || "AI application",
        redirectOrigin: origin,
        grantVersion: randomUUID(),
        canWrite,
      }
      await tx.mcpConnection.upsert({
        where: scope,
        create: { ...grant, userId, clientId },
        update: {
          ...grant,
          approvedAt: null,
          revokedAt: null,
          providerRevokedAt: null,
          lastUsedAt: null,
        },
      })
      return grant.grantVersion
    },
    { isolationLevel: "Serializable" }
  )

  const result = await supabase.auth.oauth.approveAuthorization(
    authorizationId,
    { skipBrowserRedirect: true }
  )
  if (result.error || !result.data)
    throw new Error(
      "The authorization server could not approve the connection. Try again."
    )
  const destination = providerRedirect(result.data.redirect_url)
  if (destination.origin !== origin)
    throw new Error("The registered client callback has changed.")
  const approved = await prisma.mcpConnection.updateMany({
    where: {
      userId,
      clientId,
      grantVersion: version,
      revokedAt: null,
      workspace: { archivedAt: null, members: { some: { userId } } },
    },
    data: { approvedAt: new Date() },
  })
  if (!approved.count)
    throw new Error("This connection is no longer available.")
  redirect(destination.href)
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
  const claims = await requireVerifiedClaims()
  const connection = await prisma.mcpConnection.findFirst({
    where: {
      id: z.uuid().parse(connectionId),
      userId: claims.sub,
      workspaceId: z.uuid().parse(workspaceId),
      providerRevokedAt: null,
    },
    select: { clientId: true, id: true, revokedAt: true },
  })
  if (!connection) throw new Error("The AI connection is no longer available.")
  if (!connection.revokedAt)
    await prisma.mcpConnection.updateMany({
      where: { id: connection.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
  const supabase = await createServerSupabaseClient()
  const { error } = await supabase.auth.oauth.revokeGrant({
    clientId: connection.clientId,
  })
  if (error) return { providerDisconnected: false }
  await prisma.mcpConnection.update({
    where: { id: connection.id },
    data: { providerRevokedAt: new Date() },
  })
  return { providerDisconnected: true }
}
