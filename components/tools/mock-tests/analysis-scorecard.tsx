"use client"

import { useMemo, useState, type ReactNode } from "react"
import {
  CheckIcon,
  ClockIcon,
  MinusIcon,
  SparklesIcon,
  TargetIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  XIcon,
} from "lucide-react"

import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { QuestionStem } from "./questions/question-view"
import { AnalysisBenchmark } from "./analysis-benchmark"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import {
  formatDuration,
  formatNumber,
} from "@/lib/tools/mock-tests/kind-labels"
import type { AnalysisDoc } from "@/lib/tools/definitions/mock-tests/calculations/analysis"

interface AnalysisScorecardProps {
  analysis: Pick<
    AnalysisDoc,
    | "status"
    | "score"
    | "maxScore"
    | "percentage"
    | "grossMarksGained"
    | "negativeMarksLost"
    | "accuracy"
    | "totalTimeSpentSeconds"
    | "avgTimePerQuestionSeconds"
    | "correctCount"
    | "incorrectCount"
    | "unansweredCount"
    | "questions"
    | "recommendation"
    | "passingBenchmark"
    | "distinctionBenchmark"
  >
  aiReviewBar?: ReactNode
}

const correctVerdictClass =
  "bg-[color-mix(in_oklch,var(--success)_90%,var(--foreground))] text-success-foreground dark:bg-success"
const incorrectVerdictClass = "bg-destructive text-destructive-foreground"
const skippedVerdictClass =
  "border border-border bg-muted text-muted-foreground"

