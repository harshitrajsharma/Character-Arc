import { Skeleton } from "@/components/ui/skeleton"

export default function WorkspaceLoading() {
  return (
    <main
      aria-label="Loading workspace"
      aria-busy="true"
      className="mx-auto w-full max-w-7xl min-w-0 px-4 pt-20 pb-28 sm:px-6 sm:pt-24 lg:px-10"
    >
      <div
        aria-hidden="true"
        className="mb-6 flex flex-col gap-2 border-b border-border pb-5"
      >
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-10 w-44" />
      </div>
      <div
        aria-hidden="true"
        className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"
      >
        <Skeleton className="h-72 rounded-2xl sm:h-84" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <Skeleton className="h-42 rounded-2xl" />
          <Skeleton className="h-34 rounded-2xl" />
        </div>
      </div>
    </main>
  )
}
