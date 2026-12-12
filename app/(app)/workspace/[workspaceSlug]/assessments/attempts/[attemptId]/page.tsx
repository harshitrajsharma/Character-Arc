import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"

import { prisma } from "@/lib/prisma"
import { z } from "zod"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  getWorkspaceIdentity,
  requireActiveToolInstallation,
} from "@/lib/workspaces/workspace-access"

export const metadata: Metadata = { title: "Attempt Test" }

export default async function AttemptPage({
  params,
}: {
  params: Promise<{ workspaceSlug: string; attemptId: string }>
}) {
  const { workspaceSlug, attemptId } = await params
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  await requireActiveToolInstallation(workspaceSlug, "core.mock-tests")

  if (!z.uuid().safeParse(attemptId).success) notFound()
  const attempt = await prisma.attempt.findFirst({
    where: {
      id: attemptId,
      workspaceId: workspace.id,
      userId: workspace.userId,
    },
    select: { id: true, status: true },
  })
  if (!attempt) notFound()

  if (attempt.status === "IN_PROGRESS") {
    redirect(workspaceRoutes.mockTests.attempt(workspaceSlug, attempt.id))
  }

  redirect(workspaceRoutes.mockTests.analysis(workspaceSlug, attempt.id))
}
