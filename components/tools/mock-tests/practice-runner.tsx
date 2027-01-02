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
  ChevronDownIcon,
  ClockIcon,
  HomeIcon,
  InfoIcon,
  Loader2Icon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SparklesIcon,
  StarIcon,
  TargetIcon,
  TrophyIcon,
  Undo2Icon,
  XCircleIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { highYieldBadgeClass } from "@/components/tools/exam-prep/subjects/shared-styles"
import { TopicProgressStepper } from "@/components/tools/exam-prep/subjects/syllabus/topic-progress-stepper"
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  retryMissedPracticeSessionAction,
  submitPracticeCheckAction,
  togglePracticeTopicSyncAction,
} from "@/lib/tools/mock-tests/actions/practice-actions"
import { markResponse } from "@/lib/tools/definitions/mock-tests/calculations/scoring"
import { formatQuestionSourceBadge } from "@/lib/tools/mock-tests/question-metadata"
import type {
  PracticeSessionDetail,
  PracticeSessionQuestionItem,
  SyncedPracticeTopic,
} from "@/lib/tools/mock-tests/practice-service"
import {
  QuestionExplanation,
  QuestionMetadata,
  QuestionOptions,
  QuestionStem,
} from "./questions/question-view"
import { QuestionIdCopyButton } from "./questions/question-id-copy-button"
import { QuestionSourceTags } from "./questions/question-source-tags"
import { QuestionDifficultyBadge } from "./questions/question-difficulty-badge"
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
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
}

function compactKindLabel(kind: PracticeSessionQuestionItem["kind"]): string {
  switch (kind) {
    case "SINGLE_CHOICE":
      return "MCQ"
    case "MULTIPLE_CHOICE":
      return "MSQ"
    case "NUMERIC":
      return "NAT"
    case "TRUE_FALSE":
      return "T/F"
    default:
      return "Short"
  }
}

type CheckState = NonNullable<PracticeSessionQuestionItem["check"]>

export type PracticeEnterTarget = {
  tagName?: string
  id?: string
  isContentEditable?: boolean
  inCalculator: boolean
  inOptions: boolean
}

export function resolvePracticeEnterAction(args: {
  target: PracticeEnterTarget
  hasActiveCheck: boolean
  isChoice: boolean
  selectedKeysCount: number
  answerText: string
}): { action: "ignore" | "check" | "next"; preventDefault: boolean } {
  if (args.target.inCalculator) {
    return { action: "ignore", preventDefault: false }
  }
  const tag = args.target.tagName
  const isNumericInput = args.target.id === "practice-numeric-answer"
  const isOptionControl = args.target.inOptions
  const isFormField =
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    Boolean(args.target.isContentEditable)

  if (isFormField && !isNumericInput && !isOptionControl) {
    return { action: "ignore", preventDefault: false }
  }
  if ((tag === "BUTTON" || tag === "A") && !isOptionControl) {
    return { action: "ignore", preventDefault: false }
  }

  if (!args.hasActiveCheck) {
    const hasAnswer = args.isChoice
      ? args.selectedKeysCount > 0
      : Boolean(args.answerText.trim())
    if (hasAnswer) {
      return { action: "check", preventDefault: true }
    }
    return { action: "ignore", preventDefault: isOptionControl }
  }

  return { action: "next", preventDefault: true }
}

