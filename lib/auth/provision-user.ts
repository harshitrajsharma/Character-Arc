import { Prisma, type PrismaClient } from "@/generated/prisma/client"
import type { User } from "@supabase/supabase-js"
import { nativeLearningModuleKeys } from "@/lib/workspaces/native-modules"
import { provisionDefaultCoreTools } from "./provision-default-tools"

/** Verified-user lifecycle; database access is injectable for isolated boundary tests. */
export async function provisionUserIdentity(db: PrismaClient, user: User) {
  const displayName = user.user_metadata?.full_name || null
  const avatarUrl = user.user_metadata?.avatar_url || null
  const resolvedName = displayName || "My Workspace"

  let profile = await db.profile.findUnique({ where: { id: user.id } })

  if (!profile) {
    try {
      profile = await db.profile.create({
        data: {
          id: user.id,
          displayName,
          avatarUrl,
        },
      })
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        profile = await db.profile.findUnique({ where: { id: user.id } })
      } else {
        throw err
      }
    }
  }

  if (profile) {
    const dataToUpdate: Prisma.ProfileUpdateInput = {}
    if (displayName && !profile.displayName) {
      dataToUpdate.displayName = displayName
    }
    if (avatarUrl && !profile.avatarUrl) {
      dataToUpdate.avatarUrl = avatarUrl
    }

    if (Object.keys(dataToUpdate).length > 0) {
      await db.profile.update({
        where: { id: user.id },
        data: dataToUpdate,
      })
    }
  }

  const findPersonalWorkspace = () =>
    db.workspace.findFirst({
      where: { createdById: user.id, kind: "PERSONAL" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        archivedAt: true,
        members: { where: { userId: user.id }, select: { role: true } },
        toolInstallations: {
          where: {
            toolDefinition: { key: { in: [...nativeLearningModuleKeys] } },
          },
          select: { toolDefinition: { select: { key: true } } },
        },
      },
    })
  let workspace = await findPersonalWorkspace()

  if (!workspace) {
    try {
      return await db.$transaction(
        async (tx) => {
          const created = await tx.workspace.create({
            data: {
              createdById: user.id,
              kind: "PERSONAL",
              name: resolvedName,
              slug: `personal-${user.id}`,
            },
          })
          await tx.workspaceMember.create({
            data: {
              workspaceId: created.id,
              userId: user.id,
              role: "OWNER",
            },
          })
          return provisionDefaultCoreTools(tx, created.id, user.id)
        },
        { timeout: 30_000, maxWait: 10_000 }
      )
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2002"
      )
        throw error
      workspace = await findPersonalWorkspace()
      if (!workspace) throw error
    }
  }

  const existing = workspace
  const role = existing.members[0]?.role
  if (existing.archivedAt || (role && role !== "OWNER")) return true

  const missingKeys = nativeLearningModuleKeys.filter(
    (key) =>
      !existing.toolInstallations.some(
        ({ toolDefinition }) => toolDefinition.key === key
      )
  )
  if (role === "OWNER" && !missingKeys.length) return true

  return db.$transaction(
    async (tx) => {
      // A concurrent initializer or explicit enable can win without losing saved settings.
      if (!role) {
        await tx.workspaceMember.createMany({
          data: { workspaceId: existing.id, userId: user.id, role: "OWNER" },
          skipDuplicates: true,
        })
      }
      if (!missingKeys.length) return true
      const owned = await tx.workspace.findFirst({
        where: {
          id: existing.id,
          kind: "PERSONAL",
          createdById: user.id,
          archivedAt: null,
          members: { some: { userId: user.id, role: "OWNER" } },
        },
        select: { id: true },
      })
      return owned
        ? provisionDefaultCoreTools(tx, existing.id, user.id, missingKeys)
        : true
    },
    { timeout: 30_000, maxWait: 10_000 }
  )
}
