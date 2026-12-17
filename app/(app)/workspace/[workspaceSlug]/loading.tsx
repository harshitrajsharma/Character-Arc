import { ExamSubjectRecommendationsSkeleton } from "@/components/tools/exam-prep/subjects/exam-recommendations/recommendations-skeleton"
import { Skeleton } from "@/components/ui/skeleton"

const containerClass = "mx-auto w-full max-w-6xl px-4 md:px-6 xl:px-10"

export default function WorkspaceLoading() {
  return (
    <main
      role="status"
      aria-label="Loading workspace"
      aria-busy="true"
      className="w-full min-w-0 space-y-6 pt-20 pb-28 sm:pt-24 lg:pb-12"
    >
      <span className="sr-only">Loading workspace overview…</span>

      {/* Compact Workspace Header skeleton */}
      <div className={containerClass} aria-hidden="true">
        <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-20 motion-reduce:animate-none" />
            <Skeleton className="h-8 w-52 motion-reduce:animate-none" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-28 rounded-full motion-reduce:animate-none" />
            <Skeleton className="h-9 w-24 rounded-full motion-reduce:animate-none" />
          </div>
        </div>
      </div>

      {/* Exam Horizon / Overview Card skeleton */}
      <div className={containerClass} aria-hidden="true">
        <Skeleton className="h-52 w-full rounded-2xl motion-reduce:animate-none" />
      </div>

      {/* Canonical Recommendations Rail skeleton at full inset width */}
      <ExamSubjectRecommendationsSkeleton />

      {/* Two-Column Operational Body skeleton */}
      <div className={containerClass} aria-hidden="true">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <Skeleton className="h-72 rounded-2xl motion-reduce:animate-none" />
            <Skeleton className="h-60 rounded-2xl motion-reduce:animate-none" />
          </div>
          <div className="space-y-6 lg:col-span-5">
            <Skeleton className="h-72 rounded-2xl motion-reduce:animate-none" />
            <Skeleton className="h-36 rounded-2xl motion-reduce:animate-none" />
          </div>
        </div>
      </div>

      {/* Jump into a subject grid skeleton */}
      <div className={containerClass} aria-hidden="true">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-44 motion-reduce:animate-none" />
            <Skeleton className="h-8 w-32 rounded-full motion-reduce:animate-none" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-44 rounded-lg motion-reduce:animate-none" />
            <Skeleton className="h-44 rounded-lg motion-reduce:animate-none" />
            <Skeleton className="hidden h-44 rounded-lg motion-reduce:animate-none sm:block" />
          </div>
        </div>
      </div>
    </main>
  )
}
