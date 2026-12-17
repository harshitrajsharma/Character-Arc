import Link from "next/link"
import { ArrowRightIcon, CalendarDaysIcon, GraduationCapIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  formatSyllabusCounts,
  getCountdownPillClassName,
} from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"
import type { CockpitActiveExamData } from "@/lib/workspaces/workspace-home-cockpit"
import { COCKPIT_STAGE_STYLES } from "./cockpit-stage-styles"

const RING_RADIUS = 34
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
    <Card className="overflow-hidden border-border/80 bg-card shadow-xs">
      <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left: Exam identity, countdown, syllabus size & overall mastery ring */}
        <div className="flex flex-col justify-between gap-5 p-5 sm:p-6 lg:col-span-5">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <GraduationCapIcon
                  className="size-4 text-brand-violet-ink"
                  aria-hidden="true"
                />
                <span>{exam.title}</span>
              </span>
              {exam.examCode ? (
                <Badge
                  variant="secondary"
                  className="rounded-full font-mono text-[11px] uppercase"
                >
                  {exam.examCode}
                </Badge>
              ) : null}
              {exam.countdownLabel ? (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                    exam.countdownTone
                      ? getCountdownPillClassName(exam.countdownTone)
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {exam.countdownLabel}
                </span>
              ) : null}
            </div>

            <div>
              <h2 className="font-heading text-2xl font-bold tracking-tight text-foreground tabular-nums sm:text-3xl">
                {countdownHeading}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <CalendarDaysIcon className="size-3.5" aria-hidden="true" />
                  <span>
                    {exam.dateLabel
                      ? `${exam.dateLabel} · ${exam.scheduleStatusLabel}`
                      : `Date unset · ${exam.scheduleStatusLabel}`}
                  </span>
                </span>
                <span className="font-mono tabular-nums">
                  {formatSyllabusCounts(exam.subjectCount, exam.topicCount)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/70 pt-4">
            <div className="flex items-center gap-3.5">
              <div className="relative flex size-20 shrink-0 items-center justify-center">
                <svg
                  className="size-20 -rotate-90"
                  viewBox="0 0 84 84"
                  aria-hidden="true"
                >
                  <circle
                    cx="42"
                    cy="42"
                    r={RING_RADIUS}
                    fill="none"
                    className="stroke-muted"
                    strokeWidth="7"
                  />
                  <circle
                    cx="42"
                    cy="42"
                    r={RING_RADIUS}
                    fill="none"
                    className="stroke-brand-violet transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={strokeDashoffset}
                  />
                </svg>
                <span className="absolute font-mono text-base font-bold text-foreground tabular-nums">
                  {exam.overallProgress}%
                </span>
              </div>

              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  Overall mastery
                </p>
                <p className="text-xs text-muted-foreground">
                  Weightage-calibrated across active subjects
                </p>
              </div>
            </div>

            <Link
              href={workspaceRoutes.examPrep.exam(workspaceSlug, exam.id)}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-brand-violet-ink transition-colors hover:bg-brand-violet-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
            >
              <span>Open syllabus</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              <NavigationLinkFeedback />
            </Link>
          </div>
        </div>

        {/* Right: 4-column canonical mastery spectrum */}
        <div className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-heading text-sm font-semibold text-foreground">
              4-Stage Mastery Spectrum
            </h3>
            <span className="text-xs text-muted-foreground">
              Learn · Revise · Practice · Test
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {exam.stageMetrics.map((metric) => {
              const style = COCKPIT_STAGE_STYLES[metric.key]
              return (
                <div
                  key={metric.key}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border/70 bg-surface-inset/50 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <span
                        aria-hidden="true"
                        className={cn("size-2 rounded-full", style.dotClass)}
                      />
                      <span>{metric.label}</span>
                    </span>
                  </div>

                  <div>
                    <p className="font-mono text-2xl font-bold tracking-tight text-foreground tabular-nums">
                      {metric.percentage}%
                    </p>
                    <Progress
                      value={metric.percentage}
                      aria-label={`${metric.label} mastery ${metric.percentage}%`}
                      indicatorClassName={cn(
                        style.fillClass,
                        "motion-reduce:transition-none"
                      )}
                      className="mt-2 [&_[data-slot=progress-track]]:h-2"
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
    </Card>
  )
}
