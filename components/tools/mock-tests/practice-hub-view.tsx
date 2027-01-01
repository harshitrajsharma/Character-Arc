"use client"

import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRightIcon,
  HistoryIcon,
  LayersIcon,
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
import { Button } from "@/components/ui/button"
import { StartPracticeButton } from "@/components/tools/mock-tests/start-practice-button"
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
import { QUESTION_DIFFICULTY_LEVELS } from "@/lib/tools/mock-tests/question-difficulty"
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

function formatAvgTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—"
  const total = Math.round(seconds)
  if (total < 60) return `${total}s`
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const mm = String(mins).padStart(2, "0")
  const ss = String(secs).padStart(2, "0")
  if (hours >= 1) {
    return `${String(hours).padStart(2, "0")}:${mm}:${ss}`
  }
  return `${mm}:${ss}`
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

type PracticeTab = "ready" | "builder" | "history"

type HistorySourceFilter = "ALL" | "agent" | "user"

type HistorySort = "newest" | "accuracy_desc" | "accuracy_asc"

const HISTORY_PAGE_SIZE = 15

const HISTORY_SOURCE_CHOICES: Array<{
  value: HistorySourceFilter
  label: string
}> = [
  { value: "ALL", label: "All" },
  { value: "agent", label: "Agent" },
  { value: "user", label: "Custom" },
]

const HISTORY_SORT_CHOICES: Array<{ value: HistorySort; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "accuracy_desc", label: "Highest accuracy" },
  { value: "accuracy_asc", label: "Lowest accuracy" },
]

function getSessionAccuracyRatio(session: PracticeSessionSummary): number {
  return session.totalCount > 0 ? session.correctCount / session.totalCount : 0
}

