import type { ReactNode } from "react"
import { notFound } from "next/navigation"

import { isToolPaused } from "@/lib/tools/availability"
import { requireActiveToolInstallation } from "@/lib/workspaces/workspace-access"

export default async function GoalsPathsLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ workspaceSlug: string }>
}) {
  if (isToolPaused("core.goals-paths")) notFound()

  const { workspaceSlug } = await params
  await requireActiveToolInstallation(workspaceSlug, "core.goals-paths")

  return children
}
