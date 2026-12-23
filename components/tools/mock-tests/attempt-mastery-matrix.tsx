"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  MinusCircleIcon,
  MinusIcon,
  PlayIcon,
  PlusIcon,
  TrendingUpIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react"
import { AssessmentPanel } from "@/components/tools/mock-tests/detail/assessment-panel"
import { CreateTargetedDrillDialog } from "@/components/tools/mock-tests/create-targeted-drill-dialog"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { DEFAULT_APP_TIMEZONE } from "@/lib/dates/timezone"
import { withSubjectReturn } from "@/lib/tools/exam-prep/assessment-study-context"
import { formatNumber } from "@/lib/tools/mock-tests/kind-labels"
import { formatDrillBadgeLabel } from "@/lib/tools/mock-tests/targeted-drill"
import {
  MASTERY_MATRIX_DEFAULT_ROW_LIMIT,
  filterMasteryRows,
  sliceMasteryRows,
  type AttemptMasteryMatrixModel,
  type MasteryFilter,
  type MasteryStatus,
} from "@/lib/tools/mock-tests/attempt-mastery-matrix"
import { cn } from "@/lib/utils"

export type AttemptMasteryMatrixProps = {
  model: AttemptMasteryMatrixModel
  workspaceSlug: string
  subjectReturnHref?: string | null
  sourceAttemptId?: string | null
  enableQuestionJump?: boolean
  earlierPageHref?: string | null
  newerPageHref?: string | null
  initialFilter?: MasteryFilter
  initialShowAll?: boolean
  initialTab?: "full" | "drills"
}

type MasteryPresentation = {
  label: string
  pillClass: string
  icon: ReactNode
}

const MASTERY_PRESENTATION: Record<MasteryStatus, MasteryPresentation> = {
  flawless: {
    label: "Flawless",
    pillClass:
      "border-success-line bg-success-soft text-success-ink",
    icon: <CheckCircle2Icon aria-hidden="true" className="size-3.5 shrink-0" />,
  },
  remediated: {
    label: "Remediated",
    pillClass:
      "border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink",
    icon: <TrendingUpIcon aria-hidden="true" className="size-3.5 shrink-0" />,
  },
  regression: {
    label: "Regression",
    pillClass:
      "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
    icon: <AlertTriangleIcon aria-hidden="true" className="size-3.5 shrink-0" />,
  },
  persistent_gap: {
    label: "Persistent gap",
    pillClass:
      "border-destructive/30 bg-destructive/10 text-destructive",
    icon: <XCircleIcon aria-hidden="true" className="size-3.5 shrink-0" />,
  },
  unattempted: {
    label: "Unattempted",
    pillClass:
      "border-border bg-muted text-muted-foreground",
    icon: <MinusCircleIcon aria-hidden="true" className="size-3.5 shrink-0" />,
  },
}

const FILTER_OPTIONS: {
  id: MasteryFilter
  label: string
  countKey: keyof AttemptMasteryMatrixModel["counts"]
  activeClass: string
}[] = [
  {
    id: "all",
    label: "All",
    countKey: "all",
    activeClass: "border-primary bg-primary text-primary-foreground",
  },
  {
    id: "persistent_gap",
    label: "Persistent gaps",
    countKey: "persistent_gap",
    activeClass: "border-destructive/40 bg-destructive/10 text-destructive",
  },
  {
    id: "regression",
    label: "Regressions",
    countKey: "regression",
    activeClass:
      "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
  },
  {
    id: "remediated",
    label: "Remediated",
    countKey: "remediated",
    activeClass:
      "border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink",
  },
  {
    id: "flawless",
    label: "Flawless",
    countKey: "flawless",
    activeClass: "border-success-line bg-success-soft text-success-ink",
  },
]

