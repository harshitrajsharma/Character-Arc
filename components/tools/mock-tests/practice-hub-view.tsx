"use client"

import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  CheckCircle2Icon,
  ClockIcon,
  Loader2Icon,
  PlayCircleIcon,
  SearchIcon,
  SparklesIcon,
  TagIcon,
  TargetIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  createPracticeSessionAction,
  previewPracticeCountAction,
} from "@/lib/tools/mock-tests/actions/practice-actions"
import type { PracticeFilterBlockOption } from "@/lib/tools/mock-tests/practice-page"
import type {
  PracticeHistoryStatus,
  PracticeOrder,
  PracticePyqFilter,
} from "@/lib/tools/mock-tests/practice-selection"
import type { PracticeSessionSummary } from "@/lib/tools/mock-tests/practice-service"
import type { QuestionKind } from "@/lib/tools/definitions/mock-tests/calculations/scoring"
import { DEFAULT_APP_TIMEZONE } from "@/lib/dates/timezone"
import { cn } from "@/lib/utils"

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: DEFAULT_APP_TIMEZONE,
})

function formatShortDate(iso: string | null) {
  if (!iso) return "—"
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date)
}

function formatBlockType(key: PracticeFilterBlockOption["blockTypeKey"]) {
  if (key === "exam-prep.subject") return "Subject"
  if (key === "exam-prep.chapter") return "Chapter"
  return "Topic"
}

const PYQ_CHOICES: Array<{ value: PracticePyqFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "PYQ", label: "PYQs only" },
  { value: "NON_PYQ", label: "Non-PYQ" },
]

const HISTORY_CHOICES: Array<{
  value: PracticeHistoryStatus | "ALL"
  label: string
}> = [
  { value: "ALL", label: "Any" },
  { value: "unseen", label: "Unseen" },
  { value: "wrong_before", label: "Wrong before" },
  { value: "mastered", label: "Mastered" },
]

const KIND_CHOICES: Array<{ value: QuestionKind; label: string }> = [
  { value: "SINGLE_CHOICE", label: "MCQ" },
  { value: "MULTIPLE_CHOICE", label: "MSQ" },
  { value: "NUMERIC", label: "NAT" },
  { value: "TRUE_FALSE", label: "True / False" },
]

const COUNT_CHOICES = [10, 20, 30, 50] as const

const ORDER_CHOICES: Array<{ value: PracticeOrder; label: string }> = [
  { value: "interleaved", label: "Interleaved" },
  { value: "weak_first", label: "Weak first" },
  { value: "random", label: "Random" },
]

type BlockTypeFilter = "ALL" | PracticeFilterBlockOption["blockTypeKey"]

const BLOCK_TYPE_FILTER_CHOICES: Array<{ value: BlockTypeFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "exam-prep.subject", label: "Subjects" },
  { value: "exam-prep.chapter", label: "Chapters" },
  { value: "exam-prep.topic", label: "Topics" },
]

