"use server"

import { headers } from "next/headers"
import { requireVerifiedClaims } from "@/lib/auth/session"
import { prisma } from "@/lib/prisma"
import { isCompactMcpAction } from "@/lib/mcp/contracts"
import { listFirstPartyToolManifests } from "@/lib/tools/registry"
import { getWorkspaceIdentity } from "./workspace-access"

export async function getSettingsModalData(workspaceSlug?: string) {
  const claims = await requireVerifiedClaims()
  const userId = claims.sub
  const workspace = await prisma.workspace.findFirst({
    where: {
      slug: workspaceSlug,
      archivedAt: null,
      members: { some: { userId } },
    },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      kind: true,
      createdAt: true,
      members: { where: { userId }, take: 1, select: { role: true } },
    },
    orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
  })
  if (!workspace) throw new Error("No active workspace found")
  const { members, ...identity } = workspace
  const requestHeaders = await headers()
  const host = requestHeaders.get("host") ?? "localhost:3000"
  const proto = requestHeaders.get("x-forwarded-proto") ?? "http"

  const metadata = (
    claims.user_metadata && typeof claims.user_metadata === "object"
      ? claims.user_metadata
      : {}
  ) as { full_name?: unknown; avatar_url?: unknown }
  const email = typeof claims.email === "string" ? claims.email : "Account"
  const name =
    typeof metadata.full_name === "string" ? metadata.full_name : email
  const avatarUrl =
    typeof metadata.avatar_url === "string" ? metadata.avatar_url : undefined
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase()

  return {
    workspace: {
      ...identity,
      canManageMcpKeys: members[0]?.role === "OWNER",
      createdAt: identity.createdAt.toISOString(),
    },
    origin: `${proto}://${host}`,
    user: { name, email, avatarUrl, initials },
  }
}

export async function getSettingsMembers(workspaceSlug: string) {
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId: workspace.id },
    select: {
      userId: true,
      role: true,
      joinedAt: true,
      user: { select: { displayName: true, avatarUrl: true } },
    },
    orderBy: { joinedAt: "asc" },
  })
  return members.map(({ user, ...member }) => ({
    ...member,
    joinedAt: member.joinedAt.toISOString(),
    displayName: user?.displayName ?? null,
    avatarUrl: user?.avatarUrl ?? null,
  }))
}

export async function getSettingsToolInventory(workspaceSlug: string) {
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  const installations = await prisma.toolInstallation.findMany({
    where: { workspaceId: workspace.id, status: { not: "REMOVED" } },
    select: {
      status: true,
      toolDefinition: { select: { key: true, name: true } },
    },
    orderBy: { toolDefinition: { name: "asc" } },
  })
  const actions = new Map(
    listFirstPartyToolManifests().map((manifest) => {
      const accessibleActions = new Set(
        manifest.actions.map((action) => `${manifest.tool.key}:${action.key}`)
      )
      return [
        manifest.tool.key,
        manifest.actions.filter((action) =>
          isCompactMcpAction(manifest.tool.key, action.key, accessibleActions)
        ).length,
      ]
    })
  )
  return installations.map(({ status, toolDefinition }) => ({
    ...toolDefinition,
    status: status.toLowerCase(),
    actionCount: actions.get(toolDefinition.key) ?? 0,
  }))
}