export function AnalysisScorecard({
  analysis,
  aiReviewBar,
}: AnalysisScorecardProps) {
  const [selectedSection, setSelectedSection] = useState<string | null>(null)

  const totalQuestions = analysis.questions.length
  const attemptedCount = analysis.correctCount + analysis.incorrectCount
  const { numberedQuestions, sectionMeta } = useMemo(() => {
    const sections = new Map<
      string,
      {
        label: string
        items: { question: AnalysisDoc["questions"][number]; ordinal: number }[]
      }
    >()
    const numberedQuestions = analysis.questions.map((question, index) => {
      const entry = { question, ordinal: index + 1 }
      if (question.section) {
        const label = question.sectionTitle ?? question.section
        const existing = sections.get(question.section)
        if (existing) {
          existing.items.push(entry)
          if (
            existing.label === question.section &&
            question.sectionTitle &&
            question.sectionTitle.trim().length > 0
          ) {
            existing.label = question.sectionTitle
          }
        } else {
          sections.set(question.section, { label, items: [entry] })
        }
      }
      return entry
    })
    return { numberedQuestions, sectionMeta: sections }
  }, [analysis.questions])
  const activeSection =
    selectedSection && sectionMeta.has(selectedSection) ? selectedSection : null
  const displayedQuestions =
    activeSection === null
      ? numberedQuestions
      : (sectionMeta.get(activeSection)?.items ?? numberedQuestions)

  // Heatmap click handler: dispatches event & scrolls to targeted question
  function handleSelectQuestion(questionId: string) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("select-review-question", { detail: { questionId } })
      )
    }

    setTimeout(() => {
      const el = document.getElementById(`question-review-${questionId}`)
      if (el) {
        const reducedMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches
        el.scrollIntoView({
          behavior: reducedMotion ? "instant" : "smooth",
          block: "center",
        })
        el.classList.add("ring-2", "ring-primary", "ring-offset-2")
        setTimeout(() => {
          el.classList.remove("ring-2", "ring-primary", "ring-offset-2")
        }, 2000)
      }
    }, 50)
  }

  return (
    <section
      aria-labelledby="scorecard-heading"
      className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
    >
      <h2 id="scorecard-heading" className="sr-only">
        Attempt Performance Telemetry &amp; Heatmap
      </h2>

      {/* ── SEGMENT 1: Score & Benchmark Hero ── */}
      <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-[340px_1fr] lg:divide-x lg:divide-y-0">
        {/* Left Sub-pane: Net Score Hero */}
        <div className="flex flex-col justify-center gap-2 p-5 sm:p-6">
          <span className="block text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
            Net Score
          </span>
          <div className="flex items-baseline gap-1.5 font-mono">
            <span className="text-4xl font-black tracking-tight text-foreground sm:text-5xl">
              {formatNumber(analysis.score)}
            </span>
            <span className="text-lg font-medium text-muted-foreground sm:text-xl">
              / {formatNumber(analysis.maxScore)}
            </span>
            <span className="ml-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Marks
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
              +{formatNumber(analysis.grossMarksGained)} gross
            </span>
            <span className="text-muted-foreground/40">•</span>
            <span className="inline-flex items-center gap-1 font-medium text-destructive">
              -{formatNumber(analysis.negativeMarksLost)} penalty
            </span>
          </div>
        </div>

        <AnalysisBenchmark analysis={analysis} />
      </div>

      {/* ── SEGMENT 2: 4 Core CBT Metric Grid ── */}
      <div className="grid grid-cols-2 border-t border-border lg:grid-cols-4">
        {/* 1. Accuracy */}
        <div className="space-y-1 border-r border-b border-border p-4 sm:p-5 lg:border-b-0">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-semibold">Accuracy</span>
            <TrendingUpIcon className="size-3.5 shrink-0 text-emerald-500" />
          </div>
          <div className="font-mono text-xl font-bold text-foreground sm:text-2xl">
            {analysis.accuracy !== null ? `${analysis.accuracy}%` : "—"}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {analysis.correctCount} of {attemptedCount} attempted
          </p>
        </div>

        {/* 2. Negative Marks Lost */}
        <div className="space-y-1 border-b border-border p-4 sm:p-5 lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-semibold">Negative Marks Lost</span>
            <TrendingDownIcon className="size-3.5 shrink-0 text-destructive" />
          </div>
          <div className="font-mono text-xl font-bold text-destructive sm:text-2xl">
            -{formatNumber(analysis.negativeMarksLost)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Gross marks: +{formatNumber(analysis.grossMarksGained)}
          </p>
        </div>

        {/* 3. Total Time Elapsed */}
        <div className="space-y-1 border-r border-border p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-semibold">Total Time Elapsed</span>
            <ClockIcon className="size-3.5 shrink-0 text-muted-foreground" />
          </div>
          <div className="font-mono text-xl font-bold text-foreground sm:text-2xl">
            {formatDuration(analysis.totalTimeSpentSeconds)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Avg {formatDuration(analysis.avgTimePerQuestionSeconds)} per
            question
          </p>
        </div>

        {/* 4. Questions Attempted */}
        <div className="space-y-1 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-semibold">Questions Attempted</span>
            <TargetIcon className="size-3.5 shrink-0 text-sky-500" />
          </div>
          <div className="font-mono text-xl font-bold text-foreground sm:text-2xl">
            {attemptedCount}
            <span className="ml-1 text-sm font-normal text-muted-foreground">
              / {totalQuestions}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {totalQuestions > 0
              ? Math.round((attemptedCount / totalQuestions) * 100)
              : 0}
            % attempt rate • {analysis.unansweredCount} skipped
          </p>
        </div>
      </div>

      {/* ── SEGMENT 3: Review This Attempt with AI ── */}
      {aiReviewBar ?? null}

      {/* ── SEGMENT 4: Question Performance Heatmap Matrix ── */}
      <div className="space-y-4 border-t border-border p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
              Visual Scorecard Matrix
            </p>
            <h3 className="text-base font-bold text-foreground sm:text-lg">
              Question Performance Heatmap
            </h3>
          </div>

          {/* Mini Legend with Live Counts */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5 font-medium">
              <span
                className={cn(
                  "grid size-3.5 shrink-0 place-items-center rounded-md",
                  correctVerdictClass
                )}
              >
                <CheckIcon aria-hidden="true" className="size-2.5" />
              </span>
              <span className="text-foreground">Correct</span>
              <Badge
                variant="secondary"
                className="h-5 border-0 bg-emerald-500/15 px-1.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400"
              >
                {analysis.correctCount}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5 font-medium">
              <span
                className={cn(
                  "grid size-3.5 shrink-0 place-items-center rounded-md",
                  incorrectVerdictClass
                )}
              >
                <XIcon aria-hidden="true" className="size-2.5" />
              </span>
              <span className="text-foreground">Incorrect</span>
              <Badge
                variant="secondary"
                className="h-5 border-0 bg-rose-500/15 px-1.5 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-400"
              >
                {analysis.incorrectCount}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5 font-medium">
              <span
                className={cn(
                  "grid size-3.5 shrink-0 place-items-center rounded-md",
                  skippedVerdictClass
                )}
              >
                <MinusIcon aria-hidden="true" className="size-2.5" />
              </span>
              <span className="text-foreground">Skipped</span>
              <Badge
                variant="secondary"
                className="h-5 px-1.5 font-mono text-[10px] font-medium text-muted-foreground"
              >
                {analysis.unansweredCount}
              </Badge>
            </div>
          </div>
        </div>

        {/* Section Filter Pills (if multiple sections exist) */}
        {sectionMeta.size > 1 ? (
          <div
            role="group"
            aria-label="Filter questions by section"
            className="flex flex-wrap items-center gap-1.5 pt-0.5"
          >
            <button
              type="button"
              aria-pressed={activeSection === null}
              onClick={() => setSelectedSection(null)}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-foreground motion-reduce:transition-none",
                activeSection === null
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              All Sections ({totalQuestions})
            </button>
            {[...sectionMeta].map(([sec, { label, items }]) => {
              return (
                <button
                  key={sec}
                  type="button"
                  title={label}
                  aria-pressed={activeSection === sec}
                  onClick={() => setSelectedSection(sec)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-foreground motion-reduce:transition-none",
                    activeSection === sec
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <span className="max-w-44 truncate">{label}</span>
                  <span className="shrink-0">({items.length})</span>
                </button>
              )
            })}
          </div>
        ) : null}

        {/* Heatmap Chips Grid */}
        <div className="flex flex-wrap gap-2 pt-1">
          {displayedQuestions.map(({ question: q, ordinal }) => {
            const isCorrect = q.isCorrect === true
            const isIncorrect = q.isCorrect === false

            let cellClass = skippedVerdictClass
            let statusText = "Skipped / Unattempted (0.00)"
            let VerdictIcon = MinusIcon

            if (isCorrect) {
              cellClass = correctVerdictClass
              VerdictIcon = CheckIcon
              statusText = `Correct (+${q.awardedMarks})`
            } else if (isIncorrect) {
              cellClass = incorrectVerdictClass
              VerdictIcon = XIcon
              statusText = `Incorrect (${q.awardedMarks < 0 ? q.awardedMarks : "0.00"})`
            }

            return (
              <HoverCard key={q.questionId}>
                <HoverCardTrigger
                  delay={100}
                  closeDelay={150}
                  render={
                    <button
                      type="button"
                      onClick={() => handleSelectQuestion(q.questionId)}
                      className={cn(
                        "relative flex size-9 cursor-pointer items-center justify-center rounded-lg font-mono text-xs font-bold outline-none hover:inset-ring-1 hover:inset-ring-current/60 focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-card sm:size-10",
                        cellClass
                      )}
                      aria-label={`Question ${ordinal}: ${statusText}`}
                    >
                      {ordinal}
                      <VerdictIcon
                        aria-hidden="true"
                        className="absolute right-0.5 bottom-0.5 size-2.5"
                      />
                    </button>
                  }
                />
                <HoverCardContent
                  side="top"
                  align="center"
                  className="w-80 space-y-2.5 rounded-2xl border border-border bg-popover/95 p-3.5 text-left shadow-xl backdrop-blur-md"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="shrink-0 font-mono text-xs font-bold text-foreground">
                        Q{ordinal}
                      </span>
                      {q.section ? (
                        <span className="truncate text-[11px] font-medium text-muted-foreground">
                          • {q.sectionTitle ?? q.section}
                        </span>
                      ) : null}
                    </div>
                    <div>
                      {isCorrect ? (
                        <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          +{formatNumber(q.awardedMarks)} marks
                        </span>
                      ) : isIncorrect ? (
                        <span className="inline-flex items-center rounded-md border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          {q.awardedMarks < 0
                            ? formatNumber(q.awardedMarks)
                            : "0.00"}{" "}
                          marks
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                          Skipped
                        </span>
                      )}
                    </div>
                  </div>

                  <QuestionStem stem={q.stem} compact />

                  <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/40 px-2.5 py-1.5 text-[11px]">
                    <span className="text-muted-foreground">Your answer:</span>
                    <span
                      className={cn(
                        "font-mono font-semibold",
                        isCorrect
                          ? "text-emerald-600 dark:text-emerald-400"
                          : isIncorrect
                            ? "text-rose-600 dark:text-rose-400"
                            : "font-normal text-muted-foreground italic"
                      )}
                    >
                      {q.selectedKeys.length > 0
                        ? `Option ${q.selectedKeys.join(", ")}`
                        : q.answerText
                          ? q.answerText
                          : "Not attempted"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-0.5 text-[10px] text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <ClockIcon className="size-3" />
                      {formatDuration(q.timeSpentSeconds)}
                    </span>
                    <span className="font-semibold text-primary">
                      Click to review →
                    </span>
                  </div>
                </HoverCardContent>
              </HoverCard>
            )
          })}
        </div>
      </div>

      {/* ── SEGMENT 4: Action Strategy Footer Ribbon ── */}
      {analysis.recommendation ? (
        <div className="flex items-start gap-3 border-t border-border bg-muted/15 p-4 sm:p-5">
          <SparklesIcon className="mt-0.5 size-4 shrink-0 text-primary" />
          <div className="space-y-1 text-xs">
            <span className="block text-[11px] font-bold tracking-wider text-primary uppercase">
              Recommended Action Strategy
            </span>
            <p className="leading-relaxed text-foreground">
              {analysis.recommendation}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  )
}
