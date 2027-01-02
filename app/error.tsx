"use client"

import {
  RouteErrorView,
  resolveRouteRetry,
  type RouteErrorBoundaryProps,
} from "@/components/feedback/route-error-view"

export default function RootError({
  error,
  retry,
  unstable_retry,
}: RouteErrorBoundaryProps) {
  return (
    <RouteErrorView
      error={error}
      onRetry={resolveRouteRetry({ retry, unstable_retry })}
      title="Something went wrong"
      description="An unexpected error occurred. Your work is safe — try again."
      secondaryAction={{ label: "Go home", href: "/" }}
      fullScreen
      showBreadcrumbUnavailable={false}
    />
  )
}
