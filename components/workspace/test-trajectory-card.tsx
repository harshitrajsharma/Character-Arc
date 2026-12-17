"use client"

import { useId, useState } from "react"
import Link from "next/link"
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BarChart3Icon,
  ClockIcon,
  SparklesIcon,
} from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { AttemptScoreValue } from "@/components/tools/mock-tests/attempt-presentation"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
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
  isLowScore: boolean
}

const CHART_WIDTH = 360
const CHART_HEIGHT = 124
const PLOT_LEFT = 18
const PLOT_RIGHT = 342
const PLOT_TOP = 16
const PLOT_BOTTOM = 104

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
    <Card className="border-border/80 bg-card shadow-xs">
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border/70 pb-4">
        <div className="min-w-0">
          <CardTitle className="font-heading text-base font-semibold">
            Test Trajectory
          </CardTitle>
          <CardDescription>
            Recent evaluated mock test performance and review shortcuts.
          </CardDescription>
        </div>

        {hasAssessments ? (
          <Link
            href={attemptHistoryHref}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground motion-reduce:transition-none"
          >
            <span>All tests</span>
            <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
            <NavigationLinkFeedback />
          </Link>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {pendingSubmission ? (
          <Link
            href={workspaceRoutes.mockTests.analysis(
              workspaceSlug,
              pendingSubmission.id
            )}
            className="flex items-center justify-between gap-3 rounded-xl border border-brand-amber-line bg-brand-amber-soft px-3.5 py-2.5 text-xs text-brand-amber-ink transition-opacity hover:opacity-90 motion-reduce:transition-none"
          >
            <div className="flex min-w-0 items-center gap-2">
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

        {attempts.length > 0 && selectedAttempt ? (
          <>
            {/* 3-column KPI strip */}
            <div className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border/70 bg-surface-inset/50 text-center">
              <div className="px-2 py-2.5">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Avg Score
                </p>
                <p className="mt-0.5 font-mono text-base font-bold text-foreground tabular-nums">
                  {stats.avgPercent !== null ? `${stats.avgPercent}%` : "—"}
                </p>
              </div>
              <div className="px-2 py-2.5">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Best
                </p>
                <p className="mt-0.5 font-mono text-base font-bold text-foreground tabular-nums">
                  {stats.bestPercent !== null ? `${stats.bestPercent}%` : "—"}
                </p>
              </div>
              <div className="px-2 py-2.5">
                <p className="text-[11px] font-medium text-muted-foreground">
                  Attempts
                </p>
                <p className="mt-0.5 font-mono text-base font-bold text-foreground tabular-nums">
                  {stats.attemptCount}
                </p>
              </div>
            </div>

            {/* Interactive SVG trajectory graph */}
            <div className="space-y-2">
              <svg
                viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                className="h-32 w-full overflow-visible rounded-xl border border-border/60 bg-surface-inset/30 px-1"
                role="img"
                aria-label={`Score trajectory across last ${attempts.length} evaluated attempts`}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--brand-violet)"
                      stopOpacity="0.24"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--brand-violet)"
                      stopOpacity="0.02"
                    />
                  </linearGradient>
                </defs>

                {[PLOT_TOP, (PLOT_TOP + PLOT_BOTTOM) / 2, PLOT_BOTTOM].map(
                  (lineY) => (
                    <line
                      key={lineY}
                      x1={PLOT_LEFT}
                      x2={PLOT_RIGHT}
                      y1={lineY}
                      y2={lineY}
                      stroke="var(--border)"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                  )
                )}

                {areaPath ? (
                  <path d={areaPath} fill={`url(#${gradientId})`} />
                ) : null}

                {linePath ? (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="var(--brand-violet)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null}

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
                          r={9}
                          fill="none"
                          stroke="var(--foreground)"
                          strokeOpacity="0.35"
                          strokeWidth="2"
                        />
                      ) : null}
                      <circle
                        cx={point.x}
                        cy={point.y}
                        r={isSelected ? 5.5 : 4.5}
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

              {/* Accessible point selector pills (works on keyboard & touch) */}
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Select attempt data point"
              >
                {plotted.map((point, index) => {
                  const isSelected = point.attempt.id === selectedAttempt.id
                  return (
                    <button
                      key={point.attempt.id}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`Select ${point.attempt.title}: ${point.displayPercent}%`}
                      onClick={() => setSelectedAttemptId(point.attempt.id)}
                      className={cn(
                        "inline-flex min-h-8 items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none",
                        isSelected
                          ? "border-brand-violet-line bg-brand-violet-soft font-semibold text-brand-violet-ink"
                          : "border-border/70 bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 rounded-full",
                          point.isLowScore
                            ? "bg-destructive"
                            : "bg-brand-violet"
                        )}
                      />
                      <span>#{index + 1}</span>
                      <span>{point.displayPercent}%</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Selected Attempt Inspector card */}
            <div
              data-testid="selected-attempt-inspector"
              className="rounded-xl border border-border/80 bg-surface-inset/50 p-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    {formatAttemptDate(
                      selectedAttempt.evaluatedAt ?? selectedAttempt.startedAt
                    )}
                  </p>
                  <p className="truncate text-sm font-semibold text-foreground">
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

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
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
                  className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-violet-ink transition-colors hover:bg-brand-violet-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
                >
                  <span>View analysis</span>
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  <NavigationLinkFeedback />
                </Link>
              </div>
            </div>
          </>
        ) : (
          <Empty variant="compact" className="py-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BarChart3Icon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle className="text-base">
                No evaluated tests yet
              </EmptyTitle>
              <EmptyDescription>
                Complete an assessment or generate a focused mock with AI to
                track your accuracy trend.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center gap-2">
              {onSelectCustomMock ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={onSelectCustomMock}
                  className="min-h-9 gap-1.5"
                >
                  <SparklesIcon className="size-3.5" aria-hidden="true" />
                  <span>Custom Mock in AI Co-Pilot</span>
                </Button>
              ) : null}
              {hasAssessments ? (
                <Link
                  href={assessmentsHome}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "min-h-9"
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
                    "min-h-9"
                  )}
                >
                  Explore Mock Tests
                  <NavigationLinkFeedback />
                </Link>
              )}
            </EmptyContent>
          </Empty>
        )}

        {hasAssessments ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs">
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
      </CardContent>
    </Card>
  )
}
