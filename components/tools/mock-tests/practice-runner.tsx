"use client"

import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalculatorIcon,
  CheckCircle2Icon,
  ClockIcon,
  Loader2Icon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SparklesIcon,
  TrophyIcon,
  XCircleIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  retryMissedPracticeSessionAction,
  submitPracticeCheckAction,
} from "@/lib/tools/mock-tests/actions/practice-actions"
import { formatQuestionSourceBadge } from "@/lib/tools/mock-tests/question-metadata"
import type {
  PracticeSessionDetail,
  PracticeSessionQuestionItem,
} from "@/lib/tools/mock-tests/practice-service"
import {
  QuestionExplanation,
  QuestionMetadata,
  QuestionOptions,
  QuestionStem,
} from "./questions/question-view"
import { QuestionSourceTags } from "./questions/question-source-tags"
import {
  EMPTY_RESPONSE,
  isChoiceKind,
  type QuestionResponseValue,
} from "./questions/question-types"
import { cn } from "@/lib/utils"

const VirtualCalculator = dynamic(
  () => import("./virtual-calculator").then((mod) => mod.VirtualCalculator),
  { ssr: false }
)

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
}

type CheckState = NonNullable<PracticeSessionQuestionItem["check"]>

export function PracticeRunner({
  workspaceSlug,
  initialSession,
}: {
  workspaceSlug: string
  initialSession: PracticeSessionDetail
}) {
  const router = useRouter()
  const [questions, setQuestions] = useState(initialSession.questions)
  const [sessionCompleted, setSessionCompleted] = useState(
    initialSession.status === "completed"
  )
  const [showSummary, setShowSummary] = useState(
    initialSession.status === "completed"
  )
  const [activeIndex, setActiveIndex] = useState(() => {
    const firstUnchecked = initialSession.questions.findIndex((q) => !q.check)
    return firstUnchecked >= 0 ? firstUnchecked : 0
  })

  const [responsesById, setResponsesById] = useState<
    Record<string, QuestionResponseValue>
  >(() => {
    const initial: Record<string, QuestionResponseValue> = {}
    for (const q of initialSession.questions) {
      initial[q.id] = q.check
        ? {
            selectedKeys: q.check.selectedKeys,
            answerText: q.check.answerText ?? "",
          }
        : EMPTY_RESPONSE
    }
    return initial
  })

  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [paused, setPaused] = useState(false)
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false)
  const [checking, startCheck] = useTransition()
  const [retrying, startRetry] = useTransition()
  const pillRefs = useRef<Array<HTMLButtonElement | null>>([])
  const feedbackRef = useRef<HTMLDivElement | null>(null)
  const justCheckedIdRef = useRef<string | null>(null)

  const activeQuestion = questions[activeIndex]
  const activeCheck = activeQuestion?.check ?? null
  const activeResponse = activeQuestion
    ? (responsesById[activeQuestion.id] ?? EMPTY_RESPONSE)
    : EMPTY_RESPONSE
  const hasActiveSource = Boolean(
    formatQuestionSourceBadge(activeQuestion?.source)
  )
  const activeHistory = activeQuestion?.history ?? { attempts: 0, correct: 0 }
  const historyAccuracy =
    activeHistory.attempts > 0
      ? Math.round((activeHistory.correct / activeHistory.attempts) * 100)
      : null

  // Keep the active question pill centered inside the horizontal strip on mobile.
  useEffect(() => {
    if (showSummary) return
    if (
      typeof window !== "undefined" &&
      !window.matchMedia("(max-width: 1023px)").matches
    ) {
      return
    }
    const activePill = pillRefs.current[activeIndex]
    if (activePill && typeof activePill.scrollIntoView === "function") {
      activePill.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      })
    }
  }, [activeIndex, showSummary])

  // Bring instant feedback into view on small screens right after checking.
  useEffect(() => {
    if (!activeCheck || justCheckedIdRef.current !== activeCheck.logId) return
    justCheckedIdRef.current = null
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 639px)").matches
    ) {
      feedbackRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      })
    }
  }, [activeCheck])

  // Per-question timer pauses automatically on feedback screen or summary view.
  useEffect(() => {
    if (paused || showSummary || activeCheck || !activeQuestion) return
    const handle = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)
    return () => clearInterval(handle)
  }, [paused, showSummary, activeCheck, activeQuestion])

  const stats = useMemo(() => {
    let checked = 0
    let correct = 0
    let totalTime = 0
    let timedCount = 0
    const missed: PracticeSessionQuestionItem[] = []
    for (const q of questions) {
      if (!q.check) continue
      checked += 1
      if (q.check.isCorrect) correct += 1
      else missed.push(q)
      if (typeof q.check.timeSpentSeconds === "number") {
        totalTime += q.check.timeSpentSeconds
        timedCount += 1
      }
    }
    return {
      checked,
      correct,
      incorrect: checked - correct,
      total: questions.length,
      accuracy: checked > 0 ? Math.round((correct / checked) * 100) : null,
      totalTime,
      avgTime: timedCount > 0 ? Math.round(totalTime / timedCount) : 0,
      missed,
    }
  }, [questions])
  const progressPct =
    stats.total > 0 ? Math.round((stats.checked / stats.total) * 100) : 0

  function jumpTo(index: number) {
    if (index < 0 || index >= questions.length) return
    setShowSummary(false)
    setActiveIndex(index)
    setElapsedSeconds(0)
    setPaused(false)
  }

  function moveNext() {
    if (activeIndex < questions.length - 1) {
      jumpTo(activeIndex + 1)
      return
    }
    const firstUnchecked = questions.findIndex(
      (q, i) => i !== activeIndex && !q.check
    )
    if (firstUnchecked >= 0) {
      jumpTo(firstUnchecked)
      return
    }
    setShowSummary(true)
  }

  function handleCheck() {
    if (!activeQuestion || checking || activeCheck) return
    const isChoice = isChoiceKind(activeQuestion.kind)
    const hasAnswer = isChoice
      ? activeResponse.selectedKeys.length > 0
      : Boolean(activeResponse.answerText.trim())
    if (!hasAnswer) {
      toast.warning("Select or enter an answer first.")
      return
    }

    const spent = elapsedSeconds
    startCheck(async () => {
      const result = await submitPracticeCheckAction({
        workspaceSlug,
        questionId: activeQuestion.id,
        sessionId: initialSession.id,
        selectedKeys: isChoice ? [...activeResponse.selectedKeys] : [],
        answerText: isChoice ? null : activeResponse.answerText.trim(),
        timeSpentSeconds: spent,
      })
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      const nextCheck: CheckState = {
        logId: result.logId,
        isCorrect: result.isCorrect,
        selectedKeys: isChoice ? [...activeResponse.selectedKeys] : [],
        answerText: isChoice ? null : activeResponse.answerText.trim(),
        timeSpentSeconds: spent,
        correctKeys: result.correctKeys,
        numericAnswer: result.numericAnswer,
        textAnswer: result.textAnswer,
        explanation: result.explanation,
        occurredAt: new Date().toISOString(),
      }
      justCheckedIdRef.current = nextCheck.logId
      setQuestions((current) =>
        current.map((item) => {
          if (item.id !== activeQuestion.id) return item
          const prevHistory = item.history ?? { attempts: 0, correct: 0 }
          return {
            ...item,
            check: nextCheck,
            history: {
              attempts: prevHistory.attempts + 1,
              correct: prevHistory.correct + (result.isCorrect ? 1 : 0),
            },
          }
        })
      )
      if (result.sessionCompleted) {
        setSessionCompleted(true)
      }
    })
  }

  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {})

  useEffect(() => {
    keyHandlerRef.current = (event: KeyboardEvent) => {
      if (showSummary || !activeQuestion) return
      if (event.ctrlKey || event.metaKey || event.altKey) return

      const target = event.target as HTMLElement | null
      if (target?.closest('[data-tcs-calculator="true"]')) return
      const tag = target?.tagName
      const isNumericInput = target?.id === "practice-numeric-answer"
      const isFormField =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable)

      if (event.key === "Enter") {
        if (isFormField) {
          if (isNumericInput && !activeCheck) {
            const hasAnswer = Boolean(activeResponse.answerText.trim())
            if (hasAnswer) {
              event.preventDefault()
              handleCheck()
            }
          }
          return
        }
        if (tag === "BUTTON" || tag === "A") return
        if (!activeCheck) {
          const isChoice = isChoiceKind(activeQuestion.kind)
          const hasAnswer = isChoice
            ? activeResponse.selectedKeys.length > 0
            : Boolean(activeResponse.answerText.trim())
          if (hasAnswer) {
            event.preventDefault()
            handleCheck()
          }
        } else {
          event.preventDefault()
          moveNext()
        }
        return
      }

      if (isFormField) return

      if (event.key === "ArrowLeft") {
        if (activeIndex > 0) {
          event.preventDefault()
          jumpTo(activeIndex - 1)
        }
        return
      }
      if (event.key === "ArrowRight") {
        if (activeIndex < questions.length - 1) {
          event.preventDefault()
          jumpTo(activeIndex + 1)
        }
        return
      }

      if (activeCheck || !isChoiceKind(activeQuestion.kind)) return

      let matchedKey: string | undefined
      if (/^[1-9]$/.test(event.key)) {
        const idx = Number(event.key) - 1
        matchedKey = activeQuestion.options[idx]?.key
      } else if (/^[a-i]$/i.test(event.key)) {
        const upper = event.key.toUpperCase()
        matchedKey = activeQuestion.options.find(
          (opt) => opt.key.toUpperCase() === upper
        )?.key
      }

      if (!matchedKey) return
      event.preventDefault()
      setResponsesById((prev) => {
        const current = prev[activeQuestion.id] ?? EMPTY_RESPONSE
        const nextKeys =
          activeQuestion.kind === "MULTIPLE_CHOICE"
            ? current.selectedKeys.includes(matchedKey)
              ? current.selectedKeys.filter((k) => k !== matchedKey)
              : [...current.selectedKeys, matchedKey]
            : [matchedKey]
        return {
          ...prev,
          [activeQuestion.id]: {
            ...current,
            selectedKeys: nextKeys,
          },
        }
      })
    }
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => keyHandlerRef.current(event)
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  function handleRetryMissed() {
    if (retrying || stats.missed.length === 0) return
    startRetry(async () => {
      const result = await retryMissedPracticeSessionAction({
        workspaceSlug,
        questionIds: stats.missed.map((q) => q.id),
        sourceSessionTitle: initialSession.title,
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

  if (questions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center">
        <p className="text-sm text-muted-foreground">
          This practice session has no available questions.
        </p>
        <Link
          href={workspaceRoutes.mockTests.practice(workspaceSlug)}
          className={buttonVariants({
            variant: "outline",
            className: "mt-4 h-11",
          })}
        >
          Back to Practice
        </Link>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
      {/* Flat, borderless session header */}
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h1 className="min-w-0 font-heading text-xl font-bold tracking-tight [overflow-wrap:anywhere] text-foreground sm:text-2xl">
            {initialSession.title}
          </h1>
          {initialSession.source === "agent" ? (
            <Badge
              variant="outline"
              className="shrink-0 border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink"
            >
              <SparklesIcon aria-hidden="true" />
              Agent
            </Badge>
          ) : null}
        </div>
        {initialSession.note ? (
          <p className="line-clamp-1 max-w-4xl text-xs text-muted-foreground [overflow-wrap:anywhere] sm:line-clamp-2">
            {initialSession.note}
          </p>
        ) : null}
      </header>

      {/* Mobile/tablet (< lg) compact controls strip & pill navigation */}
      <div className="flex min-w-0 flex-col gap-3 lg:hidden">
        <div
          aria-hidden="true"
          className="h-0.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full bg-brand-violet transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline" className="tabular-nums">
            {showSummary
              ? "Summary"
              : `Question ${activeIndex + 1} of ${questions.length}`}
          </Badge>
          <Badge
            variant="secondary"
            className={cn(
              "tabular-nums",
              stats.accuracy !== null && stats.accuracy >= 70
                ? "bg-success-soft text-success-ink"
                : "bg-muted text-muted-foreground"
            )}
          >
            {stats.accuracy !== null
              ? `${stats.correct}/${stats.checked} · ${stats.accuracy}%`
              : "0 checked"}
          </Badge>
          {!showSummary && !activeCheck ? (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Resume timer" : "Pause timer"}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-2.5 font-mono text-xs text-muted-foreground tabular-nums hover:text-foreground"
            >
              {paused ? (
                <PlayIcon className="size-3" aria-hidden="true" />
              ) : (
                <PauseIcon className="size-3" aria-hidden="true" />
              )}
              {formatTimer(elapsedSeconds)}
            </button>
          ) : null}
          {!showSummary ? (
            <button
              type="button"
              onClick={() => setIsCalculatorOpen((open) => !open)}
              aria-label={
                isCalculatorOpen ? "Close calculator" : "Open calculator"
              }
              aria-pressed={isCalculatorOpen}
              className={cn(
                "inline-flex h-8 cursor-pointer items-center justify-center rounded-full border px-2.5 text-xs transition-colors",
                isCalculatorOpen
                  ? "border-primary/40 bg-secondary text-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              )}
            >
              <CalculatorIcon className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
          {sessionCompleted && !showSummary ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowSummary(true)}
              className="h-8"
            >
              View summary
            </Button>
          ) : null}
        </div>

        <nav
          aria-label="Practice question navigation"
          className="flex gap-1.5 overflow-x-auto px-1 py-1"
        >
          {questions.map((q, idx) => {
            const isCurrent = !showSummary && idx === activeIndex
            const status = q.check
              ? q.check.isCorrect
                ? "correct"
                : "incorrect"
              : "unanswered"
            return (
              <button
                key={q.id}
                ref={(el) => {
                  pillRefs.current[idx] = el
                }}
                type="button"
                onClick={() => jumpTo(idx)}
                aria-label={`Question ${idx + 1} (${status})`}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex h-9 min-w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border px-2 text-xs font-medium tabular-nums transition-colors",
                  status === "correct" &&
                    "border-success-line bg-success-soft text-success-ink",
                  status === "incorrect" &&
                    "border-destructive/40 bg-destructive/10 text-destructive",
                  status === "unanswered" &&
                    "border-border bg-card text-muted-foreground hover:bg-muted",
                  isCurrent &&
                    "ring-2 ring-ring ring-offset-2 ring-offset-background"
                )}
              >
                {idx + 1}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Session Complete Summary View */}
      {showSummary ? (
        <section className="space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-violet-soft text-brand-violet-ink">
                <TrophyIcon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-heading text-xl font-semibold text-foreground">
                  Session complete
                </h2>
                <p className="text-sm text-muted-foreground">
                  All checks have been saved to your Practice History and
                  unified weak-topic mastery.
                </p>
              </div>
            </div>
            <div
              className={cn(
                "grid w-full gap-2.5 sm:flex sm:w-auto sm:shrink-0 sm:items-center",
                stats.missed.length > 0 ? "grid-cols-2" : "grid-cols-1"
              )}
            >
              {stats.missed.length > 0 ? (
                <Button
                  type="button"
                  disabled={retrying}
                  onClick={handleRetryMissed}
                  className="h-11 w-full sm:h-10 sm:w-auto"
                >
                  {retrying ? (
                    <Loader2Icon
                      className="animate-spin"
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                  ) : (
                    <RotateCcwIcon
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                  )}
                  Retry Missed ({stats.missed.length}{" "}
                  {stats.missed.length === 1 ? "Q" : "Qs"})
                </Button>
              ) : null}
              <Button
                variant="outline"
                className="h-11 w-full sm:h-10 sm:w-auto"
                render={
                  <Link
                    href={workspaceRoutes.mockTests.practice(workspaceSlug)}
                  />
                }
              >
                Back to Practice
              </Button>
            </div>
          </div>

          <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-border sm:grid-cols-4">
            {[
              {
                label: "Accuracy",
                value: stats.accuracy !== null ? `${stats.accuracy}%` : "—",
              },
              { label: "Correct", value: `${stats.correct} / ${stats.total}` },
              { label: "Total time", value: formatTimer(stats.totalTime) },
              { label: "Avg time / Q", value: `${stats.avgTime}s` },
            ].map((item, i) => (
              <div
                key={item.label}
                className={cn(
                  "p-4",
                  i % 2 === 1 && "border-l border-border",
                  i > 1 && "border-t border-border sm:border-t-0",
                  i === 2 && "sm:border-l sm:border-border"
                )}
              >
                <dt className="text-xs text-muted-foreground">{item.label}</dt>
                <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>

          {stats.missed.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">
                Missed questions ({stats.missed.length})
              </h3>
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {stats.missed.map((q) => {
                  const originalIndex = questions.findIndex(
                    (entry) => entry.id === q.id
                  )
                  return (
                    <li
                      key={q.id}
                      className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground">
                            Q{originalIndex + 1}
                          </span>
                          <QuestionSourceTags
                            metadata={{
                              source: q.source,
                              tags: q.tags,
                            }}
                            maxTags={3}
                          />
                        </div>
                        <div className="min-w-0 overflow-x-auto">
                          <QuestionStem stem={q.stem} compact />
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-10 w-full shrink-0 sm:h-9 sm:w-auto"
                        onClick={() => jumpTo(originalIndex)}
                      >
                        Review
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-success-line bg-success-soft p-4 text-sm font-medium text-success-ink">
              <CheckCircle2Icon className="size-4 shrink-0" aria-hidden="true" />
              Perfect score — every question answered correctly!
            </div>
          )}
        </section>
      ) : activeQuestion ? (
        /* Active two-column desktop layout (stacked single-column < lg) */
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_272px] lg:items-start lg:gap-6">
          {/* Left column: compact question & answer card + sticky action dock */}
          <div className="min-w-0">
          <article className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-col gap-2 border-b border-border pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <QuestionMetadata
                  question={{
                    kind: activeQuestion.kind,
                    difficulty: activeQuestion.difficulty,
                  }}
                  allocation={{ number: activeIndex + 1 }}
                />
                {activeHistory.attempts === 0 ? (
                  <Badge
                    variant="secondary"
                    className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground lg:hidden"
                  >
                    New
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums lg:hidden",
                      historyAccuracy !== null && historyAccuracy >= 70
                        ? "border-success-line bg-success-soft text-success-ink"
                        : historyAccuracy !== null && historyAccuracy < 50
                          ? "border-destructive/40 bg-destructive/10 text-destructive"
                          : "text-foreground"
                    )}
                  >
                    {activeHistory.correct}/{activeHistory.attempts}
                  </Badge>
                )}
              </div>
              {hasActiveSource ||
              activeQuestion.tags.length > 0 ||
              activeQuestion.targets.length > 0 ? (
                <div className="flex flex-col gap-1.5 lg:hidden">
                  {hasActiveSource || activeQuestion.tags.length > 0 ? (
                    <QuestionSourceTags
                      metadata={{
                        source: activeQuestion.source,
                        tags: activeQuestion.tags,
                      }}
                      maxTags={5}
                    />
                  ) : null}
                  {activeQuestion.targets.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {activeQuestion.targets.map((target) => (
                        <Badge
                          key={target.blockId}
                          variant="outline"
                          className="h-auto py-0.5 font-normal text-muted-foreground"
                        >
                          {target.title}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="min-w-0 overflow-x-auto">
              <QuestionStem
                stem={activeQuestion.stem}
                className="text-[15px] leading-6 font-medium sm:text-base sm:leading-7"
              />
            </div>

          {/* Interactive Answer Input */}
          {isChoiceKind(activeQuestion.kind) ? (
            activeCheck ? (
              <QuestionOptions
                question={{
                  kind: activeQuestion.kind,
                  stem: activeQuestion.stem,
                  options: activeQuestion.options,
                }}
                response={activeResponse}
                solution={{
                  answerKeys: activeCheck.correctKeys ?? [],
                }}
              />
            ) : (
              <QuestionOptions
                question={{
                  kind: activeQuestion.kind,
                  stem: activeQuestion.stem,
                  options: activeQuestion.options,
                }}
                response={activeResponse}
                onResponseChange={(next) =>
                  setResponsesById((prev) => ({
                    ...prev,
                    [activeQuestion.id]: next,
                  }))
                }
              />
            )
          ) : activeQuestion.kind === "NUMERIC" ? (
            <div className="w-full space-y-1.5 sm:max-w-sm">
              <label
                htmlFor="practice-numeric-answer"
                className="text-xs font-medium text-muted-foreground"
              >
                Numerical answer
              </label>
              <Input
                id="practice-numeric-answer"
                type="number"
                step="any"
                inputMode="decimal"
                disabled={Boolean(activeCheck)}
                value={activeResponse.answerText}
                onChange={(e) =>
                  setResponsesById((prev) => ({
                    ...prev,
                    [activeQuestion.id]: {
                      ...activeResponse,
                      answerText: e.target.value,
                    },
                  }))
                }
                placeholder="Enter numeric value"
                className="h-11 w-full bg-background text-base"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="practice-short-answer"
                className="text-xs font-medium text-muted-foreground"
              >
                Your answer
              </label>
              <Textarea
                id="practice-short-answer"
                rows={3}
                disabled={Boolean(activeCheck)}
                value={activeResponse.answerText}
                onChange={(e) =>
                  setResponsesById((prev) => ({
                    ...prev,
                    [activeQuestion.id]: {
                      ...activeResponse,
                      answerText: e.target.value,
                    },
                  }))
                }
                placeholder="Write your short answer…"
                className="bg-background"
              />
            </div>
          )}

          {/* Instant Feedback Panel (post-check) */}
          {activeCheck ? (
            <div className="space-y-4 border-t border-border pt-4">
              <div
                ref={feedbackRef}
                role="status"
                className={cn(
                  "flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4",
                  activeCheck.isCorrect
                    ? "border-success-line bg-success-soft text-success-ink"
                    : "border-destructive/40 bg-destructive/10 text-destructive"
                )}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {activeCheck.isCorrect ? (
                    <CheckCircle2Icon
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircleIcon
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  {activeCheck.isCorrect ? "Correct!" : "Incorrect"}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                  {activeCheck.correctKeys &&
                  activeCheck.correctKeys.length > 0 ? (
                    <span>Answer: {activeCheck.correctKeys.join(", ")}</span>
                  ) : null}
                  {activeQuestion.kind === "NUMERIC" &&
                  activeCheck.numericAnswer !== null &&
                  activeCheck.numericAnswer !== undefined ? (
                    <span className="tabular-nums">
                      Answer: {activeCheck.numericAnswer}
                    </span>
                  ) : null}
                  {activeQuestion.kind === "SHORT_ANSWER" &&
                  activeCheck.textAnswer ? (
                    <span>Answer: {activeCheck.textAnswer}</span>
                  ) : null}
                  {typeof activeCheck.timeSpentSeconds === "number" ? (
                    <span className="inline-flex items-center gap-1 tabular-nums opacity-80">
                      <ClockIcon className="size-3.5" aria-hidden="true" />
                      {formatTimer(activeCheck.timeSpentSeconds)}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="min-w-0 overflow-x-auto">
                <QuestionExplanation explanation={activeCheck.explanation} />
              </div>
            </div>
          ) : null}

          </article>

          {/* Sticky floating action dock */}
          <div className="sticky bottom-[calc(var(--mobile-nav-clearance)+0.5rem)] z-20 mt-3 rounded-xl border border-border bg-card/95 p-2.5 shadow-lg backdrop-blur-md supports-[backdrop-filter]:bg-card/85 md:bottom-4">
            {!activeCheck ? (
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-between sm:gap-3">
                <div className="contents sm:flex sm:items-center sm:gap-2">
                  {activeIndex > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => jumpTo(activeIndex - 1)}
                      className="hidden h-10 text-muted-foreground hover:text-foreground sm:inline-flex"
                    >
                      <ArrowLeftIcon
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                      Previous
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={moveNext}
                    className="h-11 w-full sm:h-10 sm:w-auto"
                  >
                    Skip / Next
                    <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
                  </Button>
                </div>
                <Button
                  type="button"
                  disabled={checking}
                  onClick={handleCheck}
                  className="h-11 w-full sm:h-10 sm:w-auto"
                >
                  {checking ? (
                    <Loader2Icon
                      className="animate-spin"
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2Icon
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                  )}
                  Check Answer
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div
                  className={cn(
                    "hidden min-w-0 items-center gap-2 text-xs font-semibold sm:flex",
                    activeCheck.isCorrect
                      ? "text-success-ink"
                      : "text-destructive"
                  )}
                >
                  {activeCheck.isCorrect ? (
                    <CheckCircle2Icon
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircleIcon
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{activeCheck.isCorrect ? "Correct" : "Incorrect"}</span>
                  {activeCheck.correctKeys &&
                  activeCheck.correctKeys.length > 0 ? (
                    <span className="truncate font-medium text-muted-foreground">
                      · Answer: {activeCheck.correctKeys.join(", ")}
                    </span>
                  ) : null}
                  {activeQuestion.kind === "NUMERIC" &&
                  activeCheck.numericAnswer !== null &&
                  activeCheck.numericAnswer !== undefined ? (
                    <span className="font-medium text-muted-foreground tabular-nums">
                      · Answer: {activeCheck.numericAnswer}
                    </span>
                  ) : null}
                  {activeQuestion.kind === "SHORT_ANSWER" &&
                  activeCheck.textAnswer ? (
                    <span className="truncate font-medium text-muted-foreground">
                      · Answer: {activeCheck.textAnswer}
                    </span>
                  ) : null}
                </div>
                <Button
                  type="button"
                  onClick={moveNext}
                  className="h-11 w-full shrink-0 sm:h-10 sm:w-auto"
                >
                  {activeIndex < questions.length - 1 ||
                  stats.checked < questions.length
                    ? "Next Question"
                    : "View Summary"}
                  <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
                </Button>
              </div>
            )}
          </div>
          </div>

          {/* Right sticky rail (desktop lg+) */}
          <aside className="hidden lg:sticky lg:top-20 lg:flex lg:flex-col lg:gap-3">
            {/* 0. Past History Card */}
            <section
              aria-label="Past question history"
              className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5"
            >
              <span className="text-[11px] font-medium text-muted-foreground">
                Past history
              </span>
              {activeHistory.attempts === 0 ? (
                <Badge
                  variant="secondary"
                  className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                >
                  New
                </Badge>
              ) : (
                <span
                  className={cn(
                    "text-xs font-semibold tabular-nums",
                    historyAccuracy !== null && historyAccuracy >= 70
                      ? "text-success-ink"
                      : historyAccuracy !== null && historyAccuracy < 50
                        ? "text-destructive"
                        : "text-foreground"
                  )}
                >
                  {activeHistory.attempts >= 2
                    ? `${activeHistory.correct}/${activeHistory.attempts} · ${historyAccuracy}%`
                    : `${activeHistory.correct}/${activeHistory.attempts} correct`}
                </span>
              )}
            </section>

            {/* 1. Progress & Question Heatmap Card */}
            <section
              aria-label="Session progress and question palette"
              className="space-y-3.5 rounded-xl border border-border bg-card p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground tabular-nums">
                  Question {activeIndex + 1} of {questions.length}
                </span>
                {!activeCheck ? (
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    aria-label={paused ? "Resume timer" : "Pause timer"}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2 font-mono text-[11px] text-muted-foreground tabular-nums hover:text-foreground"
                  >
                    {paused ? (
                      <PlayIcon className="size-3" aria-hidden="true" />
                    ) : (
                      <PauseIcon className="size-3" aria-hidden="true" />
                    )}
                    {formatTimer(elapsedSeconds)}
                  </button>
                ) : null}
              </div>

              <div className="space-y-2">
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full rounded-full bg-brand-violet transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground tabular-nums">
                  <span
                    className={cn(
                      "font-medium",
                      stats.accuracy !== null && stats.accuracy >= 70
                        ? "text-success-ink"
                        : "text-foreground"
                    )}
                  >
                    {stats.accuracy !== null
                      ? `${stats.correct}/${stats.checked} · ${stats.accuracy}%`
                      : "0 checked"}
                  </span>
                  <span>
                    {stats.correct} right · {stats.incorrect} missed
                  </span>
                </div>
              </div>

              <nav
                aria-label="Question palette"
                className="grid grid-cols-5 gap-1.5"
              >
                {questions.map((q, idx) => {
                  const isCurrent = idx === activeIndex
                  const status = q.check
                    ? q.check.isCorrect
                      ? "correct"
                      : "incorrect"
                    : "unanswered"
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => jumpTo(idx)}
                      aria-label={`Question ${idx + 1} (${status})`}
                      aria-current={isCurrent ? "step" : undefined}
                      className={cn(
                        "flex h-8 w-full cursor-pointer items-center justify-center rounded-lg border text-xs font-medium tabular-nums transition-colors",
                        status === "correct" &&
                          "border-success-line bg-success-soft text-success-ink",
                        status === "incorrect" &&
                          "border-destructive/40 bg-destructive/10 text-destructive",
                        status === "unanswered" &&
                          "border-border bg-background text-muted-foreground hover:bg-muted",
                        isCurrent &&
                          "ring-2 ring-ring ring-offset-1 ring-offset-card"
                      )}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </nav>

              <Button
                type="button"
                variant={isCalculatorOpen ? "secondary" : "outline"}
                size="sm"
                aria-pressed={isCalculatorOpen}
                onClick={() => setIsCalculatorOpen((open) => !open)}
                className="h-8 w-full justify-center gap-1.5"
              >
                <CalculatorIcon className="size-3.5" aria-hidden="true" />
                Calculator
              </Button>

              {sessionCompleted ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowSummary(true)}
                  className="h-9 w-full"
                >
                  View summary
                </Button>
              ) : null}
            </section>

            {/* 2. Question Context Card (source, topics & tags) */}
            {hasActiveSource ||
            activeQuestion.targets.length > 0 ||
            activeQuestion.tags.length > 0 ? (
              <section
                aria-label="Question source, topics, and tags"
                className="space-y-2.5 rounded-xl border border-border bg-card p-3.5"
              >
                {hasActiveSource ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Source
                    </p>
                    <QuestionSourceTags
                      metadata={{ source: activeQuestion.source, tags: [] }}
                    />
                  </div>
                ) : null}
                {activeQuestion.targets.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Topics
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeQuestion.targets.map((target) => (
                        <Badge
                          key={target.blockId}
                          variant="outline"
                          className="h-auto max-w-full py-0.5 font-normal whitespace-normal text-muted-foreground"
                        >
                          <span className="min-w-0 [overflow-wrap:anywhere]">
                            {target.title}
                          </span>
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}
                {activeQuestion.tags.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Tags
                    </p>
                    <QuestionSourceTags
                      metadata={{ source: null, tags: activeQuestion.tags }}
                      maxTags={6}
                    />
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* 3. Keyboard shortcuts hint */}
            <p className="px-1 text-center text-[11px] text-muted-foreground">
              {!activeCheck &&
              isChoiceKind(activeQuestion.kind) &&
              activeQuestion.options.length > 0 ? (
                <>
                  <kbd className="rounded border border-border bg-muted/50 px-1 py-0.5 font-sans font-medium text-foreground/80">
                    1–{Math.min(activeQuestion.options.length, 9)}
                  </kbd>{" "}
                  select ·{" "}
                </>
              ) : null}
              <kbd className="rounded border border-border bg-muted/50 px-1 py-0.5 font-sans font-medium text-foreground/80">
                Enter
              </kbd>{" "}
              check/next ·{" "}
              <kbd className="rounded border border-border bg-muted/50 px-1 py-0.5 font-sans font-medium text-foreground/80">
                ← →
              </kbd>{" "}
              nav
            </p>
          </aside>
        </div>
      ) : null}

      {isCalculatorOpen ? (
        <VirtualCalculator
          isOpen={isCalculatorOpen}
          onClose={() => setIsCalculatorOpen(false)}
        />
      ) : null}
    </div>
  )
}