export function PracticeHubView({
  workspaceSlug,
  activeSessions,
  completedSessions,
  summary,
  availableTags,
  blockOptions,
  totalQuestionCount,
}: {
  workspaceSlug: string
  activeSessions: PracticeSessionSummary[]
  completedSessions: PracticeSessionSummary[]
  summary: {
    days: number
    totalChecks: number
    uniqueQuestionsPracticed: number
    accuracyPercent: number | null
    avgTimeSeconds: number | null
    activeSessionCount: number
    lastPracticedAt: string | null
  }
  availableTags: Array<{ tag: string; count: number }>
  blockOptions: PracticeFilterBlockOption[]
  totalQuestionCount: number
}) {
  const router = useRouter()
  const [creating, startCreate] = useTransition()
  const [title, setTitle] = useState("")
  const [blockSearch, setBlockSearch] = useState("")
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([])
  const [pyq, setPyq] = useState<PracticePyqFilter>("ALL")
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [historyStatus, setHistoryStatus] = useState<
    PracticeHistoryStatus | "ALL"
  >("ALL")
  const [difficulties, setDifficulties] = useState<number[]>([])
  const [kinds, setKinds] = useState<QuestionKind[]>([])
  const [limit, setLimit] = useState<number>(20)
  const [order, setOrder] = useState<PracticeOrder>("interleaved")
  const [matchingCount, setMatchingCount] = useState<number>(totalQuestionCount)
  const [counting, setCounting] = useState(false)

  const didMountRef = useRef(false)
  const countFilters = useMemo(
    () => ({
      ...(selectedBlockIds.length > 0 ? { blockIds: selectedBlockIds } : {}),
      pyq,
      ...(selectedTags.length > 0 ? { tags: selectedTags } : {}),
      ...(difficulties.length > 0 ? { difficulties } : {}),
      ...(kinds.length > 0 ? { kinds } : {}),
      historyStatus,
    }),
    [selectedBlockIds, pyq, selectedTags, difficulties, kinds, historyStatus]
  )
  const prevCountFiltersRef = useRef(countFilters)

  const filters = useMemo(
    () => ({
      ...countFilters,
      order,
      limit,
    }),
    [countFilters, order, limit]
  )

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true
      prevCountFiltersRef.current = countFilters
      return
    }
    if (prevCountFiltersRef.current === countFilters) return
    prevCountFiltersRef.current = countFilters

    let cancelled = false
    const timer = setTimeout(async () => {
      setCounting(true)
      try {
        const res = await previewPracticeCountAction({
          workspaceSlug,
          filters: countFilters,
        })
        if (!cancelled) setMatchingCount(res.count)
      } catch {
        // Keep last count silently on transient failure.
      } finally {
        if (!cancelled) setCounting(false)
      }
    }, 200)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [workspaceSlug, countFilters])

  const hasSubjects = useMemo(
    () => blockOptions.some((opt) => opt.blockTypeKey === "exam-prep.subject"),
    [blockOptions]
  )
  const [blockTypeFilter, setBlockTypeFilter] = useState<BlockTypeFilter>(() =>
    hasSubjects ? "exam-prep.subject" : "ALL"
  )
  const effectiveBlockTypeFilter: BlockTypeFilter = blockSearch.trim()
    ? "ALL"
    : blockTypeFilter

  const filteredBlocks = useMemo(() => {
    const q = blockSearch.trim().toLowerCase()
    const pool =
      effectiveBlockTypeFilter === "ALL"
        ? blockOptions
        : blockOptions.filter(
            (opt) => opt.blockTypeKey === effectiveBlockTypeFilter
          )
    if (!q) return pool.slice(0, 60)
    return pool
      .filter(
        (opt) =>
          opt.title.toLowerCase().includes(q) ||
          (opt.parentTitle?.toLowerCase().includes(q) ?? false)
      )
      .slice(0, 60)
  }, [blockOptions, blockSearch, effectiveBlockTypeFilter])

  const selectedBlockLabels = useMemo(() => {
    const map = new Map(blockOptions.map((opt) => [opt.blockId, opt]))
    return selectedBlockIds
      .map((id) => map.get(id))
      .filter((item): item is PracticeFilterBlockOption => Boolean(item))
  }, [blockOptions, selectedBlockIds])

  function toggleValue<T>(list: T[], value: T, setter: (next: T[]) => void) {
    setter(
      list.includes(value)
        ? list.filter((item) => item !== value)
        : [...list, value]
    )
  }

  function handleStart() {
    if (creating || matchingCount === 0) return
    startCreate(async () => {
      const result = await createPracticeSessionAction({
        workspaceSlug,
        title: title.trim() || null,
        filters,
      })
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      router.push(
        workspaceRoutes.mockTests.practiceSession(
          workspaceSlug,
          result.sessionId
        )
      )
    })
  }

  return (
    <div className="flex min-w-0 flex-col gap-8">
      {/* 30-day practice metrics strip */}
      <section
        aria-label="Practice summary"
        className="overflow-hidden rounded-xl border border-border bg-card"
      >
        <dl className="grid grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: `Checks (${summary.days}d)`,
              value: summary.totalChecks,
              detail: `${summary.uniqueQuestionsPracticed} unique questions`,
            },
            {
              label: "Accuracy",
              value:
                summary.accuracyPercent !== null
                  ? `${Math.round(summary.accuracyPercent)}%`
                  : "—",
              detail: "Across practice checks",
            },
            {
              label: "Active sessions",
              value: activeSessions.length,
              detail: `${completedSessions.length} completed`,
            },
            {
              label: "Avg time / Q",
              value:
                summary.avgTimeSeconds !== null
                  ? `${summary.avgTimeSeconds}s`
                  : "—",
              detail: "Untimed pace",
            },
          ].map((metric, index) => (
            <div
              key={metric.label}
              className={cn(
                "flex min-w-0 flex-col gap-1.5 p-4 sm:p-5",
                index % 2 === 1 && "border-l border-border",
                index > 1 && "border-t border-border lg:border-t-0",
                index === 2 && "lg:border-l lg:border-border"
              )}
            >
              <dt className="text-xs font-medium text-muted-foreground">
                {metric.label}
              </dt>
              <dd className="font-heading text-2xl font-semibold tabular-nums">
                {metric.value}
              </dd>
              <dd className="text-xs text-muted-foreground">{metric.detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Ready to practice (ACTIVE sessions) */}
      <section aria-labelledby="ready-to-practice-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="ready-to-practice-heading"
            className="text-base font-semibold text-foreground"
          >
            Ready to practice
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {activeSessions.length} active
          </span>
        </div>

        {activeSessions.length === 0 ? (
          <Empty className="border border-dashed py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <PlayCircleIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No active practice sessions</EmptyTitle>
              <EmptyDescription>
                Build a custom drill below or ask your AI assistant to queue a
                daily mixed session for you.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {activeSessions.map((session) => {
              const pct =
                session.totalCount > 0
                  ? Math.round(
                      (session.completedCount / session.totalCount) * 100
                    )
                  : 0
              return (
                <li
                  key={session.id}
                  className="flex min-w-0 flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4 sm:p-5"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {session.source === "agent" ? (
                        <Badge
                          variant="outline"
                          className="border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink"
                        >
                          <SparklesIcon aria-hidden="true" />
                          Agent
                        </Badge>
                      ) : null}
                      <h3 className="min-w-0 font-medium [overflow-wrap:anywhere] text-foreground">
                        {session.title}
                      </h3>
                    </div>
                    {session.note ? (
                      <p className="text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                        {session.note}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                        <span>
                          {session.completedCount} / {session.totalCount} solved
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-brand-violet transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">
                        Created {formatShortDate(session.createdAt)}
                      </span>
                      <Link
                        href={workspaceRoutes.mockTests.practiceSession(
                          workspaceSlug,
                          session.id
                        )}
                        className={buttonVariants({
                          className: "h-11 sm:h-9",
                        })}
                      >
                        <PlayCircleIcon
                          data-icon="inline-start"
                          aria-hidden="true"
                        />
                        {session.completedCount > 0 ? "Resume" : "Start"}
                      </Link>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* Custom Practice Builder */}
      <section
        aria-labelledby="custom-practice-heading"
        className="overflow-hidden rounded-2xl border border-border bg-card"
      >
        <div className="border-b border-border p-4 sm:p-6">
          <h2
            id="custom-practice-heading"
            className="text-base font-semibold text-foreground"
          >
            Custom Practice Builder
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Mix multiple subjects, PYQs, tags, and missed questions with instant
            solutions. Feeds your weak-topic mastery without creating mock tests
            or attempts.
          </p>
        </div>

        <div className="p-4 sm:p-6">
          <FieldGroup className="gap-6">
            <Field>
              <FieldLabel htmlFor="practice-title">
                Session title{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </FieldLabel>
              <Input
                id="practice-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
                placeholder="e.g., Evening Mixed OS & Algo Drill"
                className="h-11 bg-background sm:max-w-lg"
              />
            </Field>

            {/* Syllabus multi-select */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <TargetIcon
                    className="size-4 text-brand-violet-ink"
                    aria-hidden="true"
                  />
                  Subjects, Chapters &amp; Topics
                </span>
                {selectedBlockIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSelectedBlockIds([])}
                    className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
                  >
                    Clear ({selectedBlockIds.length})
                  </button>
                ) : null}
              </div>

              {selectedBlockLabels.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selectedBlockLabels.map((item) => (
                    <Badge
                      key={item.blockId}
                      variant="outline"
                      className="h-auto gap-1 border-brand-violet-line bg-brand-violet-soft py-0.5 pr-1 text-brand-violet-ink"
                    >
                      <span className="max-w-52 truncate">{item.title}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${item.title}`}
                        className="flex size-5 items-center justify-center rounded-full hover:bg-background/60"
                        onClick={() =>
                          toggleValue(
                            selectedBlockIds,
                            item.blockId,
                            setSelectedBlockIds
                          )
                        }
                      >
                        <XIcon className="size-3" aria-hidden="true" />
                      </button>
                    </Badge>
                  ))}
                </div>
              ) : null}

              {blockOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No Exam Prep syllabus items linked yet — practice will pull
                  from all questions in this workspace.
                </p>
              ) : (
                <div className="rounded-xl border border-border bg-muted/20 p-3">
                  <div className="mb-2.5 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="relative min-w-0 flex-1">
                      <SearchIcon
                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        value={blockSearch}
                        onChange={(e) => setBlockSearch(e.target.value)}
                        placeholder="Filter subjects, chapters, or topics…"
                        className="h-10 bg-background pl-9 text-sm"
                      />
                    </div>
                    <div
                      role="group"
                      aria-label="Filter syllabus level"
                      className="flex shrink-0 flex-wrap gap-1 rounded-full border border-border bg-background p-1"
                    >
                      {BLOCK_TYPE_FILTER_CHOICES.map((choice) => {
                        const active = effectiveBlockTypeFilter === choice.value
                        return (
                          <button
                            key={choice.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setBlockTypeFilter(choice.value)}
                            className={cn(
                              "min-h-8 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors",
                              active
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {choice.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <ul className="grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:max-h-80 sm:grid-cols-2 lg:grid-cols-3">
                    {filteredBlocks.map((opt) => {
                      const checked = selectedBlockIds.includes(opt.blockId)
                      return (
                        <li key={opt.blockId}>
                          <label
                            className={cn(
                              "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors",
                              checked
                                ? "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink"
                                : "border-border bg-card text-foreground hover:bg-muted/50"
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() =>
                                toggleValue(
                                  selectedBlockIds,
                                  opt.blockId,
                                  setSelectedBlockIds
                                )
                              }
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">
                                {opt.title}
                              </span>
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {formatBlockType(opt.blockTypeKey)}
                                {opt.parentTitle ? ` · ${opt.parentTitle}` : ""}
                              </span>
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>

            {/* Source, History, Order, Count */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Source
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PYQ_CHOICES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPyq(opt.value)}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-full border px-3 text-xs font-medium transition-colors sm:min-h-8",
                        pyq === opt.value
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground">
                  History
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {HISTORY_CHOICES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setHistoryStatus(opt.value)}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-full border px-3 text-xs font-medium transition-colors sm:min-h-8",
                        historyStatus === opt.value
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Order
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {ORDER_CHOICES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setOrder(opt.value)}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-full border px-3 text-xs font-medium transition-colors sm:min-h-8",
                        order === opt.value
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Question count
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {COUNT_CHOICES.map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setLimit(count)}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-full border px-3 text-xs font-medium tabular-nums transition-colors sm:min-h-8",
                        limit === count
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted"
                      )}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Difficulty & Kind */}
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Difficulty{" "}
                  <span className="font-normal">(multi-select optional)</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5].map((level) => {
                    const active = difficulties.includes(level)
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() =>
                          toggleValue(difficulties, level, setDifficulties)
                        }
                        className={cn(
                          "min-h-10 cursor-pointer rounded-full border px-3 text-xs font-medium tabular-nums transition-colors sm:min-h-8",
                          active
                            ? "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        L{level}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Question kind{" "}
                  <span className="font-normal">(multi-select optional)</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {KIND_CHOICES.map((opt) => {
                    const active = kinds.includes(opt.value)
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleValue(kinds, opt.value, setKinds)}
                        className={cn(
                          "min-h-10 cursor-pointer rounded-full border px-3 text-xs font-medium transition-colors sm:min-h-8",
                          active
                            ? "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Tags */}
            {availableTags.length > 0 ? (
              <div className="space-y-2">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <TagIcon className="size-3.5" aria-hidden="true" />
                  Tags
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {availableTags.map(({ tag, count }) => {
                    const active = selectedTags.includes(tag)
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          toggleValue(selectedTags, tag, setSelectedTags)
                        }
                        className={cn(
                          "min-h-9 cursor-pointer rounded-full border px-3 text-xs transition-colors sm:min-h-7",
                          active
                            ? "border-brand-amber-line bg-brand-amber-soft font-medium text-brand-amber-ink"
                            : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                      >
                        {tag}{" "}
                        <span className="opacity-70 tabular-nums">
                          ({count})
                        </span>
                      </button>
                    )
                  })}
                </div>
                <FieldDescription>
                  Matches questions containing any selected tag.
                </FieldDescription>
              </div>
            ) : null}
          </FieldGroup>
        </div>

        <footer className="flex flex-col gap-3 border-t border-border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p
            role="status"
            className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums"
          >
            {counting ? (
              <Loader2Icon
                className="size-3.5 shrink-0 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
            ) : null}
            <span>
              <span className="font-semibold text-foreground">
                {matchingCount}
              </span>{" "}
              matching {matchingCount === 1 ? "question" : "questions"}
              {matchingCount > limit ? ` · starting with ${limit}` : ""}
            </span>
          </p>
          <Button
            type="button"
            disabled={creating || matchingCount === 0}
            onClick={handleStart}
            className="h-11 w-full sm:w-auto"
          >
            {creating ? (
              <Loader2Icon
                className="animate-spin"
                data-icon="inline-start"
                aria-hidden="true"
              />
            ) : (
              <PlayCircleIcon data-icon="inline-start" aria-hidden="true" />
            )}
            Start Practice
          </Button>
        </footer>
      </section>

      {/* Completed history */}
      {completedSessions.length > 0 ? (
        <section
          aria-labelledby="completed-practice-heading"
          className="space-y-3"
        >
          <h2
            id="completed-practice-heading"
            className="text-base font-semibold text-foreground"
          >
            Completed sessions
          </h2>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <ul className="divide-y divide-border">
              {completedSessions.map((session) => {
                const accuracy =
                  session.totalCount > 0
                    ? Math.round(
                        (session.correctCount / session.totalCount) * 100
                      )
                    : 0
                return (
                  <li
                    key={session.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2Icon
                          className="size-4 shrink-0 text-success-ink"
                          aria-hidden="true"
                        />
                        <span className="font-medium [overflow-wrap:anywhere] text-foreground">
                          {session.title}
                        </span>
                        {session.source === "agent" ? (
                          <Badge
                            variant="outline"
                            className="border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink"
                          >
                            Agent
                          </Badge>
                        ) : null}
                      </div>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span>
                          {session.correctCount} / {session.totalCount} correct
                          ({accuracy}%)
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <ClockIcon className="size-3" aria-hidden="true" />
                          {formatShortDate(
                            session.completedAt ?? session.createdAt
                          )}
                        </span>
                      </p>
                    </div>
                    <Link
                      href={workspaceRoutes.mockTests.practiceSession(
                        workspaceSlug,
                        session.id
                      )}
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                        className: "h-11 sm:h-9",
                      })}
                    >
                      Review
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      ) : null}
    </div>
  )
}
