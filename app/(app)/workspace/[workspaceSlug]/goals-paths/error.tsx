"use client"

import { useParams } from "next/navigation"

import {
  RouteErrorView,
  resolveRouteRetry,
  type RouteErrorBoundaryProps,
} from "@/components/feedback/route-error-view"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export default function GoalsPathsError({
  error,
  retry,
  unstable_retry,
}: RouteErrorBoundaryProps) {
  const params = useParams<{ workspaceSlug?: string }>()
  const workspaceHref = params?.workspaceSlug
    ? workspaceRoutes.home(params.workspaceSlug)
    : "/workspace"

  return (
    <RouteErrorView
      error={error}
      onRetry={resolveRouteRetry({ retry, unstable_retry })}
      title="Goals and Paths could not be loaded"
      description="Your saved arcs were not changed. Try again to reconnect to your workspace."
      secondaryAction={{ label: "Back to workspace", href: workspaceHref }}
    />
  )
}
