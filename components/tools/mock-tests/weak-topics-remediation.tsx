"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import {
  ArrowRightIcon,
  CheckIcon,
  CheckCheckIcon,
  FlameIcon,
  Loader2Icon,
  PlusIcon,
  SparklesIcon,
  TargetIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableFooter,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { queueTopicsForRevisionAction } from "@/lib/tools/mock-tests/actions/remediation-actions"
import type { WeakTopicItem } from "@/lib/tools/definitions/mock-tests/calculations/analysis"

interface WeakTopicsRemediationProps {
  workspaceSlug: string
  weakTopics: WeakTopicItem[]
  attemptId?: string
}

function clampMastery(proficiency: number): number {
  const safe = Number.isFinite(proficiency) ? proficiency : 0
  return Math.max(0, Math.min(100, Math.round(safe)))
}

function formatBlockTypeLabel(blockTypeKey?: string | null): string | null {
  if (!blockTypeKey) return null
  if (blockTypeKey === "exam-prep.topic") return "Study Topic"
  if (blockTypeKey === "exam-prep.chapter") return "Chapter"
  if (blockTypeKey === "exam-prep.subject") return "Subject"
  const rawSuffix = blockTypeKey.includes(".")
    ? blockTypeKey.slice(blockTypeKey.lastIndexOf(".") + 1)
    : blockTypeKey
  const cleaned = rawSuffix.replace(/[_-]+/g, " ").trim()
  if (!cleaned) return null
  return cleaned.replace(/\b\w/g, (char) => char.toUpperCase())
}

function isQueueableTopic(topic: WeakTopicItem): boolean {
  return !topic.blockTypeKey || topic.blockTypeKey === "exam-prep.topic"
}

