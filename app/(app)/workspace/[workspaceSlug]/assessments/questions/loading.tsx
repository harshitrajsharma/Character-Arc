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

export default function QuestionBankLoading() {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label="Loading question bank"
      className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 pt-20 pb-24 sm:pb-16 md:px-6 xl:px-10"
    >
      <span className="sr-only">Loading question bank…</span>
      <div aria-hidden="true" className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Bone className="h-3.5 w-24" />
            <Bone className="h-8 w-52" />
            <Bone className="h-4 w-80 max-w-full" />
          </div>
          <Bone className="h-11 w-full rounded-full sm:h-9 sm:w-36" />
        </div>

        <AssessmentPanel>
          <div className="grid grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((stat) => (
              <div
                key={stat}
                className="space-y-2 border-b border-border p-4 sm:border-r lg:border-b-0"
              >
                <Bone className="h-3.5 w-24" />
                <Bone className="h-7 w-14" />
                <Bone className="h-3 w-28" />
              </div>
            ))}
          </div>
        </AssessmentPanel>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_180px_180px]">
          <Bone className="h-11 w-full rounded-lg" />
          <Bone className="h-11 w-full rounded-lg" />
          <Bone className="h-11 w-full rounded-lg" />
        </div>

        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3, 4].map((card) => (
            <AssessmentPanel
              key={card}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <Bone className="h-5 w-16 rounded-full" />
                  <Bone className="h-5 w-24 rounded-full" />
                </div>
                <Bone className="h-4 w-4/5" />
              </div>
              <div className="flex gap-2">
                <Bone className="h-9 w-20 rounded-full" />
                <Bone className="h-9 w-20 rounded-full" />
              </div>
            </AssessmentPanel>
          ))}
        </div>
      </div>
    </main>
  )
}
