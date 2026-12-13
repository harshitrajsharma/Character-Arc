import { notFound, redirect } from "next/navigation"

import { ToolCatalogDetail } from "@/components/tools/tool-catalog-detail"
import { isNativeLearningModule } from "@/lib/workspaces/native-modules"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { getToolCatalog } from "@/lib/tools/catalog"

type ToolDetailPageProps = {
  params: Promise<{ toolSlug: string }>
}

export default async function ToolDetailPage({ params }: ToolDetailPageProps) {
  const { toolSlug } = await params
  const catalog = await getToolCatalog()
  const catalogRoute = workspaceRoutes.tools.detail(toolSlug)
  const item = catalog.items.find(
    (candidate) =>
      candidate.homeRoute === catalogRoute ||
      candidate.key === toolSlug ||
      candidate.key === `core.${toolSlug}` ||
      candidate.homeRoute === `/tools/${toolSlug}`
  )

  if (!item) notFound()
  if (isNativeLearningModule(item.key)) {
    const nativeHome = catalog.workspace && item.installationStatus === "active"
      ? workspaceRoutes.toolHome(catalog.workspace.slug, item.key)
      : null
    redirect(nativeHome ?? workspaceRoutes.tools.home)
  }

  return (
    <ToolCatalogDetail
      item={item}
      workspace={catalog.workspace}
      issue={catalog.issue}
    />
  )
}
