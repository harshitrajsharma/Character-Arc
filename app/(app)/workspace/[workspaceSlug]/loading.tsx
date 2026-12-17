import { Skeleton } from "@/components/ui/skeleton"

export default function WorkspaceLoading() {
  return (
    <main
      role="status"
      aria-label="Loading workspace cockpit"
      aria-busy="true"
      className="mx-auto w-full max-w-6xl min-w-0 space-y-6 px-4 pt-20 pb-28 sm:pt-24 md:px-6 xl:px-10"
    >
      <span className="sr-only">Loading Daily Study Cockpit…</span>

      {/* Top Exam Switcher Bar skeleton */}
      <div
        aria-hidden="true"
        className="flex flex-col gap-4 border-b border-border pb-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-28 motion-reduce:animate-none" />
            <Skeleton className="h-8 w-56 motion-reduce:animate-none" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-40 rounded-full motion-reduce:animate-none" />
            <Skeleton className="h-9 w-24 rounded-lg motion-reduce:animate-none" />
          </div>
        </div>
        <div className="flex items-center gap-2 overflow-hidden">
          <Skeleton className="h-11 w-44 rounded-xl motion-reduce:animate-none" />
          <Skeleton className="h-11 w-40 rounded-xl motion-reduce:animate-none" />
        </div>
      </div>

      {/* Exam Horizon / Overall Card skeleton */}
      <Skeleton
        aria-hidden="true"
        className="h-56 w-full rounded-2xl motion-reduce:animate-none"
      />

      {/* Recommended Next rail skeleton */}
      <div aria-hidden="true" className="space-y-3">
        <Skeleton className="h-5 w-40 motion-reduce:animate-none" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-32 rounded-2xl motion-reduce:animate-none" />
          <Skeleton className="h-32 rounded-2xl motion-reduce:animate-none" />
          <Skeleton className="hidden h-32 rounded-2xl motion-reduce:animate-none lg:block" />
        </div>
      </div>

      {/* Two-Column Operational Body skeleton */}
      <div
        aria-hidden="true"
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        <div className="space-y-6 lg:col-span-7">
          <Skeleton className="h-72 rounded-2xl motion-reduce:animate-none" />
          <Skeleton className="h-64 rounded-2xl motion-reduce:animate-none" />
        </div>
        <div className="space-y-6 lg:col-span-5">
          <Skeleton className="h-72 rounded-2xl motion-reduce:animate-none" />
          <Skeleton className="h-44 rounded-2xl motion-reduce:animate-none" />
        </div>
      </div>

      {/* Jump into a subject grid skeleton */}
      <div aria-hidden="true" className="space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-6 w-44 motion-reduce:animate-none" />
          <Skeleton className="h-5 w-32 motion-reduce:animate-none" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-44 rounded-2xl motion-reduce:animate-none" />
          <Skeleton className="h-44 rounded-2xl motion-reduce:animate-none" />
          <Skeleton className="hidden h-44 rounded-2xl motion-reduce:animate-none sm:block" />
        </div>
      </div>
    </main>
  )
}
