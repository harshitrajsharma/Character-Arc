import { Skeleton } from "@/components/ui/skeleton"

const SUBJECT_SKELETON_CARDS = 6
const FILTER_PILL_WIDTHS = ["w-16", "w-24", "w-24", "w-24"] as const
const SUB_PROGRESS_ITEMS = 4

export function ExamSubjectsGridSkeleton() {
  return (
    <section
      aria-label="Loading exam subjects"
      aria-busy="true"
      className="mx-auto w-full max-w-6xl px-4 md:px-6 xl:px-10"
    >
      <div
        role="status"
        className="flex flex-1 flex-col space-y-6 md:p-4"
      >
        <span className="sr-only">Loading exam subjects…</span>

        <div
          aria-hidden="true"
          className="flex flex-1 flex-col space-y-6 [&_*]:motion-reduce:animate-none"
        >
          {/* Toolbar row matching SegmentedSelector + Search + Add Subject */}
          <div className="flex flex-col-reverse gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-border bg-muted/40 p-1">
              {FILTER_PILL_WIDTHS.map((widthClass, index) => (
                <Skeleton
                  key={index}
                  className={`h-9 rounded-full sm:h-7 ${widthClass}`}
                />
              ))}
            </div>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <Skeleton className="h-11 w-full rounded-md sm:h-9 sm:w-64" />
              <Skeleton className="h-11 w-full rounded-full sm:h-9 sm:w-32" />
            </div>
          </div>

          {/* Section heading + 3-column subject card grid */}
          <div className="space-y-4 pb-4 sm:pb-0">
            <div className="flex items-center gap-2">
              <Skeleton className="size-5 rounded-full" />
              <Skeleton className="h-6 w-28 rounded-md" />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: SUBJECT_SKELETON_CARDS }, (_, index) => (
                <div
                  key={index}
                  className="rounded-lg border border-border bg-card p-4"
                >
                  <div className="space-y-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-h-12 flex-1 space-y-2">
                          <Skeleton className="h-5 w-3/4 rounded-md" />
                          <Skeleton className="h-4 w-1/2 rounded-md" />
                        </div>
                        <Skeleton className="h-6 w-12 shrink-0 rounded-md" />
                      </div>
                      <div className="flex items-center gap-3">
                        <Skeleton className="h-4 w-24 rounded-md" />
                        <Skeleton className="h-4 w-20 rounded-md" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5 rounded-lg border border-border/50 bg-muted/50 p-2.5">
                        <Skeleton className="h-3 w-16 rounded-md" />
                        <Skeleton className="h-6 w-12 rounded-md" />
                      </div>
                      <div className="space-y-1.5 rounded-lg border border-border/50 bg-muted/50 p-2.5">
                        <Skeleton className="h-3 w-16 rounded-md" />
                        <Skeleton className="h-6 w-20 rounded-md" />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Skeleton className="h-4 w-28 rounded-md" />
                          <Skeleton className="h-4 w-10 rounded-md" />
                        </div>
                        <Skeleton className="h-2 w-full rounded-full" />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        {Array.from(
                          { length: SUB_PROGRESS_ITEMS },
                          (_, barIndex) => (
                            <div key={barIndex} className="space-y-1">
                              <div className="flex justify-between">
                                <Skeleton className="h-3 w-14 rounded-md" />
                                <Skeleton className="h-3 w-8 rounded-md" />
                              </div>
                              <Skeleton className="h-1.5 w-full rounded-full" />
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
