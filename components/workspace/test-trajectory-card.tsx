"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRightIcon, BarChart3Icon, ClockIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { AttemptScoreValue } from "@/components/tools/mock-tests/attempt-presentation"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatAttemptDate, formatAttemptTime } from "@/lib/dates/attempt-date"
import { DEFAULT_APP_TIMEZONE } from "@/lib/dates/timezone"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { cn } from "@/lib/utils"
import {
  computeTrajectoryStats,
  filterTrajectoryPoints,
  formatTrajectoryAxisLabels,
  getDefaultTrajectoryRange,
  type TrajectoryTestKind,
  type TrajectoryTimeRange,
  type TrajectoryTypeFilter,
  type UnifiedTestTrajectoryPoint,
} from "@/lib/workspaces/workspace-home-cockpit"

type PendingSubmissionReceipt = {
  id: string
  assessmentId: string
  title: string
  submittedAt: string
  releaseAt: string | null
  processing: string | null
}

type ExamOption = {
  id: string
  title: string
}

const TIME_RANGE_OPTIONS: ReadonlyArray<{
  value: TrajectoryTimeRange
  label: string
}> = [
  { value: "7d", label: "7d" },
  { value: "14d", label: "14d" },
  { value: "30d", label: "30d" },
  { value: "all", label: "All" },
]

const TYPE_FILTER_OPTIONS: ReadonlyArray<{
  value: TrajectoryTypeFilter
  label: string
}> = [
  { value: "all", label: "All types" },
  { value: "cbt", label: "CBT Mock" },
  { value: "subject", label: "Subject" },
  { value: "chapter", label: "Chapter" },
  { value: "multi_chapter", label: "Multi-chapter" },
]

const KIND_META: Record<
  TrajectoryTestKind,
  { label: string; badgeClass: string }
> = {
  cbt: {
    label: "CBT",
    badgeClass: "bg-brand-violet-soft text-brand-violet-ink",
  },
  subject: {
    label: "Subject",
    badgeClass: "bg-brand-neon-soft text-brand-neon-ink",
  },
  chapter: {
    label: "Chapter",
    badgeClass: "bg-brand-amber-soft text-brand-amber-ink",
  },
  multi_chapter: {
    label: "Multi-ch",
    badgeClass: "bg-brand-cyan-soft text-brand-cyan-ink",
  },
}

const LOW_SCORE_THRESHOLD = 25

