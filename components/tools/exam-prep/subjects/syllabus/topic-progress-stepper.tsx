"use client"

import {
  CircleCheckIcon,
  MinusIcon,
  PlusIcon,
  SparklesIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import type { SyllabusStage } from "./syllabus-model"

type TopicProgressStepperProps = {
  className?: string
  stage: Exclude<SyllabusStage, "learning">
  count: number
  required: number
  pending: boolean
  locked?: boolean
  minCount?: number
  maxCount?: number
  newlyAddedFromCount?: number
  decreaseDisabledHint?: string
  increaseDisabledHint?: string
  onChange: (count: number) => void
}

export function TopicProgressStepper({
  className,
  stage,
  count,
  required,
  pending,
  locked = false,
  minCount = 0,
  maxCount = 100,
  newlyAddedFromCount,
  decreaseDisabledHint,
  increaseDisabledHint,
  onChange,
}: TopicProgressStepperProps) {
  const targetMet = count >= required
  const isOverachieving = count > required
  const controlsDisabled = locked
  const lockHint = "Mark the topic as learned before recording progress."
  const decreaseDisabled = controlsDisabled || count <= minCount
  const increaseDisabled = controlsDisabled || count >= maxCount

  return (
    <div
      className={cn("flex shrink-0 items-center gap-1.5", className)}
      role="group"
      aria-label={`${stage} progress: ${count} completed, target ${required}${
        locked ? `; ${lockHint}` : ""
      }`}
      aria-busy={pending}
    >
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className="size-11 sm:size-9"
        disabled={decreaseDisabled}
        title={
          locked
            ? lockHint
            : count <= minCount
              ? decreaseDisabledHint
              : undefined
        }
        onClick={() => onChange(count - 1)}
        aria-label={`Decrease ${stage} progress`}
      >
        <MinusIcon />
      </Button>
      {pending ? (
        <span role="status" className="sr-only">
          Saving progress…
        </span>
      ) : null}

      {isOverachieving ? (
        <Badge
          variant="outline"
          className="min-w-12 border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
          aria-label={`${count} total ${stage} completions`}
        >
          <SparklesIcon />
          {count}
        </Badge>
      ) : (
        <div
          className="flex min-w-20 flex-col items-center gap-1"
          aria-hidden="true"
        >
          <div className="flex items-center gap-1">
            {Array.from({ length: required }, (_, index) => {
              const isFilled = index < count
              const isNewlyAdded =
                isFilled &&
                newlyAddedFromCount !== undefined &&
                count > newlyAddedFromCount &&
                index >= newlyAddedFromCount
              return (
                <span
                  key={index}
                  className={cn(
                    "h-1.5 w-3 rounded-full bg-muted transition-[background-color,transform] duration-200",
                    isFilled && "scale-y-125 bg-brand-violet",
                    isNewlyAdded && "bg-success ring-2 ring-success/25"
                  )}
                />
              )
            })}
          </div>
          <span
            className={cn(
              "flex items-center gap-1 text-xs text-muted-foreground tabular-nums",
              targetMet && "font-medium text-success-ink"
            )}
          >
            {targetMet ? <CircleCheckIcon className="size-3" /> : null}
            {count}/{required}
          </span>
        </div>
      )}

      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className={cn(
          "size-11 sm:size-9",
          targetMet &&
            "border-success-line bg-success-soft text-success-ink hover:bg-success-soft"
        )}
        disabled={increaseDisabled}
        title={
          locked
            ? lockHint
            : count >= maxCount
              ? increaseDisabledHint
              : undefined
        }
        onClick={() => onChange(count + 1)}
        aria-label={`Increase ${stage} progress`}
      >
        <PlusIcon />
      </Button>
    </div>
  )
}
