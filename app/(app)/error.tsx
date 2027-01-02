"use client"

import {
  RouteErrorView,
  resolveRouteRetry,
  type RouteErrorBoundaryProps,
} from "@/components/feedback/route-error-view"

export default function AppSegmentError({
  error,
  retry,
  unstable_retry,
}: RouteErrorBoundaryProps) {
  return (
    <RouteErrorView
      error={error}
      onRetry={resolveRouteRetry({ retry, unstable_retry })}
      title="This section hit a problem"
      description="An unexpected error occurred while loading this section. Your work is safe — try again."
      secondaryAction={{ label: "Go to Workspace", href: "/workspace" }}
    />
  )
}
