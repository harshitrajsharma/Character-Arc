"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowUpRightIcon, CheckIcon, ListChecksIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { cn } from "@/lib/utils"
import type { CockpitStudyQueueItem } from "@/lib/workspaces/workspace-home-cockpit"
import { COCKPIT_STAGE_STYLES } from "./cockpit-stage-styles"

export function StudyQueueCard({
  workspaceSlug,
  activeExamId,
  items,
  initialCheckedIds,
}: {
  workspaceSlug: string
  activeExamId: string | null
  items: readonly CockpitStudyQueueItem[]
  initialCheckedIds?: Record<string, boolean>
}) {
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>(
    initialCheckedIds ?? {}
  )

  const completedCount = items.filter((item) => checkedIds[item.id]).length
  const allComplete = items.length > 0 && completedCount === items.length

  function toggleItem(id: string) {
    setCheckedIds((current) => ({ ...current, [id]: !current[id] }))
  }

  return (
    <Card className="border-border/80 bg-card shadow-xs">
      <CardHeader className="flex flex-row items-start justify-between gap-3 border-b border-border/70 pb-4">
        <div className="min-w-0">
          <CardTitle className="font-heading text-base font-semibold">
            Today&apos;s Study Queue
          </CardTitle>
          <CardDescription>
            Next highest-leverage actions from recent scores, weak topics, and
            syllabus order.
          </CardDescription>
        </div>

        {items.length > 0 ? (
          <Badge
            variant="secondary"
            className={cn(
              "shrink-0 rounded-full font-mono text-xs tabular-nums",
              allComplete && "bg-success-soft text-success-ink"
            )}
          >
            {completedCount}/{items.length} done
          </Badge>
        ) : null}
      </CardHeader>

      <CardContent className="p-0">
        {items.length > 0 ? (
          <ul className="divide-y divide-border/70">
            {items.map((item) => {
              const checked = Boolean(checkedIds[item.id])
              const stageStyle = COCKPIT_STAGE_STYLES[item.stage]
              return (
                <li
                  key={item.id}
                  className="flex items-center gap-2.5 px-4 py-3 transition-colors hover:bg-muted/30 sm:px-5 motion-reduce:transition-none"
                >
                  <button
                    type="button"
                    aria-pressed={checked}
                    aria-label={
                      checked
                        ? `Mark ${item.title} not done`
                        : `Mark ${item.title} done`
                    }
                    onClick={() => toggleItem(item.id)}
                    className="flex size-11 shrink-0 items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-9"
                  >
                    <span
                      className={cn(
                        "flex size-5 items-center justify-center rounded-md border transition-colors motion-reduce:transition-none",
                        checked
                          ? "border-success bg-success text-success-foreground"
                          : "border-border bg-background hover:border-foreground/40"
                      )}
                    >
                      {checked ? (
                        <CheckIcon className="size-3.5" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          stageStyle.pillClass
                        )}
                      >
                        {item.stage}
                      </span>
                      <p
                        className={cn(
                          "truncate text-sm font-medium text-foreground",
                          checked && "text-muted-foreground line-through"
                        )}
                      >
                        {item.title}
                      </p>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {item.meta}
                    </p>
                  </div>

                  <Link
                    href={item.href}
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "sm" }),
                      "min-h-9 shrink-0 gap-1 px-2.5 text-xs motion-reduce:transition-none"
                    )}
                  >
                    <span>Open</span>
                    <ArrowUpRightIcon
                      className="size-3.5"
                      aria-hidden="true"
                    />
                    <NavigationLinkFeedback />
                  </Link>
                </li>
              )
            })}
          </ul>
        ) : (
          <Empty variant="compact" className="py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ListChecksIcon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle className="text-base">Queue is clear</EmptyTitle>
              <EmptyDescription>
                Add topics to your exam syllabus or complete a practice test to
                generate personalized study steps.
              </EmptyDescription>
            </EmptyHeader>
            {activeExamId ? (
              <Link
                href={workspaceRoutes.examPrep.exam(
                  workspaceSlug,
                  activeExamId
                )}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-9 motion-reduce:transition-none"
                )}
              >
                Open exam syllabus
                <NavigationLinkFeedback />
              </Link>
            ) : null}
          </Empty>
        )}
      </CardContent>
    </Card>
  )
}
