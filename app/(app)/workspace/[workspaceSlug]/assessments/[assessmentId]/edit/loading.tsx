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

export default function EditAssessmentLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading assessment builder"
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-20 pb-44 sm:pb-28 md:px-6 xl:px-10"
    >
      <span className="sr-only">Loading assessment builder…</span>
      <div aria-hidden="true" className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Bone className="h-4 w-28" />
            <Bone className="h-8 w-64 max-w-full" />
            <Bone className="h-4 w-48" />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Bone className="h-10 w-28 rounded-full" />
            <Bone className="h-10 w-28 rounded-full" />
          </div>
        </div>

        <AssessmentPanel className="space-y-5 p-5 sm:p-6">
          <Bone className="h-5 w-44" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Bone className="h-11 w-full" />
            <Bone className="h-11 w-full" />
          </div>
          <Bone className="h-20 w-full" />
        </AssessmentPanel>

        <AssessmentPanel className="divide-y divide-border">
          <div className="flex items-center justify-between gap-4 p-4 sm:p-6">
            <Bone className="h-5 w-40" />
            <div className="flex gap-2">
              <Bone className="h-9 w-32 rounded-full" />
              <Bone className="h-9 w-28 rounded-full" />
            </div>
          </div>
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-4 p-4 sm:px-6"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <Bone className="h-4 w-3/4" />
                <Bone className="h-3.5 w-44" />
              </div>
              <Bone className="h-9 w-20 rounded-full" />
            </div>
          ))}
        </AssessmentPanel>
      </div>
    </main>
  )
}
