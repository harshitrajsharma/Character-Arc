import { CalendarIcon, GraduationCapIcon } from "lucide-react"
import type { ReactNode } from "react"

import { BreadcrumbLink } from "@/components/navigation/breadcrumb-link"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { ExamListActions } from "@/components/tools/exam-prep/exam-list-actions"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import type { ExamOverviewItem } from "@/lib/tools/definitions/exam-prep/repository"
import {
  clampExamProgress,
  formatExamDateAndCountdown,
  formatSyllabusCounts,
  getCountdownPillClassName,
} from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"

export interface ExamListRowProps {
  workspaceSlug: string
  exam: ExamOverviewItem
  referenceDateIso?: string
  timeZone?: string
  now?: Date
  prefetch?: boolean
  trailingAction?: ReactNode
}

export function ExamListRow({
  workspaceSlug,
  exam,
  referenceDateIso,
  timeZone,
  now,
  prefetch,
  trailingAction,
}: ExamListRowProps) {
  const progress = clampExamProgress(exam.progressPercent)
  const isComplete = progress === 100
  const syllabusCounts = formatSyllabusCounts(exam.subjectCount, exam.topicCount)
  const dateDisplay = formatExamDateAndCountdown(exam, {
    now,
    referenceDateIso,
    timeZone,
  })
  const stages = [
    { label: "Learn", value: clampExamProgress(exam.stageProgress.learning) },
    { label: "Revise", value: clampExamProgress(exam.stageProgress.revision) },
    { label: "Practice", value: clampExamProgress(exam.stageProgress.practice) },
    { label: "Test", value: clampExamProgress(exam.stageProgress.test) },
  ] as const

  const resolvedTrailingAction =
    trailingAction !== undefined ? (
      trailingAction
    ) : (
      <ExamListActions
        workspaceSlug={workspaceSlug}
        examId={exam.id}
        title={exam.title}
        summary={exam.summary}
        expectedStartDate={exam.expectedStartDate}
        targetMarks={exam.targetMarks}
      />
    )

  return (
    <article className="group relative border-b border-border transition-colors last:border-b-0 hover:bg-muted/40 focus-within:bg-muted/40 motion-reduce:transition-none">
      <BreadcrumbLink
        href={workspaceRoutes.examPrep.exam(workspaceSlug, exam.id)}
        breadcrumb={{ label: exam.title }}
        prefetch={prefetch}
        className="block px-3.5 py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-4 lg:grid lg:grid-cols-[3rem_minmax(0,1fr)_13rem_11rem] lg:items-center lg:gap-x-4 lg:py-3.5 lg:pr-16"
      >
        {/* Top row on < lg; columns 1 & 2 on lg: */}
        <span className="flex items-start gap-3 pr-12 lg:contents lg:pr-0">
          <span
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-md transition-colors motion-reduce:transition-none lg:col-start-1 lg:row-start-1 lg:size-12",
              isComplete
                ? "bg-success text-success-foreground"
                : "bg-brand-violet-soft text-brand-violet-ink group-hover:bg-brand-violet group-hover:text-brand-violet-foreground"
            )}
          >
            <GraduationCapIcon className="size-5" aria-hidden="true" />
          </span>

          <span className="min-w-0 flex-1 lg:col-start-2 lg:row-start-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="line-clamp-2 min-w-0 font-heading text-base leading-snug font-semibold break-words text-foreground lg:line-clamp-1 lg:text-lg">
                {exam.title}
              </span>
              <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                {syllabusCounts}
              </span>
            </span>

            {exam.summary ? (
              <span className="mt-0.5 hidden truncate text-sm leading-5 text-muted-foreground lg:block">
                {exam.summary}
              </span>
            ) : null}

            <span className="mt-1 hidden flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground lg:flex">
              {stages.map((stage, index) => (
                <span key={stage.label} className="inline-flex items-center gap-1">
                  {index > 0 ? (
                    <span aria-hidden="true" className="mr-0.5">
                      ·
                    </span>
                  ) : null}
                  <span>{stage.label}</span>
                  <span className="font-mono font-medium text-foreground tabular-nums">
                    {stage.value}%
                  </span>
                </span>
              ))}
            </span>
          </span>
        </span>

        {/* Middle row on < lg (Date left + Countdown right); column 3 on lg: */}
        <span className="mt-2.5 flex min-w-0 items-center justify-between gap-2 lg:col-start-3 lg:row-start-1 lg:mt-0 lg:flex-wrap lg:justify-end lg:gap-x-2 lg:gap-y-1">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground sm:text-sm">
            <CalendarIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {dateDisplay.dateLabel ?? "No date set"}
            </span>
          </span>

          {dateDisplay.countdown ? (
            <span
              className={cn(
                "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 font-mono text-xs font-medium tabular-nums",
                getCountdownPillClassName(dateDisplay.countdown.tone)
              )}
            >
              {dateDisplay.countdown.label}
            </span>
          ) : null}
        </span>

        {/* Progress row on < lg (full-width bar + %); column 4 on lg: */}
        <span className="mt-2.5 flex items-center gap-2.5 lg:col-start-4 lg:row-start-1 lg:mt-0">
          <span
            role="progressbar"
            aria-label={`${exam.title} overall progress`}
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
          >
            <span
              className={cn(
                "block h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
                isComplete ? "bg-success" : "bg-brand-violet"
              )}
              style={{ width: `${progress}%` }}
            />
          </span>
          <span className="w-10 shrink-0 text-right font-mono text-xs font-medium text-foreground tabular-nums">
            {progress}%
          </span>
        </span>

        {/* Mobile bottom 4-column stage strip (< lg) */}
        <span className="mt-2.5 grid grid-cols-4 gap-1 rounded-lg bg-muted/50 px-2.5 py-1.5 text-center lg:hidden">
          {stages.map((stage) => (
            <span key={stage.label} className="min-w-0">
              <span className="block text-[11px] leading-4 text-muted-foreground">
                {stage.label}
              </span>
              <span className="block font-mono text-xs font-medium text-foreground tabular-nums">
                {stage.value}%
              </span>
            </span>
          ))}
        </span>

        <NavigationLinkFeedback />
      </BreadcrumbLink>

      {resolvedTrailingAction ? (
        <div className="absolute top-2.5 right-2.5 z-10 lg:top-1/2 lg:right-4 lg:-translate-y-1/2">
          {resolvedTrailingAction}
        </div>
      ) : null}
    </article>
  )
}
