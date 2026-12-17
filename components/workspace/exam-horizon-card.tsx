import Link from "next/link"
import { ArrowRightIcon, CalendarDaysIcon, GraduationCapIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { formatSyllabusCounts } from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"
import type { CockpitActiveExamData } from "@/lib/workspaces/workspace-home-cockpit"
import { COCKPIT_STAGE_STYLES } from "./cockpit-stage-styles"

const RING_RADIUS = 30
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function formatCountdownHeading(exam: CockpitActiveExamData): string {
  if (exam.daysLeft === null) return exam.title
  if (exam.daysLeft > 1) return `${exam.daysLeft} days left`
  if (exam.daysLeft === 1) return "1 day left"
  if (exam.daysLeft === 0) return "Exam day today"
  return "Target date passed"
}

export function ExamHorizonCard({
  workspaceSlug,
  exam,
}: {
  workspaceSlug: string
  exam: CockpitActiveExamData
}) {
  const strokeDashoffset =
    RING_CIRCUMFERENCE * (1 - exam.overallProgress / 100)
  const countdownHeading = formatCountdownHeading(exam)

  return (
    <section
      aria-label={`${exam.title} overview`}
      className="overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left: Active exam identity, countdown, syllabus counts & overall mastery */}
        <div className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-violet-soft text-brand-violet-ink">
                <GraduationCapIcon className="size-4" aria-hidden="true" />
              </span>
              <span className="truncate font-semibold text-foreground">
                {exam.title}
              </span>
              {exam.examCode ? (
                <Badge
                  variant="secondary"
                  className="rounded-full font-mono text-[11px] uppercase"
                >
                  {exam.examCode}
                </Badge>
              ) : null}
            </div>

            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarDaysIcon className="size-3.5" aria-hidden="true" />
              <span>
                {exam.dateLabel
                  ? `${exam.dateLabel} · ${exam.scheduleStatusLabel}`
                  : exam.scheduleStatusLabel}
              </span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums sm:text-3xl">
                {countdownHeading}
              </h2>
              <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
                {formatSyllabusCounts(exam.subjectCount, exam.topicCount)}
              </p>
            </div>

            <div className="relative flex size-[4.5rem] shrink-0 items-center justify-center">
              <svg
                className="size-[4.5rem] -rotate-90"
                viewBox="0 0 72 72"
                aria-hidden="true"
              >
                <circle
                  cx="36"
                  cy="36"
                  r={RING_RADIUS}
                  fill="none"
                  className="stroke-muted"
                  strokeWidth="6"
                />
                <circle
                  cx="36"
                  cy="36"
                  r={RING_RADIUS}
                  fill="none"
                  className="stroke-brand-violet transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={strokeDashoffset}
                />
              </svg>
              <span className="absolute font-mono text-sm font-semibold text-foreground tabular-nums">
                {exam.overallProgress}%
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-3">
            <span className="text-xs text-muted-foreground">
              Overall syllabus readiness
            </span>
            <Link
              href={workspaceRoutes.examPrep.exam(workspaceSlug, exam.id)}
              className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-brand-violet-ink transition-colors hover:bg-brand-violet-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
            >
              <span>Open syllabus</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              <NavigationLinkFeedback />
            </Link>
          </div>
        </div>

        {/* Right: Single divided container for 4-stage progress comparison */}
        <div className="flex flex-col justify-between gap-3.5 p-5 sm:p-6 lg:col-span-7">
          <h3 className="font-heading text-sm font-semibold text-foreground">
            Stage readiness
          </h3>

          <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-4">
            {exam.stageMetrics.map((metric, index) => {
              const style = COCKPIT_STAGE_STYLES[metric.key]
              return (
                <div
                  key={metric.key}
                  className={cn(
                    "flex flex-col justify-between gap-3 p-3.5",
                    index >= 2 && "border-t border-border sm:border-t-0",
                    index % 2 === 1 && "border-l border-border",
                    index > 0 && "sm:border-l sm:border-border"
                  )}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <span
                      aria-hidden="true"
                      className={cn("size-2 rounded-full", style.dotClass)}
                    />
                    <span>{metric.label}</span>
                  </span>

                  <div>
                    <p className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                      {metric.percentage}%
                    </p>
                    <Progress
                      value={metric.percentage}
                      aria-label={`${metric.label} readiness ${metric.percentage}%`}
                      indicatorClassName={cn(
                        style.fillClass,
                        "motion-reduce:transition-none"
                      )}
                      className="mt-2 [&_[data-slot=progress-track]]:h-1.5"
                    />
                  </div>

                  <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {metric.caption}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
