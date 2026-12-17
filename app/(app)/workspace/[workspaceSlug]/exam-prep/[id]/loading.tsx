import { ExamSubjectRecommendationsSkeleton } from "@/components/tools/exam-prep/subjects/exam-recommendations/recommendations-skeleton"
import { ExamSubjectsGridSkeleton } from "@/components/tools/exam-prep/subjects/exam-subjects-grid-skeleton"
import { Skeleton } from "@/components/ui/skeleton"

export default function ExamDetailLoading() {
  return (
    <main
      aria-label="Loading exam details"
      aria-busy="true"
      className="w-full min-w-0 pt-20 pb-8 sm:pt-24"
    >
      <div
        aria-hidden="true"
        className="mx-auto w-full max-w-6xl px-4 md:px-6 xl:px-10"
      >
        <div className="grid min-h-32 gap-3 border-b border-border pb-4 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-center">
          <div className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-full max-w-64" />
            <Skeleton className="h-3 w-40 max-w-full" />
          </div>
          <Skeleton className="h-11 w-full max-w-60" />
        </div>
      </div>
      <div className="mt-4 space-y-6">
        <ExamSubjectRecommendationsSkeleton />
        <ExamSubjectsGridSkeleton />
      </div>
    </main>
  )
}
