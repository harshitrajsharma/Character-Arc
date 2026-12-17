import { Skeleton } from "@/components/ui/skeleton"

export default function WorkspaceLoading() {
  return (
    <main
      role="status"
      aria-label="Loading workspace"
      aria-busy="true"
      className="w-full min-w-0 pt-14 pb-24 sm:pt-18 lg:pb-8"
    >
      <span className="sr-only">Loading workspace overview…</span>

      <div
        className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8"
        aria-hidden="true"
      >
        {/* Compact Header skeleton */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-7 w-40 motion-reduce:animate-none" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-28 rounded-full motion-reduce:animate-none" />
            <Skeleton className="h-9 w-24 rounded-full motion-reduce:animate-none" />
          </div>
        </div>

        {/* Stacked Exam Horizon Card skeletons */}
        <div className="space-y-3.5">
          <Skeleton className="h-32 w-full rounded-2xl motion-reduce:animate-none" />
          <Skeleton className="h-32 w-full rounded-2xl motion-reduce:animate-none" />
        </div>

        {/* Full-Width Test Trajectory Segmented Card skeleton */}
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex flex-col gap-3 p-4 sm:px-5 sm:py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-32 motion-reduce:animate-none" />
              <Skeleton className="h-5 w-14 rounded-lg motion-reduce:animate-none" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-8 w-44 rounded-lg motion-reduce:animate-none" />
              <Skeleton className="h-8 w-28 rounded-lg motion-reduce:animate-none" />
              <Skeleton className="h-8 w-28 rounded-lg motion-reduce:animate-none" />
            </div>
          </div>
          <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            <div className="grid grid-cols-3 divide-x divide-border lg:col-span-3 lg:grid-cols-1 lg:divide-x-0 lg:divide-y">
              <div className="space-y-1.5 px-3.5 py-3 lg:px-5 lg:py-4">
                <Skeleton className="h-3 w-12 motion-reduce:animate-none" />
                <Skeleton className="h-7 w-14 motion-reduce:animate-none" />
              </div>
              <div className="space-y-1.5 px-3.5 py-3 lg:px-5 lg:py-4">
                <Skeleton className="h-3 w-14 motion-reduce:animate-none" />
                <Skeleton className="h-7 w-14 motion-reduce:animate-none" />
              </div>
              <div className="space-y-1.5 px-3.5 py-3 lg:px-5 lg:py-4">
                <Skeleton className="h-3 w-16 motion-reduce:animate-none" />
                <Skeleton className="h-7 w-10 motion-reduce:animate-none" />
              </div>
            </div>
            <div className="p-4 sm:p-5 lg:col-span-9">
              <Skeleton className="h-52 w-full rounded-lg motion-reduce:animate-none" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 bg-muted/25 px-4 py-3.5 sm:px-5">
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-36 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-56 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-8 w-28 rounded-lg motion-reduce:animate-none" />
          </div>
        </div>

        {/* Compact 2-Column Bottom Row skeleton (Ready to take | Upcoming tests) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Skeleton className="h-56 w-full rounded-2xl motion-reduce:animate-none" />
          <Skeleton className="h-56 w-full rounded-2xl motion-reduce:animate-none" />
        </div>
      </div>
    </main>
  )
}
