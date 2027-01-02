"use client"

import { useParams } from "next/navigation"

import {
  RouteErrorView,
  resolveRouteRetry,
  type RouteErrorBoundaryProps,
} from "@/components/feedback/route-error-view"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export default function QuestionAuthoringError({
  error,
  retry,
  unstable_retry,
}: RouteErrorBoundaryProps) {
  const params = useParams<{
    workspaceSlug?: string
    assessmentId?: string
  }>()
  const builderHref =
    params?.workspaceSlug && params?.assessmentId
      ? workspaceRoutes.mockTests.edit(
          params.workspaceSlug,
          params.assessmentId
        )
      : "/workspace"

  return (
    <RouteErrorView
      error={error}
      onRetry={resolveRouteRetry({ retry, unstable_retry })}
      title="Could not open question creation"
      description="Return to the builder to check the assessment and selected section, or try loading again."
      secondaryAction={{ label: "Return to builder", href: builderHref }}
    />
  )
}
