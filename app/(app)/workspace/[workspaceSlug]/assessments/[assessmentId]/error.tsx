"use client"

import { useParams } from "next/navigation"

import {
  RouteErrorView,
  resolveRouteRetry,
  type RouteErrorBoundaryProps,
} from "@/components/feedback/route-error-view"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export default function AssessmentError({
  error,
  retry,
  unstable_retry,
}: RouteErrorBoundaryProps) {
  const params = useParams<{ workspaceSlug?: string }>()
  const assessmentsHref = params?.workspaceSlug
    ? workspaceRoutes.mockTests.home(params.workspaceSlug)
    : "/workspace"

  return (
    <RouteErrorView
      error={error}
      onRetry={resolveRouteRetry({ retry, unstable_retry })}
      title="Could not load this assessment"
      description="Try again to load the assessment and your attempts."
      secondaryAction={{ label: "Back to assessments", href: assessmentsHref }}
    />
  )
}