function getAccuracyTone(accuracy: number) {
  if (accuracy >= 70) {
    return { text: "text-success-ink", bar: "bg-success" }
  }
  if (accuracy < 50) {
    return { text: "text-destructive", bar: "bg-destructive" }
  }
  return { text: "text-foreground", bar: "bg-brand-violet" }
}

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
  initialTab,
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
  initialTab?: PracticeTab
}) {
  const router = useRouter()
  const defaultTab: PracticeTab =
    initialTab ?? (activeSessions.length > 0 ? "ready" : "builder")
  const [activeTab, setActiveTab] = useState<PracticeTab>(defaultTab)
  const [prevInitialTab, setPrevInitialTab] = useState<PracticeTab | undefined>(
    initialTab
  )
  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab)
    setActiveTab(
      initialTab ?? (activeSessions.length > 0 ? "ready" : "builder")
    )
  }

  function handleTabChange(nextTab: PracticeTab) {
    setActiveTab(nextTab)
    const base = workspaceRoutes.mockTests.practice(workspaceSlug)
    const nextUrl = nextTab === "ready" ? base : `${base}?tab=${nextTab}`
    router.replace(nextUrl, { scroll: false })
  }
  const [historySearch, setHistorySearch] = useState("")
  const [historySource, setHistorySource] = useState<HistorySourceFilter>("ALL")
  const [historySort, setHistorySort] = useState<HistorySort>("newest")
  const [historyPage, setHistoryPage] = useState(1)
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

  const sortedCompletedSessions = useMemo(
    () =>
      [...completedSessions].sort((a, b) => {
        const timeA = new Date(a.completedAt ?? a.createdAt).getTime()
        const timeB = new Date(b.completedAt ?? b.createdAt).getTime()
        return timeB - timeA
      }),
    [completedSessions]
  )

  const recentCompleted = useMemo(
    () => sortedCompletedSessions.slice(0, 3),
    [sortedCompletedSessions]
  )

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase()
    const filtered = sortedCompletedSessions.filter((session) => {
      if (historySource !== "ALL" && session.source !== historySource) {
        return false
      }
      if (!q) return true
      return (
        session.title.toLowerCase().includes(q) ||
        (session.note?.toLowerCase().includes(q) ?? false)
      )
    })
    if (historySort === "newest") return filtered
    return [...filtered].sort((a, b) => {
      const diff =
        historySort === "accuracy_desc"
          ? getSessionAccuracyRatio(b) - getSessionAccuracyRatio(a)
          : getSessionAccuracyRatio(a) - getSessionAccuracyRatio(b)
      if (diff !== 0) return diff
      const timeA = new Date(a.completedAt ?? a.createdAt).getTime()
      const timeB = new Date(b.completedAt ?? b.createdAt).getTime()
      return timeB - timeA
    })
  }, [sortedCompletedSessions, historySearch, historySource, historySort])

  const historySortLabel =
    HISTORY_SORT_CHOICES.find((choice) => choice.value === historySort)
      ?.label ?? "Newest first"

  const totalHistoryPages = Math.max(
    1,
    Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE)
  )
  const safeHistoryPage = Math.min(historyPage, totalHistoryPages)
  const paginatedHistory = useMemo(() => {
    const start = (safeHistoryPage - 1) * HISTORY_PAGE_SIZE
    return filteredHistory.slice(start, start + HISTORY_PAGE_SIZE)
  }, [filteredHistory, safeHistoryPage])

  const groupedHistory = useMemo(() => {
    return paginatedHistory.reduce<
      Array<{ date: string; items: PracticeSessionSummary[] }>
    >((groups, session) => {
      const date = formatShortDate(session.completedAt ?? session.createdAt)
      const previous = groups[groups.length - 1]
      if (previous?.date === date) {
        previous.items.push(session)
      } else {
        groups.push({ date, items: [session] })
      }
      return groups
    }, [])
  }, [paginatedHistory])

  const hasHistoryFilters =
    historySearch.trim() !== "" || historySource !== "ALL"

  function resetHistoryFilters() {
    setHistorySearch("")
    setHistorySource("ALL")
    setHistoryPage(1)
  }

  function openHistoryTab() {
    handleTabChange("history")
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  function renderHistoryRow(session: PracticeSessionSummary) {
    const accuracy =
      session.totalCount > 0
        ? Math.round((session.correctCount / session.totalCount) * 100)
        : 0
    const accuracyTone = getAccuracyTone(accuracy)
    return (
      <li
        key={session.id}
        className="flex min-w-0 flex-col gap-3 p-4 transition-colors focus-within:bg-muted/30 hover:bg-muted/30 sm:grid sm:grid-cols-[minmax(0,1fr)_280px] sm:items-center sm:gap-6"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p
              className="line-clamp-2 min-w-0 text-sm font-semibold [overflow-wrap:anywhere] text-foreground"
              title={session.title}
            >
              {session.title}
            </p>
            {session.source === "agent" ? (
              <Badge
                variant="outline"
                className="border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink"
              >
                <SparklesIcon aria-hidden="true" />
                Agent
              </Badge>
            ) : null}
          </div>
          {session.note ? (
            <p className="line-clamp-1 text-xs text-muted-foreground">
              {session.note}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 sm:justify-end sm:gap-4">
          <div className="flex min-w-0 items-center gap-2.5 text-xs tabular-nums">
            <span className="shrink-0 text-muted-foreground">
              {session.correctCount}/{session.totalCount}
            </span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  accuracyTone.bar
                )}
                style={{ width: `${accuracy}%` }}
              />
            </div>
            <span
              className={cn(
                "w-9 shrink-0 text-right font-semibold",
                accuracyTone.text
              )}
            >
              {accuracy}%
            </span>
          </div>
          <StartPracticeButton
            href={workspaceRoutes.mockTests.practiceSession(
              workspaceSlug,
              session.id
            )}
            label="Review"
            pendingLabel="Opening…"
            showIcon={false}
            variant="outline"
            size="sm"
            className="h-9 shrink-0 rounded-full px-3.5"
          />
        </div>
      </li>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* Slim flat header + Question Bank */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
            Assessments
          </span>
          <h1 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">
            Practice Room
          </h1>
        </div>
        <Button
          variant="outline"
          className="h-9 shrink-0 rounded-full"
          render={
            <Link href={workspaceRoutes.mockTests.questions(workspaceSlug)} />
          }
        >
          <LayersIcon data-icon="inline-start" aria-hidden="true" />
          Question Bank
        </Button>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(value) => handleTabChange(value as PracticeTab)}
        className="gap-5"
      >
        <TabsList
          variant="line"
          aria-label="Practice Room views"
          className="h-12! w-full justify-start gap-2 border-b border-border p-0"
        >
          <TabsTrigger value="ready" className="h-12 flex-none px-2 sm:px-4">
            <span>Ready</span>
            {activeSessions.length > 0 ? (
              <Badge
                variant="secondary"
                className="ml-1.5 rounded-full px-1.5 py-0 text-[11px] tabular-nums"
              >
                {activeSessions.length}
              </Badge>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="builder" className="h-12 flex-none px-2 sm:px-4">
            Custom Builder
          </TabsTrigger>
          <TabsTrigger value="history" className="h-12 flex-none px-2 sm:px-4">
            <span>History</span>
            {completedSessions.length > 0 ? (
              <Badge
                variant="secondary"
                className="ml-1.5 rounded-full px-1.5 py-0 text-[11px] tabular-nums"
              >
                {completedSessions.length}
              </Badge>
            ) : null}
          </TabsTrigger>
        </TabsList>

        {activeTab !== "history" ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
            {/* Left column: active tab content */}
            <div className="min-w-0">
              <TabsContent value="ready" className="mt-0">
                <section aria-label="Active practice sessions">
                  {activeSessions.length === 0 ? (
                    <Empty className="rounded-2xl border border-dashed py-12">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <PlayCircleIcon aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>No active practice sessions</EmptyTitle>
                        <EmptyDescription>
                          Build a custom drill from your question bank or ask
                          your AI assistant to queue a daily mixed session for
                          you.
                        </EmptyDescription>
                      </EmptyHeader>
                      <Button
                        type="button"
                        onClick={() => handleTabChange("builder")}
                        className="h-10 rounded-full"
                      >
                        Open Custom Builder
                      </Button>
                    </Empty>
                  ) : (
                    <ul className="space-y-3">
                      {activeSessions.map((session) => {
                        const pct =
                          session.totalCount > 0
                            ? Math.round(
                                (session.completedCount / session.totalCount) *
                                  100
                              )
                            : 0
                        return (
                          <li
                            key={session.id}
                            className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
                          >
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0 flex-1 space-y-1.5">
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
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    Created {formatShortDate(session.createdAt)}{" "}
                                    · {session.totalCount}{" "}
                                    {session.totalCount === 1
                                      ? "question"
                                      : "questions"}
                                  </span>
                                </div>
                                <h2 className="font-medium [overflow-wrap:anywhere] text-foreground">
                                  {session.title}
                                </h2>
                                {session.note ? (
                                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                                    {session.note}
                                  </p>
                                ) : null}
                              </div>
                              <StartPracticeButton
                                href={workspaceRoutes.mockTests.practiceSession(
                                  workspaceSlug,
                                  session.id
                                )}
                                label={
                                  session.completedCount > 0
                                    ? "Resume"
                                    : "Start"
                                }
                                pendingLabel="Opening…"
                                className="h-11 w-full shrink-0 rounded-full sm:h-9 sm:w-auto"
                              />
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-brand-violet transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                {session.completedCount} / {session.totalCount}{" "}
                                solved
                              </span>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              </TabsContent>

              <TabsContent value="builder" className="mt-0">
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
                      Mix multiple subjects, PYQs, tags, and missed questions
                      with instant solutions. Feeds your weak-topic mastery
                      without creating mock tests or attempts.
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
                  {QUESTION_DIFFICULTY_LEVELS.map((entry) => {
                    const active = difficulties.includes(entry.value)
                    return (
                      <button
                        key={entry.value}
                        type="button"
                        title={entry.description}
                        onClick={() =>
                          toggleValue(
                            difficulties,
                            entry.value,
                            setDifficulties
                          )
                        }
                        className={cn(
                          "min-h-10 cursor-pointer rounded-full border px-3 text-xs font-medium transition-colors sm:min-h-8",
                          active
                            ? entry.badgeClassName
                            : "border-border bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        {entry.label}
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
              </TabsContent>
            </div>

            {/* Right sticky rail: 30-day pace & recent completed */}
            <aside className="min-w-0 space-y-4 lg:sticky lg:top-20">
              {/* Compact 2×2 30-Day Pace Card */}
              <section
                aria-label="Practice pace"
                className="overflow-hidden rounded-2xl border border-border bg-card"
              >
                <dl className="grid grid-cols-2">
                  {[
                    {
                      label: `Checks (${summary.days}d)`,
                      value: summary.totalChecks,
                      detail: `${summary.uniqueQuestionsPracticed} unique`,
                    },
                    {
                      label: "Accuracy",
                      value:
                        summary.accuracyPercent !== null
                          ? `${Math.round(summary.accuracyPercent)}%`
                          : "—",
                      detail: "Across checks",
                    },
                    {
                      label: "Completed",
                      value: completedSessions.length,
                      detail:
                        completedSessions.length === 1 ? "session" : "sessions",
                    },
                    {
                      label: "Avg time / Q",
                      value: formatAvgTime(summary.avgTimeSeconds),
                      detail: "Untimed pace",
                    },
                  ].map((metric, index) => (
                    <div
                      key={metric.label}
                      className={cn(
                        "flex min-w-0 flex-col gap-1 p-4",
                        index % 2 === 1 && "border-l border-border",
                        index > 1 && "border-t border-border"
                      )}
                    >
                      <dt className="text-xs font-medium text-muted-foreground">
                        {metric.label}
                      </dt>
                      <dd className="font-heading text-xl font-semibold tabular-nums">
                        {metric.value}
                      </dd>
                      <dd className="text-[11px] text-muted-foreground tabular-nums">
                        {metric.detail}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              {/* Recent completed card (max 3 items, no inner scroll) */}
              <section
                aria-labelledby="recent-completed-heading"
                className="space-y-3 rounded-2xl border border-border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="recent-completed-heading"
                    className="text-sm font-semibold text-foreground"
                  >
                    Recent completed
                  </h2>
                  {completedSessions.length > 0 ? (
                    <button
                      type="button"
                      onClick={openHistoryTab}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-brand-violet-ink transition-colors hover:bg-brand-violet-soft focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span>Full history</span>
                      <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                {recentCompleted.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-5 text-center text-xs leading-relaxed text-muted-foreground">
                    Finished drills will appear here for quick review.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {recentCompleted.map((session) => {
                      const accuracy =
                        session.totalCount > 0
                          ? Math.round(
                              (session.correctCount / session.totalCount) * 100
                            )
                          : 0
                      const accuracyTone = getAccuracyTone(accuracy)
                      return (
                        <li
                          key={session.id}
                          className="space-y-2 rounded-xl border border-border bg-background p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="line-clamp-2 min-w-0 text-xs leading-snug font-semibold [overflow-wrap:anywhere] text-foreground">
                              {session.title}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 text-xs font-semibold tabular-nums",
                                accuracyTone.text
                              )}
                            >
                              {accuracy}%
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                accuracyTone.bar
                              )}
                              style={{ width: `${accuracy}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                            <span>
                              {session.correctCount}/{session.totalCount} ·{" "}
                              {formatShortDate(
                                session.completedAt ?? session.createdAt
                              )}
                            </span>
                            <StartPracticeButton
                              href={workspaceRoutes.mockTests.practiceSession(
                                workspaceSlug,
                                session.id
                              )}
                              label="Review"
                              pendingLabel="Opening…"
                              showIcon={false}
                              variant="ghost"
                              size="sm"
                              className="h-7 shrink-0 rounded-full px-2.5 text-xs font-medium text-brand-violet-ink hover:bg-brand-violet-soft hover:text-brand-violet-ink"
                            />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            </aside>
          </div>
        ) : null}

        {/* Full-width History tab */}
        <TabsContent value="history" className="mt-0">
          <section
            aria-labelledby="practice-history-heading"
            className="flex min-w-0 flex-col gap-4"
          >
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="practice-history-heading"
                  className="font-heading text-lg font-semibold"
                >
                  Practice history
                </h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {hasHistoryFilters
                    ? `${filteredHistory.length} of ${completedSessions.length} sessions`
                    : `${completedSessions.length} ${completedSessions.length === 1 ? "session" : "sessions"}`}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {completedSessions.length > 0
                  ? `${historySortLabel}. Review worked solutions and accuracy across finished drills.`
                  : "Finished drills will appear here for quick review."}
              </p>
            </div>

            {completedSessions.length > 0 ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative min-w-0 flex-1 sm:max-w-sm">
                  <SearchIcon
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    value={historySearch}
                    onChange={(e) => {
                      setHistorySearch(e.target.value)
                      setHistoryPage(1)
                    }}
                    placeholder="Search completed drills…"
                    aria-label="Search completed drills"
                    className="h-10 bg-card pl-9 text-sm sm:h-9"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Filter history by source"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {HISTORY_SOURCE_CHOICES.map((choice) => {
                      const active = historySource === choice.value
                      return (
                        <button
                          key={choice.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setHistorySource(choice.value)
                            setHistoryPage(1)
                          }}
                          className={cn(
                            "min-h-9 cursor-pointer rounded-full border px-3 text-xs font-medium transition-colors sm:min-h-8",
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                          )}
                        >
                          {choice.label}
                        </button>
                      )
                    })}
                  </div>
                  <Select
                    items={HISTORY_SORT_CHOICES}
                    value={historySort}
                    onValueChange={(next) => {
                      if (next !== null) {
                        setHistorySort(next as HistorySort)
                        setHistoryPage(1)
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label="Sort practice history"
                      className="h-10! min-w-40 rounded-lg bg-card text-xs sm:h-9!"
                    >
                      <SelectValue className="min-w-0 truncate" />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {HISTORY_SORT_CHOICES.map((choice) => (
                          <SelectItem
                            key={choice.value}
                            value={choice.value}
                            className="min-h-10 text-xs sm:min-h-0"
                          >
                            {choice.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : null}

            {completedSessions.length === 0 ? (
              <Empty className="rounded-lg border border-dashed py-12">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <HistoryIcon aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No completed drills yet</EmptyTitle>
                  <EmptyDescription>
                    {activeSessions.length > 0
                      ? "Finish an active drill in Ready to track your history and accuracy here."
                      : "Build a custom drill to start tracking your accuracy and progress over time."}
                  </EmptyDescription>
                </EmptyHeader>
                <Button
                  type="button"
                  onClick={() =>
                    handleTabChange(
                      activeSessions.length > 0 ? "ready" : "builder"
                    )
                  }
                  className="h-10 rounded-full"
                >
                  {activeSessions.length > 0
                    ? "Go to Ready"
                    : "Open Custom Builder"}
                </Button>
              </Empty>
            ) : filteredHistory.length === 0 ? (
              <Empty className="rounded-lg border border-dashed py-12">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SearchIcon aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No matching drills</EmptyTitle>
                  <EmptyDescription>
                    Try a different search term or clear your source filter.
                  </EmptyDescription>
                </EmptyHeader>
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetHistoryFilters}
                  className="h-10 rounded-full"
                >
                  Reset filters
                </Button>
              </Empty>
            ) : (
              <div className="flex min-w-0 flex-col gap-5">
                {historySort === "newest" ? (
                  groupedHistory.map((group) => (
                    <section
                      key={group.date}
                      aria-label={`Completed drills on ${group.date}`}
                      className="flex min-w-0 flex-col gap-2"
                    >
                      <h3 className="text-xs font-medium text-muted-foreground">
                        {group.date}
                      </h3>
                      <ul className="min-w-0 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                        {group.items.map(renderHistoryRow)}
                      </ul>
                    </section>
                  ))
                ) : (
                  <section
                    aria-label={`Completed drills sorted by ${historySortLabel.toLowerCase()}`}
                    className="flex min-w-0 flex-col gap-2"
                  >
                    <h3 className="text-xs font-medium text-muted-foreground">
                      Sorted by {historySortLabel.toLowerCase()}
                    </h3>
                    <ul className="min-w-0 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                      {paginatedHistory.map(renderHistoryRow)}
                    </ul>
                  </section>
                )}

                {filteredHistory.length > HISTORY_PAGE_SIZE ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Page {safeHistoryPage} of {totalHistoryPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={safeHistoryPage <= 1}
                        onClick={() =>
                          setHistoryPage((prev) => Math.max(1, prev - 1))
                        }
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={safeHistoryPage >= totalHistoryPages}
                        onClick={() =>
                          setHistoryPage((prev) =>
                            Math.min(totalHistoryPages, prev + 1)
                          )
                        }
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>
        </TabsContent>
      </Tabs>
    </div>
  )
}
