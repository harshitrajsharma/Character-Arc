"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowRightIcon, CheckIcon, ListChecksIcon } from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { buttonVariants } from "@/components/ui/button"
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
    <section
      aria-labelledby="study-queue-heading"
      className="overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h2
            id="study-queue-heading"
            className="font-heading text-base font-semibold text-foreground"
          >
            Today&apos;s Study Queue
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Next priority actions from recent scores, weak areas, and syllabus.
          </p>
        </div>

        {items.length > 0 ? (
          <span
            className={cn(
              "shrink-0 font-mono text-xs tabular-nums",
              allComplete
                ? "rounded-full bg-success-soft px-2.5 py-0.5 font-medium text-success-ink"
                : "pt-0.5 text-muted-foreground"
            )}
          >
            {completedCount}/{items.length} done
          </span>
        ) : null}
      </div>

      {items.length > 0 ? (
        <ul className="divide-y divide-border">
          {items.map((item) => {
            const checked = Boolean(checkedIds[item.id])
            const stageStyle = COCKPIT_STAGE_STYLES[item.stage]
            return (
              <li
                key={item.id}
                className="flex items-start gap-2.5 px-4 py-3.5 transition-colors hover:bg-muted/35 sm:items-center sm:px-5 motion-reduce:transition-none"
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
                  className="-ml-1 flex size-10 shrink-0 items-center justify-center rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-9"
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

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
                        stageStyle.pillClass
                      )}
                    >
                      {item.stage}
                    </span>
                    <p
                      className={cn(
                        "line-clamp-2 text-sm leading-snug font-medium text-foreground sm:line-clamp-1",
                        checked && "text-muted-foreground line-through"
                      )}
                    >
                      {item.title}
                    </p>
                  </div>
                  <p className="line-clamp-1 text-xs text-muted-foreground">
                    {item.meta}
                  </p>
                </div>

                <Link
                  href={item.href}
                  aria-label={`Open ${item.title}`}
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" }),
                    "min-h-9 shrink-0 gap-1 rounded-full px-2.5 text-xs motion-reduce:transition-none"
                  )}
                >
                  <span>Open</span>
                  <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  <NavigationLinkFeedback />
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <ListChecksIcon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                Queue is clear
              </p>
              <p className="text-xs text-muted-foreground">
                Add syllabus topics or finish a test to populate study steps.
              </p>
            </div>
          </div>
          {activeExamId ? (
            <Link
              href={workspaceRoutes.examPrep.exam(workspaceSlug, activeExamId)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "min-h-9 rounded-full"
              )}
            >
              Open syllabus
              <NavigationLinkFeedback />
            </Link>
          ) : null}
        </div>
      )}
    </section>
  )
}
