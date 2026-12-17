import {
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  TargetIcon,
} from "lucide-react"

import { BreadcrumbLink } from "@/components/navigation/breadcrumb-link"
import { examSubjectHint } from "@/components/navigation/breadcrumb-model"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { buttonVariants } from "@/components/ui/button"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  formatSyllabusCounts,
  getCountdownPillClassName,
  type StudyFocusSummary,
} from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"

const FOCUS_CARD_CLASS =
  "flex min-w-[230px] max-w-[260px] shrink-0 flex-col justify-between rounded-lg border border-border bg-card p-3.5 sm:max-w-none sm:min-w-0 sm:p-4"

export function StudyFocusStrip({
  workspaceSlug,
  summary,
}: {
  workspaceSlug: string
  summary: StudyFocusSummary
}) {
  const { milestone, coverage, quickAction } = summary

  const quickActionHref =
    quickAction?.kind === "subject"
      ? workspaceRoutes.examPrep.subject(
          workspaceSlug,
          quickAction.target.examId,
          quickAction.target.subjectId
        )
      : quickAction?.kind === "exam"
        ? workspaceRoutes.examPrep.exam(workspaceSlug, quickAction.exam.id)
        : null

  const quickActionBreadcrumb =
    quickAction?.kind === "subject"
      ? examSubjectHint(
          workspaceSlug,
          quickAction.target.examId,
          quickAction.target.examTitle,
          quickAction.target.subjectTitle
        )
      : quickAction?.kind === "exam"
        ? { label: quickAction.exam.title }
        : undefined

  return (
    <section
      aria-label="Study focus"
      className="mt-6 flex gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:pb-0"
    >
      {/* 1. Next exam milestone */}
      <article className={FOCUS_CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <CalendarIcon
              className="size-3.5 shrink-0 text-brand-violet-ink"
              aria-hidden="true"
            />
            <span className="truncate">Next exam milestone</span>
          </p>
          {milestone?.dateSummary.countdown ? (
            <span
              className={cn(
                "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 font-mono text-xs font-medium tabular-nums",
                getCountdownPillClassName(milestone.dateSummary.countdown.tone)
              )}
            >
              {milestone.dateSummary.countdown.label}
            </span>
          ) : null}
        </div>

        <div className="mt-2.5 min-w-0">
          {milestone ? (
            <>
              <p className="truncate font-heading text-sm font-semibold text-foreground sm:text-base">
                {milestone.exam.title}
              </p>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                {milestone.dateSummary.dateLabel
                  ? `${milestone.dateSummary.dateLabel} · ${milestone.dateSummary.scheduleStatusLabel}`
                  : `No date set · ${milestone.dateSummary.scheduleStatusLabel}`}
              </p>
            </>
          ) : (
            <>
              <p className="truncate font-heading text-sm font-semibold text-foreground sm:text-base">
                All exams paused
              </p>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                Resume an exam to track milestones
              </p>
            </>
          )}
        </div>
      </article>

      {/* 2. Active syllabus coverage */}
      <article className={FOCUS_CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <BookOpenIcon
              className="size-3.5 shrink-0 text-brand-violet-ink"
              aria-hidden="true"
            />
            <span className="truncate">Active syllabus coverage</span>
          </p>
          <span className="shrink-0 font-mono text-sm font-semibold text-foreground tabular-nums">
            {coverage.averageProgress}%
          </span>
        </div>

        <div className="mt-2.5 space-y-2">
          <p className="truncate font-mono text-xs text-muted-foreground tabular-nums">
            {formatSyllabusCounts(coverage.subjectCount, coverage.topicCount)}
          </p>
          <div
            role="progressbar"
            aria-label="Active syllabus coverage"
            aria-valuenow={coverage.averageProgress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-brand-violet transition-[width] duration-200 motion-reduce:transition-none"
              style={{ width: `${coverage.averageProgress}%` }}
            />
          </div>
        </div>
      </article>

      {/* 3. Quick action */}
      <article className={FOCUS_CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <TargetIcon
              className="size-3.5 shrink-0 text-brand-violet-ink"
              aria-hidden="true"
            />
            <span className="truncate">Quick action</span>
          </p>
          {quickAction?.kind === "subject" ? (
            <span className="shrink-0 font-mono text-xs font-medium text-muted-foreground tabular-nums">
              {quickAction.target.overallProgress}%
            </span>
          ) : null}
        </div>

        {quickAction && quickActionHref ? (
          <div className="mt-2.5 flex items-end justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-heading text-sm font-semibold text-foreground sm:text-base">
                {quickAction.kind === "subject"
                  ? quickAction.target.subjectTitle
                  : quickAction.exam.title}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {quickAction.kind === "subject"
                  ? quickAction.target.examTitle
                  : quickAction.exam.subjectCount === 0
                    ? "Add subjects to begin"
                    : "Open exam roadmap"}
              </p>
            </div>
            <BreadcrumbLink
              href={quickActionHref}
              breadcrumb={quickActionBreadcrumb}
              className={cn(
                buttonVariants({ size: "sm" }),
                "relative min-h-10 shrink-0 sm:min-h-8"
              )}
            >
              Open
              <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
              <NavigationLinkFeedback />
            </BreadcrumbLink>
          </div>
        ) : (
          <div className="mt-2.5">
            <p className="truncate font-heading text-sm font-semibold text-foreground sm:text-base">
              No active focus
            </p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              Select an exam below to continue
            </p>
          </div>
        )}
      </article>
    </section>
  )
}
