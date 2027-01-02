"use client"

import { useParams } from "next/navigation"

import {
  RouteErrorView,
  resolveRouteRetry,
  type RouteErrorBoundaryProps,
} from "@/components/feedback/route-error-view"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export default function AssessmentsError({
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
      title="Assessments could not be loaded"
      description="An unexpected error interrupted this section. Your tests and attempts are safe — try again."
      secondaryAction={{ label: "Back to workspace", href: workspaceHref }}
    />
  )
}
