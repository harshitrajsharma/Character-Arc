import { Skeleton } from "@/components/ui/skeleton"

const EXAM_ROW_SKELETONS = 3

function FocusStripCardSkeleton({
  variant,
}: {
  variant: "milestone" | "coverage" | "action"
}) {
  return (
    <div className="flex min-w-[230px] max-w-[260px] shrink-0 flex-col justify-between rounded-lg border border-border bg-card p-3.5 sm:max-w-none sm:min-w-0 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-4 w-32 rounded-md motion-reduce:animate-none" />
        <Skeleton className="h-5 w-14 rounded-full motion-reduce:animate-none" />
      </div>

      {variant === "milestone" ? (
        <div className="mt-2.5 space-y-1.5">
          <Skeleton className="h-5 w-4/5 rounded-md motion-reduce:animate-none" />
          <Skeleton className="h-3.5 w-3/5 rounded-md motion-reduce:animate-none" />
        </div>
      ) : variant === "coverage" ? (
        <div className="mt-2.5 space-y-2">
          <Skeleton className="h-3.5 w-36 rounded-md motion-reduce:animate-none" />
          <Skeleton className="h-2 w-full rounded-full motion-reduce:animate-none" />
        </div>
      ) : (
        <div className="mt-2.5 flex items-end justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-5 w-4/5 rounded-md motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-3/5 rounded-md motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-10 w-18 shrink-0 rounded-full motion-reduce:animate-none sm:h-8" />
        </div>
      )}
    </div>
  )
}

function ExamRowSkeleton() {
  return (
    <div className="relative border-b border-border px-3.5 py-3.5 last:border-b-0 sm:px-4 lg:grid lg:grid-cols-[3rem_minmax(0,1fr)_13rem_11rem] lg:items-center lg:gap-x-4 lg:pr-16">
      <div className="flex items-start gap-3 pr-12 lg:contents lg:pr-0">
        <Skeleton className="size-11 shrink-0 rounded-md motion-reduce:animate-none lg:size-12" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-5 w-44 rounded-md motion-reduce:animate-none" />
            <Skeleton className="h-5 w-32 rounded-full motion-reduce:animate-none" />
          </div>
          <Skeleton className="hidden h-4 w-3/4 rounded-md motion-reduce:animate-none lg:block" />
          <Skeleton className="hidden h-3.5 w-64 rounded-md motion-reduce:animate-none lg:block" />
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 lg:col-start-3 lg:row-start-1 lg:mt-0 lg:justify-end">
        <Skeleton className="h-4 w-24 rounded-md motion-reduce:animate-none" />
        <Skeleton className="h-5 w-14 rounded-full motion-reduce:animate-none" />
      </div>

      <div className="mt-2.5 flex items-center gap-2.5 lg:col-start-4 lg:row-start-1 lg:mt-0">
        <Skeleton className="h-2 flex-1 rounded-full motion-reduce:animate-none" />
        <Skeleton className="h-4 w-9 rounded-md motion-reduce:animate-none" />
      </div>

      <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-lg bg-muted/50 px-2.5 py-1.5 lg:hidden">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex flex-col items-center gap-1">
            <Skeleton className="h-3 w-10 rounded-md motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-8 rounded-md motion-reduce:animate-none" />
          </div>
        ))}
      </div>

      <Skeleton className="absolute top-2.5 right-2.5 size-11 rounded-full motion-reduce:animate-none lg:top-1/2 lg:right-4 lg:size-9 lg:-translate-y-1/2" />
    </div>
  )
}

export function ExamPrepPageSkeleton() {
  return (
    <main
      className="mx-auto w-full max-w-6xl px-4 pt-24 pb-8 sm:pb-10 md:px-6 xl:px-10"
      aria-busy="true"
      aria-label="Loading Exam Prep"
    >
      <header className="flex flex-col gap-7 py-2 sm:flex-row sm:items-end sm:justify-between sm:py-4">
        <div className="flex w-full max-w-3xl items-start gap-4">
          <Skeleton className="size-12 shrink-0 rounded-2xl motion-reduce:animate-none sm:size-14" />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <Skeleton className="h-5 w-36 rounded-md motion-reduce:animate-none" />
            <Skeleton className="h-10 w-48 max-w-full rounded-md motion-reduce:animate-none" />
            <div className="flex flex-col gap-2 sm:mt-1">
              <Skeleton className="h-5 w-full max-w-2xl rounded-md motion-reduce:animate-none" />
              <Skeleton className="h-5 w-4/5 max-w-xl rounded-md motion-reduce:animate-none" />
            </div>
          </div>
        </div>
        <Skeleton className="h-11 w-full rounded-full motion-reduce:animate-none sm:h-9 sm:w-28" />
      </header>

      <section
        className="mt-6 flex gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:pb-0"
        aria-hidden="true"
      >
        <FocusStripCardSkeleton variant="milestone" />
        <FocusStripCardSkeleton variant="coverage" />
        <FocusStripCardSkeleton variant="action" />
      </section>

      <section className="mt-8" aria-hidden="true">
        <div className="flex items-end justify-between gap-4 border-b pb-4">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-44 rounded-md motion-reduce:animate-none" />
            <Skeleton className="h-7 w-36 rounded-md motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-5 w-14 rounded-full motion-reduce:animate-none" />
        </div>

        <div className="mt-4 overflow-hidden rounded-lg border bg-card">
          <div className="flex h-11 items-center gap-2 border-b bg-muted/50 px-4">
            <Skeleton className="h-1.5 w-5 rounded-full motion-reduce:animate-none" />
            <Skeleton className="size-4 rounded-md motion-reduce:animate-none" />
            <Skeleton className="h-4 w-24 rounded-md motion-reduce:animate-none" />
            <Skeleton className="ml-auto h-4 w-4 rounded-md motion-reduce:animate-none" />
          </div>
          {Array.from({ length: EXAM_ROW_SKELETONS }, (_, index) => (
            <ExamRowSkeleton key={index} />
          ))}
        </div>
      </section>
    </main>
  )
}