export function PracticeRunner({
  workspaceSlug,
  initialSession,
}: {
  workspaceSlug: string
  initialSession: PracticeSessionDetail
}) {
  const router = useRouter()
  const [questions, setQuestions] = useState(initialSession.questions)
  const [serverCompleted, setServerCompleted] = useState(
    initialSession.status === "completed"
  )
  const sessionCompleted =
    serverCompleted ||
    (questions.length > 0 && questions.every((q) => Boolean(q.check)))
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
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false)
  const [checking, startCheck] = useTransition()
  const [retrying, startRetry] = useTransition()
  const [syncedTopics, setSyncedTopics] = useState<
    Array<SyncedPracticeTopic & { autoIncremented: boolean; saving?: boolean }>
  >([])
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
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" })
    }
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
    const selectedKeys = isChoice ? [...activeResponse.selectedKeys] : []
    const answerText = isChoice ? null : activeResponse.answerText.trim()
    const hasAnswer = isChoice ? selectedKeys.length > 0 : Boolean(answerText)
    if (!hasAnswer) {
      toast.warning("Select or enter an answer first.")
      return
    }

    const spent = elapsedSeconds
    const targetQuestion = activeQuestion
    const sol = targetQuestion.solution

    if (sol) {
      const scored = markResponse({
        kind: targetQuestion.kind,
        selectedKeys,
        answerText,
        correctKeys: sol.correctKeys,
        numericAnswer: sol.numericAnswer,
        textAnswer: sol.textAnswer,
        marks: 1,
        negativeMarks: 0,
      })
      if (scored.unanswered) {
        toast.warning("Select or enter an answer first.")
        return
      }

      const isCorrect = scored.isCorrect === true
      const pendingLogId = `pending-${crypto.randomUUID()}`
      const prevCheck = targetQuestion.check
      const prevHistory = targetQuestion.history

      const optimisticCheck: CheckState = {
        logId: pendingLogId,
        isCorrect,
        selectedKeys,
        answerText,
        timeSpentSeconds: spent,
        correctKeys: sol.correctKeys,
        numericAnswer: sol.numericAnswer,
        textAnswer: sol.textAnswer,
        explanation: sol.explanation,
        occurredAt: new Date().toISOString(),
      }

      justCheckedIdRef.current = pendingLogId
      setQuestions((current) =>
        current.map((item) => {
          if (item.id !== targetQuestion.id) return item
          const baseHistory = item.history ?? { attempts: 0, correct: 0 }
          return {
            ...item,
            check: optimisticCheck,
            history: {
              attempts: baseHistory.attempts + 1,
              correct: baseHistory.correct + (isCorrect ? 1 : 0),
            },
          }
        })
      )

      const rollback = (message: string) => {
        toast.error(message)
        setQuestions((current) =>
          current.map((item) => {
            if (
              item.id !== targetQuestion.id ||
              item.check?.logId !== pendingLogId
            ) {
              return item
            }
            return {
              ...item,
              check: prevCheck,
              history: prevHistory,
            }
          })
        )
      }

      void submitPracticeCheckAction({
        workspaceSlug,
        questionId: targetQuestion.id,
        sessionId: initialSession.id,
        selectedKeys,
        answerText,
        timeSpentSeconds: spent,
      })
        .then((result) => {
          if (!result.ok) {
            rollback(result.message)
            return
          }
          setQuestions((current) =>
            current.map((item) => {
              if (
                item.id !== targetQuestion.id ||
                item.check?.logId !== pendingLogId
              ) {
                return item
              }
              return {
                ...item,
                check: {
                  ...item.check,
                  logId: result.logId,
                },
              }
            })
          )
          if (result.sessionCompleted) {
            setServerCompleted(true)
          }
          if (
            result.syncedPracticeTopics &&
            result.syncedPracticeTopics.length > 0
          ) {
            setSyncedTopics(
              result.syncedPracticeTopics.map((topic) => ({
                ...topic,
                autoIncremented: true,
              }))
            )
          }
        })
        .catch(() => {
          rollback("Could not save your answer check. Please try again.")
        })
      return
    }

    startCheck(async () => {
      const result = await submitPracticeCheckAction({
        workspaceSlug,
        questionId: targetQuestion.id,
        sessionId: initialSession.id,
        selectedKeys,
        answerText,
        timeSpentSeconds: spent,
      })
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      const nextCheck: CheckState = {
        logId: result.logId,
        isCorrect: result.isCorrect,
        selectedKeys,
        answerText,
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
          if (item.id !== targetQuestion.id) return item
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
        setServerCompleted(true)
      }
      if (
        result.syncedPracticeTopics &&
        result.syncedPracticeTopics.length > 0
      ) {
        setSyncedTopics(
          result.syncedPracticeTopics.map((topic) => ({
            ...topic,
            autoIncremented: true,
          }))
        )
      }
    })
  }

  async function handleStepSyncedTopic(blockId: string, nextCount: number) {
    const target = syncedTopics.find((t) => t.blockId === blockId)
    if (!target || target.saving || !target.autoIncremented) return
    const maxCount = Math.min(5, target.previousCount + 1)
    if (
      nextCount === target.practiceCount ||
      (nextCount !== target.previousCount && nextCount !== maxCount)
    ) {
      return
    }
    const delta: -1 | 1 = nextCount < target.practiceCount ? -1 : 1
    setSyncedTopics((current) =>
      current.map((t) =>
        t.blockId === blockId
          ? { ...t, practiceCount: nextCount, saving: true }
          : t
      )
    )
    try {
      const result = await togglePracticeTopicSyncAction({
        workspaceSlug,
        blockId,
        delta,
      })
      if (!result.ok) {
        throw new Error(result.message)
      }
      setSyncedTopics((current) =>
        current.map((t) =>
          t.blockId === blockId
            ? { ...t, practiceCount: result.practiceCount, saving: false }
            : t
        )
      )
    } catch (error) {
      setSyncedTopics((current) =>
        current.map((t) =>
          t.blockId === blockId
            ? { ...t, practiceCount: target.practiceCount, saving: false }
            : t
        )
      )
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not update syllabus practice rep."
      )
    }
  }

  async function handleBulkToggleSyncedTopics(delta: -1 | 1) {
    const candidates = syncedTopics.filter((topic) => {
      if (!topic.autoIncremented || topic.saving) return false
      const maxCount = Math.min(5, topic.previousCount + 1)
      return delta === -1
        ? topic.practiceCount > topic.previousCount
        : topic.practiceCount < maxCount
    })
    if (candidates.length === 0) return

    const candidateIds = new Set(candidates.map((t) => t.blockId))
    const prevById = new Map(
      candidates.map((t) => [t.blockId, t.practiceCount])
    )
    setSyncedTopics((current) =>
      current.map((t) => {
        if (!candidateIds.has(t.blockId)) return t
        const nextCount =
          delta === -1
            ? t.previousCount
            : Math.min(5, t.previousCount + 1)
        return { ...t, practiceCount: nextCount, saving: true }
      })
    )

    const results = await Promise.allSettled(
      candidates.map(async (topic) => {
        const res = await togglePracticeTopicSyncAction({
          workspaceSlug,
          blockId: topic.blockId,
          delta,
        })
        if (!res.ok) throw new Error(res.message)
        return res
      })
    )

    let failedCount = 0
    const confirmedById = new Map<string, number>()
    results.forEach((outcome, index) => {
      const id = candidates[index].blockId
      if (outcome.status === "fulfilled") {
        confirmedById.set(id, outcome.value.practiceCount)
      } else {
        failedCount += 1
      }
    })

    setSyncedTopics((current) =>
      current.map((t) => {
        if (!candidateIds.has(t.blockId)) return t
        const confirmed = confirmedById.get(t.blockId)
        return {
          ...t,
          practiceCount: confirmed ?? prevById.get(t.blockId) ?? t.practiceCount,
          saving: false,
        }
      })
    )

    if (failedCount > 0) {
      toast.error(
        `Could not update ${failedCount} ${failedCount === 1 ? "topic" : "topics"}. Please try again.`
      )
    }
  }

  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {})

  useEffect(() => {
    keyHandlerRef.current = (event: KeyboardEvent) => {
      if (showSummary || !activeQuestion) return
      if (event.ctrlKey || event.metaKey || event.altKey) return

      const target = event.target as HTMLElement | null
      const inCalculator = Boolean(target?.closest('[data-tcs-calculator="true"]'))
      if (inCalculator) return
      const tag = target?.tagName
      const isOptionControl = Boolean(target?.closest("[data-question-options]"))
      const isFormField =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable)

      if (event.key === "Enter") {
        const result = resolvePracticeEnterAction({
          target: {
            tagName: tag,
            id: target?.id,
            isContentEditable: target?.isContentEditable,
            inCalculator,
            inOptions: isOptionControl,
          },
          hasActiveCheck: Boolean(activeCheck),
          isChoice: isChoiceKind(activeQuestion.kind),
          selectedKeysCount: activeResponse.selectedKeys.length,
          answerText: activeResponse.answerText,
        })
        if (result.preventDefault) {
          event.preventDefault()
        }
        if (result.action === "check") {
          handleCheck()
        } else if (result.action === "next") {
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
        sourceSessionTitle: initialSession.title.trim().slice(0, 120),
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
    <div className="flex min-w-0 flex-col gap-3 sm:gap-5">
      {/* Flat, borderless desktop session header (hidden < lg) */}
      <header className="hidden lg:flex lg:flex-col lg:gap-2">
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

      {/* Single 44px Unified Segmented Mobile Focus Bar (< lg) */}
      <div className="flex h-11 min-w-0 items-stretch divide-x divide-border overflow-hidden rounded-xl border border-border bg-card lg:hidden">
        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          aria-label={
            showSummary
              ? "Open session overview and question palette"
              : `Question ${activeIndex + 1} of ${questions.length}. Open question palette`
          }
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 px-3 text-xs font-semibold text-foreground tabular-nums transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <span>
            {showSummary ? "Summary" : `Q${activeIndex + 1}/${questions.length}`}
          </span>
          <ChevronDownIcon
            className="size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
        </button>

        <div className="flex min-w-0 flex-1 p-1.5">
          <div
            aria-hidden="true"
            className="h-full w-full overflow-hidden rounded-md bg-muted"
          >
            <div
              className="h-full rounded-md bg-brand-violet transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {!showSummary && !activeCheck ? (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Resume timer" : "Pause timer"}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 px-3 font-mono text-[11px] text-muted-foreground tabular-nums transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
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
              "inline-flex w-11 shrink-0 cursor-pointer items-center justify-center transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              isCalculatorOpen
                ? "bg-secondary text-foreground"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            )}
          >
            <CalculatorIcon className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Session Complete Summary View */}
      {showSummary ? (
        <section className="space-y-5 rounded-2xl border border-border bg-card p-4 sm:space-y-6 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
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
            <div className="hidden lg:flex lg:shrink-0 lg:items-center lg:gap-2.5">
              {stats.missed.length > 0 ? (
                <Button
                  type="button"
                  disabled={retrying}
                  onClick={handleRetryMissed}
                  className="h-10"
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
                className="h-10"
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

          <div className="space-y-1 border-t border-border pt-3 lg:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                {initialSession.title}
              </p>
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
              <p className="text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                {initialSession.note}
              </p>
            ) : null}
          </div>

          <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-border sm:grid-cols-4">
            {[
              {
                label: "Accuracy",
                value: stats.accuracy !== null ? `${stats.accuracy}%` : "—",
              },
              { label: "Correct", value: `${stats.correct} / ${stats.total}` },
              { label: "Total time", value: formatTimer(stats.totalTime) },
              {
                label: "Avg time / Q",
                value:
                  stats.avgTime >= 60
                    ? formatTimer(stats.avgTime)
                    : `${stats.avgTime}s`,
              },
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

          {syncedTopics.length > 0 ? (() => {
            const countedCount = syncedTopics.filter(
              (topic) => topic.practiceCount > topic.previousCount
            ).length
            const anySaving = syncedTopics.some((topic) => topic.saving)
            const allReverted = countedCount === 0
            return (
              <div className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink">
                      <TargetIcon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-heading text-sm font-semibold text-foreground sm:text-base">
                          Syllabus Practice Progress Updated
                        </h3>
                        <Badge
                          variant="outline"
                          className={cn(
                            "tabular-nums",
                            allReverted
                              ? "border-border bg-muted text-muted-foreground"
                              : "border-success-line bg-success-soft text-success-ink"
                          )}
                        >
                          {allReverted
                            ? "0 reps added · all reverted"
                            : `${countedCount} of ${syncedTopics.length} topics counted · +${countedCount} ${countedCount === 1 ? "rep" : "reps"}`}
                        </Badge>
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        This session automatically added +1 Practice rep to each
                        linked syllabus topic below. Use − / + to undo or
                        re-apply this session&apos;s rep — prior syllabus reps
                        are protected.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={anySaving}
                    onClick={() =>
                      void handleBulkToggleSyncedTopics(allReverted ? 1 : -1)
                    }
                    className="h-9 shrink-0 rounded-full px-3.5"
                  >
                    {allReverted ? (
                      <>
                        <RotateCcwIcon
                          data-icon="inline-start"
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        Restore all
                      </>
                    ) : (
                      <>
                        <Undo2Icon
                          data-icon="inline-start"
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        Undo all
                      </>
                    )}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border/70 py-2 text-[11px] text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-3 rounded-full bg-brand-violet"
                      />
                      Prior reps
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-3 rounded-full bg-success ring-2 ring-success/25"
                      />
                      Added by this session
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-3 rounded-full bg-muted"
                      />
                      Remaining to target
                    </span>
                  </div>
                  <span className="font-medium text-foreground">
                    Stage: Practice
                  </span>
                </div>

                <ul className="space-y-2">
                  {syncedTopics.map((topic) => {
                    const currentCount = topic.practiceCount
                    const requiredCount =
                      topic.requiredCount ?? (topic.important ? 5 : 3)
                    const applied = currentCount > topic.previousCount
                    const completed = currentCount >= requiredCount
                    const maxCount = Math.min(5, topic.previousCount + 1)

                    return (
                      <li
                        key={topic.blockId}
                        className={cn(
                          "flex flex-col gap-3 rounded-xl border bg-card px-3.5 py-3 transition-all sm:flex-row sm:items-center sm:justify-between",
                          completed &&
                            "border-success-line bg-success-soft/30",
                          !applied &&
                            topic.autoIncremented &&
                            "bg-muted/30 opacity-80",
                          !completed &&
                            (applied || !topic.autoIncremented) &&
                            "border-border"
                        )}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "text-sm leading-snug font-medium",
                                completed
                                  ? "text-success-ink"
                                  : "text-foreground"
                              )}
                            >
                              {topic.title}
                            </span>
                            {topic.important ? (
                              <Badge
                                variant="outline"
                                className={cn(
                                  "px-2 py-0 text-[11px]",
                                  highYieldBadgeClass
                                )}
                              >
                                <StarIcon
                                  className="size-3 fill-current"
                                  aria-hidden="true"
                                />
                                High yield
                              </Badge>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            {topic.breadcrumb ? (
                              <>
                                <span>{topic.breadcrumb}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            ) : null}
                            <span className="tabular-nums">
                              {topic.questionCount}{" "}
                              {topic.questionCount === 1 ? "Q" : "Qs"} in session
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "px-2 py-0 text-[11px] font-medium tabular-nums",
                                !topic.autoIncremented
                                  ? "border-border bg-muted text-muted-foreground"
                                  : applied
                                    ? "border-success-line bg-success-soft text-success-ink"
                                    : "border-border bg-muted text-muted-foreground"
                              )}
                            >
                              {!topic.autoIncremented
                                ? "Learn first · skipped"
                                : applied
                                  ? "+1 from this session"
                                  : `Excluded · kept at ${currentCount}/${requiredCount}`}
                            </Badge>
                          </div>
                        </div>

                        <TopicProgressStepper
                          className="justify-end"
                          stage="practice"
                          count={currentCount}
                          required={requiredCount}
                          pending={Boolean(topic.saving)}
                          locked={!topic.autoIncremented}
                          minCount={topic.previousCount}
                          maxCount={maxCount}
                          newlyAddedFromCount={topic.previousCount}
                          decreaseDisabledHint="Prior syllabus reps are protected and cannot be reduced here."
                          increaseDisabledHint="This session adds at most +1 practice rep."
                          onChange={(nextCount) =>
                            void handleStepSyncedTopic(
                              topic.blockId,
                              nextCount
                            )
                          }
                        />
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })() : null}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Question map
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-sm border border-success-line bg-success-soft"
                  />
                  {stats.correct}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-sm border border-destructive/40 bg-destructive/10"
                  />
                  {stats.incorrect}
                </span>
                {questions.length - stats.checked > 0 ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="size-2.5 rounded-sm border border-border bg-muted"
                    />
                    {questions.length - stats.checked}
                  </span>
                ) : null}
              </div>
            </div>
            <nav
              aria-label="Summary question map"
              className={cn(
                "grid gap-1.5 sm:grid-cols-10",
                questions.length > 25 ? "grid-cols-6" : "grid-cols-5",
                questions.length > 40 &&
                  "max-h-60 overflow-y-auto overscroll-contain pr-0.5"
              )}
            >
              {questions.map((q, idx) => {
                const status = q.check
                  ? q.check.isCorrect
                    ? "correct"
                    : "incorrect"
                  : "skipped"
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => jumpTo(idx)}
                    aria-label={`Question ${idx + 1} (${status}) — Review`}
                    className={cn(
                      "flex h-9 w-full cursor-pointer items-center justify-center rounded-lg border text-xs font-medium tabular-nums transition-colors",
                      status === "correct" &&
                        "border-success-line bg-success-soft text-success-ink",
                      status === "incorrect" &&
                        "border-destructive/40 bg-destructive/10 text-destructive",
                      status === "skipped" &&
                        "border-border bg-background text-muted-foreground hover:bg-muted"
                    )}
                  >
                    {idx + 1}
                  </button>
                )
              })}
            </nav>
          </div>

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
                      className="flex flex-row items-center justify-between gap-3 p-3 sm:items-start sm:p-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1 sm:space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            Q{originalIndex + 1}
                            <span className="sm:hidden">
                              {" "}
                              · {compactKindLabel(q.kind)}
                            </span>
                          </span>
                          <QuestionIdCopyButton
                            questionId={q.id}
                            className="hidden sm:inline-flex"
                          />
                          <div className="hidden sm:flex">
                            <QuestionSourceTags
                              metadata={{
                                source: q.source,
                                tags: q.tags,
                              }}
                              maxTags={3}
                            />
                          </div>
                        </div>
                        <div className="min-w-0">
                          <QuestionStem
                            stem={q.stem}
                            compact
                            className="line-clamp-1 sm:line-clamp-2"
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 shrink-0 px-3"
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
          {/* Left column: flat mobile canvas / desktop card + desktop sticky dock */}
          <div className="min-w-0">
          <article className="min-w-0 space-y-4 lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-5">
            {/* Desktop single-row metadata header */}
            <div className="hidden lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-2 lg:border-b lg:border-border lg:pb-3">
              <QuestionMetadata
                question={{
                  kind: activeQuestion.kind,
                  difficulty: activeQuestion.difficulty,
                }}
                allocation={{ number: activeIndex + 1 }}
              />
              <QuestionIdCopyButton questionId={activeQuestion.id} />
            </div>

            {/* Mobile ultra-slim single metadata row (< lg) */}
            <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span className="font-mono font-medium tabular-nums">
                  Q{activeIndex + 1}
                </span>
                <Badge
                  variant="outline"
                  className="border-brand-violet-line bg-brand-violet-soft px-2 py-0 text-[11px] font-medium text-brand-violet-ink"
                >
                  {compactKindLabel(activeQuestion.kind)}
                </Badge>
                <QuestionDifficultyBadge
                  level={activeQuestion.difficulty}
                  className="px-2 py-0 text-[11px] font-medium"
                />
                <QuestionIdCopyButton questionId={activeQuestion.id} />
              </div>

              <button
                type="button"
                onClick={() => setMobileSheetOpen(true)}
                aria-label="Open question details and past history"
                className={cn(
                  "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium tabular-nums transition-colors hover:bg-muted",
                  activeHistory.attempts === 0
                    ? "border-border bg-muted/60 text-muted-foreground"
                    : historyAccuracy !== null && historyAccuracy >= 70
                      ? "border-success-line bg-success-soft text-success-ink"
                      : historyAccuracy !== null && historyAccuracy < 50
                        ? "border-destructive/40 bg-destructive/10 text-destructive"
                        : "border-border bg-card text-foreground"
                )}
              >
                <span>
                  {activeHistory.attempts === 0
                    ? "New"
                    : `Past ${activeHistory.correct}/${activeHistory.attempts}`}
                </span>
                <InfoIcon className="size-3 opacity-75" aria-hidden="true" />
              </button>
            </div>

            <div className="min-w-0">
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

              <div className="min-w-0">
                <QuestionExplanation explanation={activeCheck.explanation} />
              </div>
            </div>
          ) : null}

          </article>

          {/* Sticky floating action dock (desktop lg+) */}
          <div className="sticky bottom-4 z-20 mt-3 hidden rounded-xl border border-border bg-card/95 p-2.5 shadow-lg backdrop-blur-md supports-[backdrop-filter]:bg-card/85 lg:block">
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
                className={cn(
                  "grid grid-cols-5 gap-1.5",
                  questions.length > 30 &&
                    "max-h-60 overflow-y-auto overscroll-contain p-1 pr-1.5"
                )}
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
                          className="h-auto min-h-6 max-w-full rounded-lg px-2.5 py-1 text-left font-normal leading-snug whitespace-normal text-muted-foreground"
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

      {/* Mobile Question Palette & Context Bottom Sheet (< lg) */}
      <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
        <SheetContent
          side="bottom"
          className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-t-2xl p-0 lg:hidden"
        >
          <SheetHeader className="shrink-0 gap-2.5 border-b border-border px-4 pt-4 pb-3 sm:px-4 sm:pt-4 sm:pb-3">
            <div className="flex flex-wrap items-center gap-2 pr-14">
              <SheetTitle className="min-w-0 [overflow-wrap:anywhere]">
                {initialSession.title}
              </SheetTitle>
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
            <SheetDescription className="sr-only">
              {initialSession.note ||
                "Question palette and context for this practice session."}
            </SheetDescription>

            {/* Compact Progress & Past History Row (pinned) */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 tabular-nums">
                <span
                  className={cn(
                    "font-semibold",
                    stats.accuracy !== null && stats.accuracy >= 70
                      ? "text-success-ink"
                      : "text-foreground"
                  )}
                >
                  {stats.accuracy !== null
                    ? `${stats.correct}/${stats.checked} · ${stats.accuracy}%`
                    : "0 checked"}
                </span>
                <span className="text-muted-foreground">
                  ({stats.correct} right · {stats.incorrect} missed)
                </span>
              </div>
              {!showSummary && activeQuestion ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">
                    Past history
                  </span>
                  {activeHistory.attempts === 0 ? (
                    <Badge
                      variant="secondary"
                      className="rounded-full bg-muted px-2 py-0 text-[11px] font-medium text-muted-foreground"
                    >
                      New
                    </Badge>
                  ) : (
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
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
                </div>
              ) : null}
            </div>
          </SheetHeader>

          <SheetBody
            className={cn(
              "min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3.5",
              !(sessionCompleted && !showSummary) &&
                "pb-[max(1rem,env(safe-area-inset-bottom))]"
            )}
          >
            {initialSession.note ? (
              <p className="text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                {initialSession.note}
              </p>
            ) : null}

            {/* Question Heatmap Grid */}
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-muted-foreground">
                Questions ({questions.length})
              </p>
              <nav
                aria-label="Mobile question palette"
                className={cn(
                  "grid",
                  questions.length > 25
                    ? "grid-cols-6 gap-1.5"
                    : "grid-cols-5 gap-2",
                  questions.length > 30 &&
                    "max-h-60 overflow-y-auto overscroll-contain p-1 pr-1.5"
                )}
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
                      type="button"
                      onClick={() => {
                        jumpTo(idx)
                        setMobileSheetOpen(false)
                      }}
                      aria-label={`Question ${idx + 1} (${status})`}
                      aria-current={isCurrent ? "step" : undefined}
                      className={cn(
                        "flex h-9 w-full cursor-pointer items-center justify-center rounded-lg border text-xs font-medium tabular-nums transition-colors",
                        status === "correct" &&
                          "border-success-line bg-success-soft text-success-ink",
                        status === "incorrect" &&
                          "border-destructive/40 bg-destructive/10 text-destructive",
                        status === "unanswered" &&
                          "border-border bg-background text-muted-foreground hover:bg-muted",
                        isCurrent &&
                          "ring-2 ring-ring ring-offset-1 ring-offset-popover"
                      )}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </nav>
            </div>

            {/* Active question Source, Topics & Tags */}
            {!showSummary &&
            activeQuestion &&
            (hasActiveSource ||
              activeQuestion.targets.length > 0 ||
              activeQuestion.tags.length > 0) ? (
              <div className="space-y-3 border-t border-border pt-4">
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
                          className="h-auto min-h-6 max-w-full rounded-lg px-2.5 py-1 text-left font-normal leading-snug whitespace-normal text-muted-foreground"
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
                      maxTags={10}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </SheetBody>

          {sessionCompleted && !showSummary ? (
            <div className="shrink-0 border-t border-border bg-card px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowSummary(true)
                  setMobileSheetOpen(false)
                }}
                className="h-10 w-full"
              >
                View summary
              </Button>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Dynamic Horizontal "i"-Shaped Floating Pill Dock (< lg) */}
      <div className="fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(0.625rem+env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-40 mx-auto flex max-w-md items-center gap-2 lg:hidden">
        <div className="mobile-nav-glass flex h-14 min-w-0 flex-1 items-center rounded-full p-1.5">
          {showSummary ? (
            <div className="flex w-full items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const firstMissedIdx =
                    stats.missed.length > 0
                      ? questions.findIndex(
                          (q) => q.id === stats.missed[0]!.id
                        )
                      : 0
                  jumpTo(firstMissedIdx >= 0 ? firstMissedIdx : 0)
                }}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-full px-4 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                Review
              </button>
              {stats.missed.length > 0 ? (
                <button
                  type="button"
                  disabled={retrying}
                  onClick={handleRetryMissed}
                  className="inline-flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background transition-opacity focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50"
                >
                  {retrying ? (
                    <Loader2Icon
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <RotateCcwIcon className="size-4" aria-hidden="true" />
                  )}
                  <span className="truncate">
                    Retry Missed ({stats.missed.length}{" "}
                    {stats.missed.length === 1 ? "Q" : "Qs"})
                  </span>
                </button>
              ) : (
                <Link
                  href={workspaceRoutes.mockTests.practice(workspaceSlug)}
                  className="inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  Back to Practice
                </Link>
              )}
            </div>
          ) : activeQuestion && !activeCheck ? (
            <div className="flex w-full items-center gap-1">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={() => jumpTo(activeIndex - 1)}
                aria-label="Previous question"
                className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
              >
                <ArrowLeftIcon className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={checking}
                onClick={handleCheck}
                className="inline-flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background transition-opacity focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50"
              >
                {checking ? (
                  <Loader2Icon
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : null}
                Check Answer
              </button>
              <button
                type="button"
                onClick={moveNext}
                aria-label="Skip to next question"
                className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <ArrowRightIcon className="size-4" aria-hidden="true" />
              </button>
            </div>
          ) : activeQuestion && activeCheck ? (
            <div className="flex w-full items-center gap-1.5">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={() => jumpTo(activeIndex - 1)}
                className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-full px-4 text-[13px] font-medium text-foreground transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
              >
                <ArrowLeftIcon className="size-4" aria-hidden="true" />
                Prev
              </button>
              <button
                type="button"
                onClick={moveNext}
                className="inline-flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                {activeIndex < questions.length - 1 ||
                stats.checked < questions.length ? (
                  <>
                    Next
                    <ArrowRightIcon className="size-4" aria-hidden="true" />
                  </>
                ) : (
                  "Summary"
                )}
              </button>
            </div>
          ) : null}
        </div>

        <Link
          href={`/workspace/${encodeURIComponent(workspaceSlug)}`}
          aria-label="Go to Workspace Home"
          className="mobile-nav-glass flex size-14 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-safe:transition-[background-color,scale] motion-safe:active:scale-95"
        >
          <HomeIcon className="size-5" aria-hidden="true" />
        </Link>
      </div>

      {isCalculatorOpen ? (
        <VirtualCalculator
          isOpen={isCalculatorOpen}
          onClose={() => setIsCalculatorOpen(false)}
        />
      ) : null}
    </div>
  )
}
