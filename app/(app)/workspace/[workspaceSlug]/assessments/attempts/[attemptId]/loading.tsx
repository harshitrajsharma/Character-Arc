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

export default function AttemptExamRoomLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading assessment attempt"
      className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 pt-20 pb-12 md:px-6 xl:px-10"
    >
      <span className="sr-only">Loading assessment attempt…</span>
      <div aria-hidden="true" className="flex flex-col gap-6">
        {/* Header bar */}
        <AssessmentPanel className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Bone className="h-5 w-48 sm:w-64" />
            <Bone className="h-4 w-20" />
          </div>
          <div className="flex items-center gap-2.5">
            <Bone className="h-8 w-24 rounded-full" />
            <Bone className="h-8 w-24 rounded-full" />
          </div>
        </AssessmentPanel>

        {/* Main question area + right palette panel */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <AssessmentPanel className="flex flex-col justify-between">
            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
                <Bone className="h-5 w-36" />
                <Bone className="h-5 w-24" />
              </div>
              <div className="space-y-2.5">
                <Bone className="h-4 w-full" />
                <Bone className="h-4 w-5/6" />
                <Bone className="h-4 w-2/3" />
              </div>
              <div className="space-y-3 pt-2">
                {[0, 1, 2, 3].map((option) => (
                  <div
                    key={option}
                    className="flex items-center gap-3 rounded-lg border border-border p-3.5"
                  >
                    <Bone className="size-4 shrink-0 rounded-full" />
                    <Bone className="h-4 w-3/4" />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/20 px-5 py-3.5 sm:px-6">
              <div className="flex gap-2">
                <Bone className="h-9 w-28" />
                <Bone className="h-9 w-36" />
              </div>
              <Bone className="h-9 w-32" />
            </div>
          </AssessmentPanel>

          <AssessmentPanel className="flex flex-col">
            <div className="flex items-center gap-3 border-b border-border p-4">
              <Bone className="size-10 shrink-0 rounded-full" />
              <div className="space-y-1.5">
                <Bone className="h-4 w-28" />
                <Bone className="h-3 w-20" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5 border-b border-border p-4">
              {[0, 1, 2, 3].map((legend) => (
                <Bone key={legend} className="h-5 w-full" />
              ))}
            </div>
            <div className="grid grid-cols-5 gap-2 p-4">
              {Array.from({ length: 15 }, (_, idx) => (
                <Bone key={idx} className="h-8 w-full" />
              ))}
            </div>
            <div className="mt-auto border-t border-border p-4">
              <Bone className="h-10 w-full" />
            </div>
          </AssessmentPanel>
        </div>
      </div>
    </main>
  )
}
