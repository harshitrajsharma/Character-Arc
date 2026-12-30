import "server-only"

import { notFound } from "next/navigation"

import {
  getWorkspaceIdentity,
  getActiveToolInstallation,
  requireActiveToolInstallation,
} from "@/lib/workspaces/workspace-access"

export class MockTestsActionContextError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MockTestsActionContextError"
  }
}

export async function getMockTestsActionContext(workspaceSlug: string) {
  const [workspace, installation] = await Promise.all([
    getWorkspaceIdentity(workspaceSlug),
    getActiveToolInstallation(workspaceSlug, "core.mock-tests"),
  ])

  return {
    userId: workspace.userId,
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    installationId: installation.id,
    role: workspace.role,
  }
}

export async function getMockTestsWriteContext(workspaceSlug: string) {
  const context = await getMockTestsActionContext(workspaceSlug)

  if (context.role === "VIEWER") {
    throw new MockTestsActionContextError(
      "You do not have permission to modify Mock Tests data in this workspace."
    )
  }

  return context
}

/** Authoring reads include confidential question content and grading keys. */
export async function requireMockTestsAuthoringAccess(workspaceSlug: string) {
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  if (workspace.role === "VIEWER") notFound()
  await requireActiveToolInstallation(workspaceSlug, "core.mock-tests")
  return workspace
}