export function TestTrajectoryCard({
  workspaceSlug,
  points,
  examOptions,
  nowIso,
  timeZone = DEFAULT_APP_TIMEZONE,
  pendingSubmission,
  hasAssessments,
  hasExamPrep,
  initialSelectedId,
}: {
  workspaceSlug: string
  points: readonly UnifiedTestTrajectoryPoint[]
  examOptions: readonly ExamOption[]
  nowIso: string
  timeZone?: string
  pendingSubmission: PendingSubmissionReceipt | null
  hasAssessments: boolean
  hasExamPrep: boolean
  initialSelectedId?: string
}) {
  const defaultRange = useMemo(
    () => getDefaultTrajectoryRange(points, nowIso),
    [points, nowIso]
  )

  const [range, setRange] = useState<TrajectoryTimeRange>(defaultRange)
  const [typeFilter, setTypeFilter] = useState<TrajectoryTypeFilter>("all")
  const [examFilter, setExamFilter] = useState<string>("all")
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId ?? null
  )

  const examFilterItems = useMemo(() => {
    const byId = new Map<string, string>()
    for (const opt of examOptions) {
      byId.set(opt.id, opt.title)
    }
    for (const point of points) {
      if (point.examId && point.examTitle && !byId.has(point.examId)) {
        byId.set(point.examId, point.examTitle)
      }
    }
    const items = Array.from(byId, ([value, label]) => ({ value, label }))
    if (items.length <= 1) return []
    return [{ value: "all", label: "All exams" }, ...items]
  }, [examOptions, points])

  const filtered = useMemo(
    () =>
      filterTrajectoryPoints(points, {
        range,
        typeFilter,
        examFilter,
        nowIso,
      }),
    [points, range, typeFilter, examFilter, nowIso]
  )

  const stats = useMemo(() => computeTrajectoryStats(filtered), [filtered])
  const axisLabels = useMemo(
    () => formatTrajectoryAxisLabels(filtered, timeZone),
    [filtered, timeZone]
  )

  const selectedPoint =
    filtered.find((point) => point.id === selectedId) ??
    filtered[filtered.length - 1] ??
    null

  const assessmentsHome = workspaceRoutes.mockTests.home(workspaceSlug)
  const hasActiveFilters =
    range !== defaultRange || typeFilter !== "all" || examFilter !== "all"

  const avgClampedPct =
    stats.avgPercent !== null
      ? Math.max(0, Math.min(100, stats.avgPercent))
      : null

  function resetFilters() {
    setRange(defaultRange)
    setTypeFilter("all")
    setExamFilter("all")
    setSelectedId(null)
  }

  return (
    <section
      aria-labelledby="test-trajectory-heading"
      className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card"
    >
      {/* Segment 1: Single Unified Header & Filter Toolbar */}
      <div className="flex flex-col gap-3 p-4 sm:px-5 sm:py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2
              id="test-trajectory-heading"
              className="font-heading text-base font-semibold tracking-tight text-foreground"
            >
              Test trajectory
            </h2>
            <span className="rounded-lg bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
              {filtered.length} {filtered.length === 1 ? "test" : "tests"}
            </span>
          </div>

          {hasAssessments ? (
            <Link
              href={assessmentsHome}
              className="relative inline-flex h-8 shrink-0 items-center gap-1 overflow-hidden rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none lg:hidden"
            >
              <span>All tests</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              <NavigationLinkFeedback />
            </Link>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {points.length > 0 ? (
            <>
              <div
                role="group"
                aria-label="Time range"
                className="inline-flex h-8 items-center rounded-lg border border-border bg-muted/50 p-0.5"
              >
                {TIME_RANGE_OPTIONS.map((option) => {
                  const isSelected = option.value === range
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setRange(option.value)
                        setSelectedId(null)
                      }}
                      className={cn(
                        "inline-flex h-full items-center rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                        isSelected
                          ? "bg-card font-semibold text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {option.label}
                    </button>
                  )
                })}
              </div>

              <div
                className={cn(
                  "grid w-full gap-2 sm:flex sm:w-auto sm:items-center",
                  examFilterItems.length > 1 ? "grid-cols-2" : "grid-cols-1"
                )}
              >
                <Select
                  items={[...TYPE_FILTER_OPTIONS]}
                  value={typeFilter}
                  onValueChange={(next) => {
                    if (!next) return
                    setTypeFilter(next as TrajectoryTypeFilter)
                    setSelectedId(null)
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Filter by test type"
                    className="h-8! w-full justify-between rounded-lg! border-border bg-muted/50 px-2.5 text-xs font-medium text-foreground sm:w-auto"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end" alignItemWithTrigger={false}>
                    <SelectGroup>
                      {TYPE_FILTER_OPTIONS.map((opt) => (
                        <SelectItem
                          key={opt.value}
                          value={opt.value}
                          className="text-xs"
                        >
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                {examFilterItems.length > 1 ? (
                  <Select
                    items={examFilterItems}
                    value={examFilter}
                    onValueChange={(next) => {
                      if (!next) return
                      setExamFilter(next)
                      setSelectedId(null)
                    }}
                  >
                    <SelectTrigger
                      size="sm"
                      aria-label="Filter by exam"
                      className="h-8! w-full justify-between rounded-lg! border-border bg-muted/50 px-2.5 text-xs font-medium text-foreground sm:max-w-44 sm:w-auto"
                    >
                      <SelectValue className="truncate" />
                    </SelectTrigger>
                    <SelectContent align="end" alignItemWithTrigger={false}>
                      <SelectGroup>
                        {examFilterItems.map((opt) => (
                          <SelectItem
                            key={opt.value}
                            value={opt.value}
                            className="text-xs"
                          >
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                ) : null}
              </div>
            </>
          ) : null}

          {hasAssessments ? (
            <Link
              href={assessmentsHome}
              className="relative hidden h-8 shrink-0 items-center gap-1 overflow-hidden rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none lg:inline-flex"
            >
              <span>All tests</span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              <NavigationLinkFeedback />
            </Link>
          ) : null}
        </div>
      </div>

      {/* Segment 2: Split Body (Left KPI Rail + Right Full-Width Rounded Bar Chart) */}
      <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* Left KPI Rail: left-aligned */}
        <div className="grid grid-cols-3 divide-x divide-border lg:col-span-3 lg:grid-cols-1 lg:divide-x-0 lg:divide-y">
          <div className="px-3.5 py-3 text-left lg:px-5 lg:py-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Average
            </p>
            <p className="mt-1 font-mono text-xl font-semibold tracking-tight text-foreground tabular-nums lg:text-2xl">
              {stats.avgPercent !== null ? `${stats.avgPercent}%` : "—"}
            </p>
          </div>

          <div className="px-3.5 py-3 text-left lg:px-5 lg:py-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Best score
            </p>
            <p
              className={cn(
                "mt-1 font-mono text-xl font-semibold tracking-tight tabular-nums lg:text-2xl",
                stats.bestPercent !== null
                  ? "text-success-ink"
                  : "text-foreground"
              )}
            >
              {stats.bestPercent !== null ? `${stats.bestPercent}%` : "—"}
            </p>
          </div>

          <div className="px-3.5 py-3 text-left lg:px-5 lg:py-4">
            <p className="text-[11px] font-medium text-muted-foreground">
              Tests taken
            </p>
            <p className="mt-1 font-mono text-xl font-semibold tracking-tight text-foreground tabular-nums lg:text-2xl">
              {stats.totalCount}
            </p>
            <p className="mt-0.5 hidden font-mono text-[11px] text-muted-foreground tabular-nums lg:block">
              {stats.cbtCount} CBT · {stats.loggedCount} logged
            </p>
          </div>
        </div>

        {/* Right Full-Width Rounded Bar Chart */}
        <div className="p-4 sm:p-5 lg:col-span-9">
          {points.length === 0 ? (
            <div className="flex h-52 flex-col items-start justify-center gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <BarChart3Icon className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-medium text-foreground">
                    No evaluated or logged tests yet
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Take a CBT assessment or log subject test scores to track
                    your progress.
                  </p>
                </div>
              </div>

              {hasAssessments ? (
                <Link
                  href={assessmentsHome}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "relative h-8 shrink-0 overflow-hidden rounded-lg text-xs motion-reduce:transition-none"
                  )}
                >
                  Open Assessments
                  <NavigationLinkFeedback />
                </Link>
              ) : hasExamPrep ? (
                <Link
                  href={workspaceRoutes.examPrep.home(workspaceSlug)}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "relative h-8 shrink-0 overflow-hidden rounded-lg text-xs motion-reduce:transition-none"
                  )}
                >
                  Open Exam Prep
                  <NavigationLinkFeedback />
                </Link>
              ) : null}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex h-52 flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                No tests match these filters
              </p>
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetFilters}
                  className="h-8 rounded-lg text-xs motion-reduce:transition-none"
                >
                  Reset filters
                </Button>
              ) : null}
            </div>
          ) : (
            <div
              className="flex h-52 w-full items-stretch"
              role="group"
              aria-label={`Test scores bar chart across ${filtered.length} ${filtered.length === 1 ? "test" : "tests"}`}
            >
              {/* Y-axis labels aligned to 100%, 50%, 0% plot area */}
              <div
                aria-hidden="true"
                className="flex w-8 shrink-0 flex-col justify-between pt-5 pb-6 text-right font-mono text-[10px] leading-none text-muted-foreground tabular-nums select-none"
              >
                <span>100%</span>
                <span>50%</span>
                <span>0%</span>
              </div>

              {/* Full-width plot area + horizontally scrollable bars when >10 tests */}
              <div className="relative flex min-w-0 flex-1 flex-col pl-2">
                {/* Guide lines & Average reference line */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-5 right-0 bottom-6 left-2"
                >
                  <div className="absolute inset-x-0 top-0 border-t border-dashed border-border" />
                  <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
                  <div className="absolute inset-x-0 bottom-0 border-b border-border" />

                  {filtered.length >= 2 && avgClampedPct !== null ? (
                    <div
                      data-testid="trajectory-avg-line"
                      className="absolute inset-x-0 border-t border-dashed border-brand-violet/75"
                      style={{ bottom: `${avgClampedPct}%` }}
                    >
                      <span
                        className={cn(
                          "absolute right-0 rounded-md bg-brand-violet-soft px-1.5 py-0.5 font-mono text-[10px] leading-tight font-semibold text-brand-violet-ink tabular-nums",
                          avgClampedPct >= 86
                            ? "top-1"
                            : "-translate-y-full -mt-0.5"
                        )}
                      >
                        Avg {stats.avgPercent}%
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Interactive Rounded Bars */}
                <div
                  className={cn(
                    "relative z-10 flex h-full w-full items-end gap-2 sm:gap-2.5",
                    filtered.length > 10 &&
                      "scrollbar-none overflow-x-auto [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
                  )}
                >
                  {filtered.map((point, index) => {
                    const isSelected = selectedPoint?.id === point.id
                    const rawPct = point.percentage ?? 0
                    const clampedBarPct = Math.max(5, Math.min(100, rawPct))
                    const displayPct = Math.round(rawPct)
                    const isLowScore = rawPct < LOW_SCORE_THRESHOLD
                    const axisLabel = axisLabels[index] ?? "—"

                    return (
                      <button
                        key={point.id}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`Select ${point.title}: ${displayPct}% (${axisLabel})`}
                        onClick={() => setSelectedId(point.id)}
                        className={cn(
                          "group flex h-full flex-col items-center justify-end rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                          filtered.length > 10
                            ? "w-11 shrink-0"
                            : "min-w-0 flex-1"
                        )}
                      >
                        {/* Exact 100%-to-0% plot track with % label directly above bar */}
                        <div className="relative mt-5 w-full flex-1">
                          <span
                            className={cn(
                              "pointer-events-none absolute inset-x-0 mb-1 text-center font-mono text-[11px] leading-none tabular-nums transition-colors motion-reduce:transition-none",
                              isSelected
                                ? "font-semibold text-foreground"
                                : "text-muted-foreground group-hover:text-foreground"
                            )}
                            style={{ bottom: `${clampedBarPct}%` }}
                          >
                            {displayPct}%
                          </span>

                          <div
                            className={cn(
                              "absolute inset-x-0 bottom-0 rounded-t-md transition-colors motion-reduce:transition-none",
                              isSelected
                                ? isLowScore
                                  ? "bg-destructive ring-2 ring-destructive/30 ring-offset-1 ring-offset-card"
                                  : "bg-brand-violet ring-2 ring-brand-violet/30 ring-offset-1 ring-offset-card"
                                : isLowScore
                                  ? "border border-b-0 border-destructive/50 bg-destructive/30 group-hover:bg-destructive/45"
                                  : "border border-b-0 border-brand-violet-line bg-brand-violet/30 group-hover:bg-brand-violet/45"
                            )}
                            style={{ height: `${clampedBarPct}%` }}
                          />
                        </div>

                        <span
                          className={cn(
                            "flex h-6 w-full items-center justify-center truncate font-mono text-[10px] leading-none tabular-nums",
                            isSelected
                              ? "font-medium text-foreground"
                              : "text-muted-foreground"
                          )}
                        >
                          {axisLabel}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Segment 3: Selected Test Inspector Footer */}
      {selectedPoint ? (
        <div
          data-testid="selected-test-inspector"
          className="flex flex-col gap-3 bg-muted/25 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge
                variant="secondary"
                className={cn(
                  "rounded-lg px-2 py-0 text-[11px] font-medium",
                  KIND_META[selectedPoint.kind].badgeClass
                )}
              >
                {KIND_META[selectedPoint.kind].label}
              </Badge>
              <time dateTime={selectedPoint.dateIso}>
                {formatAttemptDate(selectedPoint.dateIso)} ·{" "}
                {formatAttemptTime(selectedPoint.dateIso)}
              </time>
              {selectedPoint.examTitle || selectedPoint.subjectTitle ? (
                <span className="truncate">
                  ·{" "}
                  {[selectedPoint.examTitle, selectedPoint.subjectTitle]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              ) : null}
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-foreground">
              {selectedPoint.title}
            </p>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
            <Badge
              variant="secondary"
              className={cn(
                "rounded-lg font-mono text-xs tabular-nums",
                selectedPoint.percentage !== null &&
                  selectedPoint.percentage < LOW_SCORE_THRESHOLD
                  ? "bg-destructive/10 text-destructive"
                  : "bg-brand-violet-soft text-brand-violet-ink"
              )}
            >
              <AttemptScoreValue
                score={selectedPoint.score}
                maxScore={selectedPoint.maxScore}
              />
              {selectedPoint.percentage !== null
                ? ` · ${Math.round(selectedPoint.percentage)}%`
                : null}
            </Badge>

            <Link
              href={selectedPoint.href}
              className="relative inline-flex h-8 shrink-0 items-center gap-1 overflow-hidden rounded-lg px-2.5 text-xs font-medium text-brand-violet-ink transition-colors hover:bg-brand-violet-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
            >
              <span>
                {selectedPoint.source === "cbt"
                  ? "View analysis"
                  : "Open subject"}
              </span>
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              <NavigationLinkFeedback />
            </Link>
          </div>
        </div>
      ) : null}

      {/* Conditional Pending Submission Status Strip */}
      {pendingSubmission ? (
        <Link
          href={workspaceRoutes.mockTests.analysis(
            workspaceSlug,
            pendingSubmission.id
          )}
          className="relative flex items-center justify-between gap-3 overflow-hidden bg-brand-amber-soft px-4 py-2.5 text-xs text-brand-amber-ink transition-opacity hover:opacity-90 motion-reduce:transition-none sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <ClockIcon className="size-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate font-semibold">
                {pendingSubmission.title}
              </p>
              <p className="truncate opacity-85">
                {pendingSubmission.processing === "scheduled"
                  ? "Result scheduled for release"
                  : "Submitted · Grading in progress"}
              </p>
            </div>
          </div>
          <ArrowRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <NavigationLinkFeedback />
        </Link>
      ) : null}
    </section>
  )
}
