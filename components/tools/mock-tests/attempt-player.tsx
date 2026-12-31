"use client"

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { useRouter } from "next/navigation"
import {
  CalculatorIcon,
  CheckIcon,
  CheckCircle2Icon,
  FileTextIcon,
  InfoIcon,
  Loader2Icon,
  SendIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  AttemptSubmissionDialog,
  type SubmitLifecyclePhase,
} from "./attempt-submission-dialog"
import {
  DiscardDraftDialog,
  executeDiscardDraftReload,
  type DiscardDraftSource,
} from "./discard-draft-dialog"
import { cn } from "@/lib/utils"
import { createIdempotencyKey } from "@/lib/forms/idempotency-key"
import {
  abandonAttemptAction,
  recordAnswersAction,
  submitAttemptAction,
} from "@/lib/tools/mock-tests/actions/attempt-actions"
import { RichContent } from "@/components/tools/mock-tests/editor/rich-content"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { withSubjectReturn } from "@/lib/tools/exam-prep/assessment-study-context"
import dynamic from "next/dynamic"

const VirtualCalculator = dynamic(
  () => import("./virtual-calculator").then((mod) => mod.VirtualCalculator),
  { ssr: false }
)

const CBT_RICH_STYLE: React.CSSProperties = { color: "#020617" }

import { AssessmentInstructions } from "./assessment-instructions"
import { AssessmentSectionTabs } from "./assessment-section-tabs"
import { ExamRoomHeader } from "./exam-room-header"
import { QuestionPaperDialog } from "./question-paper-dialog"
import {
  createAttemptAnswerQueue,
  type AttemptAnswerQueue,
} from "./attempt-answer-queue"
import type { AttemptDraftSession } from "./attempt-draft-storage"
import {
  applyWorkingOptionToggle,
  buildClearedAnswer,
  buildCommittedAnswerFromWorking,
  countPaletteStatuses,
  createInitialCommittedAnswers,
  createWorkingSelection,
  EMPTY_ANSWER,
  getPaletteStatus,
  hasQuestionResponse,
  hasUnsavedWorkingChange,
  resolveTargetVisitState,
  type AnswerState,
  type PaletteStatus,
  type WorkingSelection,
} from "@/lib/tools/mock-tests/cbt-player-state"
import type {
  PlayerAttempt,
  SectionDefinition,
} from "@/lib/tools/definitions/mock-tests/repository"

type PlayerQuestion = PlayerAttempt["questions"][number]

const SAVE_DELAY_MS = 300
const SAVE_MAX_WAIT_MS = 1200
const TIME_UP_FLUSH_TIMEOUT_MS = 1500
const CBT_TOOLBAR_BUTTON_CLASS =
  "inline-flex min-h-7 cursor-pointer items-center gap-1.5 px-2 text-sm font-normal whitespace-nowrap hover:bg-(--cbt-toolbar-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white aria-expanded:bg-(--cbt-toolbar-hover)"

function subscribeToConnection(onChange: () => void) {
  window.addEventListener("online", onChange)
  window.addEventListener("offline", onChange)
  return () => {
    window.removeEventListener("online", onChange)
    window.removeEventListener("offline", onChange)
  }
}

function AttemptAnswerSaveStatus({
  queue,
  localBackupAvailable,
  discardFailed,
  onRequestDiscardDraft,
}: {
  queue: AttemptAnswerQueue
  localBackupAvailable: boolean
  discardFailed: boolean
  onRequestDiscardDraft: () => void
}) {
  const { status, failure, retryable, backupFailed } = useSyncExternalStore(
    queue.subscribe,
    queue.getSnapshot,
    queue.getSnapshot
  )
  const online = useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true
  )
  const showBackupWarning = !localBackupAvailable || backupFailed
  if (status === "idle" && !showBackupWarning) return null

  return (
    <div className="flex shrink-0 items-center gap-1 text-[10px] font-normal">
      <span
        role="status"
        title={failure?.error}
        className="inline-flex items-center gap-1"
      >
        {status === "saving" && !online ? (
          "Waiting for connection"
        ) : status === "saving" ? (
          <>
            <Loader2Icon aria-hidden="true" className="size-2.5 animate-spin" />{" "}
            Saving...
          </>
        ) : status === "saved" ? (
          <>
            <CheckCircle2Icon aria-hidden="true" className="size-2.5" /> Saved
          </>
        ) : failure?.code === "REVISION_CONFLICT" ? (
          "Answers changed in another session"
        ) : status === "error" ? (
          "Unsaved answers"
        ) : null}
      </span>
      {showBackupWarning ? (
        <span title="Keep this tab open until the exam server confirms your saves.">
          Local backup unavailable
        </span>
      ) : null}
      {status === "error" && retryable ? (
        <button
          type="button"
          className="px-1 underline"
          onClick={() => void queue.flush()}
        >
          Retry save
        </button>
      ) : failure?.code === "REVISION_CONFLICT" ? (
        <button
          type="button"
          className="px-1 underline"
          onClick={onRequestDiscardDraft}
        >
          Use server answers
        </button>
      ) : failure?.code === "ATTEMPT_CLOSED" ? (
        <button
          type="button"
          className="px-1 underline"
          onClick={() => window.location.reload()}
        >
          Reload saved attempt
        </button>
      ) : null}
      {discardFailed ? (
        <span role="alert">Local draft could not be removed</span>
      ) : null}
    </div>
  )
}

const paletteShapes: Record<PaletteStatus, string> = {
  notVisited: "bg-[#94a3b8] text-white rounded-sm",
  notAnswered:
    "bg-[#dc2626] text-white [clip-path:polygon(0%_0%,100%_0%,100%_75%,50%_100%,0%_75%)]",
  answered:
    "bg-[#16a34a] text-white [clip-path:polygon(0%_0%,100%_0%,100%_75%,50%_100%,0%_75%)]",
  answeredAndMarked: "bg-[#7c3aed] text-white rounded-full",
  markedForReview: "bg-[#7c3aed] text-white rounded-full",
}

