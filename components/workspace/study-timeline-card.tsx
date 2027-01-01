"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  BookOpenIcon,
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  FlameIcon,
  Loader2Icon,
  RotateCcwIcon,
  TargetIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { getStudyTimelineMonthAction } from "@/lib/workspaces/actions/study-timeline-actions"
import {
  shiftIsoDateKey,
  shiftYearMonth,
  type StudyActivityKind,
  type StudyTimelineMonthData,
} from "@/lib/workspaces/study-timeline-model"
import { cn } from "@/lib/utils"

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

const STAGE_META: Record<
  StudyActivityKind,
  {
    label: string
    icon: typeof BookOpenIcon
    tileClass: string
    pillActiveClass: string
  }
> = {
  learning: {
    label: "Learning",
    icon: BookOpenIcon,
    tileClass: "border border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink",
    pillActiveClass:
      "border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink",
  },
  revision: {
    label: "Revision",
    icon: RotateCcwIcon,
    tileClass:
      "border border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
    pillActiveClass:
      "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
  },
  practice: {
    label: "Practice",
    icon: TargetIcon,
    tileClass:
      "border border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink",
    pillActiveClass:
      "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink",
  },
  test: {
    label: "Test",
    icon: ClipboardCheckIcon,
    tileClass: "border border-success-line bg-success-soft text-success-ink",
    pillActiveClass: "border-success-line bg-success-soft text-success-ink",
  },
}