function jumpToReviewQuestion(questionId: string) {
  if (typeof window === "undefined") return
  window.dispatchEvent(
    new CustomEvent("select-review-question", { detail: { questionId } })
  )
  setTimeout(() => {
    const element = document.getElementById(`question-review-${questionId}`)
    if (!element) return
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    element.scrollIntoView({
      behavior: reducedMotion ? "instant" : "smooth",
      block: "center",
    })
    element.classList.add("ring-2", "ring-primary", "ring-offset-2")
    setTimeout(() => {
      element.classList.remove("ring-2", "ring-primary", "ring-offset-2")
    }, 2000)
  }, 50)
}

function formatShortDate(iso: string): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return "—"
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: DEFAULT_APP_TIMEZONE,
  })
}

export function AttemptMasteryMatrix({
  model,
  workspaceSlug,
  subjectReturnHref,
  sourceAttemptId = null,
  enableQuestionJump = false,
  earlierPageHref = null,
  newerPageHref = null,
  initialFilter = "all",
  initialShowAll = false,
  initialTab = "full",
}: AttemptMasteryMatrixProps) {
  const [filter, setFilter] = useState<MasteryFilter>(initialFilter)
  const [showAll, setShowAll] = useState<boolean>(initialShowAll)
  const [activeTab, setActiveTab] = useState<"full" | "drills">(initialTab)
  const [drillDialogOpen, setDrillDialogOpen] = useState(false)

  if (model.totalTakes === 0 || model.rows.length === 0) {
    return null
  }

  const targetedDrills = model.targetedDrills ?? []
  const canCreateDrill = model.canCreateDrill === true
  const showTabToggle = canCreateDrill || targetedDrills.length > 0
  const effectiveTab = showTabToggle ? activeTab : "full"

  const filteredRows = filterMasteryRows(model.rows, filter)
  const { visibleRows, hiddenCount } = sliceMasteryRows(
    filteredRows,
    showAll,
    MASTERY_MATRIX_DEFAULT_ROW_LIMIT
  )

  const subtitle =
    effectiveTab === "drills"
      ? targetedDrills.length === 0
        ? "Practice focused mini assessments built from selected question categories."
        : `${targetedDrills.length} targeted ${targetedDrills.length === 1 ? "drill" : "drills"} created from this assessment.`
      : model.totalTakes === 1
        ? "Question-by-question outcomes across your evaluated attempt."
        : model.totalPages > 1
          ? `Showing Takes ${model.windowStartTake}–${model.windowEndTake} of ${model.totalTakes} evaluated attempts.`
          : `Comparing ${model.totalTakes} evaluated attempts from Take ${model.windowStartTake} to Take ${model.windowEndTake}.`

  return (
    <AssessmentPanel aria-labelledby="attempt-mastery-matrix-heading">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0 space-y-1">
          <h2
            id="attempt-mastery-matrix-heading"
            tabIndex={-1}
            className="scroll-mt-24 font-heading text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Attempt Mastery Matrix
          </h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {effectiveTab === "full" && model.takes.length > 2 ? (
            <span className="text-[11px] text-muted-foreground sm:hidden">
              Swipe horizontally to compare takes
            </span>
          ) : null}

          {showTabToggle ? (
            <div
              role="tablist"
              aria-label="Attempt mastery view"
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-inset p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === "full"}
                onClick={() => setActiveTab("full")}
                className={cn(
                  "inline-flex min-h-10 items-center rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  effectiveTab === "full"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Full attempts
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === "drills"}
                onClick={() => setActiveTab("drills")}
                className={cn(
                  "inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  effectiveTab === "drills"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>Targeted drills</span>
                {targetedDrills.length > 0 ? (
                  <span className="rounded-full border border-border bg-surface-inset px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground tabular-nums">
                    {targetedDrills.length}
                  </span>
                ) : null}
              </button>
            </div>
          ) : null}

          {effectiveTab === "full" &&
          model.totalPages > 1 &&
          (earlierPageHref || newerPageHref) ? (
            <nav
              aria-label="Attempt take window pagination"
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-inset p-1 text-xs tabular-nums"
            >
              {model.hasEarlierTakes && earlierPageHref ? (
                <Link
                  href={earlierPageHref}
                  scroll={false}
                  className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <ChevronLeftIcon aria-hidden="true" className="size-3.5" />
                  Earlier
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 font-medium text-muted-foreground/50"
                >
                  <ChevronLeftIcon aria-hidden="true" className="size-3.5" />
                  Earlier
                </span>
              )}

              <span className="px-2 text-[11px] font-medium text-muted-foreground">
                Takes {model.windowStartTake}–{model.windowEndTake} /{" "}
                {model.totalTakes}
              </span>

              {model.hasNewerTakes && newerPageHref ? (
                <Link
                  href={newerPageHref}
                  scroll={false}
                  className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Newer
                  <ChevronRightIcon aria-hidden="true" className="size-3.5" />
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 font-medium text-muted-foreground/50"
                >
                  Newer
                  <ChevronRightIcon aria-hidden="true" className="size-3.5" />
                </span>
              )}
            </nav>
          ) : null}
        </div>
      </div>

      {effectiveTab === "drills" ? (
        targetedDrills.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="max-w-sm text-sm text-muted-foreground">
              No targeted drills created from this assessment yet. Build a
              focused mini test from persistent gaps, regressions, or skipped
              questions.
            </p>
            {canCreateDrill ? (
              <Button
                type="button"
                size="sm"
                className="min-h-10 gap-1.5"
                onClick={() => setDrillDialogOpen(true)}
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
                New drill
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="divide-y divide-border">
            <div className="flex items-center justify-between gap-3 bg-surface-inset/50 px-4 py-2.5 sm:px-6">
              <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Child drills
              </span>
              {canCreateDrill ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-10 gap-1.5 text-xs"
                  onClick={() => setDrillDialogOpen(true)}
                >
                  <PlusIcon aria-hidden="true" className="size-3.5" />
                  New drill
                </Button>
              ) : null}
            </div>
            <div
              role="region"
              aria-label="Targeted drills list"
              className="w-full"
            >
              <Table className="w-full min-w-[680px] md:table-fixed">
                <TableHeader>
                  <TableRow className="border-b border-border hover:bg-transparent">
                    <TableHead className="px-4 py-3 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase sm:px-6">
                      Drill
                    </TableHead>
                    <TableHead className="w-[104px] px-3 py-3 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                      Format
                    </TableHead>
                    <TableHead className="w-[116px] px-3 py-3 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                      Latest score
                    </TableHead>
                    <TableHead className="w-[116px] px-3 py-3 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                      Created
                    </TableHead>
                    <TableHead className="w-[180px] px-4 py-3 text-right text-[11px] font-semibold tracking-wider text-muted-foreground uppercase sm:px-6">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {targetedDrills.map((drill) => {
                    const startHref = workspaceRoutes.mockTests.start(
                      workspaceSlug,
                      drill.id
                    )
                    const analysisHref = drill.latestAttempt
                      ? workspaceRoutes.mockTests.analysis(
                          workspaceSlug,
                          drill.latestAttempt.attemptId
                        )
                      : null
                    return (
                      <TableRow
                        key={drill.id}
                        className="border-b border-border last:border-b-0 hover:bg-muted/35"
                      >
                        <TableCell className="min-w-0 px-4 py-3.5 whitespace-normal sm:px-6">
                          <div className="flex max-w-[380px] min-w-0 flex-col items-start gap-1">
                            <Link
                              href={workspaceRoutes.mockTests.detail(
                                workspaceSlug,
                                drill.id
                              )}
                              title={drill.title}
                              className="line-clamp-2 max-w-full break-words text-sm leading-snug font-medium text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              {drill.title}
                            </Link>
                            <span className="inline-flex max-w-full items-center truncate rounded-full border border-border bg-surface-inset px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                              {formatDrillBadgeLabel(drill.categories)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-3.5 font-mono text-xs text-muted-foreground tabular-nums">
                          {drill.questionCount}{" "}
                          {drill.questionCount === 1 ? "Q" : "Qs"} ·{" "}
                          {drill.durationMinutes !== null
                            ? `${drill.durationMinutes}m`
                            : "Untimed"}
                        </TableCell>
                        <TableCell className="px-3 py-3.5 text-xs tabular-nums">
                          {drill.latestAttempt &&
                          drill.latestAttempt.score !== null &&
                          drill.latestAttempt.maxScore !== null ? (
                            <span className="font-mono font-semibold text-foreground">
                              {formatNumber(drill.latestAttempt.score)} /{" "}
                              {formatNumber(drill.latestAttempt.maxScore)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">
                              Not taken yet
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-3.5 text-xs text-muted-foreground tabular-nums">
                          {formatShortDate(drill.createdAt)}
                        </TableCell>
                        <TableCell className="px-4 py-3.5 text-right sm:px-6">
                          <div className="inline-flex items-center justify-end gap-2">
                            {analysisHref ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="min-h-10 text-xs"
                                render={<Link href={analysisHref} />}
                              >
                                Analysis
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              className="min-h-10 gap-1.5 text-xs"
                              render={<Link href={startHref} />}
                            >
                              <PlayIcon
                                aria-hidden="true"
                                className="size-3"
                              />
                              {drill.latestAttempt ? "Retake" : "Start"}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )
      ) : (
        <>
          {/* Filter chips */}
          <div
            role="group"
            aria-label="Filter matrix questions by mastery diagnosis"
            className="flex flex-wrap items-center gap-1.5 border-b border-border bg-surface-inset/50 px-4 py-3 sm:px-6"
          >
            {FILTER_OPTIONS.map((option) => {
              const count = model.counts[option.countKey]
              const active = filter === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFilter(option.id)
                    setShowAll(false)
                  }}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                    active
                      ? option.activeClass
                      : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
                  )}
                >
                  <span>{option.label}</span>
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      active ? "opacity-90" : "text-muted-foreground"
                    )}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
            {canCreateDrill ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ml-auto min-h-10 gap-1.5 text-xs"
                onClick={() => setDrillDialogOpen(true)}
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
                New drill
              </Button>
            ) : null}
          </div>

      {/* Matrix Table or Empty Filter State */}
      {visibleRows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-sm text-muted-foreground">
            No questions match the selected mastery filter.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setFilter("all")}
          >
            Show all questions
          </Button>
        </div>
      ) : (
        <div
          role="region"
          aria-label="Attempt mastery matrix comparison table"
          tabIndex={0}
          className="relative w-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
        >
          <Table className="w-full min-w-max border-separate border-spacing-0">
            <TableHeader>
              <TableRow className="border-b border-border hover:bg-transparent">
                <TableHead className="sticky left-0 z-20 min-w-[132px] border-r border-b border-border bg-card px-4 py-3 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase sm:min-w-[152px] sm:px-6">
                  Question
                </TableHead>

                {model.takes.map((take) => {
                  const analysisHref = withSubjectReturn(
                    workspaceRoutes.mockTests.analysis(
                      workspaceSlug,
                      take.attemptId
                    ),
                    subjectReturnHref
                  )
                  return (
                    <TableHead
                      key={take.attemptId}
                      aria-current={take.isCurrentAttempt ? "page" : undefined}
                      className={cn(
                        "min-w-[116px] border-b border-border px-3 py-2.5 text-left align-top transition-colors",
                        take.isCurrentAttempt
                          ? "border-t-2 border-t-brand-violet-ink bg-brand-violet-soft/60"
                          : "bg-card"
                      )}
                    >
                      <Link
                        href={analysisHref}
                        className="group/take inline-flex flex-col gap-0.5 rounded-md focus-visible:outline-2 focus-visible:outline-ring"
                      >
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground group-hover/take:text-brand-violet-ink">
                          <span className="tabular-nums">
                            Take {take.takeNumber}
                          </span>
                          {take.isCurrentAttempt ? (
                            <span className="rounded-full border border-brand-violet-line bg-brand-violet-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-violet-ink">
                              Current
                            </span>
                          ) : (
                            <ArrowUpRightIcon
                              aria-hidden="true"
                              className="size-3 text-muted-foreground opacity-60 transition-opacity group-hover/take:opacity-100"
                            />
                          )}
                        </span>
                        <span className="font-mono text-[11px] font-normal text-muted-foreground tabular-nums">
                          {take.durationDisplay}
                        </span>
                      </Link>
                    </TableHead>
                  )
                })}

                {model.revealSolutions ? (
                  <TableHead className="min-w-[104px] border-b border-l border-border bg-card px-3 py-3 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Official Key
                  </TableHead>
                ) : null}

                <TableHead className="min-w-[180px] border-b border-l border-border bg-card px-4 py-3 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase sm:px-6">
                  Mastery &amp; Diagnosis
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {visibleRows.map((row) => {
                const presentation = MASTERY_PRESENTATION[row.mastery.status]
                return (
                  <TableRow
                    key={row.questionId}
                    className="group/row transition-colors hover:bg-muted/35"
                  >
                    {/* Sticky Question Column — solid opaque bg-card prevents underlying bleed */}
                    <TableCell
                      className={cn(
                        "sticky left-0 z-10 border-r border-b border-border bg-card align-middle",
                        enableQuestionJump ? "p-0" : "px-4 py-3 sm:px-6"
                      )}
                    >
                      {enableQuestionJump ? (
                        <button
                          type="button"
                          onClick={() => jumpToReviewQuestion(row.questionId)}
                          className="group/q flex h-full w-full cursor-pointer flex-col items-start justify-center gap-0.5 px-4 py-3 text-left transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring motion-reduce:transition-none sm:px-6"
                          aria-label={`Jump to ${row.label} in solution review`}
                        >
                          <span className="font-mono text-sm font-semibold text-foreground underline-offset-4 transition-colors group-hover/q:text-brand-violet-ink group-hover/q:underline motion-reduce:transition-none tabular-nums">
                            {row.label}
                          </span>
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                            {row.kindBadge} · {row.marksDisplay}
                          </span>
                        </button>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                            {row.label}
                          </span>
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                            {row.kindBadge} · {row.marksDisplay}
                          </span>
                        </div>
                      )}
                    </TableCell>

                    {/* Per-Take Outcome Cells */}
                    {row.cells.map((cell) => {
                      const isCurrent =
                        model.currentAttemptId === cell.attemptId
                      if (!cell.presentInTake) {
                        return (
                          <TableCell
                            key={`${row.questionId}-${cell.attemptId}`}
                            className={cn(
                              "border-b border-border px-3 py-3 align-middle text-xs text-muted-foreground",
                              isCurrent ? "bg-brand-violet-soft/25" : null
                            )}
                            title="Question not part of this attempt version"
                          >
                            <span className="font-mono">—</span>
                          </TableCell>
                        )
                      }

                      const isCurrentClickable = enableQuestionJump && isCurrent
                      const cellInner = (
                        <>
                          <div className="flex items-center gap-1.5">
                            {cell.status === "correct" ? (
                              <span
                                aria-label="Correct"
                                className="grid size-4 shrink-0 place-items-center rounded border border-success-line bg-success-soft text-success-ink"
                              >
                                <CheckIcon
                                  aria-hidden="true"
                                  className="size-2.5"
                                />
                              </span>
                            ) : cell.status === "incorrect" ? (
                              <span
                                aria-label="Incorrect"
                                className="grid size-4 shrink-0 place-items-center rounded border border-destructive/30 bg-destructive/10 text-destructive"
                              >
                                <XIcon
                                  aria-hidden="true"
                                  className="size-2.5"
                                />
                              </span>
                            ) : (
                              <span
                                aria-label="Skipped"
                                className="grid size-4 shrink-0 place-items-center rounded border border-border bg-muted text-muted-foreground"
                              >
                                <MinusIcon
                                  aria-hidden="true"
                                  className="size-2.5"
                                />
                              </span>
                            )}

                            <span
                              title={cell.fullAnswerText ?? cell.answerDisplay}
                              className={cn(
                                "max-w-[92px] truncate font-mono text-xs tabular-nums",
                                cell.status === "skipped"
                                  ? "text-muted-foreground"
                                  : "font-semibold text-foreground"
                              )}
                            >
                              {cell.answerDisplay}
                            </span>
                          </div>

                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                            {cell.timeDisplay}
                          </span>
                        </>
                      )

                      return (
                        <TableCell
                          key={`${row.questionId}-${cell.attemptId}`}
                          className={cn(
                            "border-b border-border align-middle",
                            isCurrentClickable ? "p-0" : "px-3 py-3",
                            isCurrent ? "bg-brand-violet-soft/25" : null
                          )}
                        >
                          {isCurrentClickable ? (
                            <button
                              type="button"
                              onClick={() =>
                                jumpToReviewQuestion(row.questionId)
                              }
                              className="flex h-full w-full cursor-pointer flex-col items-start justify-center gap-1 px-3 py-3 text-left transition-colors hover:bg-brand-violet-soft/45 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring motion-reduce:transition-none"
                              aria-label={`Jump to ${row.label} (${cell.status}) in solution review`}
                            >
                              {cellInner}
                            </button>
                          ) : (
                            <div className="flex flex-col gap-1">
                              {cellInner}
                            </div>
                          )}
                        </TableCell>
                      )
                    })}

                    {/* Official Key Column (Rendered ONLY when solutions permitted) */}
                    {model.revealSolutions ? (
                      <TableCell className="border-b border-l border-border px-3 py-3 align-middle">
                        <span className="font-mono text-xs font-medium text-foreground tabular-nums">
                          {row.officialKeyDisplay ?? "—"}
                        </span>
                      </TableCell>
                    ) : null}

                    {/* Mastery & Diagnosis Column */}
                    <TableCell className="border-b border-l border-border px-4 py-3 align-middle sm:px-6">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                            presentation.pillClass
                          )}
                        >
                          {presentation.icon}
                          <span>{presentation.label}</span>
                        </span>
                        <span className="pl-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                          {row.mastery.detailLabel}
                        </span>
                        {row.latestDrillOutcome ? (
                          <Link
                            href={workspaceRoutes.mockTests.analysis(
                              workspaceSlug,
                              row.latestDrillOutcome.drillAttemptId
                            )}
                            className={cn(
                              "pl-0.5 text-[11px] font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring",
                              row.latestDrillOutcome.status === "remediated"
                                ? "text-brand-cyan-ink"
                                : "text-destructive"
                            )}
                          >
                            {row.latestDrillOutcome.status === "remediated"
                              ? "Remediated in drill"
                              : "Missed in drill"}
                          </Link>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Expand / Collapse Footer */}
      {filteredRows.length > MASTERY_MATRIX_DEFAULT_ROW_LIMIT ? (
        <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-inset/35 px-4 py-3 sm:px-6">
          <span className="text-xs text-muted-foreground tabular-nums">
            Showing {visibleRows.length} of {filteredRows.length}{" "}
            {filteredRows.length === 1 ? "question" : "questions"}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowAll((current) => !current)}
            className="gap-1.5 text-xs"
          >
            {showAll ? (
              <>
                Show fewer
                <ChevronUpIcon aria-hidden="true" className="size-3.5" />
              </>
            ) : (
              <>
                Show all {filteredRows.length} questions (+{hiddenCount})
                <ChevronDownIcon aria-hidden="true" className="size-3.5" />
              </>
            )}
          </Button>
        </div>
      ) : null}
        </>
      )}

      {canCreateDrill && drillDialogOpen ? (
        <CreateTargetedDrillDialog
          open={drillDialogOpen}
          onOpenChange={setDrillDialogOpen}
          workspaceSlug={workspaceSlug}
          model={model}
          sourceAttemptId={sourceAttemptId}
        />
      ) : null}
    </AssessmentPanel>
  )
}
