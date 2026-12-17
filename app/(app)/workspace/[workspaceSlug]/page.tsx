import type { Metadata } from "next"
import { WorkspaceHomeView } from "@/components/workspace/workspace-home"
import { getWorkspaceHome } from "@/lib/workspaces/workspace-home"

export const metadata: Metadata = { title: "Workspace" }

export default async function WorkspaceHome({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceSlug: string }>
  searchParams?: Promise<{ exam?: string }>
}) {
  const { workspaceSlug } = await params
  const resolvedSearchParams = searchParams ? await searchParams : undefined
  const selectedExamId =
    typeof resolvedSearchParams?.exam === "string" &&
    resolvedSearchParams.exam.trim().length > 0
      ? resolvedSearchParams.exam.trim()
      : undefined
  return (
    <WorkspaceHomeView
      data={await getWorkspaceHome(workspaceSlug, { selectedExamId })}
    />
  )
}
