"use client"

import { useEffect, useMemo, useState } from "react"
import {
  AlertTriangleIcon,
  BookmarkCheckIcon,
  BookmarkIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  CircleMinusIcon,
  ClockIcon,
  InfoIcon,
  Loader2Icon,
  RefreshCwIcon,
  SendIcon,
  WifiOffIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress"
import { cn } from "@/lib/utils"

export type PaletteSummaryCounts = {
  answered: number
  answeredAndMarked: number
  markedForReview: number
  notAnswered: number
  notVisited: number
}

export type SubmitLifecyclePhase =
  | "idle"
  | "syncing_answers"
  | "confirming_submission"

function formatDialogTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds)
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const hh = String(hours).padStart(2, "0")
  const mm = String(minutes).padStart(2, "0")
  const ss = String(seconds).padStart(2, "0")
  return hours > 0 ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`
}

function SubmissionDialogTimer({
  deadlineAt,
  serverNow,
  deadlineReached,
}: {
  deadlineAt: string | null
  serverNow: string
  deadlineReached: boolean
}) {
  const [{ serverMs, basePerfMs }] = useState(() => ({
    serverMs: Date.parse(serverNow),
    basePerfMs:
      typeof performance !== "undefined" ? performance.now() : Date.now(),
  }))

  const readRemainingSeconds = () => {
    if (!deadlineAt) return null
    const deadlineMs = Date.parse(deadlineAt)
    if (!Number.isFinite(deadlineMs) || !Number.isFinite(serverMs)) return 0
    const nowPerfMs =
      typeof performance !== "undefined" ? performance.now() : Date.now()
    const remainingMs = deadlineMs - serverMs - (nowPerfMs - basePerfMs)
    return Math.max(0, Math.ceil(remainingMs / 1000))
  }

  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
    deadlineReached ? 0 : readRemainingSeconds()
  )

  useEffect(() => {
    if (!deadlineAt || deadlineReached) return
    const deadlineMs = Date.parse(deadlineAt)
    if (!Number.isFinite(deadlineMs) || !Number.isFinite(serverMs)) return

    let timer: number | undefined
    const tick = () => {
      const nowPerfMs =
        typeof performance !== "undefined" ? performance.now() : Date.now()
      const remainingMs = deadlineMs - serverMs - (nowPerfMs - basePerfMs)
      const nextSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
      setRemainingSeconds(nextSeconds)
      if (remainingMs > 0) {
        timer = window.setTimeout(
          tick,
          Math.min(remainingMs, 1000)
        )
      }
    }

    const initialRemainingMs =
      deadlineMs -
      serverMs -
      ((typeof performance !== "undefined" ? performance.now() : Date.now()) -
        basePerfMs)
    if (initialRemainingMs > 0) {
      timer = window.setTimeout(tick, Math.min(initialRemainingMs, 1000))
    }

    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [basePerfMs, deadlineAt, deadlineReached, serverMs])

  if (!deadlineAt) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <ClockIcon aria-hidden="true" className="size-3.5" />
        Untimed assessment
      </span>
    )
  }

  if (deadlineReached || remainingSeconds === 0) {
    return (
      <span
        role="timer"
        aria-label="Time expired"
        className="inline-flex items-center gap-1.5 rounded-full border border-brand-amber-line bg-brand-amber-soft px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-amber-ink tabular-nums"
      >
        <ClockIcon aria-hidden="true" className="size-3.5" />
        00:00 · Time up
      </span>
    )
  }

  const isLowTime = remainingSeconds !== null && remainingSeconds <= 60
  return (
    <span
      role="timer"
      aria-label="Time remaining"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums",
        isLowTime
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-border bg-muted/60 text-foreground"
      )}
    >
      <ClockIcon aria-hidden="true" className="size-3.5" />
      {remainingSeconds !== null ? formatDialogTimer(remainingSeconds) : "--:--"}{" "}
      left
    </span>
  )
}

export type UnsavedQuestionWarning = {
  questionNumber: number
  hasAnswer: boolean
}

export function AttemptSubmissionDialog({
  open,
  onOpenChange,
  assessmentTitle,
  totalQuestions,
  stats,
  deadlineAt,
  serverNow,
  deadlineReached,
  submitting,
  submitPhase,
  confirmingSubmission,
  needsReload,
  hasRevisionConflict,
  submissionIssue,
  pendingSyncCount,
  isOnline,
  unsavedQuestion,
  onSaveUnsavedQuestion,
  onSubmit,
  onReloadAttempt,
  onDiscardDraftAndReload,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  assessmentTitle: string
  totalQuestions: number
  stats: PaletteSummaryCounts
  deadlineAt: string | null
  serverNow: string
  deadlineReached: boolean
  submitting: boolean
  submitPhase: SubmitLifecyclePhase
  confirmingSubmission: boolean
  needsReload: boolean
  hasRevisionConflict?: boolean
  submissionIssue: string | null
  pendingSyncCount: number
  isOnline: boolean
  unsavedQuestion?: UnsavedQuestionWarning | null
  onSaveUnsavedQuestion?: () => void
  onSubmit: () => void
  onReloadAttempt: () => void
  onDiscardDraftAndReload?: () => void
}) {
  const locked = submitting || confirmingSubmission || deadlineReached
  const answeredTotal = stats.answered + stats.answeredAndMarked
  const unansweredTotal = Math.max(0, totalQuestions - answeredTotal)
  const completionPercent = useMemo(() => {
    if (totalQuestions <= 0) return 0
    return Math.round((answeredTotal / totalQuestions) * 100)
  }, [answeredTotal, totalQuestions])

  const categories = [
    {
      key: "answered",
      label: "Answered",
      hint: "Included in grading",
      count: stats.answered,
      icon: CheckCircle2Icon,
      dotClass: "bg-success text-success-foreground",
      accentClass: "text-success-ink",
    },
    {
      key: "answeredAndMarked",
      label: "Answered & Marked",
      hint: "Included in grading",
      count: stats.answeredAndMarked,
      icon: BookmarkCheckIcon,
      dotClass: "bg-brand-violet text-brand-violet-foreground",
      accentClass: "text-brand-violet-ink",
    },
    {
      key: "markedForReview",
      label: "Marked (No Answer)",
      hint: "Not graded without an answer",
      count: stats.markedForReview,
      icon: BookmarkIcon,
      dotClass: "border-2 border-brand-violet-ink bg-transparent",
      accentClass: "text-brand-violet-ink",
    },
    {
      key: "notAnswered",
      label: "Not Answered",
      hint: "Visited without saving a response",
      count: stats.notAnswered,
      icon: CircleMinusIcon,
      dotClass: "bg-destructive/80",
      accentClass: "text-destructive",
    },
    {
      key: "notVisited",
      label: "Not Visited",
      hint: "Never opened",
      count: stats.notVisited,
      icon: CircleDashedIcon,
      dotClass: "bg-muted-foreground/45",
      accentClass: "text-muted-foreground",
    },
  ] as const

  const showUnsavedWarning = Boolean(
    unsavedQuestion &&
      !submitting &&
      !deadlineReached &&
      !confirmingSubmission &&
      !needsReload
  )

  const primaryButtonLabel = submitting
    ? submitPhase === "syncing_answers"
      ? "Saving Answers..."
      : "Submitting Exam..."
    : confirmingSubmission
      ? "Retry submission"
      : showUnsavedWarning && unsavedQuestion
        ? `Submit Without Saving Q#${unsavedQuestion.questionNumber}`
        : "Submit Test"

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!locked) onOpenChange(nextOpen)
      }}
    >
      <DialogContent
        showCloseButton={!locked}
        className="flex max-h-[min(100%,46rem)] flex-col gap-4 overflow-hidden sm:max-w-lg"
        aria-busy={submitting}
      >
        <DialogHeader className="gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {deadlineReached ? (
                <Badge
                  variant="secondary"
                  className="border border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
                >
                  Time limit reached
                </Badge>
              ) : submitting ? (
                <Badge
                  variant="secondary"
                  className="border border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink"
                >
                  {submitPhase === "syncing_answers"
                    ? "Syncing answers"
                    : "Submitting assessment"}
                </Badge>
              ) : confirmingSubmission ? (
                <Badge
                  variant="secondary"
                  className="border border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink"
                >
                  Awaiting server confirmation
                </Badge>
              ) : (
                <Badge
                  variant="secondary"
                  className="border border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink"
                >
                  Ready to submit
                </Badge>
              )}
            </div>
            <SubmissionDialogTimer
              deadlineAt={deadlineAt}
              serverNow={serverNow}
              deadlineReached={deadlineReached}
            />
          </div>

          <p
            title={assessmentTitle}
            className="line-clamp-2 text-xs font-medium text-muted-foreground"
          >
            {assessmentTitle}
          </p>

          <DialogTitle className="flex items-center gap-2 font-heading text-lg font-semibold tracking-tight text-foreground sm:text-xl">
            {submitting ? (
              <Loader2Icon
                aria-hidden="true"
                className="size-4.5 shrink-0 text-brand-violet-ink motion-safe:animate-spin"
              />
            ) : deadlineReached ? (
              <ClockIcon
                aria-hidden="true"
                className="size-4.5 shrink-0 text-brand-amber-ink"
              />
            ) : (
              <SendIcon
                aria-hidden="true"
                className="size-4.5 shrink-0 text-brand-violet-ink"
              />
            )}
            <span>
              {deadlineReached
                ? submitting
                  ? "Submitting automatically on deadline"
                  : "Time limit reached"
                : submitting
                  ? "Submitting your assessment"
                  : confirmingSubmission
                    ? "Confirm assessment submission"
                    : "Submit this assessment?"}
            </span>
          </DialogTitle>

          <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
            {deadlineReached
              ? "Your time limit has expired. Only answers saved before the deadline can be graded."
              : submitting
                ? "Please keep this tab open while the exam server confirms and locks your responses."
                : "Once submitted, your answers are locked for grading and cannot be edited. You can safely close or leave after server receipt."}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="-mx-1 space-y-3 px-1">
          {submitting ? (
            <section
              role="status"
              aria-live="polite"
              aria-label="Submission progress"
              className="space-y-3 rounded-2xl border border-brand-violet-line/80 bg-brand-violet-soft/45 p-4"
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-brand-violet-line bg-background/80 text-brand-violet-ink">
                  <Loader2Icon
                    aria-hidden="true"
                    className="size-4 motion-safe:animate-spin"
                  />
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    {submitPhase === "syncing_answers"
                      ? "Saving your latest response changes..."
                      : "Confirming submission receipt..."}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {submitPhase === "syncing_answers"
                      ? "Syncing remaining on-device answer edits to the exam server before closing your attempt."
                      : "Recording your final attempt lock on the server. Grading starts right after receipt is confirmed."}
                  </p>
                </div>
              </div>

              <ol className="space-y-2 border-t border-brand-violet-line/40 pt-3 text-xs">
                <li className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    {submitPhase === "syncing_answers" ? (
                      <Loader2Icon
                        aria-hidden="true"
                        className="size-3.5 text-brand-violet-ink motion-safe:animate-spin"
                      />
                    ) : (
                      <CheckCircle2Icon
                        aria-hidden="true"
                        className="size-3.5 text-success-ink"
                      />
                    )}
                    <span>Saved answer synchronization</span>
                  </span>
                  <span className="text-muted-foreground">
                    {submitPhase === "syncing_answers"
                      ? pendingSyncCount > 0
                        ? `${pendingSyncCount} pending`
                        : "In progress"
                      : deadlineReached
                        ? "Cutoff enforced"
                        : "Synced"}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    {submitPhase === "confirming_submission" ? (
                      <Loader2Icon
                        aria-hidden="true"
                        className="size-3.5 text-brand-violet-ink motion-safe:animate-spin"
                      />
                    ) : (
                      <CircleDashedIcon
                        aria-hidden="true"
                        className="size-3.5 text-muted-foreground"
                      />
                    )}
                    <span>Server submission confirmation</span>
                  </span>
                  <span className="text-muted-foreground">
                    {submitPhase === "confirming_submission"
                      ? "Confirming..."
                      : "Waiting"}
                  </span>
                </li>
              </ol>
            </section>
          ) : null}

          {submissionIssue ? (
            <div
              role="alert"
              aria-live="assertive"
              className="space-y-1.5 rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive"
            >
              <div className="flex items-start gap-2">
                <AlertTriangleIcon
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <p className="font-medium leading-relaxed">{submissionIssue}</p>
              </div>
              {hasRevisionConflict ? (
                <p className="pl-6 text-[11px] leading-relaxed text-destructive/90">
                  Reloading keeps the answers already accepted on the exam
                  server. If needed, you can clear conflicting local edits from
                  this device first.
                </p>
              ) : null}
            </div>
          ) : null}

          {showUnsavedWarning && unsavedQuestion ? (
            <div
              role="alert"
              data-unsaved-submit-warning="true"
              className="space-y-2.5 rounded-2xl border border-brand-amber-line bg-brand-amber-soft/80 px-3.5 py-3 text-xs text-brand-amber-ink"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangleIcon
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <p className="leading-relaxed font-medium text-foreground">
                  {unsavedQuestion.hasAnswer
                    ? `You have an unsaved selection on Question #${unsavedQuestion.questionNumber} that will not be counted unless saved.`
                    : `You have an unsaved response edit on Question #${unsavedQuestion.questionNumber} that will not be applied unless saved.`}
                </p>
              </div>
              {onSaveUnsavedQuestion ? (
                <div className="pl-6.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-8 rounded-full border-brand-amber-line bg-background text-foreground hover:bg-muted"
                    onClick={onSaveUnsavedQuestion}
                  >
                    Save Q#{unsavedQuestion.questionNumber} &amp; Continue
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {!submitting && pendingSyncCount > 0 && !deadlineReached ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-brand-amber-line bg-brand-amber-soft/70 px-3.5 py-2.5 text-xs text-brand-amber-ink"
            >
              {isOnline ? (
                <RefreshCwIcon
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
              ) : (
                <WifiOffIcon
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
              )}
              <p className="leading-relaxed">
                {!isOnline
                  ? `You appear offline with ${pendingSyncCount} unsaved change${pendingSyncCount === 1 ? "" : "s"}. Reconnect before submitting so every response can be saved.`
                  : `${pendingSyncCount} recent answer change${pendingSyncCount === 1 ? "" : "s"} will sync automatically when you select Submit Test.`}
              </p>
            </div>
          ) : null}

          <section
            aria-label="Attempt completion summary"
            className="space-y-3 rounded-2xl border border-border/80 bg-card/70 p-4"
          >
            <Progress
              value={completionPercent}
              aria-label="Overall assessment completion"
              indicatorClassName="bg-brand-violet"
              className="gap-2.5"
            >
              <div className="flex w-full items-baseline justify-between gap-2">
                <ProgressLabel className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  Overall Completion
                </ProgressLabel>
                <ProgressValue className="text-xs font-semibold text-foreground tabular-nums">
                  {() =>
                    `${answeredTotal} of ${totalQuestions} answered (${completionPercent}%)`
                  }
                </ProgressValue>
              </div>
            </Progress>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3 py-2">
                <span className="text-muted-foreground">Evaluated answers</span>
                <span className="font-mono font-semibold text-success-ink tabular-nums">
                  {answeredTotal}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3 py-2">
                <span className="text-muted-foreground">Unanswered</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {unansweredTotal}
                </span>
              </div>
            </div>
          </section>

          <section
            aria-label="Question palette breakdown"
            className="space-y-2.5 rounded-2xl border border-border/80 bg-card/55 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Question Breakdown
              </h3>
              <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                {totalQuestions} total
              </span>
            </div>

            <ul className="divide-y divide-border/60 text-xs">
              {categories.map((item) => (
                <li
                  key={item.key}
                  className="flex items-center justify-between gap-3 py-1.5 first:pt-0.5 last:pb-0.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={cn("size-2.5 shrink-0 rounded-full", item.dotClass)}
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">{item.label}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {item.hint}
                      </p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-sm font-semibold tabular-nums",
                      item.accentClass
                    )}
                  >
                    {item.count}
                  </span>
                </li>
              ))}
            </ul>

            <p className="flex items-start gap-2 rounded-xl border border-brand-violet-line/60 bg-brand-violet-soft/50 px-3 py-2 text-xs leading-relaxed text-brand-violet-ink">
              <InfoIcon
                aria-hidden="true"
                className="mt-0.5 size-3.5 shrink-0"
              />
              <span>
                Answered questions remain counted separately from marked items
                without an answer — responses marked with an answer{" "}
                <strong className="font-semibold">will be evaluated</strong>.
              </span>
            </p>
          </section>
        </DialogBody>

        <DialogFooter className="gap-2.5 sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {submissionIssue &&
            (needsReload ||
              hasRevisionConflict ||
              confirmingSubmission ||
              deadlineReached) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 rounded-full sm:min-h-9"
                disabled={submitting}
                onClick={onReloadAttempt}
              >
                <RefreshCwIcon aria-hidden="true" className="size-3.5" />
                Reload saved attempt
              </Button>
            ) : null}
            {hasRevisionConflict && !deadlineReached && onDiscardDraftAndReload ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive sm:min-h-9"
                disabled={submitting}
                onClick={onDiscardDraftAndReload}
              >
                Use server answers
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 sm:ml-auto">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 rounded-full px-4 sm:min-h-9"
              disabled={locked}
              onClick={() => onOpenChange(false)}
            >
              Resume Test
            </Button>
            <Button
              type="button"
              onClick={onSubmit}
              disabled={submitting || needsReload}
              className="min-h-11 rounded-full bg-brand-violet px-5 text-brand-violet-foreground hover:bg-brand-violet/90 sm:min-h-9"
            >
              {submitting ? (
                <Loader2Icon
                  aria-hidden="true"
                  className="size-4 motion-safe:animate-spin"
                />
              ) : (
                <SendIcon aria-hidden="true" className="size-4" />
              )}
              {primaryButtonLabel}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
