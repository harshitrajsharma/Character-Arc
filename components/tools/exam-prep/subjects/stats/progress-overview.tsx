"use client"

import { Badge, badgeVariants } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import type { SubjectWithRelations } from "@/types/progressapp/domain"
import { calculateSubjectProgress } from "@/lib/tools/exam-prep/calculations/progress"
import { progressVariants } from "../shared-styles"

function CategoryProgress({
  title,
  data,
  variant,
}: {
  title: string
  data: {
    value: number
    completed: number
    total: number
    completedReps?: number
    targetReps?: number
    touchedTopics?: number
    notRequired?: boolean
  }
  variant: keyof typeof progressVariants
}) {
  const theme = progressVariants[variant]
  const progressColor = cn(
    "h-1.5 rounded-full shadow-sm transition-all duration-500 motion-reduce:transition-none md:h-2",
    data.value < 30 && theme.low,
    data.value >= 30 && data.value < 70 && theme.medium,
    data.value >= 70 && theme.high
  )
  const hasSegmentedReps =
    !data.notRequired &&
    (variant === "revision" || variant === "practice") &&
    data.completedReps !== undefined &&
    data.targetReps !== undefined &&
    data.touchedTopics !== undefined

  const tooltipCopy = hasSegmentedReps
    ? variant === "revision"
      ? `${data.completedReps} of ${data.targetReps} revision reps done (${data.value}%). ${data.touchedTopics} of ${data.total} topics revised at least once · ${data.completed} at full target.`
      : `${data.completedReps} of ${data.targetReps} practice sets done (${data.value}%). ${data.touchedTopics} of ${data.total} topics practiced at least once · ${data.completed} at full target.`
    : null

  const triggerAriaLabel = hasSegmentedReps
    ? variant === "revision"
      ? `${data.completedReps} of ${data.targetReps} revision reps done, ${data.touchedTopics} of ${data.total} topics revised at least once`
      : `${data.completedReps} of ${data.targetReps} practice sets done, ${data.touchedTopics} of ${data.total} topics practiced at least once`
    : undefined

  return (
    <div className="min-w-0 space-y-1.5 rounded-lg p-1 md:p-2">
      <div className="flex min-w-0 items-center justify-between gap-1.5">
        <span className="truncate text-xs font-semibold text-foreground md:text-sm">
          {title}
        </span>
        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          {hasSegmentedReps && tooltipCopy ? (
            <Tooltip>
              <TooltipTrigger
                type="button"
                aria-label={triggerAriaLabel}
                className={cn(
                  badgeVariants({ variant: "secondary" }),
                  "cursor-help gap-0 px-1.5 py-0 text-[10px] font-medium whitespace-nowrap tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:px-2 md:py-0.5 md:text-xs",
                  theme.badge
                )}
              >
                <span className="font-medium">
                  {data.completedReps}/{data.targetReps}
                </span>
                <span
                  aria-hidden="true"
                  className="mx-1 inline-block h-2.5 w-px bg-current/25 align-middle"
                />
                <span className="opacity-75">
                  {data.touchedTopics}/{data.total}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                <p className="max-w-64 text-xs leading-relaxed">
                  {tooltipCopy}
                </p>
              </TooltipContent>
            </Tooltip>
          ) : (
            <Badge
              variant="secondary"
              className={cn(
                "px-1.5 py-0 text-[10px] font-medium whitespace-nowrap tabular-nums transition-colors motion-reduce:transition-none md:px-2 md:py-0.5 md:text-xs",
                theme.badge
              )}
            >
              {data.notRequired
                ? "Not required"
                : `${data.completed}/${data.total}`}
            </Badge>
          )}
        </div>
      </div>

      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted md:h-2">
        {[25, 50, 75].map((milestone) => (
          <div
            key={milestone}
            className="absolute top-0 bottom-0 w-px bg-muted-foreground/20"
            style={{ left: `${milestone}%` }}
          />
        ))}
        <div
          role="progressbar"
          aria-label={`${title} progress`}
          aria-valuenow={data.value}
          aria-valuemin={0}
          aria-valuemax={100}
          className={progressColor}
          style={{
            width: `${data.value}%`,
            transform: `translateX(${data.value === 0 ? "-100%" : "0"})`,
          }}
        />
      </div>

      <div className="flex items-center justify-between text-[10px] md:text-xs">
        <span
          className={cn(
            "font-medium transition-colors",
            data.value >= 70 && theme.text
          )}
        >
          {data.notRequired
            ? "Excluded by settings"
            : `${data.value}% complete`}
        </span>
        {!data.notRequired && data.value < 100 && (
          <span className="hidden text-muted-foreground md:block">
            {100 - data.value}% to go
          </span>
        )}
      </div>
    </div>
  )
}

export function ProgressOverview({
  subject,
}: {
  subject: SubjectWithRelations
}) {
  const progress = calculateSubjectProgress(subject)
  const overall = Math.round(progress.overall)

  const progressData = {
    categories: {
      learning: {
        value: Math.round(progress.learning),
        completed: progress.stats.learning.completedTopics,
        total: progress.stats.learning.totalTopics,
      },
      revision: {
        value: Math.round(progress.revision),
        completed: progress.stats.revision.completedTopics,
        total: progress.stats.revision.totalTopics,
        completedReps: progress.stats.revision.completedReps,
        targetReps: progress.stats.revision.targetReps,
        touchedTopics: progress.stats.revision.touchedTopics,
      },
      practice: {
        value: Math.round(progress.practice),
        completed: progress.stats.practice.completedTopics,
        total: progress.stats.practice.totalTopics,
        completedReps: progress.stats.practice.completedReps,
        targetReps: progress.stats.practice.targetReps,
        touchedTopics: progress.stats.practice.touchedTopics,
      },
      test: {
        value: Math.round(progress.test),
        completed: progress.testEvidence.completedRecords,
        total: progress.testEvidence.targetRecords,
        notRequired: progress.testEvidence.targetRecords === 0,
      },
    },
  }

  return (
    <TooltipProvider>
      <Card className="border border-muted p-3 md:p-4">
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground md:text-base">
              Overall Progress
            </h2>
            <div className="flex items-center gap-1.5 md:gap-2">
              <span className="text-xs font-medium text-foreground md:text-sm">
                {overall}%
              </span>
            </div>
          </div>
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted md:h-2">
            {[25, 50, 75].map((milestone) => (
              <div
                key={milestone}
                className="absolute top-0 bottom-0 w-px bg-muted-foreground/20"
                style={{ left: `${milestone}%` }}
              />
            ))}
            <div
              role="progressbar"
              aria-label="Overall progress"
              aria-valuenow={overall}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 rounded-full bg-foreground shadow-sm transition-all duration-500 motion-reduce:transition-none md:h-2"
              style={{
                width: `${overall}%`,
                transform: `translateX(${overall === 0 ? "-100%" : "0"})`,
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <CategoryProgress
            title="Learning"
            data={progressData.categories.learning}
            variant="learning"
          />
          <CategoryProgress
            title="Revision"
            data={progressData.categories.revision}
            variant="revision"
          />
          <CategoryProgress
            title="Practice"
            data={progressData.categories.practice}
            variant="practice"
          />
          <CategoryProgress
            title="Test"
            data={progressData.categories.test}
            variant="test"
          />
        </div>
      </div>
      </Card>
    </TooltipProvider>
  )
}
