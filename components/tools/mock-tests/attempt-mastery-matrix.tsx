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
  TrendingUpIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react"
import { AssessmentPanel } from "@/components/tools/mock-tests/detail/assessment-panel"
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
import { withSubjectReturn } from "@/lib/tools/exam-prep/assessment-study-context"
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
  enableQuestionJump?: boolean
  earlierPageHref?: string | null
  newerPageHref?: string | null
  initialFilter?: MasteryFilter
  initialShowAll?: boolean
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

export function AttemptMasteryMatrix({
  model,
  workspaceSlug,
  subjectReturnHref,
  enableQuestionJump = false,
  earlierPageHref = null,
  newerPageHref = null,
  initialFilter = "all",
  initialShowAll = false,
}: AttemptMasteryMatrixProps) {
  const [filter, setFilter] = useState<MasteryFilter>(initialFilter)
  const [showAll, setShowAll] = useState<boolean>(initialShowAll)

  if (model.totalTakes === 0 || model.rows.length === 0) {
    return null
  }

  const filteredRows = filterMasteryRows(model.rows, filter)
  const { visibleRows, hiddenCount } = sliceMasteryRows(
    filteredRows,
    showAll,
    MASTERY_MATRIX_DEFAULT_ROW_LIMIT
  )

  const subtitle =
    model.totalTakes === 1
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
          {model.takes.length > 2 ? (
            <span className="text-[11px] text-muted-foreground sm:hidden">
              Swipe horizontally to compare takes
            </span>
          ) : null}

          {model.totalPages > 1 && (earlierPageHref || newerPageHref) ? (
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
    </AssessmentPanel>
  )
}
