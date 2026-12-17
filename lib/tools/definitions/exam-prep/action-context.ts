import "server-only"

import { cache } from "react"
import { notFound } from "next/navigation"

import { requireVerifiedClaims } from "@/lib/auth/session"
import { prisma } from "@/lib/prisma"
import { isToolPaused } from "@/lib/tools/availability"
import { ToolInstallationUnavailableError } from "@/lib/workspaces/tool-installation-access"

export class ExamPrepActionContextError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ExamPrepActionContextError"
  }
}

export const getExamPrepActionContext = cache(async (workspaceSlug: string) => {
  const claims = await requireVerifiedClaims(
    `/workspace/${encodeURIComponent(workspaceSlug)}`
  )
  const userId = claims.sub!
  const paused = isToolPaused("core.exam-prep")

  const workspace = await prisma.workspace.findFirst({
    where: {
      slug: workspaceSlug,
      archivedAt: null,
      members: {
        some: {
          userId,
        },
      },
    },
    select: {
      id: true,
      slug: true,
      members: {
        where: { userId },
        select: { role: true },
      },
      ...(paused
        ? {}
        : {
            toolInstallations: {
              where: {
                status: "ACTIVE",
                toolDefinition: { key: "core.exam-prep", enabled: true },
                toolRelease: { status: "PUBLISHED" },
              },
              select: { id: true },
              take: 1,
            },
          }),
    },
  })

  if (!workspace || !workspace.members[0]) {
    notFound()
  }

  if (paused) {
    throw new ToolInstallationUnavailableError("core.exam-prep")
  }

  const installation =
    "toolInstallations" in workspace ? workspace.toolInstallations[0] : null
  if (!installation) {
    throw new ToolInstallationUnavailableError("core.exam-prep")
  }

  return {
    userId,
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    installationId: installation.id,
    role: workspace.members[0].role,
  }
})

export async function getExamPrepWriteContext(workspaceSlug: string) {
  const context = await getExamPrepActionContext(workspaceSlug)

  if (context.role === "VIEWER") {
    throw new ExamPrepActionContextError(
      "You do not have permission to modify Exam Prep data in this workspace."
    )
  }

  return context
}
