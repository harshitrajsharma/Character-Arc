import Link from "next/link"
import { ArrowRightIcon, CalendarClockIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { parseIsoLocalDate } from "@/lib/dates/local-date"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { cn } from "@/lib/utils"

export type CockpitScheduledTestItem = {
  id: string
  title: string
  scope: string
  status: string
  scheduledFor: string | null
  durationMinutes: number | null
  totalMarks: number | null
  examId: string
  examTitle: string
  subjectId: string
  subjectTitle: string
  href: string
}

const shortDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
})

function formatShortDate(isoDate: string | null): string {
  const parsed = parseIsoLocalDate(isoDate)
  return parsed ? shortDateFormatter.format(parsed) : "Planned"
}

export function UpcomingTestsCard({
  workspaceSlug,
  activeExamId,
  scheduledTests,
  today,
}: {
  workspaceSlug: string
  activeExamId: string | null
  scheduledTests: readonly CockpitScheduledTestItem[]
  today: string
}) {
  return (
    <section
      aria-labelledby="upcoming-tests-heading"
      className="overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2
            id="upcoming-tests-heading"
            className="font-heading text-base font-semibold text-foreground"
          >
            Upcoming Tests
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Scheduled chapter and subject checkpoints.
          </p>
        </div>
        {scheduledTests.length > 0 ? (
          <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
            {scheduledTests.length}
          </span>
        ) : null}
      </div>

      {scheduledTests.length > 0 ? (
        <ul className="divide-y divide-border">
          {scheduledTests.map((test) => {
            const isToday = test.scheduledFor === today
            const dateLabel = isToday
              ? "Today"
              : formatShortDate(test.scheduledFor)

            return (
              <li key={test.id}>
                <Link
                  href={test.href}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-muted/35 motion-reduce:transition-none"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {test.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {test.subjectTitle}
                      {test.durationMinutes
                        ? ` · ${test.durationMinutes} min`
                        : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Badge
                      variant="secondary"
                      className={cn(
                        "rounded-full font-mono text-[11px] tabular-nums",
                        isToday
                          ? "bg-brand-amber-soft text-brand-amber-ink"
                          : "bg-muted text-muted-foreground"
                      )}
                    >
                      {test.scheduledFor ? (
                        <time dateTime={test.scheduledFor}>{dateLabel}</time>
                      ) : (
                        dateLabel
                      )}
                    </Badge>
                    <ArrowRightIcon
                      className="size-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </div>
                  <NavigationLinkFeedback />
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <CalendarClockIcon className="size-4" aria-hidden="true" />
            </span>
            <p className="text-xs text-muted-foreground">
              No tests scheduled yet.
            </p>
          </div>
          {activeExamId ? (
            <Link
              href={workspaceRoutes.examPrep.exam(workspaceSlug, activeExamId)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 rounded-full px-3 text-xs"
              )}
            >
              Schedule
              <NavigationLinkFeedback />
            </Link>
          ) : null}
        </div>
      )}
    </section>
  )
}
