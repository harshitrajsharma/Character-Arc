import { ConsentShell } from "@/components/integrations/consent-shell"
import { Skeleton } from "@/components/ui/skeleton"

export default function ConsentLoading() {
  return (
    <ConsentShell>
      <section
        role="status"
        aria-label="Loading authorization request"
        className="rounded-3xl border border-border bg-card/90 p-5 shadow-sm ring-1 ring-foreground/5 backdrop-blur-xl sm:p-7 dark:ring-foreground/10"
      >
        <div className="space-y-6">
          <div className="flex items-start gap-3.5">
            <Skeleton className="size-12 shrink-0 rounded-2xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-7 w-3/4 rounded-lg" />
              <Skeleton className="h-4 w-full max-w-md rounded-md" />
            </div>
          </div>
          <Skeleton className="h-32 w-full rounded-2xl" />
          <div className="space-y-3">
            <Skeleton className="h-11 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-end">
            <Skeleton className="h-11 w-full rounded-4xl sm:w-28" />
            <Skeleton className="h-11 w-full rounded-4xl sm:w-36" />
          </div>
        </div>
      </section>
    </ConsentShell>
  )
}
