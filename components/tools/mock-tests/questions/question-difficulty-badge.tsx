"use client"

import { Badge } from "@/components/ui/badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { getQuestionDifficultyMeta } from "@/lib/tools/mock-tests/question-difficulty"
import { cn } from "@/lib/utils"

export function QuestionDifficultyBadge({
  level,
  className,
}: {
  level: number | null | undefined
  className?: string
}) {
  const meta = getQuestionDifficultyMeta(level)
  if (!meta) return null

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            variant="outline"
            tabIndex={0}
            className={cn("cursor-help", meta.badgeClassName, className)}
          />
        }
      >
        {meta.label}
      </TooltipTrigger>
      <TooltipContent>{meta.description}</TooltipContent>
    </Tooltip>
  )
}