function monthCacheKey(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`
}

function formatMonthLabel(year: number, month: number) {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)))
}

function formatDateHeading(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number)
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y!, m! - 1, d!)))
}

function formatEventTime(iso: string, timeZone: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone,
    }).format(date)
  } catch {
    return ""
  }
}

function cellIntensityClass(intensity: 0 | 1 | 2 | 3) {
  if (intensity === 3) {
    return "border-success bg-success text-success-foreground"
  }
  if (intensity === 2) {
    return "border-success-line bg-success/35 text-foreground"
  }
  if (intensity === 1) {
    return "border-success-line bg-success-soft text-success-ink"
  }
  return "border-transparent bg-muted/40 text-foreground/75 hover:bg-muted"
}

export function StudyTimelineCard({
  workspaceSlug,
  initialData,
}: {
  workspaceSlug: string
  initialData: StudyTimelineMonthData
}) {
  const cacheRef = useRef<Map<string, StudyTimelineMonthData>>(
    new Map([
      [monthCacheKey(initialData.year, initialData.month), initialData],
    ])
  )
  const requestIdRef = useRef(0)

  const [monthData, setMonthData] =
    useState<StudyTimelineMonthData>(initialData)
  const [selectedDate, setSelectedDate] = useState<string>(initialData.todayKey)
  const [stageFilter, setStageFilter] = useState<"all" | StudyActivityKind>(
    "all"
  )
  const [loadingMonth, setLoadingMonth] = useState(false)

  async function loadMonth(
    year: number,
    month: number,
    nextSelectedDate?: string
  ) {
    const key = monthCacheKey(year, month)
    const cached = cacheRef.current.get(key)
    if (cached) {
      requestIdRef.current += 1
      setMonthData(cached)
      setLoadingMonth(false)
      if (nextSelectedDate) setSelectedDate(nextSelectedDate)
      return
    }

    const requestId = ++requestIdRef.current
    setLoadingMonth(true)
    if (nextSelectedDate) setSelectedDate(nextSelectedDate)
    try {
      const next = await getStudyTimelineMonthAction({
        workspaceSlug,
        year,
        month,
      })
      cacheRef.current.set(key, next)
      if (requestIdRef.current === requestId) {
        setMonthData(next)
      }
    } catch {
      // Retain previously loaded month on transient failure.
    } finally {
      if (requestIdRef.current === requestId) {
        setLoadingMonth(false)
      }
    }
  }

  function handleShiftMonth(delta: number) {
    const target = shiftYearMonth(monthData.year, monthData.month, delta)
    const isTodayMonth =
      monthData.todayKey.slice(0, 7) === monthCacheKey(target.year, target.month)
    const nextDate = isTodayMonth
      ? monthData.todayKey
      : `${monthCacheKey(target.year, target.month)}-01`
    void loadMonth(target.year, target.month, nextDate)
  }

  function handleSelectCell(dateKey: string) {
    setSelectedDate(dateKey)
    const [cellYear, cellMonth] = dateKey.split("-").map(Number)
    if (cellYear !== monthData.year || cellMonth !== monthData.month) {
      void loadMonth(cellYear!, cellMonth!, dateKey)
    }
  }

  function handleShiftDay(deltaDays: number) {
    const nextDate = shiftIsoDateKey(selectedDate, deltaDays)
    handleSelectCell(nextDate)
  }

  function handleJumpToday() {
    handleSelectCell(monthData.todayKey)
  }

  const dayEvents = useMemo(
    () => monthData.eventsByDate[selectedDate] ?? [],
    [monthData.eventsByDate, selectedDate]
  )

  const stageCounts = useMemo(() => {
    const counts: Record<StudyActivityKind, number> = {
      learning: 0,
      revision: 0,
      practice: 0,
      test: 0,
    }
    for (const event of dayEvents) {
      counts[event.kind] += 1
    }
    return counts
  }, [dayEvents])

  const visibleEvents = useMemo(
    () =>
      stageFilter === "all"
        ? dayEvents
        : dayEvents.filter((event) => event.kind === stageFilter),
    [dayEvents, stageFilter]
  )

  const { streaks } = monthData
  const viewedMonthPrefix = monthCacheKey(monthData.year, monthData.month)
  const todayMonthPrefix = monthData.todayKey.slice(0, 7)
  const isCurrentMonth = viewedMonthPrefix === todayMonthPrefix
  const isFutureMonth = viewedMonthPrefix > todayMonthPrefix
  const daysInViewedMonth = new Date(
    Date.UTC(monthData.year, monthData.month, 0)
  ).getUTCDate()
  const denominatorDays = isCurrentMonth
    ? Math.max(1, Number(monthData.todayKey.slice(8, 10)) || 1)
    : daysInViewedMonth
  const activeDaysInViewedMonth = useMemo(
    () =>
      monthData.cells.filter((cell) => cell.inCurrentMonth && cell.count > 0)
        .length,
    [monthData.cells]
  )
  const consistencyPct = isFutureMonth
    ? 0
    : Math.min(
        100,
        Math.round((activeDaysInViewedMonth / Math.max(1, denominatorDays)) * 100)
      )
  const todayHasActivity = (monthData.countsByDate[monthData.todayKey] ?? 0) > 0

  return (
    <section
      aria-labelledby="study-timeline-heading"
      className="scroll-mt-20 overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div className="flex flex-col divide-y divide-border lg:flex-row lg:divide-x lg:divide-y-0">
        {/* Left column: Summary, Heatmap Calendar & Streaks */}
        <div className="flex flex-col gap-3 p-3.5 sm:gap-4 sm:p-5 lg:w-[320px] lg:shrink-0">
          <div className="space-y-2 rounded-xl border border-success-line bg-success-soft p-3 sm:space-y-2.5 sm:p-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="study-timeline-heading"
                className="text-xs font-medium tracking-wide text-success-ink uppercase"
              >
                Study Timeline
              </h2>
              {isCurrentMonth ? (
                <Badge
                  variant="outline"
                  className={cn(
                    "shrink-0",
                    todayHasActivity
                      ? "border-success-line bg-background/70 text-success-ink"
                      : "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
                  )}
                >
                  {todayHasActivity ? "Active today" : "Log today"}
                </Badge>
              ) : (
                <CalendarDaysIcon
                  className="size-4.5 shrink-0 text-success-ink"
                  aria-hidden="true"
                />
              )}
            </div>
            <p className="font-heading text-2xl font-semibold text-success-ink tabular-nums">
              {activeDaysInViewedMonth} / {denominatorDays} days
            </p>
            <div
              role="progressbar"
              aria-label="Monthly study consistency"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={consistencyPct}
              className="h-1.5 w-full overflow-hidden rounded-full bg-background/60"
            >
              <div
                className="h-full rounded-full bg-success transition-all"
                style={{ width: `${consistencyPct}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {consistencyPct}% consistency · {streaks.totalActiveDays} active
              in past year
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Previous month"
                onClick={() => handleShiftMonth(-1)}
              >
                <ChevronLeftIcon aria-hidden="true" />
              </Button>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                {loadingMonth ? (
                  <Loader2Icon
                    className="size-3.5 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : null}
                {formatMonthLabel(monthData.year, monthData.month)}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Next month"
                onClick={() => handleShiftMonth(1)}
              >
                <ChevronRightIcon aria-hidden="true" />
              </Button>
            </div>

            <div className="grid grid-cols-7 gap-1 px-0.5 py-0.5 text-center">
              {WEEKDAY_LABELS.map((day) => (
                <span
                  key={day}
                  className="py-1 text-[11px] font-medium text-muted-foreground"
                >
                  {day}
                </span>
              ))}
              {monthData.cells.map((cell) => {
                const isSelected = cell.dateKey === selectedDate
                const isToday = cell.dateKey === monthData.todayKey
                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => handleSelectCell(cell.dateKey)}
                    aria-label={`${formatDateHeading(cell.dateKey)}, ${cell.count} ${cell.count === 1 ? "activity" : "activities"}${cell.isExamDay ? ", Exam Day" : ""}`}
                    aria-pressed={isSelected}
                    className={cn(
                      "relative flex h-9 cursor-pointer items-center justify-center rounded-lg border text-xs tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10 lg:aspect-square lg:h-auto",
                      cellIntensityClass(cell.intensity),
                      !cell.inCurrentMonth && "opacity-40",
                      isSelected &&
                        "font-semibold ring-2 ring-ring ring-offset-2 ring-offset-background",
                      isToday && !isSelected && "font-semibold"
                    )}
                  >
                    {cell.dayOfMonth}
                    {cell.isExamDay ? (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 size-1.5 rounded-full bg-brand-amber"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2.5 rounded-xs border border-success-line bg-success-soft"
                  aria-hidden="true"
                />
                <span>Light</span>
                <span
                  className="inline-block size-2.5 rounded-xs border border-success-line bg-success/35"
                  aria-hidden="true"
                />
                <span>Med</span>
                <span
                  className="inline-block size-2.5 rounded-xs border border-success bg-success"
                  aria-hidden="true"
                />
                <span>High</span>
              </div>
              <div className="flex items-center gap-1">
                <span
                  className="inline-block size-2 rounded-full bg-brand-amber"
                  aria-hidden="true"
                />
                <span>Exam Day</span>
              </div>
            </div>
          </div>

          <div className="mt-auto grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-muted/20">
            <div className="flex items-center justify-between gap-2 px-3 py-2.5 lg:block lg:p-3">
              <p className="text-[11px] text-muted-foreground">
                Current Streak
              </p>
              <p className="flex items-center gap-1 font-heading text-base font-semibold text-foreground tabular-nums lg:mt-0.5 lg:gap-1.5 lg:text-lg">
                <FlameIcon
                  className="size-3.5 text-brand-amber-ink lg:size-4"
                  aria-hidden="true"
                />
                {streaks.currentStreak}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 border-l border-border px-3 py-2.5 lg:block lg:p-3">
              <p className="text-[11px] text-muted-foreground">Max Streak</p>
              <p className="flex items-center gap-1 font-heading text-base font-semibold text-foreground tabular-nums lg:mt-0.5 lg:gap-1.5 lg:text-lg">
                <FlameIcon
                  className="size-3.5 text-brand-amber-ink lg:size-4"
                  aria-hidden="true"
                />
                {streaks.maxStreak}
              </p>
            </div>
          </div>
        </div>

        {/* Right column: Selected Day Activity Feed */}
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-3.5 sm:gap-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Previous day"
                onClick={() => handleShiftDay(-1)}
              >
                <ChevronLeftIcon aria-hidden="true" />
              </Button>
              <h3 className="font-heading text-sm font-semibold whitespace-nowrap text-foreground sm:text-lg">
                {formatDateHeading(selectedDate)}
              </h3>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Next day"
                onClick={() => handleShiftDay(1)}
              >
                <ChevronRightIcon aria-hidden="true" />
              </Button>
            </div>

            {selectedDate !== monthData.todayKey ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                onClick={handleJumpToday}
              >
                Today
              </Button>
            ) : dayEvents.length > 0 ? (
              <Badge variant="secondary" className="tabular-nums">
                {dayEvents.length}{" "}
                {dayEvents.length === 1 ? "activity" : "activities"}
              </Badge>
            ) : null}
          </div>

          {/* Stage filter pills — single swipeable row on mobile */}
          <div
            role="group"
            aria-label="Filter activities by stage"
            className="flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              aria-pressed={stageFilter === "all"}
              onClick={() => setStageFilter("all")}
              className={cn(
                "inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors sm:min-h-8",
                stageFilter === "all"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              )}
            >
              All
              <span className="tabular-nums opacity-75">{dayEvents.length}</span>
            </button>
            {(["learning", "revision", "practice", "test"] as const).map(
              (stage) => {
                const meta = STAGE_META[stage]
                const Icon = meta.icon
                const active = stageFilter === stage
                return (
                  <button
                    key={stage}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStageFilter(stage)}
                    className={cn(
                      "inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors sm:min-h-8",
                      active
                        ? meta.pillActiveClass
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {meta.label}
                    <span className="tabular-nums opacity-75">
                      {stageCounts[stage]}
                    </span>
                  </button>
                )
              }
            )}
          </div>

          {/* Activity feed (native page scroll on mobile, fills calendar height on desktop) */}
          {visibleEvents.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center sm:py-10">
              <CalendarDaysIcon
                className="size-5 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm font-medium text-foreground">
                No {stageFilter === "all" ? "" : `${stageFilter} `}activity
                recorded
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Log topic progress, run a Practice Room drill, or submit a mock
                test to see it here.
              </p>
            </div>
          ) : (
            <div className="lg:relative lg:min-h-0 lg:flex-1">
              <ul className="space-y-2 lg:absolute lg:inset-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
              {visibleEvents.map((event) => {
                const meta = STAGE_META[event.kind]
                const Icon = meta.icon
                const formattedTime = formatEventTime(
                  event.occurredAt,
                  monthData.timeZone
                )
                const inner = (
                  <>
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg",
                        meta.tileClass
                      )}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          {event.subjectTitle ? (
                            <Badge
                              variant="outline"
                              className="max-w-36 truncate text-[11px] font-normal text-muted-foreground sm:max-w-44"
                            >
                              {event.subjectTitle}
                            </Badge>
                          ) : null}
                          <span className="text-[11px] text-muted-foreground">
                            {meta.label}
                          </span>
                        </div>
                        <time
                          dateTime={event.occurredAt}
                          className="shrink-0 text-[11px] text-muted-foreground tabular-nums"
                        >
                          {formattedTime}
                        </time>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-sm leading-snug font-medium text-foreground sm:truncate">
                        {event.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {event.subtitle}
                      </p>
                    </div>
                  </>
                )

                return (
                  <li key={event.id}>
                    {event.href ? (
                      <Link
                        href={event.href}
                        className="flex items-start gap-3 rounded-xl border border-border bg-background/60 p-3 transition-colors hover:bg-accent/50"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div className="flex items-start gap-3 rounded-xl border border-border bg-background/60 p-3">
                        {inner}
                      </div>
                    )}
                  </li>
                )
              })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
