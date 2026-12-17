"use client"

import { useId, useState } from "react"
import Link from "next/link"
import {
  ArrowRightIcon,
  BarChart3Icon,
  ClockIcon,
  SparklesIcon,
} from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { AttemptScoreValue } from "@/components/tools/mock-tests/attempt-presentation"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { formatAttemptDate } from "@/lib/dates/attempt-date"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { cn } from "@/lib/utils"
import {
  computeTrajectoryStats,
  type CockpitAttemptItem,
} from "@/lib/workspaces/workspace-home-cockpit"

type PendingSubmissionReceipt = {
  id: string
  assessmentId: string
  title: string
  submittedAt: string
  releaseAt: string | null
  processing: string | null
}

type PlottedPoint = {
  attempt: CockpitAttemptItem
  x: number
  y: number
  displayPercent: number
  shortDate: string
  isLowScore: boolean
}

const CHART_WIDTH = 360
const CHART_HEIGHT = 112
const PLOT_LEFT = 34
const PLOT_RIGHT = 344
const PLOT_TOP = 14
const PLOT_BOTTOM = 94

const axisDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
})

function formatAxisDate(iso: string): string {
  const parsed = new Date(iso)
  return Number.isNaN(parsed.getTime()) ? "—" : axisDateFormatter.format(parsed)
}

function plotTrajectoryPoints(
  attempts: readonly CockpitAttemptItem[]
): PlottedPoint[] {
  if (attempts.length === 0) return []
  const percentages = attempts.map((attempt) => attempt.percentage ?? 0)
  const minVal = Math.min(0, ...percentages)
  const maxVal = Math.max(100, ...percentages)
  const range = Math.max(1, maxVal - minVal)

  return attempts.map((attempt, index) => {
    const rawPct = attempt.percentage ?? 0
    const x =
      attempts.length === 1
        ? (PLOT_LEFT + PLOT_RIGHT) / 2
        : PLOT_LEFT +
          (index / (attempts.length - 1)) * (PLOT_RIGHT - PLOT_LEFT)
    const normalizedY = (rawPct - minVal) / range
    const y = PLOT_BOTTOM - normalizedY * (PLOT_BOTTOM - PLOT_TOP)

    return {
      attempt,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      displayPercent: Math.round(rawPct),
      shortDate: formatAxisDate(attempt.evaluatedAt ?? attempt.startedAt),
      isLowScore: attempt.percentage !== null && attempt.percentage < 40,
    }
  })
}