const QuestionPaletteButton = memo(function QuestionPaletteButton({
  index,
  sectionTitle,
  status,
  current,
  dimmed,
  navigate,
}: {
  index: number
  sectionTitle?: string | null
  status: PaletteStatus
  current: boolean
  dimmed: boolean
  navigate: (index: number, now: number) => void
}) {
  return (
    <button
      type="button"
      onClick={() => navigate(index, Date.now())}
      title={`Question ${index + 1}${sectionTitle ? ` (${sectionTitle})` : ""}`}
      aria-current={current ? "step" : undefined}
      data-status={status}
      className={cn(
        "relative flex size-9 cursor-pointer items-center justify-center font-mono text-xs font-bold shadow-none transition-all select-none",
        paletteShapes[status],
        current &&
          "z-10 scale-110 font-black ring-2 ring-blue-600 ring-offset-2 ring-offset-white",
        dimmed && "opacity-60 hover:opacity-100"
      )}
    >
      {index + 1}
      {status === "answeredAndMarked" ? (
        <span className="absolute right-0 bottom-0 size-2 rounded-full border border-white bg-emerald-500" />
      ) : null}
    </button>
  )
})

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds)
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const hh = String(hours).padStart(2, "0")
  const mm = String(minutes).padStart(2, "0")
  const ss = String(seconds).padStart(2, "0")
  return hours > 0 ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`
}

function ExamCountdown({
  deadlineAt,
  serverNow,
  onTimeUp,
}: {
  deadlineAt: string | null
  serverNow: string
  onTimeUp: () => void
}) {
  const [clock] = useState(() => ({
    time: Date.parse(serverNow),
    monotonic: performance.now(),
  }))
  const readRemainingMs = useCallback(
    () =>
      Date.parse(deadlineAt ?? "") -
      clock.time -
      (performance.now() - clock.monotonic),
    [clock, deadlineAt]
  )
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    deadlineAt ? Math.max(0, Math.ceil(readRemainingMs() / 1000)) : null
  )

  useEffect(() => {
    if (!deadlineAt) return
    let timer: number
    const tick = () => {
      const remainingMs = readRemainingMs()
      setRemainingSeconds(Math.max(0, Math.ceil(remainingMs / 1000)))
      if (remainingMs <= 0) {
        onTimeUp()
      } else {
        timer = window.setTimeout(tick, Math.min(remainingMs, 1000))
      }
    }
    timer = window.setTimeout(
      tick,
      Math.min(Math.max(0, readRemainingMs()), 1000)
    )
    return () => window.clearTimeout(timer)
  }, [deadlineAt, onTimeUp, readRemainingMs])

  if (remainingSeconds === null) return <span>Untimed</span>
  return <span>{formatTimer(remainingSeconds)}</span>
}

const subscribeToMounted = () => () => {}
function getMountedSnapshot() {
  return true
}
function getServerMountedSnapshot() {
  return false
}

function getCbtKindBadge(kind: string): { label: string; full: string } {
  if (kind === "SINGLE_CHOICE" || kind === "TRUE_FALSE") {
    return { label: "MCQ", full: "Multiple Choice Question" }
  }
  if (kind === "MULTIPLE_CHOICE") {
    return { label: "MSQ", full: "Multiple Select Question" }
  }
  if (kind === "NUMERIC" || kind === "SHORT_ANSWER") {
    return { label: "NAT", full: "Numerical Answer Type" }
  }
  return { label: "MCQ", full: "Multiple Choice Question" }
}

function matchesSection(
  qSection: string | null | undefined,
  sec: SectionDefinition
): boolean {
  if (!qSection) return false
  const trimmed = qSection.trim()
  return trimmed === sec.key || trimmed === sec.title
}

function findQuestionSection(
  qSection: string | null | undefined,
  sectionsList: SectionDefinition[]
): SectionDefinition | undefined {
  if (!qSection) return undefined
  const trimmed = qSection.trim()
  return sectionsList.find((s) => s.key === trimmed || s.title === trimmed)
}

export function AttemptPlayer({
  workspaceSlug,
  attempt,
  draftSession,
  displayAllowed = true,
  returnTo,
}: {
  workspaceSlug: string
  attempt: PlayerAttempt
  draftSession: Exclude<AttemptDraftSession, { kind: "busy" }>
  displayAllowed?: boolean
  returnTo?: string | null
}) {
  const router = useRouter()

  const mounted = useSyncExternalStore(
    subscribeToMounted,
    getMountedSnapshot,
    getServerMountedSnapshot
  )
  const [initialPosition] = useState(() => {
    const position =
      draftSession.kind === "ready" ? draftSession.position : null
    const index = Math.max(
      0,
      attempt.questions.findIndex(({ id }) => id === position?.questionId)
    )
    const valid = new Set(attempt.questions.map(({ id }) => id))
    return {
      index,
      marked: new Set(
        (Array.isArray(position?.marked) ? position.marked : []).filter((id) =>
          valid.has(id)
        )
      ),
      visited: new Set(
        (Array.isArray(position?.visited) ? position.visited : []).filter(
          (id) => valid.has(id)
        )
      ),
    }
  })
  const [current, setCurrent] = useState(initialPosition.index)
  const currentRef = useRef(initialPosition.index)
  const remembered = useRef<{
    marked: Set<string>
    visited: Set<string>
  } | null>(null)
  if (remembered.current == null) {
    const initialVisited = new Set(initialPosition.visited)
    const initialQuestion = attempt.questions[initialPosition.index]
    if (initialQuestion) initialVisited.add(initialQuestion.id)
    remembered.current = {
      marked: new Set(initialPosition.marked),
      visited: initialVisited,
    }
  }
  const persistPosition = useCallback(
    (questionId: string | null) => {
      const position = remembered.current
      if (draftSession.kind !== "ready" || !position) return
      void draftSession
        .persistPosition(
          questionId
            ? {
                questionId,
                marked: [...position.marked],
                visited: [...position.visited],
              }
            : null
        )
        .catch(() => undefined)
    },
    [draftSession]
  )
  const storedDraft = draftSession.kind === "ready" ? draftSession.draft : null
  const [restoredAnswers] = useState(
    () =>
      new Map(storedDraft?.answers.map((change) => [change.questionId, change]))
  )
  const [committedAnswers] = useState(() =>
    createInitialCommittedAnswers(
      attempt.questions,
      restoredAnswers,
      initialPosition.marked,
      initialPosition.visited,
      initialPosition.index
    )
  )
  const [workingSelection, setWorkingSelectionState] =
    useState<WorkingSelection>(() => {
      const initialQuestion = attempt.questions[initialPosition.index]
      return initialQuestion
        ? createWorkingSelection(
            initialQuestion.id,
            committedAnswers.get(initialQuestion.id)
          )
        : { questionId: "", selectedKeys: [], answerText: null }
    })
  const workingSelectionRef = useRef(workingSelection)
  const setWorkingSelection = useCallback(
    (
      updater:
        | WorkingSelection
        | ((prev: WorkingSelection) => WorkingSelection)
    ) => {
      const next =
        typeof updater === "function"
          ? updater(workingSelectionRef.current)
          : updater
      workingSelectionRef.current = next
      setWorkingSelectionState(next)
    },
    []
  )
  const [statuses, setStatuses] = useState<Record<string, PaletteStatus>>(() =>
    Object.fromEntries(
      attempt.questions.map((question) => [
        question.id,
        getPaletteStatus(
          question,
          committedAnswers.get(question.id) ?? EMPTY_ANSWER
        ),
      ])
    )
  )
  const [queue] = useState(() =>
    createAttemptAnswerQueue({
      answerRevision: attempt.answerRevision,
      draft: storedDraft,
      persist: draftSession.kind === "ready" ? draftSession.persist : undefined,
      initialAnswers: attempt.questions.map((question) => ({
        questionId: question.id,
        selectedOptionKeys: question.selectedKeys,
        answerText: question.answerText,
        timeSpentSeconds: question.timeSpentSeconds,
      })),
      createKey: createIdempotencyKey,
      save: (batch) =>
        recordAnswersAction({
          workspaceSlug,
          attemptId: attempt.attemptId,
          ...batch,
        }),
    })
  )
  const queueSnapshot = useSyncExternalStore(
    queue.subscribe,
    queue.getSnapshot,
    queue.getSnapshot
  )
  const isOnline = useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true
  )
  const [submitting, setSubmitting] = useState(false)
  const [submitPhase, setSubmitPhase] = useState<SubmitLifecyclePhase>("idle")
  const [submissionIssue, setSubmissionIssue] = useState<string | null>(null)
  const [confirmingSubmission, setConfirmingSubmission] = useState(false)
  const [discardDraftSource, setDiscardDraftSource] =
    useState<DiscardDraftSource | null>(null)
  const [discardDraftPending, setDiscardDraftPending] = useState(false)
  const [discardStatusFailed, setDiscardStatusFailed] = useState(false)
  const [needsReload, setNeedsReload] = useState(false)
  const [hasRevisionConflict, setHasRevisionConflict] = useState(false)
  const [deadlineReached, setDeadlineReached] = useState(false)
  const hasReachedDeadline = useRef(false)
  const timeUpFlushingRef = useRef(false)
  const submitOperation = useRef<{
    idempotencyKey: string
    expectedAnswerRevision?: number
  } | null>(null)
  const saveTimer = useRef<number | null>(null)
  const pendingSince = useRef<number | null>(null)
  const [abandoning, setAbandoning] = useState(false)
  const [showSubmitModal, setShowSubmitModal] = useState(false)
  const [abandonOpen, setAbandonOpen] = useState(false)
  const sections: SectionDefinition[] = useMemo(() => {
    if (attempt.sections && attempt.sections.length > 0) {
      return attempt.sections
    }
    const uniqueKeys: string[] = []
    const seen = new Set<string>()
    for (const q of attempt.questions) {
      if (q.section && q.section.trim().length > 0) {
        const trimmed = q.section.trim()
        if (!seen.has(trimmed)) {
          seen.add(trimmed)
          uniqueKeys.push(trimmed)
        }
      }
    }
    if (uniqueKeys.length > 0) {
      return uniqueKeys.map((s) => ({ key: s, title: s }))
    }
    return []
  }, [attempt.sections, attempt.questions])

  const [activeSection, setActiveSection] = useState<string>(() => {
    const resumedSection = sections.find((section) =>
      matchesSection(attempt.questions[initialPosition.index]?.section, section)
    )
    if (resumedSection) return resumedSection.key
    if (attempt.sections && attempt.sections.length > 0) {
      return attempt.sections[0].key
    }
    for (const q of attempt.questions) {
      if (q.section && q.section.trim().length > 0) {
        return q.section.trim()
      }
    }
    return "ALL"
  })

  const activeSectionDef = useMemo(() => {
    return sections.find((s) => s.key === activeSection)
  }, [sections, activeSection])

  const activeSectionQuestions = useMemo(() => {
    if (sections.length === 0 || activeSection === "ALL" || !activeSectionDef) {
      return attempt.questions
    }
    return attempt.questions.filter((q) =>
      matchesSection(q.section, activeSectionDef)
    )
  }, [activeSection, activeSectionDef, attempt.questions, sections.length])

  const [paletteFilter, setPaletteFilter] = useState<"section" | "all">(
    "section"
  )

  const displayedPaletteQuestions = useMemo(() => {
    if (
      paletteFilter === "all" ||
      activeSection === "ALL" ||
      sections.length <= 1
    ) {
      return attempt.questions
    }
    return activeSectionQuestions
  }, [
    paletteFilter,
    activeSection,
    sections.length,
    attempt.questions,
    activeSectionQuestions,
  ])
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false)
  const [isQuestionPaperOpen, setIsQuestionPaperOpen] = useState(false)
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(false)
  const instructionsButton = useRef<HTMLButtonElement>(null)
  const instructionsHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (isInstructionsOpen && displayAllowed)
      instructionsHeading.current?.focus()
  }, [isInstructionsOpen, displayAllowed])

  function closeInstructions() {
    setIsInstructionsOpen(false)
    instructionsButton.current?.focus()
  }

  const submitStarted = useRef(false)
  const questionStartedAt = useRef<Record<string, number>>({})
  const initialQuestionTime = useMemo(
    () =>
      Object.fromEntries(
        attempt.questions.map((question) => [
          question.id,
          Math.max(
            restoredAnswers.get(question.id)?.timeSpentSeconds ?? 0,
            question.timeSpentSeconds ?? 0
          ) * 1000,
        ])
      ),
    [attempt.questions, restoredAnswers]
  )
  const questionTimeSpent = useRef(initialQuestionTime)

  const currentQuestion = attempt.questions[current]
  const activeWorkingSelection = useMemo(() => {
    if (!currentQuestion) {
      return { questionId: "", selectedKeys: [], answerText: null }
    }
    if (workingSelection.questionId === currentQuestion.id) {
      return workingSelection
    }
    return createWorkingSelection(
      currentQuestion.id,
      committedAnswers.get(currentQuestion.id)
    )
  }, [committedAnswers, currentQuestion, workingSelection])
  const hasCurrentUnsavedChange = Boolean(
    currentQuestion &&
      hasUnsavedWorkingChange(
        currentQuestion,
        committedAnswers.get(currentQuestion.id),
        activeWorkingSelection
      )
  )

  const paletteStats = useMemo(
    () => countPaletteStatuses(activeSectionQuestions, statuses),
    [activeSectionQuestions, statuses]
  )
  const totalStats = showSubmitModal
    ? countPaletteStatuses(attempt.questions, statuses)
    : paletteStats
  const questionIndex = useMemo(
    () =>
      new Map(attempt.questions.map((question, index) => [question.id, index])),
    [attempt.questions]
  )
  const questionSections = useMemo(
    () =>
      new Map(
        attempt.questions.map((question) => [
          question.id,
          findQuestionSection(question.section, sections),
        ])
      ),
    [attempt.questions, sections]
  )

  const cancelScheduledSave = useCallback(() => {
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    saveTimer.current = null
    pendingSince.current = null
  }, [])

  const flushPending = useCallback(() => {
    cancelScheduledSave()
    return queue.flush()
  }, [cancelScheduledSave, queue])

  useEffect(() => {
    const initialQuestion = attempt.questions[initialPosition.index]
    if (initialQuestion)
      questionStartedAt.current[initialQuestion.id] ??= Date.now()
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (queue.getSnapshot().pendingCount > 0) event.preventDefault()
    }
    function handleOnline() {
      void flushPending()
    }
    window.addEventListener("beforeunload", handleBeforeUnload)
    window.addEventListener("online", handleOnline)
    if (navigator.onLine && queue.getSnapshot().pendingCount > 0)
      void flushPending()
    return () => {
      cancelScheduledSave()
      window.removeEventListener("beforeunload", handleBeforeUnload)
      window.removeEventListener("online", handleOnline)
    }
  }, [
    attempt.questions,
    cancelScheduledSave,
    flushPending,
    initialPosition.index,
    queue,
  ])

  useEffect(() => {
    let retryTimer: number | undefined
    let retryDelay = 2_000
    const unsubscribe = queue.subscribe(() => {
      window.clearTimeout(retryTimer)
      const { status, retryable } = queue.getSnapshot()
      if (status === "saved") retryDelay = 2_000
      if (!retryable || !navigator.onLine) return
      retryTimer = window.setTimeout(() => {
        retryDelay = Math.min(retryDelay * 2, 16_000)
        if (navigator.onLine) void flushPending()
      }, retryDelay)
    })
    return () => {
      window.clearTimeout(retryTimer)
      unsubscribe()
    }
  }, [flushPending, queue])

  const spendTime = useCallback((questionId: string, now: number) => {
    const started = questionStartedAt.current[questionId] ?? now
    questionTimeSpent.current[questionId] =
      (questionTimeSpent.current[questionId] ?? 0) + Math.max(0, now - started)
    questionStartedAt.current[questionId] = now
  }, [])

  const commitAnswerState = useCallback(
    (question: PlayerQuestion, next: AnswerState) => {
      const previous = committedAnswers.get(question.id) ?? EMPTY_ANSWER
      const nextStatus = getPaletteStatus(question, next)
      if (getPaletteStatus(question, previous) !== nextStatus) {
        setStatuses((currentStatuses) => ({
          ...currentStatuses,
          [question.id]: nextStatus,
        }))
      }
      committedAnswers.set(question.id, next)
      remembered.current?.visited.add(question.id)
      if (previous.isMarkedForReview !== next.isMarkedForReview) {
        if (next.isMarkedForReview) remembered.current?.marked.add(question.id)
        else remembered.current?.marked.delete(question.id)
        persistPosition(question.id)
      }
    },
    [committedAnswers, persistPosition]
  )

  function enqueueCommittedAnswer(
    question: PlayerQuestion,
    next: AnswerState,
    now: number,
    { flushImmediately = false }: { flushImmediately?: boolean } = {}
  ) {
    if (
      hasReachedDeadline.current ||
      submitStarted.current ||
      submitOperation.current
    ) {
      return
    }
    spendTime(question.id, now)
    commitAnswerState(question, next)
    const changed = queue.enqueue({
      questionId: question.id,
      selectedOptionKeys: next.selectedKeys,
      answerText: next.answerText,
      timeSpentSeconds: Math.min(
        86_400,
        Math.floor((questionTimeSpent.current[question.id] ?? 0) / 1000)
      ),
    })
    if (flushImmediately) {
      if (navigator.onLine) void flushPending()
      return
    }
    if (!changed) return
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
    const firstEdit = pendingSince.current ?? now
    pendingSince.current = firstEdit
    saveTimer.current = window.setTimeout(
      () => {
        if (navigator.onLine) void flushPending()
      },
      Math.min(SAVE_DELAY_MS, Math.max(0, firstEdit + SAVE_MAX_WAIT_MS - now))
    )
  }

  function toggleOption(key: string) {
    const question = currentQuestion
    if (!question) return
    setWorkingSelection((prev) => {
      const base =
        prev.questionId === question.id
          ? prev
          : createWorkingSelection(
              question.id,
              committedAnswers.get(question.id)
            )
      return applyWorkingOptionToggle(question, base, key)
    })
  }

  function handleAnswerTextChange(text: string) {
    const question = currentQuestion
    if (!question) return
    setWorkingSelection((prev) => {
      const base =
        prev.questionId === question.id
          ? prev
          : createWorkingSelection(
              question.id,
              committedAnswers.get(question.id)
            )
      return {
        ...base,
        questionId: question.id,
        answerText: text,
      }
    })
  }

  const goToQuestion = useCallback(
    (index: number, now: number) => {
      const target = attempt.questions[index]
      if (!target) return
      setIsInstructionsOpen(false)
      if (index === currentRef.current) return
      const previous = attempt.questions[currentRef.current]
      if (previous) spendTime(previous.id, now)
      const visitState = resolveTargetVisitState(
        target,
        committedAnswers.get(target.id)
      )
      if (visitState.statusChanged) {
        setStatuses((currentStatuses) => ({
          ...currentStatuses,
          [target.id]: getPaletteStatus(target, visitState.committed),
        }))
      }
      committedAnswers.set(target.id, visitState.committed)
      setWorkingSelection(visitState.working)
      questionStartedAt.current[target.id] = now
      const section = questionSections.get(target.id)
      if (section) setActiveSection(section.key)
      currentRef.current = index
      setCurrent(index)
      remembered.current?.visited.add(target.id)
      persistPosition(target.id)
    },
    [
      attempt.questions,
      committedAnswers,
      questionSections,
      spendTime,
      persistPosition,
      setWorkingSelection,
    ]
  )

  function handleSelectSection(secKey: string, now: number) {
    setActiveSection(secKey)
    if (secKey !== "ALL") {
      const targetSec = sections.find((s) => s.key === secKey)
      const isCurInSec =
        currentQuestion &&
        targetSec &&
        matchesSection(currentQuestion.section, targetSec)
      if (!isCurInSec && targetSec) {
        const firstIdx = attempt.questions.findIndex((q) =>
          matchesSection(q.section, targetSec)
        )
        if (firstIdx !== -1) {
          goToQuestion(firstIdx, now)
        }
      }
    }
  }

  function handleSaveAndNext(now: number) {
    if (!currentQuestion) return
    const next = buildCommittedAnswerFromWorking(
      currentQuestion,
      workingSelectionRef.current,
      false
    )
    enqueueCommittedAnswer(currentQuestion, next, now, {
      flushImmediately: true,
    })
    setWorkingSelection(createWorkingSelection(currentQuestion.id, next))
    if (current < attempt.questions.length - 1) {
      goToQuestion(current + 1, now)
    } else {
      toast.info(
        hasQuestionResponse(currentQuestion, next)
          ? "Response saved on the last question."
          : "You are on the last question.",
        {
          description:
            "Review your answers or select Submit Assessment when ready.",
        }
      )
    }
  }

  function handleMarkForReviewAndNext(now: number) {
    if (!currentQuestion) return
    const next = buildCommittedAnswerFromWorking(
      currentQuestion,
      workingSelectionRef.current,
      true
    )
    enqueueCommittedAnswer(currentQuestion, next, now, {
      flushImmediately: true,
    })
    setWorkingSelection(createWorkingSelection(currentQuestion.id, next))
    if (current < attempt.questions.length - 1) {
      goToQuestion(current + 1, now)
    } else {
      toast.info("Marked for review on the last question.")
    }
  }

  function handleClearResponse(now: number) {
    if (!currentQuestion) return
    const { committed, working } = buildClearedAnswer(currentQuestion.id)
    enqueueCommittedAnswer(currentQuestion, committed, now, {
      flushImmediately: true,
    })
    setWorkingSelection(working)
    toast.info("Response cleared")
  }

  function handleSaveUnsavedCurrentQuestion(now: number) {
    if (!currentQuestion) return
    const next = buildCommittedAnswerFromWorking(
      currentQuestion,
      workingSelectionRef.current,
      false
    )
    enqueueCommittedAnswer(currentQuestion, next, now, {
      flushImmediately: true,
    })
    setWorkingSelection(createWorkingSelection(currentQuestion.id, next))
    toast.success(`Question #${current + 1} saved`)
  }

  function handlePrevious(now: number) {
    if (current > 0) {
      goToQuestion(current - 1, now)
    }
  }

  const startSubmit = useCallback(async () => {
    setSubmissionIssue(null)
    let submitted = false
    try {
      if (!submitOperation.current) {
        if (!hasReachedDeadline.current && queue.getSnapshot().pendingCount > 0) {
          setSubmitPhase("syncing_answers")
        } else {
          setSubmitPhase("confirming_submission")
        }
        const allAnswersSaved =
          hasReachedDeadline.current || (await flushPending())
        if (!allAnswersSaved && !hasReachedDeadline.current) {
          const failure = queue.getSnapshot().failure
          if (failure?.code === "REVISION_CONFLICT") {
            setHasRevisionConflict(true)
            setNeedsReload(true)
          } else if (
            failure?.code === "ATTEMPT_CLOSED" ||
            failure?.code === "NOT_AVAILABLE"
          ) {
            setNeedsReload(true)
          }
          setSubmissionIssue(
            failure?.error ??
              "Some answers could not be confirmed. Retry saving before submitting."
          )
          return
        }

        const unsaved = hasReachedDeadline.current ? await queue.stop() : 0
        if (unsaved > 0) {
          toast.warning(
            `${unsaved} answer ${unsaved === 1 ? "change" : "changes"} awaiting confirmation`,
            {
              description:
                "Only answers accepted before the deadline will be graded.",
            }
          )
        }
        submitOperation.current = {
          idempotencyKey: createIdempotencyKey(),
          expectedAnswerRevision: unsaved > 0 ? undefined : queue.getRevision(),
        }
        setConfirmingSubmission(true)
      }
      setSubmitPhase("confirming_submission")

      const submit = (operation: NonNullable<typeof submitOperation.current>) =>
        submitAttemptAction({
          workspaceSlug,
          attemptId: attempt.attemptId,
          ...operation,
        })
      let result = await submit(submitOperation.current)
      if (
        "error" in result &&
        result.code === "REVISION_CONFLICT" &&
        hasReachedDeadline.current &&
        submitOperation.current.expectedAnswerRevision !== undefined
      ) {
        toast.warning("Saved answers changed in another session", {
          description:
            "Only answers accepted by the exam server before the deadline will be graded.",
        })
        submitOperation.current = { idempotencyKey: createIdempotencyKey() }
        result = await submit(submitOperation.current)
      }
      if ("error" in result) {
        if (result.code === "REVISION_CONFLICT") {
          setHasRevisionConflict(true)
          setNeedsReload(true)
        } else if (
          result.code === "ATTEMPT_CLOSED" ||
          result.code === "NOT_AVAILABLE"
        ) {
          setNeedsReload(true)
        } else if (result.code === "INVALID_INPUT") {
          // A skewed display clock can reach zero before the server does.
          submitOperation.current = null
          setConfirmingSubmission(false)
        }
        setSubmissionIssue(result.error)
        return
      }

      submitted = true
      if (queue.getSnapshot().pendingCount === 0) await queue.clearDraft()
      persistPosition(null)
      router.push(
        withSubjectReturn(
          workspaceRoutes.mockTests.analysis(workspaceSlug, result.attemptId),
          returnTo
        )
      )
    } catch {
      setSubmissionIssue(
        "The submission could not be confirmed. Retry to receive the result of the same request."
      )
    } finally {
      if (!submitted) {
        submitStarted.current = false
        setSubmitting(false)
        setSubmitPhase("idle")
      }
    }
  }, [
    attempt.attemptId,
    flushPending,
    queue,
    router,
    workspaceSlug,
    returnTo,
    persistPosition,
  ])

  const beginSubmit = useCallback(() => {
    if (submitStarted.current) return
    submitStarted.current = true
    setSubmitting(true)
    setSubmitPhase(
      !hasReachedDeadline.current && queue.getSnapshot().pendingCount > 0
        ? "syncing_answers"
        : "confirming_submission"
    )
    setShowSubmitModal(true)
    void startSubmit()
  }, [queue, startSubmit])

  function handleRequestDiscardDraft(source: DiscardDraftSource) {
    if (hasReachedDeadline.current || discardDraftPending) return
    if (source === "status") setDiscardStatusFailed(false)
    setDiscardDraftSource(source)
  }

  function handleDiscardDraftAndReload() {
    handleRequestDiscardDraft("submission")
  }

  async function handleConfirmDiscardDraft() {
    if (discardDraftPending || !discardDraftSource) return
    const source = discardDraftSource
    setDiscardDraftPending(true)
    if (source === "status") {
      setDiscardStatusFailed(false)
    }
    try {
      await executeDiscardDraftReload({
        source,
        isDeadlineReached: () => hasReachedDeadline.current,
        clearDraft: () => queue.clearDraft(),
        onReload: () => {
          setDiscardDraftSource(null)
          window.location.reload()
        },
        onStatusFailed: () => {
          setDiscardDraftSource(null)
          setDiscardStatusFailed(true)
        },
        onSubmissionIssue: (message) => {
          setDiscardDraftSource(null)
          setSubmissionIssue(message)
        },
      })
      if (hasReachedDeadline.current) {
        setDiscardDraftSource(null)
      }
    } finally {
      setDiscardDraftPending(false)
    }
  }

  const handleTimeUp = useCallback(() => {
    if (hasReachedDeadline.current) return
    hasReachedDeadline.current = true
    setDeadlineReached(true)
    cancelScheduledSave()
    setShowSubmitModal(true)
    setSubmitting(true)

    const snapshot = queue.getSnapshot()
    const shouldFlush =
      snapshot.pendingCount > 0 &&
      navigator.onLine &&
      snapshot.failure?.code !== "ATTEMPT_EXPIRED"

    if (!shouldFlush) {
      void queue.stop()
      beginSubmit()
      return
    }

    timeUpFlushingRef.current = true
    setSubmitPhase("syncing_answers")
    void (async () => {
      let timeoutId: number | undefined
      try {
        await Promise.race([
          flushPending().catch(() => false),
          new Promise<void>((resolve) => {
            timeoutId = window.setTimeout(resolve, TIME_UP_FLUSH_TIMEOUT_MS)
          }),
        ])
      } finally {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId)
        timeUpFlushingRef.current = false
      }
      void queue.stop()
      beginSubmit()
    })()
  }, [beginSubmit, cancelScheduledSave, flushPending, queue])

  useEffect(
    () =>
      queue.subscribe(() => {
        if (queue.getSnapshot().failure?.code === "ATTEMPT_EXPIRED")
          handleTimeUp()
      }),
    [handleTimeUp, queue]
  )

  useEffect(() => {
    function retryDeadlineSubmission() {
      if (hasReachedDeadline.current && !timeUpFlushingRef.current)
        beginSubmit()
    }
    window.addEventListener("online", retryDeadlineSubmission)
    return () => window.removeEventListener("online", retryDeadlineSubmission)
  }, [beginSubmit])

  function handleSubmit(now: number) {
    if (currentQuestion) spendTime(currentQuestion.id, now)
    setShowSubmitModal(true)
  }

  async function handleConfirmAbandon() {
    if (abandoning) return
    setAbandoning(true)
    try {
      await abandonAttemptAction({
        workspaceSlug,
        attemptId: attempt.attemptId,
        idempotencyKey: createIdempotencyKey(),
      })
      await queue.clearDraft()
      persistPosition(null)
      toast.info("Attempt abandoned.")
      router.push(
        returnTo ??
          (attempt.isShared
            ? workspaceRoutes.mockTests.share(attempt.assessmentId)
            : workspaceRoutes.mockTests.detail(
                workspaceSlug,
                attempt.assessmentId
              ))
      )
    } catch (error) {
      setAbandoning(false)
      const message =
        error instanceof Error ? error.message : "Failed to abandon attempt."
      toast.error("Abandon failed", { description: message })
    }
  }

  // Bind current action closures after each render; remove the previous listener.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        !displayAllowed ||
        deadlineReached ||
        submitting ||
        showSubmitModal ||
        abandonOpen ||
        isCalculatorOpen ||
        isQuestionPaperOpen
      )
        return
      if (isInstructionsOpen) {
        if (e.key === "Escape") closeInstructions()
        return
      }
      const target = e.target as HTMLElement | null
      const isInput = Boolean(
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      )

      // Alt + hotkeys
      if (e.altKey) {
        const k = e.key.toLowerCase()
        if (k === "s") {
          e.preventDefault()
          handleSaveAndNext(Date.now())
          return
        }
        if (k === "m") {
          e.preventDefault()
          handleMarkForReviewAndNext(Date.now())
          return
        }
        if (k === "c") {
          e.preventDefault()
          handleClearResponse(Date.now())
          return
        }
        if (k === "p") {
          e.preventDefault()
          handlePrevious(Date.now())
          return
        }
      }

      // Choice keys 1-4
      if (!isInput && !e.altKey && !e.ctrlKey && !e.metaKey) {
        const isChoiceKind =
          currentQuestion?.kind === "SINGLE_CHOICE" ||
          currentQuestion?.kind === "MULTIPLE_CHOICE" ||
          currentQuestion?.kind === "TRUE_FALSE"

        if (currentQuestion && isChoiceKind && e.key >= "1" && e.key <= "4") {
          const opt = currentQuestion.options[Number(e.key) - 1]
          if (opt) {
            e.preventDefault()
            toggleOption(opt.key)
          }
        } else if (e.key === "Enter" && !target?.closest("button, select, a")) {
          e.preventDefault()
          handleSaveAndNext(Date.now())
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  })

  if (!currentQuestion) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center text-sm text-muted-foreground">
        This test has no questions.
      </div>
    )
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-white font-sans text-xs text-slate-900 select-none">
      <ExamRoomHeader
        title={attempt.assessmentTitle}
        status={
          <AttemptAnswerSaveStatus
            queue={queue}
            localBackupAvailable={draftSession.kind === "ready"}
            discardFailed={discardStatusFailed}
            onRequestDiscardDraft={() => handleRequestDiscardDraft("status")}
          />
        }
        tools={
          <>
            <button
              type="button"
              ref={instructionsButton}
              className={CBT_TOOLBAR_BUTTON_CLASS}
              aria-expanded={isInstructionsOpen}
              onClick={() => {
                if (isInstructionsOpen) closeInstructions()
                else setIsInstructionsOpen(true)
              }}
            >
              <InfoIcon className="size-4 text-sky-300" aria-hidden="true" />
              Instructions
            </button>
            <button
              type="button"
              className={CBT_TOOLBAR_BUTTON_CLASS}
              aria-haspopup="dialog"
              onClick={() => setIsQuestionPaperOpen(true)}
            >
              <FileTextIcon
                className="size-4 text-emerald-300"
                aria-hidden="true"
              />
              Question Paper
            </button>
          </>
        }
      />

      {/* ── MAIN BODY: LEFT WORKSPACE + RIGHT PALETTE ────────────────────────────────────────── */}
      <div className="m-0 flex flex-1 flex-col gap-0 overflow-hidden md:flex-row">
        {/* ── ZONE B: LEFT PANE: ACTIVE QUESTION WORKSPACE ──────────────────────────────────── */}
        <main className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-white">
          <div className="flex min-h-11 shrink-0 items-center justify-between gap-3 border-b border-border bg-muted px-3">
            <AssessmentSectionTabs
              sections={sections.map((section) => ({
                key: section.key,
                title: section.title,
                count: attempt.questions.filter((question) =>
                  matchesSection(question.section, section)
                ).length,
              }))}
              activeSection={activeSection}
              questionCount={attempt.questions.length}
              onSelect={(key) => handleSelectSection(key, Date.now())}
            />
            <div className="flex shrink-0 items-center gap-2">
              <span
                role="timer"
                aria-label={
                  attempt.deadlineAt
                    ? "Time remaining"
                    : "Assessment is untimed"
                }
                className="flex items-center gap-1.5 text-sm font-bold tabular-nums"
              >
                {attempt.deadlineAt && (
                  <span className="text-xs font-semibold">Time left</span>
                )}
                <span className="font-mono">
                  {mounted ? (
                    <ExamCountdown
                      deadlineAt={attempt.deadlineAt}
                      serverNow={attempt.serverNow}
                      onTimeUp={handleTimeUp}
                    />
                  ) : attempt.deadlineAt ? (
                    "--:--"
                  ) : (
                    "Untimed"
                  )}
                </span>
              </span>
              {attempt.calculatorAllowed && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-none border-amber-300 bg-card text-amber-800 hover:bg-amber-50 hover:text-amber-900"
                  aria-pressed={isCalculatorOpen}
                  onClick={() => setIsCalculatorOpen((open) => !open)}
                >
                  <CalculatorIcon aria-hidden="true" />
                  Calculator
                </Button>
              )}
            </div>
          </div>
          {isInstructionsOpen && (
            <section
              aria-labelledby="live-instructions-heading"
              className="cbt-scrollbar-light min-h-0 flex-1 space-y-4 overflow-y-auto p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                <h2
                  id="live-instructions-heading"
                  ref={instructionsHeading}
                  tabIndex={-1}
                  className="text-lg font-semibold"
                >
                  Assessment instructions
                </h2>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-none"
                  onClick={closeInstructions}
                >
                  Back to question
                </Button>
              </div>
              <AssessmentInstructions
                paper={{
                  durationMinutes: attempt.durationMinutes,
                  totalQuestions: attempt.questions.length,
                  instructionsText: attempt.instructions,
                  calculatorAllowed: attempt.calculatorAllowed === true,
                  shuffleQuestions: attempt.shuffleQuestions !== false,
                  hasNegativeMarking: attempt.questions.some(
                    (question) => question.negativeMarks < 0
                  ),
                  sections,
                }}
              />
            </section>
          )}

          {/* 1. Question Metadata Ribbon (Question Type & Marks) */}
          <div
            className={cn(
              "h-8 shrink-0 items-center justify-between border-b border-slate-300 bg-[#f8fafc] px-4 font-sans text-xs select-none",
              isInstructionsOpen ? "hidden" : "flex"
            )}
          >
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-slate-600">Question Type :</span>
              <span className="font-bold text-slate-900">
                {getCbtKindBadge(currentQuestion.kind).full}
              </span>
            </div>

            <div className="flex items-center gap-2 font-sans text-xs">
              <span className="text-slate-600">
                Marks for correct answer{" "}
                <strong className="font-mono font-bold text-[#15803d]">
                  +{currentQuestion.marks.toFixed(2)}
                </strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="text-slate-600">
                Negative Marks{" "}
                <strong className="font-mono font-bold text-[#dc2626]">
                  {currentQuestion.negativeMarks < 0
                    ? currentQuestion.negativeMarks.toFixed(2)
                    : "0.00"}
                </strong>
              </span>
            </div>
          </div>

          {/* 2. Question Number Bar */}
          <div
            className={cn(
              "h-8 shrink-0 items-center border-b border-slate-200 bg-white px-4 text-xs font-bold text-slate-900 select-none",
              isInstructionsOpen ? "hidden" : "flex"
            )}
          >
            Question Number. {current + 1}
          </div>

          {/* 3. Question Canvas (Scrollable) */}
          <div
            className={cn(
              "cbt-scrollbar-light flex-1 overflow-y-auto bg-white p-6",
              isInstructionsOpen && "hidden"
            )}
          >
            <div className="max-w-4xl space-y-6">
              {/* Question Statement with KaTeX & Code - guaranteed pitch-black text */}
              <div
                style={{ color: "#020617" }}
                className="font-sans text-sm leading-relaxed text-slate-950 select-text sm:text-base [&_*]:!text-slate-950 [&_.katex]:!text-slate-950 [&_.katex-html]:!text-slate-950 [&_.rich-text]:!text-slate-950"
              >
                <RichContent
                  html={currentQuestion.stem}
                  style={CBT_RICH_STYLE}
                />
              </div>

              {/* Options / Answer Input Area */}
              {currentQuestion.kind === "SINGLE_CHOICE" ||
              currentQuestion.kind === "MULTIPLE_CHOICE" ||
              currentQuestion.kind === "TRUE_FALSE" ? (
                <div className="space-y-4 pt-2">
                  {/* Option rows */}
                  <div className="space-y-2">
                    {currentQuestion.options.map((opt) => {
                      const isSelected =
                        activeWorkingSelection.selectedKeys.includes(opt.key)
                      const isSingle =
                        currentQuestion.kind === "SINGLE_CHOICE" ||
                        currentQuestion.kind === "TRUE_FALSE"

                      return (
                        <div
                          key={opt.key}
                          onClick={() => toggleOption(opt.key)}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-none border p-3 text-sm transition-colors select-none sm:text-base",
                            isSelected
                              ? "border-blue-600 bg-blue-50/80 text-slate-950"
                              : "border-slate-300 bg-white text-slate-900 hover:bg-slate-50"
                          )}
                        >
                          <div
                            className={cn(
                              "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-none border text-xs font-bold transition-colors",
                              isSelected
                                ? "border-blue-600 bg-blue-600 text-white"
                                : "border-slate-400 bg-white text-slate-700"
                            )}
                          >
                            {isSelected ? (
                              isSingle ? (
                                opt.key
                              ) : (
                                <CheckIcon className="size-3 stroke-[3]" />
                              )
                            ) : (
                              opt.key
                            )}
                          </div>
                          <div
                            style={{ color: "#020617" }}
                            className="rich-text flex-1 leading-relaxed text-slate-950 [&_*]:!text-slate-950"
                          >
                            <RichContent
                              html={opt.content}
                              style={CBT_RICH_STYLE}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* TCS iON Horizontal Quick Select Checkbox Ribbon */}
                  <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 pt-3 text-sm font-bold text-slate-900 select-none">
                    <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                      Select:
                    </span>
                    {currentQuestion.options.map((opt) => {
                      const isSelected =
                        activeWorkingSelection.selectedKeys.includes(opt.key)
                      return (
                        <label
                          key={opt.key}
                          onClick={() => toggleOption(opt.key)}
                          className="flex cursor-pointer items-center gap-1.5 rounded-none px-1.5 py-1 hover:bg-slate-100"
                        >
                          <input
                            type={
                              currentQuestion.kind === "MULTIPLE_CHOICE"
                                ? "checkbox"
                                : "radio"
                            }
                            checked={isSelected}
                            onChange={() => {}} // handled by parent label onClick
                            className="size-4 cursor-pointer accent-blue-600"
                          />
                          <span className="text-sm font-bold text-slate-900">
                            {opt.key}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              ) : (
                /* Numerical Answer Type (NAT) Input + Keypad */
                <div className="max-w-lg space-y-4 rounded-none border border-slate-300 bg-white p-5 shadow-none">
                  <div className="space-y-2">
                    <label
                      htmlFor="nat-input"
                      className="block text-xs font-bold tracking-wider text-slate-700 uppercase"
                    >
                      Enter your numerical answer below:
                    </label>
                    <input
                      id="nat-input"
                      type="text"
                      value={activeWorkingSelection.answerText ?? ""}
                      onChange={(e) => handleAnswerTextChange(e.target.value)}
                      placeholder="e.g. 42 or -3.14"
                      className="w-full rounded-none border border-slate-300 bg-white px-4 py-2.5 font-mono text-xl font-bold text-slate-900 shadow-none placeholder:text-slate-400 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 focus:outline-none"
                    />
                    <span className="block text-[11px] text-slate-500">
                      You can use your physical keyboard or the on-screen keypad
                      below.
                    </span>
                  </div>

                  {/* Flat Onscreen Virtual Keypad for NAT */}
                  <div className="border-t border-slate-200 pt-2">
                    <span className="mb-2 block text-[11px] font-semibold text-slate-600">
                      On-screen Keypad:
                    </span>
                    <div className="grid grid-cols-4 gap-1.5 font-mono text-sm">
                      {[
                        "7",
                        "8",
                        "9",
                        "Backspace",
                        "4",
                        "5",
                        "6",
                        "Clear",
                        "1",
                        "2",
                        "3",
                        "-",
                        "0",
                        ".",
                        "+/-",
                      ].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            const cur = activeWorkingSelection.answerText ?? ""
                            if (k === "Backspace") {
                              handleAnswerTextChange(cur.slice(0, -1))
                            } else if (k === "Clear") {
                              handleAnswerTextChange("")
                            } else if (k === "+/-") {
                              if (cur.startsWith("-"))
                                handleAnswerTextChange(cur.slice(1))
                              else if (cur)
                                handleAnswerTextChange("-" + cur)
                            } else {
                              handleAnswerTextChange(cur + k)
                            }
                          }}
                          className={cn(
                            "flex h-10 items-center justify-center rounded-none border font-bold shadow-none transition-colors",
                            k === "Clear" || k === "Backspace"
                              ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                              : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                          )}
                        >
                          {k === "Backspace" ? "⌫" : k}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Subtle unsaved-selection cue above Sticky Action Footer Bar */}
          {hasCurrentUnsavedChange && !isInstructionsOpen ? (
            <div
              role="status"
              aria-live="polite"
              data-unsaved-selection-cue="true"
              className="flex shrink-0 items-center justify-between gap-2 border-t border-brand-amber-line bg-brand-amber-soft px-4 py-1 text-[11px] font-medium text-brand-amber-ink select-none"
            >
              <span>
                {hasQuestionResponse(currentQuestion, activeWorkingSelection)
                  ? "Unsaved selection — click Save & Next to record"
                  : "Unsaved edit — click Save & Next to record"}
              </span>
            </div>
          ) : null}

          {/* 4. Sticky Action Footer Bar (matches screenshot) */}
          <footer
            className={cn(
              "h-12 shrink-0 items-center justify-between border-t border-slate-300 bg-white px-4 font-sans select-none",
              isInstructionsOpen ? "hidden" : "flex"
            )}
          >
            {/* Left Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleMarkForReviewAndNext(Date.now())}
                disabled={submitting || abandoning}
                className="rounded-none border border-slate-400 bg-white px-3.5 py-1.5 text-xs font-bold tracking-wider text-slate-900 uppercase shadow-none transition-colors hover:bg-slate-100 disabled:opacity-50"
              >
                Mark for Review &amp; Next
              </button>

              <button
                type="button"
                onClick={() => handleClearResponse(Date.now())}
                disabled={submitting || abandoning}
                className="flex items-center gap-1.5 rounded-none border border-slate-400 bg-white px-3.5 py-1.5 text-xs font-bold tracking-wider text-slate-900 uppercase shadow-none transition-colors hover:bg-slate-100 disabled:opacity-50"
              >
                Clear Response
              </button>
            </div>

            {/* Right Actions */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handlePrevious(Date.now())}
                disabled={current === 0 || submitting || abandoning}
                className="rounded-none border border-slate-400 bg-white px-4 py-1.5 text-xs font-bold tracking-wider text-slate-900 uppercase shadow-none transition-colors hover:bg-slate-100 disabled:opacity-40"
              >
                Previous
              </button>

              <button
                type="button"
                onClick={() => handleSaveAndNext(Date.now())}
                disabled={submitting || abandoning}
                className="rounded-none border border-[#0284c7] bg-[#0284c7] px-5 py-1.5 text-xs font-bold tracking-wider text-white uppercase shadow-none transition-colors hover:bg-[#0369a1] disabled:opacity-50"
              >
                Save &amp; Next
              </button>
            </div>
          </footer>
        </main>

        {/* ── ZONE C: RIGHT PANE: QUESTION PALETTE & TEST TELEMETRY (w-80 / 320px) ─────────── */}
        <aside
          aria-label="Question panel"
          className="flex h-full w-full shrink-0 flex-col overflow-hidden border-t border-slate-300 bg-[#f8fafc] font-sans text-xs select-none md:w-80 md:border-t-0 md:border-l lg:w-[320px]"
        >
          {/* 1. Candidate Profile Box (From screenshot) */}
          <div className="flex items-center gap-3 border-b border-slate-300 bg-white p-3">
            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-300 bg-[#e0f2fe]">
              <svg
                className="size-9 translate-y-1 text-[#0284c7]"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
              </svg>
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                Candidate
              </span>
              <span className="block truncate text-sm leading-tight font-bold text-slate-900">
                {attempt.candidateName || "Candidate"}
              </span>
            </div>
          </div>

          {/* 2. Official TCS iON Shaped Legend */}
          <div className="space-y-2 border-b border-slate-300 bg-white p-3">
            <div className="text-xs font-bold text-slate-800 italic">
              Legend
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-2 text-xs">
              {/* 1 Answered (Green tag) */}
              <div className="flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center bg-[#16a34a] font-mono text-xs font-bold text-white [clip-path:polygon(0%_0%,100%_0%,100%_75%,50%_100%,0%_75%)]">
                  {paletteStats.answered}
                </span>
                <span className="truncate text-[11px] font-medium text-slate-800">
                  Answered
                </span>
              </div>

              {/* 2 Not Answered (Red tag) */}
              <div className="flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center bg-[#dc2626] font-mono text-xs font-bold text-white [clip-path:polygon(0%_0%,100%_0%,100%_75%,50%_100%,0%_75%)]">
                  {paletteStats.notAnswered}
                </span>
                <span className="truncate text-[11px] font-medium text-slate-800">
                  Not Answered
                </span>
              </div>

              {/* 6 Not Visited (Gray square) */}
              <div className="flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-[#94a3b8] font-mono text-xs font-bold text-white">
                  {paletteStats.notVisited}
                </span>
                <span className="truncate text-[11px] font-medium text-slate-800">
                  Not Visited
                </span>
              </div>

              {/* 0 Marked for Review (Purple circle) */}
              <div className="flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#7c3aed] font-mono text-xs font-bold text-white">
                  {paletteStats.markedForReview}
                </span>
                <span className="truncate text-[11px] font-medium text-slate-800">
                  Marked for Review
                </span>
              </div>

              {/* Answered and Marked for Review (Purple circle with green check) */}
              <div className="col-span-2 flex items-start gap-2 border-t border-slate-100 pt-1">
                <span className="relative flex size-6 shrink-0 items-center justify-center rounded-full bg-[#7c3aed] font-mono text-xs font-bold text-white after:absolute after:right-0 after:bottom-0 after:size-2 after:rounded-full after:bg-emerald-500 after:content-['']">
                  {paletteStats.answeredAndMarked}
                </span>
                <span className="text-[10px] leading-tight font-medium text-slate-800">
                  Answered and Marked for Review (will be considered for
                  evaluation)
                </span>
              </div>
            </div>
          </div>

          {/* 3. Section Banner Header */}
          <div className="flex items-center justify-between bg-[#0284c7] px-3 py-1.5 font-sans text-xs font-bold text-white">
            <span className="truncate">
              {activeSection === "ALL"
                ? "All Sections"
                : (activeSectionDef?.title ?? activeSection)}
            </span>
            <span className="ml-2 shrink-0 font-mono text-[10px] opacity-90">
              {activeSectionQuestions.length}{" "}
              {activeSectionQuestions.length === 1 ? "Question" : "Questions"}
            </span>
          </div>

          <div className="flex items-center justify-between border-b border-slate-300 bg-[#f1f5f9] px-3 py-1 text-xs font-bold text-slate-800">
            <span>Choose a Question</span>
            {sections.length > 1 ? (
              <div className="flex items-center gap-1 font-sans text-[10px] font-normal">
                <button
                  type="button"
                  onClick={() => setPaletteFilter("section")}
                  className={cn(
                    "cursor-pointer px-1.5 py-0.5 font-bold transition-colors",
                    paletteFilter === "section" && activeSection !== "ALL"
                      ? "bg-[#0284c7] text-white"
                      : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-200"
                  )}
                >
                  Section ({activeSectionQuestions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPaletteFilter("all")}
                  className={cn(
                    "cursor-pointer px-1.5 py-0.5 font-bold transition-colors",
                    paletteFilter === "all" || activeSection === "ALL"
                      ? "bg-[#0284c7] text-white"
                      : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-200"
                  )}
                >
                  All ({attempt.questions.length})
                </button>
              </div>
            ) : null}
          </div>

          {/* 4. Question Palette Grid with TCS iON Shaped Chips */}
          <div className="cbt-scrollbar-light flex-1 space-y-2 overflow-y-auto bg-(--cbt-palette) p-3">
            <div className="grid grid-cols-5 gap-2 pt-1">
              {displayedPaletteQuestions.map((question) => {
                const index = questionIndex.get(question.id)!
                const section = questionSections.get(question.id)
                return (
                  <QuestionPaletteButton
                    key={question.id}
                    index={index}
                    sectionTitle={section?.title ?? question.section}
                    status={statuses[question.id]}
                    current={index === current}
                    dimmed={
                      (paletteFilter === "all" || activeSection === "ALL") &&
                      sections.length > 1 &&
                      !!activeSectionDef &&
                      !matchesSection(question.section, activeSectionDef)
                    }
                    navigate={goToQuestion}
                  />
                )
              })}
            </div>
          </div>
          <div className="flex h-12 shrink-0 items-center border-t border-border bg-(--cbt-palette) px-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleSubmit(Date.now())}
              disabled={submitting || abandoning}
              className="h-8 w-full rounded-none border-destructive/40 bg-card text-destructive hover:bg-red-50 hover:text-destructive"
            >
              {submitting ? (
                <Loader2Icon aria-hidden="true" className="animate-spin" />
              ) : (
                <SendIcon aria-hidden="true" />
              )}
              Submit Assessment
            </Button>
          </div>
        </aside>
      </div>

      {/* Unmount portals immediately on small screens, without a clickable exit animation. */}
      {displayAllowed ? (
        <>
          {/* CBT VIRTUAL CALCULATOR (Floating / Draggable) */}
          {attempt.calculatorAllowed && isCalculatorOpen ? (
            <VirtualCalculator
              isOpen={isCalculatorOpen}
              onClose={() => setIsCalculatorOpen(false)}
            />
          ) : null}

          {/* CBT QUESTION PAPER MODAL */}
          <QuestionPaperDialog
            isOpen={isQuestionPaperOpen}
            onClose={() => setIsQuestionPaperOpen(false)}
            attempt={attempt}
            onSelectQuestion={(idx) => goToQuestion(idx, Date.now())}
          />

          {/* SUBMIT CONFIRMATION & TRANSITION DIALOG */}
          <AttemptSubmissionDialog
            open={showSubmitModal}
            onOpenChange={(open) => {
              if (
                !submitting &&
                !confirmingSubmission &&
                !deadlineReached &&
                !discardDraftPending &&
                discardDraftSource === null
              )
                setShowSubmitModal(open)
            }}
            assessmentTitle={attempt.assessmentTitle}
            totalQuestions={attempt.questions.length}
            stats={totalStats}
            deadlineAt={attempt.deadlineAt}
            serverNow={attempt.serverNow}
            deadlineReached={deadlineReached}
            submitting={submitting}
            submitPhase={submitPhase}
            confirmingSubmission={confirmingSubmission}
            needsReload={needsReload}
            hasRevisionConflict={
              hasRevisionConflict ||
              queueSnapshot.failure?.code === "REVISION_CONFLICT"
            }
            submissionIssue={submissionIssue}
            pendingSyncCount={queueSnapshot.pendingCount}
            isOnline={isOnline}
            unsavedQuestion={
              hasCurrentUnsavedChange
                ? {
                    questionNumber: current + 1,
                    hasAnswer: hasQuestionResponse(
                      currentQuestion,
                      activeWorkingSelection
                    ),
                  }
                : null
            }
            onSaveUnsavedQuestion={() =>
              handleSaveUnsavedCurrentQuestion(Date.now())
            }
            onSubmit={beginSubmit}
            onReloadAttempt={() => window.location.reload()}
            onDiscardDraftAndReload={handleDiscardDraftAndReload}
          />

          <DiscardDraftDialog
            open={discardDraftSource !== null}
            pending={discardDraftPending}
            onOpenChange={(open) => {
              if (!open && !discardDraftPending) setDiscardDraftSource(null)
            }}
            onConfirm={() => void handleConfirmDiscardDraft()}
          />

          {/* ABANDON ATTEMPT CONFIRMATION */}
          <AlertDialog
            open={abandonOpen}
            onOpenChange={(open) => {
              if (!abandoning) setAbandonOpen(open)
            }}
          >
            <AlertDialogContent
              size="sm"
              className="max-w-sm rounded-none border border-slate-300 bg-white font-sans text-slate-900 shadow-xl"
            >
              <AlertDialogHeader>
                <AlertDialogMedia className="rounded-none bg-red-100 text-red-700">
                  <XIcon />
                </AlertDialogMedia>
                <AlertDialogTitle className="text-sm font-bold text-slate-900">
                  Abandon This Attempt?
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-slate-600">
                  This attempt will be marked abandoned. Your answers will not
                  be graded and no score will be generated.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="border-t border-slate-200 pt-3">
                <AlertDialogCancel
                  disabled={abandoning}
                  className="rounded-none border border-slate-300 bg-white text-xs text-slate-700 shadow-none hover:bg-slate-100 hover:text-slate-900"
                >
                  Keep Testing
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={handleConfirmAbandon}
                  disabled={abandoning}
                  className="rounded-none border border-red-600 bg-red-600 text-xs font-bold text-white shadow-none hover:bg-red-700"
                >
                  {abandoning ? (
                    <Loader2Icon className="size-3.5 animate-spin" />
                  ) : (
                    <XIcon className="size-3.5" />
                  )}
                  Abandon Attempt
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}
    </div>
  )
}
