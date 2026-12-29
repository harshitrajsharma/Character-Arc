"use client"

import { BookmarkCheckIcon, TagIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
  formatQuestionSourceBadge,
  type QuestionMetadata,
} from "@/lib/tools/mock-tests/question-metadata"
import { cn } from "@/lib/utils"

/** Compact provenance badge (PYQ / source label) and subtle tag pills. */
export function QuestionSourceTags({
  metadata,
  maxTags = 3,
  className,
}: {
  metadata?: QuestionMetadata | null
  maxTags?: number
  className?: string
}) {
  const sourceBadge = formatQuestionSourceBadge(metadata?.source)
  const tags = metadata?.tags ?? []
  if (!sourceBadge && tags.length === 0) return null

  const isPyq = Boolean(metadata?.source?.isPyq)
  const visibleTags = tags.slice(0, maxTags)
  const hiddenCount = Math.max(0, tags.length - visibleTags.length)

  return (
    <div
      className={cn("flex min-w-0 flex-wrap items-center gap-1.5", className)}
      data-question-source-tags=""
    >
      {sourceBadge ? (
        <Badge
          variant="outline"
          className={cn(
            "h-auto min-h-6 max-w-full items-start rounded-lg px-2.5 py-1.5 text-left leading-snug whitespace-normal",
            isPyq
              ? "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
              : "text-muted-foreground"
          )}
        >
          <BookmarkCheckIcon className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{sourceBadge}</span>
        </Badge>
      ) : null}
      {visibleTags.map((tag) => (
        <Badge
          key={tag}
          variant="secondary"
          className="h-auto max-w-full bg-muted py-0.5 font-normal whitespace-normal text-muted-foreground"
        >
          <TagIcon aria-hidden="true" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{tag}</span>
        </Badge>
      ))}
      {hiddenCount > 0 ? (
        <span className="text-xs text-muted-foreground tabular-nums">
          +{hiddenCount}
        </span>
      ) : null}
    </div>
  )
}