export function TestTrajectoryCard({
  workspaceSlug,
  attempts,
  pendingSubmission,
  hasAssessments,
  onSelectCustomMock,
  initialSelectedAttemptId,
}: {
  workspaceSlug: string
  attempts: readonly CockpitAttemptItem[]
  pendingSubmission: PendingSubmissionReceipt | null
  hasAssessments: boolean
  onSelectCustomMock?: () => void
  initialSelectedAttemptId?: string
}) {
  const gradientId = useId()
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(
    initialSelectedAttemptId ?? null
  )

  const stats = computeTrajectoryStats(attempts)
  const plotted = plotTrajectoryPoints(attempts)
  const selectedAttempt =
    attempts.find((attempt) => attempt.id === selectedAttemptId) ??
    attempts[attempts.length - 1] ??
    null

  const minAxisLabel = `${Math.round(Math.min(0, ...attempts.map((a) => a.percentage ?? 0)))}%`
  const maxAxisLabel = `${Math.round(Math.max(100, ...attempts.map((a) => a.percentage ?? 0)))}%`

  const linePath =
    plotted.length > 1
      ? plotted
          .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
          .join(" ")
      : ""
  const areaPath =
    plotted.length > 1
      ? `${linePath} L ${plotted[plotted.length - 1].x} ${PLOT_BOTTOM} L ${plotted[0].x} ${PLOT_BOTTOM} Z`
      : ""

  const assessmentsHome = workspaceRoutes.mockTests.home(workspaceSlug)
  const attemptHistoryHref = `${assessmentsHome}?tab=attempts`

  return (
    <section
      aria-labelledby="test-trajectory-heading"
      className="overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2
            id="test-trajectory-heading"
            className="font-heading text-base font-semibold text-foreground"
          >
            Test Trajectory
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Recent evaluated scores and quick answer review.
          </p>
        </div>

        {hasAssessments ? (
          <Link
            href={attemptHistoryHref}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground motion-reduce:transition-none"
          >
            <span>All tests</span>
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            <NavigationLinkFeedback />
          </Link>
        ) : null}
      </div>

      {pendingSubmission ? (
        <Link
          href={workspaceRoutes.mockTests.analysis(
            workspaceSlug,
            pendingSubmission.id
          )}
          className="flex items-center justify-between gap-3 border-b border-border bg-brand-amber-soft px-5 py-3 text-xs text-brand-amber-ink transition-opacity hover:opacity-90 motion-reduce:transition-none"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <ClockIcon className="size-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate font-semibold">{pendingSubmission.title}</p>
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

      {attempts.length > 0 && selectedAttempt ? (
        <>
          {/* Integrated 3-column summary strip (no nested card) */}
          <div className="grid grid-cols-3 divide-x divide-border border-b border-border bg-muted/20 text-center">
            <div className="px-2 py-2.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                Average
              </p>
              <p className="mt-0.5 font-heading text-lg font-semibold text-foreground tabular-nums">
                {stats.avgPercent !== null ? `${stats.avgPercent}%` : "—"}
              </p>
            </div>
            <div className="px-2 py-2.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                Best
              </p>
              <p className="mt-0.5 font-heading text-lg font-semibold text-foreground tabular-nums">
                {stats.bestPercent !== null ? `${stats.bestPercent}%` : "—"}
              </p>
            </div>
            <div className="px-2 py-2.5">
              <p className="text-[11px] font-medium text-muted-foreground">
                Attempts
              </p>
              <p className="mt-0.5 font-heading text-lg font-semibold text-foreground tabular-nums">
                {stats.attemptCount}
              </p>
            </div>
          </div>

          {plotted.length > 1 ? (
            <div className="px-5 pt-4 pb-3">
              <svg
                viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                className="h-28 w-full overflow-visible"
                role="img"
                aria-label={`Score trajectory across last ${attempts.length} evaluated attempts`}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--brand-violet)"
                      stopOpacity="0.22"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--brand-violet)"
                      stopOpacity="0.01"
                    />
                  </linearGradient>
                </defs>

                {[
                  { y: PLOT_TOP, label: maxAxisLabel },
                  { y: (PLOT_TOP + PLOT_BOTTOM) / 2, label: "50%" },
                  { y: PLOT_BOTTOM, label: minAxisLabel },
                ].map((tick) => (
                  <g key={tick.y}>
                    <text
                      x={0}
                      y={tick.y + 3}
                      className="fill-muted-foreground font-mono text-[9px]"
                    >
                      {tick.label}
                    </text>
                    <line
                      x1={PLOT_LEFT}
                      x2={PLOT_RIGHT}
                      y1={tick.y}
                      y2={tick.y}
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                  </g>
                ))}

                <path d={areaPath} fill={`url(#${gradientId})`} />
                <path
                  d={linePath}
                  fill="none"
                  stroke="var(--brand-violet)"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {plotted.map((point) => {
                  const isSelected = point.attempt.id === selectedAttempt.id
                  return (
                    <g
                      key={point.attempt.id}
                      onClick={() => setSelectedAttemptId(point.attempt.id)}
                      className="cursor-pointer"
                    >
                      {isSelected ? (
                        <circle
                          cx={point.x}
                          cy={point.y}
                          r={8.5}
                          fill="none"
                          stroke="var(--brand-violet)"
                          strokeOpacity="0.4"
                          strokeWidth="2"
                        />
                      ) : null}
                      <circle
                        cx={point.x}
                        cy={point.y}
                        r={isSelected ? 5 : 4}
                        fill={
                          point.isLowScore
                            ? "var(--destructive)"
                            : "var(--brand-violet)"
                        }
                        stroke="var(--card)"
                        strokeWidth="2"
                      />
                    </g>
                  )
                })}
              </svg>

              {/* X-axis date & percentage point selectors */}
              <div
                className="mt-1 grid gap-1"
                style={{
                  gridTemplateColumns: `repeat(${plotted.length}, minmax(0, 1fr))`,
                }}
                role="group"
                aria-label="Select evaluated attempt"
              >
                {plotted.map((point) => {
                  const isSelected = point.attempt.id === selectedAttempt.id
                  return (
                    <button
                      key={point.attempt.id}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`Select ${point.attempt.title}: ${point.displayPercent}%`}
                      onClick={() => setSelectedAttemptId(point.attempt.id)}
                      className={cn(
                        "flex min-h-9 flex-col items-center justify-center rounded-md px-1 py-1 text-center transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                        isSelected
                          ? "bg-brand-violet-soft font-semibold text-brand-violet-ink"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                      )}
                    >
                      <span className="font-mono text-[11px] leading-tight tabular-nums">
                        {point.displayPercent}%
                      </span>
                      <span className="truncate text-[10px] leading-tight opacity-80">
                        {point.shortDate}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          ) : (
            <p className="px-5 pt-3.5 text-xs text-muted-foreground">
              One evaluated attempt recorded. Complete another test to compare
              progress over time.
            </p>
          )}

          {/* Divider-separated Attempt Inspector band */}
          <div
            data-testid="selected-attempt-inspector"
            className="mt-3 border-t border-border bg-muted/15 px-5 py-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  {formatAttemptDate(
                    selectedAttempt.evaluatedAt ?? selectedAttempt.startedAt
                  )}
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-foreground">
                  {selectedAttempt.title}
                </p>
              </div>
              <Badge
                variant="secondary"
                className={cn(
                  "shrink-0 rounded-full font-mono text-xs tabular-nums",
                  selectedAttempt.percentage !== null &&
                    selectedAttempt.percentage < 40
                    ? "bg-destructive/10 text-destructive"
                    : "bg-brand-violet-soft text-brand-violet-ink"
                )}
              >
                {selectedAttempt.percentage !== null
                  ? `${Math.round(selectedAttempt.percentage)}%`
                  : "Evaluated"}
              </Badge>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  <AttemptScoreValue
                    score={selectedAttempt.score}
                    maxScore={selectedAttempt.maxScore}
                  />
                </span>
                {selectedAttempt.correctCount !== null &&
                selectedAttempt.incorrectCount !== null ? (
                  <span className="font-mono tabular-nums">
                    · {selectedAttempt.correctCount} right /{" "}
                    {selectedAttempt.incorrectCount} wrong
                  </span>
                ) : null}
              </div>

              <Link
                href={selectedAttempt.href}
                className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-brand-violet-ink transition-colors hover:bg-brand-violet-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
              >
                <span>View analysis</span>
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                <NavigationLinkFeedback />
              </Link>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-3 px-5 py-6">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <BarChart3Icon className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-medium text-foreground">
                No evaluated tests yet
              </p>
              <p className="text-xs text-muted-foreground">
                Finish an assessment or draft a targeted practice mock to plot
                your score trend.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onSelectCustomMock ? (
              <Button
                type="button"
                size="sm"
                onClick={onSelectCustomMock}
                className="min-h-9 gap-1.5 rounded-full"
              >
                <SparklesIcon className="size-3.5" aria-hidden="true" />
                <span>Custom Mock in AI Assistant</span>
              </Button>
            ) : null}
            {hasAssessments ? (
              <Link
                href={assessmentsHome}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-9 rounded-full"
                )}
              >
                Open Assessments
                <NavigationLinkFeedback />
              </Link>
            ) : (
              <Link
                href={workspaceRoutes.tools.detail("mock-tests")}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-9 rounded-full"
                )}
              >
                Explore Mock Tests
                <NavigationLinkFeedback />
              </Link>
            )}
          </div>
        </div>
      )}

      {hasAssessments ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-xs">
          <Link
            href={workspaceRoutes.mockTests.questions(workspaceSlug)}
            className="font-medium text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none"
          >
            Question bank
            <NavigationLinkFeedback />
          </Link>
          <Link
            href={attemptHistoryHref}
            className="font-medium text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none"
          >
            Attempt history
            <NavigationLinkFeedback />
          </Link>
        </div>
      ) : null}
    </section>
  )
}
