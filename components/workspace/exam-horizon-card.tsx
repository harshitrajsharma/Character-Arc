import Link from "next/link"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { Progress } from "@/components/ui/progress"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { formatSyllabusCounts } from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"
import type { HomeExamHorizonItem } from "@/lib/workspaces/workspace-home-cockpit"
import { COCKPIT_STAGE_STYLES } from "./cockpit-stage-styles"

const RING_RADIUS = 25
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function formatCountdownHeading(exam: HomeExamHorizonItem): string {
  if (exam.daysLeft === null) return exam.scheduleStatusLabel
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
  exam: HomeExamHorizonItem
}) {
  const strokeDashoffset =
    RING_CIRCUMFERENCE * (1 - exam.overallProgress / 100)
  const countdownHeading = formatCountdownHeading(exam)

  return (
    <Link
      href={workspaceRoutes.examPrep.exam(workspaceSlug, exam.id)}
      aria-label={`${exam.title}: ${countdownHeading}, ${exam.overallProgress}% mastery`}
      className="group relative block overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
    >
      <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left: Exam title, target date, countdown, syllabus counts & overall mastery ring */}
        <div className="flex items-center justify-between gap-4 p-4 sm:p-5 lg:col-span-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="truncate font-heading text-base font-semibold text-foreground">
                {exam.title}
              </h2>
              {exam.dateLabel ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {exam.dateLabel}
                </span>
              ) : null}
            </div>

            <p className="mt-1 font-heading text-xl leading-tight font-semibold tracking-tight text-foreground tabular-nums sm:text-2xl">
              {countdownHeading}
            </p>

            <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">
              {formatSyllabusCounts(exam.subjectCount, exam.topicCount)}
            </p>
          </div>

          <div className="relative flex size-14 shrink-0 items-center justify-center sm:size-16">
            <svg
              className="size-14 -rotate-90 sm:size-16"
              viewBox="0 0 60 60"
              aria-hidden="true"
            >
              <circle
                cx="30"
                cy="30"
                r={RING_RADIUS}
                fill="none"
                className="stroke-muted"
                strokeWidth="5"
              />
              <circle
                cx="30"
                cy="30"
                r={RING_RADIUS}
                fill="none"
                className="stroke-brand-violet transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <span className="absolute font-mono text-xs font-semibold text-foreground tabular-nums">
              {exam.overallProgress}%
            </span>
          </div>
        </div>

        {/* Right: Clean 4-stage spectrum directly on bg-card */}
        <div className="flex items-center p-4 sm:p-5 lg:col-span-7">
          <TooltipProvider>
            <div className="grid w-full grid-cols-2 gap-3.5 sm:grid-cols-4">
              {exam.stageMetrics.map((metric) => {
                const style = COCKPIT_STAGE_STYLES[metric.key]
                const hasSegmentedCaption =
                  metric.secondaryCompletedCount !== undefined &&
                  metric.secondaryTotalCount !== undefined &&
                  metric.totalCount > 0

                return (
                  <div key={metric.key} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-1.5">
                      <span
                        className={cn("text-xs font-semibold", style.inkClass)}
                      >
                        {metric.label}
                      </span>
                      <span className="font-heading text-base font-semibold text-foreground tabular-nums">
                        {metric.percentage}%
                      </span>
                    </div>
                    <Progress
                      value={metric.percentage}
                      aria-label={`${metric.label} readiness ${metric.percentage}%`}
                      indicatorClassName={cn(
                        style.fillClass,
                        "motion-reduce:transition-none"
                      )}
                      className="mt-2 [&_[data-slot=progress-track]]:h-1.5"
                    />
                    {hasSegmentedCaption ? (
                      <div className="mt-1.5">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <span
                                tabIndex={0}
                                aria-label={metric.tooltip ?? metric.caption}
                                className="inline-flex cursor-help items-center rounded-sm font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              />
                            }
                          >
                            <span>
                              {metric.completedCount}/{metric.totalCount}
                            </span>
                            <span
                              aria-hidden="true"
                              className="mx-1.5 inline-block h-2.5 w-px bg-muted-foreground/30 align-middle"
                            />
                            <span className="opacity-75">
                              {metric.secondaryCompletedCount}/
                              {metric.secondaryTotalCount}
                            </span>
                          </TooltipTrigger>
                          {metric.tooltip ? (
                            <TooltipContent>
                              <p className="max-w-64 text-xs leading-relaxed">
                                {metric.tooltip}
                              </p>
                            </TooltipContent>
                          ) : null}
                        </Tooltip>
                      </div>
                    ) : (
                      <p className="mt-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                        {metric.caption}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </TooltipProvider>
        </div>
      </div>

      <NavigationLinkFeedback />
    </Link>
  )
}