export function WeakTopicsRemediation({
  workspaceSlug,
  weakTopics,
  attemptId,
}: WeakTopicsRemediationProps) {
  const [queuedTopics, setQueuedTopics] = useState<Record<string, boolean>>(
    () => {
      const initial: Record<string, boolean> = {}
      for (const topic of weakTopics ?? []) {
        if (topic.isQueuedForRevision) initial[topic.blockId] = true
      }
      return initial
    }
  )
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({})
  const [isPending, startTransition] = useTransition()
  const [filterMode, setFilterMode] = useState<"ALL" | "HIGH_YIELD">("ALL")

  const highYieldCount = useMemo(() => {
    return (weakTopics ?? []).filter((t) => clampMastery(t.proficiency) < 40)
      .length
  }, [weakTopics])

  const displayedTopics = useMemo(() => {
    if (!weakTopics) return []
    if (filterMode === "HIGH_YIELD") {
      return weakTopics.filter((t) => clampMastery(t.proficiency) < 40)
    }
    return weakTopics
  }, [weakTopics, filterMode])

  const queueableTopics = useMemo(() => {
    return (weakTopics ?? []).filter(isQueueableTopic)
  }, [weakTopics])

  const unqueuedIds = useMemo(() => {
    return queueableTopics
      .filter((t) => !(queuedTopics[t.blockId] || t.isQueuedForRevision))
      .map((t) => t.blockId)
  }, [queueableTopics, queuedTopics])

  const allQueued = useMemo(() => {
    if (queueableTopics.length === 0) return true
    return unqueuedIds.length === 0
  }, [queueableTopics, unqueuedIds])

  const queuedCount = useMemo(() => {
    return queueableTopics.filter((t) =>
      Boolean(queuedTopics[t.blockId] || t.isQueuedForRevision)
    ).length
  }, [queueableTopics, queuedTopics])

  if (!weakTopics || weakTopics.length === 0) return null

  const isBatchPending =
    isPending && unqueuedIds.length > 0 && unqueuedIds.every((id) => pendingIds[id])

  function handleAddToRevision(topic: WeakTopicItem) {
    if (
      !isQueueableTopic(topic) ||
      queuedTopics[topic.blockId] ||
      topic.isQueuedForRevision ||
      pendingIds[topic.blockId] ||
      isPending
    ) {
      return
    }

    const topicTitle = topic.title || "Topic"
    setPendingIds((prev) => ({ ...prev, [topic.blockId]: true }))

    startTransition(async () => {
      try {
        const result = await queueTopicsForRevisionAction({
          workspaceSlug,
          blockIds: [topic.blockId],
          attemptId,
        })

        if (result.queuedBlockIds.length > 0) {
          setQueuedTopics((prev) => {
            const next = { ...prev }
            for (const id of result.queuedBlockIds) {
              next[id] = true
            }
            return next
          })
        }

        if (result.alreadyQueued) {
          toast.info(`"${topicTitle}" is already queued`, {
            description:
              "This topic is already scheduled for immediate revision in Exam Prep.",
          })
        } else if (result.bumpedTargetBlockIds.includes(topic.blockId)) {
          toast.success(
            `Added +1 revision target & scheduled "${topicTitle}"`,
            {
              description:
                "Revision target increased by 1 and scheduled for immediate revision.",
            }
          )
        } else if (result.queuedBlockIds.includes(topic.blockId)) {
          toast.success(`Scheduled "${topicTitle}" for immediate revision`, {
            description: "Queued in Exam Prep for your next revision session.",
          })
        }
      } catch (error) {
        toast.error("Could not queue topic for revision", {
          description:
            error instanceof Error ? error.message : "Please try again.",
        })
      } finally {
        setPendingIds((prev) => {
          const next = { ...prev }
          delete next[topic.blockId]
          return next
        })
      }
    })
  }

  function handleAddAllToRevision() {
    if (unqueuedIds.length === 0 || isPending) return
    const targetIds = [...unqueuedIds]

    setPendingIds((prev) => {
      const next = { ...prev }
      for (const id of targetIds) {
        next[id] = true
      }
      return next
    })

    startTransition(async () => {
      try {
        const result = await queueTopicsForRevisionAction({
          workspaceSlug,
          blockIds: targetIds,
          attemptId,
        })

        if (result.queuedBlockIds.length > 0) {
          setQueuedTopics((prev) => {
            const next = { ...prev }
            for (const id of result.queuedBlockIds) {
              next[id] = true
            }
            return next
          })
        }

        const alreadyQueuedSet = new Set(result.alreadyQueuedBlockIds)
        const bumpedSet = new Set(result.bumpedTargetBlockIds)
        const bumpedCount = result.bumpedTargetBlockIds.length
        const newlyScheduledCount = result.queuedBlockIds.filter(
          (id) => !alreadyQueuedSet.has(id) && !bumpedSet.has(id)
        ).length

        if (result.alreadyQueued) {
          toast.info("All selected topics are already queued", {
            description:
              "These topics are already scheduled for immediate revision in Exam Prep.",
          })
        } else if (bumpedCount > 0 && newlyScheduledCount > 0) {
          toast.success(
            `Scheduled ${newlyScheduledCount} topic${newlyScheduledCount === 1 ? "" : "s"} & added +1 revision target to ${bumpedCount}`,
            {
              description:
                "All selected topics are scheduled for immediate revision in Exam Prep.",
            }
          )
        } else if (bumpedCount > 0) {
          toast.success(
            `Added +1 revision target & scheduled ${bumpedCount} topic${bumpedCount === 1 ? "" : "s"}`,
            {
              description:
                "Revision targets increased by 1 and scheduled for immediate revision.",
            }
          )
        } else if (result.queuedBlockIds.length > 0) {
          toast.success(
            `Scheduled ${result.queuedBlockIds.length} topic${result.queuedBlockIds.length === 1 ? "" : "s"} for immediate revision`,
            {
              description:
                "Queued in Exam Prep for your next revision session.",
            }
          )
        }
      } catch (error) {
        toast.error("Could not queue topics for revision", {
          description:
            error instanceof Error ? error.message : "Please try again.",
        })
      } finally {
        setPendingIds((prev) => {
          const next = { ...prev }
          for (const id of targetIds) {
            delete next[id]
          }
          return next
        })
      }
    })
  }

  return (
    <section aria-labelledby="weak-topics-title" className="mt-8 space-y-4">
      {/* Header with Title and Actions */}
      <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-brand-amber-ink uppercase">
            <SparklesIcon className="size-3.5" aria-hidden="true" />
            AI-Driven Weak Topic Remediation Bridge
          </div>
          <h2
            id="weak-topics-title"
            className="mt-0.5 font-heading text-xl font-bold text-foreground"
          >
            Targeted Remediation &amp; Revision
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!allQueued && queueableTopics.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isPending}
              onClick={handleAddAllToRevision}
              className="h-7 gap-1 border-border text-xs font-semibold text-foreground hover:bg-muted"
            >
              {isBatchPending ? (
                <>
                  <Loader2Icon
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                  Queuing...
                </>
              ) : (
                <>
                  <CheckCheckIcon
                    className="size-3.5 text-foreground"
                    aria-hidden="true"
                  />
                  Add All to Revision ({unqueuedIds.length})
                </>
              )}
            </Button>
          ) : null}

          <Button
            variant="outline"
            size="xs"
            className="h-7 gap-1 border-border text-xs font-semibold text-foreground hover:bg-muted"
            render={
              <Link href={workspaceRoutes.examPrep.home(workspaceSlug)} />
            }
          >
            Open Exam Prep Study Path
            <ArrowRightIcon className="size-3" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Overview Notice & Priority Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-brand-amber-line bg-brand-amber-soft p-3 text-xs text-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <FlameIcon
            className="size-4 shrink-0 text-brand-amber-ink"
            aria-hidden="true"
          />
          <p className="leading-relaxed text-brand-amber-ink">
            Based on your errors in this mock test, the topics below have
            reduced proficiency scores. Re-practicing these concepts will
            recover lost marks in your next test attempt.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterMode("ALL")}
            className={cn(
              "cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold transition-all motion-reduce:transition-none",
              filterMode === "ALL"
                ? "border border-border bg-background font-bold text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            All ({weakTopics.length})
          </button>
          {highYieldCount > 0 ? (
            <button
              type="button"
              onClick={() => setFilterMode("HIGH_YIELD")}
              className={cn(
                "flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-all motion-reduce:transition-none",
                filterMode === "HIGH_YIELD"
                  ? "border border-destructive/30 bg-destructive/15 font-bold text-destructive shadow-2xs"
                  : "text-muted-foreground hover:text-destructive"
              )}
            >
              High-Yield ({highYieldCount})
            </button>
          ) : null}
        </div>
      </div>

      {/* Structured Remediation Data Table */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow className="border-b border-border hover:bg-transparent">
              <TableHead className="w-[38%] min-w-[220px] text-xs font-semibold text-muted-foreground">
                Deficit Concept / Topic
              </TableHead>
              <TableHead className="min-w-[130px] text-xs font-semibold text-muted-foreground">
                Priority Level
              </TableHead>
              <TableHead className="min-w-[150px] text-xs font-semibold text-muted-foreground">
                Current Mastery
              </TableHead>
              <TableHead className="min-w-[110px] text-xs font-semibold text-muted-foreground">
                Evidence
              </TableHead>
              <TableHead className="min-w-[140px] text-right text-xs font-semibold text-muted-foreground">
                Action
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayedTopics.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  No high-yield deficit topics found under 40% mastery.
                </TableCell>
              </TableRow>
            ) : (
              displayedTopics.map((topic) => {
                const mastery = clampMastery(topic.proficiency)
                const isQueued = Boolean(
                  queuedTopics[topic.blockId] || topic.isQueuedForRevision
                )
                const isRowPending = Boolean(pendingIds[topic.blockId])
                const isHighDeficit = mastery < 40
                const blockTypeLabel = formatBlockTypeLabel(topic.blockTypeKey)
                const queueable = isQueueableTopic(topic)

                return (
                  <TableRow
                    key={topic.blockId}
                    className="border-b border-border/80 transition-colors motion-reduce:transition-none hover:bg-muted/30"
                  >
                    {/* Topic Title with Icon */}
                    <TableCell className="py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={cn(
                            "flex size-7 shrink-0 items-center justify-center rounded-lg font-bold",
                            isHighDeficit
                              ? "bg-destructive/10 text-destructive"
                              : "bg-brand-amber-soft text-brand-amber-ink"
                          )}
                        >
                          <TargetIcon className="size-3.5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-foreground">
                            {topic.title ?? "Untitled Topic"}
                          </span>
                          {blockTypeLabel ? (
                            <span className="block text-[11px] font-medium text-muted-foreground">
                              {blockTypeLabel}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>

                    {/* Deficit Badge */}
                    <TableCell className="py-3">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px] font-bold whitespace-nowrap",
                          isHighDeficit
                            ? "border-destructive/30 bg-destructive/10 text-destructive"
                            : "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
                        )}
                      >
                        {isHighDeficit ? "High Yield Deficit" : "Needs Revision"}
                      </Badge>
                    </TableCell>

                    {/* Mastery Progress Bar */}
                    <TableCell className="py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-muted sm:w-24">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all motion-reduce:transition-none",
                              isHighDeficit
                                ? "bg-destructive"
                                : "bg-brand-amber"
                            )}
                            style={{ width: `${mastery}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-bold text-foreground tabular-nums">
                          {mastery}%
                        </span>
                      </div>
                    </TableCell>

                    {/* Attempts recorded */}
                    <TableCell className="py-3">
                      <span className="font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {topic.evidenceCount}{" "}
                        {topic.evidenceCount === 1 ? "attempt" : "attempts"}
                      </span>
                    </TableCell>

                    {/* Action Button */}
                    <TableCell className="py-3 text-right">
                      {!queueable ? (
                        <Badge
                          variant="outline"
                          className="border-border bg-muted text-[11px] font-medium whitespace-nowrap text-muted-foreground"
                        >
                          Topic queue N/A
                        </Badge>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => handleAddToRevision(topic)}
                          disabled={isQueued || isRowPending || isPending}
                          className={cn(
                            "h-7 gap-1 text-xs font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none",
                            isQueued
                              ? "border-border bg-muted text-muted-foreground disabled:opacity-100"
                              : "border-border text-foreground hover:bg-muted"
                          )}
                        >
                          {isRowPending ? (
                            <>
                              <Loader2Icon
                                className="size-3 animate-spin motion-reduce:animate-none"
                                aria-hidden="true"
                              />
                              Queuing...
                            </>
                          ) : isQueued ? (
                            <>
                              <CheckIcon
                                className="size-3"
                                aria-hidden="true"
                              />
                              Queued
                            </>
                          ) : (
                            <>
                              <PlusIcon
                                className="size-3"
                                aria-hidden="true"
                              />
                              Add to Queue
                            </>
                          )}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
          <TableFooter className="border-t border-border bg-muted/20">
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={5}
                className="py-2.5 text-xs text-muted-foreground"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>{weakTopics.length}</strong> weak{" "}
                    {weakTopics.length === 1 ? "topic" : "topics"} identified
                    across this mock test
                  </span>
                  <span className="font-medium text-foreground">
                    {queueableTopics.length === 0 ? (
                      "No direct study topics to queue"
                    ) : queuedCount > 0 ? (
                      <span className="font-semibold text-success-ink">
                        ✓ {queuedCount} of {queueableTopics.length} queued for
                        revision
                      </span>
                    ) : (
                      "Ready for revision scheduling"
                    )}
                  </span>
                </div>
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </section>
  )
}
