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

export default function AuthoringSuiteLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading authoring suite"
      className="mx-auto w-full max-w-6xl space-y-6 px-4 pt-20 pb-8 sm:pb-10 md:px-6 xl:px-10"
    >
      <span className="sr-only">Loading authoring suite…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Bone className="h-8 w-52" />
            <Bone className="h-4 w-72 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Bone className="h-10 w-32 rounded-full" />
            <Bone className="h-10 w-36 rounded-full" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((metric) => (
            <AssessmentPanel key={metric} className="space-y-2 p-5">
              <Bone className="h-3.5 w-24" />
              <Bone className="h-8 w-16" />
              <Bone className="h-3 w-32" />
            </AssessmentPanel>
          ))}
        </div>

        <AssessmentPanel className="divide-y divide-border">
          <div className="flex items-center justify-between p-4 sm:p-5">
            <Bone className="h-5 w-44" />
            <Bone className="h-4 w-20" />
          </div>
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 p-4 sm:px-5"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <Bone className="h-4 w-64 max-w-full" />
                <Bone className="h-3.5 w-40" />
              </div>
              <div className="flex items-center gap-2">
                <Bone className="h-6 w-20 rounded-full" />
                <Bone className="h-9 w-24 rounded-full" />
              </div>
            </div>
          ))}
        </AssessmentPanel>
      </div>
    </main>
  )
}
