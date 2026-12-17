import Link from "next/link"
import { ArrowUpRightIcon, CalendarClockIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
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
    <Card className="border-border/80 bg-card shadow-xs">
      <CardHeader className="border-b border-border/70 pb-4">
        <CardTitle className="font-heading text-base font-semibold">
          Upcoming Tests
        </CardTitle>
        <CardDescription>
          Scheduled chapter and subject checkpoints in your study plan.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-0">
        {scheduledTests.length > 0 ? (
          <ul className="divide-y divide-border/70">
            {scheduledTests.map((test) => {
              const isToday = test.scheduledFor === today
              const dateLabel = isToday
                ? "Today"
                : formatShortDate(test.scheduledFor)

              return (
                <li key={test.id}>
                  <Link
                    href={test.href}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/30 sm:px-5 motion-reduce:transition-none"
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
                      <ArrowUpRightIcon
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
          <Empty variant="compact" className="py-7">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarClockIcon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle className="text-base">
                No upcoming tests scheduled
              </EmptyTitle>
              <EmptyDescription>
                Schedule chapter or full-subject test checkpoints from your
                subject plan.
              </EmptyDescription>
            </EmptyHeader>
            {activeExamId ? (
              <Link
                href={workspaceRoutes.examPrep.exam(
                  workspaceSlug,
                  activeExamId
                )}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-9"
                )}
              >
                Plan in Exam Prep
                <NavigationLinkFeedback />
              </Link>
            ) : null}
          </Empty>
        )}
      </CardContent>
    </Card>
  )
}
