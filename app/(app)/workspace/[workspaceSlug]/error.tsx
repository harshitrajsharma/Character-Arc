"use client"

import {
  RouteErrorView,
  resolveRouteRetry,
  type RouteErrorBoundaryProps,
} from "@/components/feedback/route-error-view"

export default function WorkspaceError({
  error,
  retry,
  unstable_retry,
}: RouteErrorBoundaryProps) {
  return (
    <RouteErrorView
      error={error}
      onRetry={resolveRouteRetry({ retry, unstable_retry })}
      title="Could not load this workspace"
      description="Your saved work is safe. Try again to load your exams and assessments."
      secondaryAction={{ label: "All workspaces", href: "/workspace" }}
    />
  )
}
