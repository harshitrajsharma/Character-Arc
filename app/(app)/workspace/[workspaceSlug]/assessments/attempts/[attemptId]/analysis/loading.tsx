import { AssessmentPanel } from "@/components/tools/mock-tests/detail/assessment-panel"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

function Bone({ className }: { className?: string }) {
  return (
    <Skeleton
      className={cn("rounded-md motion-reduce:animate-none", className)}
    />
  )
}

export default function AttemptAnalysisLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading attempt analysis"
      className="mx-auto w-full max-w-6xl min-w-0 space-y-8 px-4 pt-20 pb-12 sm:pb-16 md:px-6 xl:px-10"
    >
      <span className="sr-only">Loading attempt analysis…</span>
      <div aria-hidden="true" className="space-y-8">
        <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Bone className="h-3.5 w-32" />
            <Bone className="h-8 w-72 max-w-full" />
            <Bone className="h-3.5 w-56" />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Bone className="h-11 w-32 rounded-full" />
            <Bone className="h-11 w-32 rounded-full" />
          </div>
        </div>

        <AssessmentPanel>
          <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-[340px_1fr] lg:divide-x lg:divide-y-0">
            <div className="space-y-3 p-5 sm:p-6">
              <Bone className="h-3.5 w-20" />
              <Bone className="h-12 w-40" />
              <Bone className="h-3.5 w-36" />
            </div>
            <div className="space-y-3 p-5 sm:p-6">
              <Bone className="h-4 w-44" />
              <Bone className="h-5 w-full max-w-md" />
              <Bone className="h-3 w-full" />
            </div>
          </div>
          <div className="grid grid-cols-1 border-t border-border sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((metric) => (
              <div
                key={metric}
                className="space-y-2 border-b border-border p-5 sm:border-r lg:border-b-0"
              >
                <Bone className="h-3.5 w-24" />
                <Bone className="h-7 w-20" />
                <Bone className="h-3 w-28" />
              </div>
            ))}
          </div>
          <div className="space-y-4 border-t border-border p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <Bone className="h-5 w-48" />
              <Bone className="h-4 w-40" />
            </div>
            <div className="grid grid-cols-8 gap-2 sm:grid-cols-12">
              {Array.from({ length: 12 }, (_, idx) => (
                <Bone key={idx} className="h-8 w-full" />
              ))}
            </div>
          </div>
        </AssessmentPanel>

        <AssessmentPanel className="space-y-4 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <Bone className="h-5 w-48" />
            <div className="flex gap-2">
              <Bone className="h-8 w-20 rounded-full" />
              <Bone className="h-8 w-24 rounded-full" />
            </div>
          </div>
          <div className="space-y-2.5">
            {[0, 1, 2, 3].map((row) => (
              <Bone key={row} className="h-12 w-full" />
            ))}
          </div>
        </AssessmentPanel>

        <div className="space-y-4">
          {[0, 1, 2].map((card) => (
            <AssessmentPanel key={card} className="space-y-3 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <Bone className="h-5 w-32" />
                <Bone className="h-5 w-20 rounded-full" />
              </div>
              <Bone className="h-4 w-full" />
              <Bone className="h-4 w-4/5" />
            </AssessmentPanel>
          ))}
        </div>
      </div>
    </main>
  )
}
