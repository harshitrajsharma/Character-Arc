"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircleIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ClockIcon,
  Loader2Icon,
  RefreshCwIcon,
  WifiOffIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ProcessingState } from "@/lib/tools/mock-tests/submission-receipt"
import { cn } from "@/lib/utils"

export type ReceiptProcessingState = Exclude<ProcessingState, null>

const STATUS_META: Record<
  ReceiptProcessingState,
  {
    badgeLabel: string
    heading: string
    description: string
    badgeClass: string
    surfaceClass: string
  }
> = {
  queued: {
    badgeLabel: "Queued for evaluation",
    heading: "Answers saved — evaluation queued",
    description:
      "Your submitted responses are safely recorded. Evaluation will begin shortly, and you can leave or refresh whenever you like.",
    badgeClass:
      "border border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink",
    surfaceClass: "border-border/80 bg-muted/35",
  },
  grading: {
    badgeLabel: "Evaluating",
    heading: "Evaluation in progress",
    description:
      "Your saved responses are actively being graded. This page updates automatically as soon as your scorecard is ready.",
    badgeClass:
      "border border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink",
    surfaceClass: "border-brand-violet-line/70 bg-brand-violet-soft/40",
  },
  scheduled: {
    badgeLabel: "Scheduled release",
    heading: "Submission graded — release scheduled",
    description:
      "Your answers have been evaluated. Results remain held until the scheduled release window below.",
    badgeClass:
      "border border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
    surfaceClass: "border-brand-amber-line/80 bg-brand-amber-soft/40",
  },
  failed: {
    badgeLabel: "Evaluation paused",
    heading: "Answers saved — scoring needs attention",
    description:
      "Your submitted answers remain intact under this receipt, but automated scoring could not finish yet. Check back later without retaking the test.",
    badgeClass:
      "border border-destructive/30 bg-destructive/10 text-destructive",
    surfaceClass: "border-destructive/30 bg-destructive/5",
  },
  available: {
    badgeLabel: "Results ready",
    heading: "Results are available",
    description:
      "Evaluation is complete. Loading your scorecard and question-by-question breakdown...",
    badgeClass: "border border-success/30 bg-success-soft text-success-ink",
    surfaceClass: "border-success/30 bg-success-soft/45",
  },
}

const MAX_POLL_INTERVAL_MS = 12_000
const INITIAL_POLL_INTERVAL_MS = 1_800
const POLL_BACKOFF_STEP_MS = 1_500
const MAX_SCHEDULED_SLEEP_MS = 900_000
const COALESCED_WAKEUP_COOLDOWN_MS = 1_200

export function computeNextReceiptPollDelay({
  state,
  releaseAt,
  currentWaitMs,
  nowMs = Date.now(),
}: {
  state: ReceiptProcessingState
  releaseAt?: string | null
  currentWaitMs: number
  nowMs?: number
}): number | null {
  if (state === "available" || state === "failed") return null
  if (state === "scheduled" && releaseAt) {
    const releaseMs = Date.parse(releaseAt)
    if (Number.isFinite(releaseMs)) {
      const untilReleaseMs = releaseMs - nowMs
      if (untilReleaseMs > 1_500) {
        return Math.min(MAX_SCHEDULED_SLEEP_MS, untilReleaseMs)
      }
    }
  }
  const base = Math.max(INITIAL_POLL_INTERVAL_MS, currentWaitMs)
  return Math.min(MAX_POLL_INTERVAL_MS, base)
}

export function formatReceiptTimestamp(
  iso: string | null | undefined,
  timeZone = "Asia/Kolkata"
): string {
  if (!iso) return ""
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return ""
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone,
      timeZoneName: "short",
    }).format(parsed)
  } catch {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
      timeZoneName: "short",
    }).format(parsed)
  }
}

const subscribeNoop = () => () => {}

function getClientTimeZone(): string {
  try {
    return (
      Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata"
    )
  } catch {
    return "Asia/Kolkata"
  }
}

function getServerTimeZone(): string {
  return "Asia/Kolkata"
}

export function useReceiptTimeZone(): string {
  return useSyncExternalStore(
    subscribeNoop,
    getClientTimeZone,
    getServerTimeZone
  )
}

function normalizeProcessingState(
  value: unknown
): ReceiptProcessingState | null {
  if (
    value === "queued" ||
    value === "grading" ||
    value === "scheduled" ||
    value === "failed" ||
    value === "available"
  ) {
    return value
  }
  return null
}

export function SubmissionStatus({
  attemptId,
  initialState,
  releaseAt,
  onStatusChange,
}: {
  attemptId: string
  initialState: ProcessingState
  releaseAt?: string | null
  onStatusChange?: (next: {
    processing: ReceiptProcessingState
    releaseAt: string | null
  }) => void
}) {
  const router = useRouter()
  const timeZone = useReceiptTimeZone()
  const [state, setState] = useState<ReceiptProcessingState>(
    normalizeProcessingState(initialState) ?? "queued"
  )
  const [currentReleaseAt, setCurrentReleaseAt] = useState<string | null>(
    releaseAt ?? null
  )
  const [connectionIssue, setConnectionIssue] = useState(false)
  const [checking, setChecking] = useState(false)

  const stateRef = useRef<ReceiptProcessingState>(state)
  const releaseAtRef = useRef<string | null>(currentReleaseAt)
  const inFlightControllerRef = useRef<AbortController | null>(null)
  const lastCheckAtRef = useRef(0)
  const hasRefreshedRef = useRef(false)
  const connectionIssueRef = useRef(false)
  const waitMsRef = useRef(INITIAL_POLL_INTERVAL_MS)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    releaseAtRef.current = currentReleaseAt
  }, [currentReleaseAt])

  useEffect(() => {
    connectionIssueRef.current = connectionIssue
  }, [connectionIssue])

  const triggerResultsRefresh = useCallback(() => {
    if (hasRefreshedRef.current) return
    hasRefreshedRef.current = true
    router.refresh()
  }, [router])

  useEffect(() => {
    if (initialState === "available") {
      triggerResultsRefresh()
    }
  }, [initialState, triggerResultsRefresh])

  const pollOnce = useCallback(
    async ({ manual = false }: { manual?: boolean } = {}) => {
      if (typeof document !== "undefined" && document.hidden && !manual) {
        return false
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (manual) setConnectionIssue(true)
        return false
      }
      if (inFlightControllerRef.current) {
        if (!manual) return false
        inFlightControllerRef.current.abort()
        inFlightControllerRef.current = null
      }

      const controller = new AbortController()
      inFlightControllerRef.current = controller
      lastCheckAtRef.current = Date.now()
      if (manual) setChecking(true)

      try {
        const response = await fetch(`/api/assessment-receipts/${attemptId}`, {
          signal: controller.signal,
          cache: "no-store",
        })
        if (!response.ok) throw new Error("Receipt unavailable")

        const payload = (await response.json()) as {
          processing?: unknown
          releaseAt?: string | null
        }
        if (controller.signal.aborted) return false

        setConnectionIssue(false)

        const nextReleaseAt =
          payload.releaseAt !== undefined
            ? payload.releaseAt
            : releaseAtRef.current
        if (nextReleaseAt !== releaseAtRef.current) {
          releaseAtRef.current = nextReleaseAt
          setCurrentReleaseAt(nextReleaseAt)
        }

        const nextState = normalizeProcessingState(payload.processing)
        if (nextState) {
          if (nextState !== stateRef.current) {
            stateRef.current = nextState
            waitMsRef.current = INITIAL_POLL_INTERVAL_MS
            setState(nextState)
          }
          onStatusChange?.({
            processing: nextState,
            releaseAt: nextReleaseAt ?? null,
          })
          if (nextState === "available") {
            triggerResultsRefresh()
          }
        }
        return true
      } catch {
        if (!controller.signal.aborted) setConnectionIssue(true)
        return false
      } finally {
        if (inFlightControllerRef.current === controller) {
          inFlightControllerRef.current = null
        }
        if (manual) setChecking(false)
      }
    },
    [attemptId, onStatusChange, triggerResultsRefresh]
  )

  useEffect(() => {
    if (state === "failed" || state === "available") {
      return () => {
        inFlightControllerRef.current?.abort()
        inFlightControllerRef.current = null
      }
    }

    let disposed = false
    let timer: number | undefined

    const scheduleNext = () => {
      if (disposed) return
      if (timer !== undefined) window.clearTimeout(timer)
      const baseDelay = computeNextReceiptPollDelay({
        state: stateRef.current,
        releaseAt: releaseAtRef.current,
        currentWaitMs: waitMsRef.current,
      })
      if (baseDelay === null) return

      const jitter =
        stateRef.current === "scheduled" && baseDelay > 15_000
          ? 0
          : Math.round(Math.random() * 500)
      timer = window.setTimeout(runScheduledCheck, baseDelay + jitter)
    }

    const runScheduledCheck = async () => {
      if (disposed) return
      await pollOnce({ manual: false })
      if (disposed) return
      if (stateRef.current === "available" || stateRef.current === "failed") {
        return
      }
      waitMsRef.current = Math.min(
        waitMsRef.current + POLL_BACKOFF_STEP_MS,
        MAX_POLL_INTERVAL_MS
      )
      scheduleNext()
    }

    const handleWakeup = () => {
      if (disposed) return
      if (typeof document !== "undefined" && document.hidden) return
      if (typeof navigator !== "undefined" && !navigator.onLine) return
      if (stateRef.current === "available" || stateRef.current === "failed") {
        return
      }

      // Avoid waking the receipt endpoint early when waiting on a distant scheduled release.
      if (
        stateRef.current === "scheduled" &&
        releaseAtRef.current &&
        !connectionIssueRef.current
      ) {
        const releaseMs = Date.parse(releaseAtRef.current)
        if (Number.isFinite(releaseMs) && releaseMs - Date.now() > 1_500) {
          scheduleNext()
          return
        }
      }

      if (
        !connectionIssueRef.current &&
        Date.now() - lastCheckAtRef.current < COALESCED_WAKEUP_COOLDOWN_MS
      ) {
        return
      }

      void runScheduledCheck()
    }

    const handleOffline = () => {
      if (disposed) return
      setConnectionIssue(true)
    }

    scheduleNext()
    document.addEventListener("visibilitychange", handleWakeup)
    window.addEventListener("online", handleWakeup)
    window.addEventListener("offline", handleOffline)

    return () => {
      disposed = true
      if (timer !== undefined) window.clearTimeout(timer)
      inFlightControllerRef.current?.abort()
      inFlightControllerRef.current = null
      document.removeEventListener("visibilitychange", handleWakeup)
      window.removeEventListener("online", handleWakeup)
      window.removeEventListener("offline", handleOffline)
    }
  }, [pollOnce, state, currentReleaseAt])

  const meta = STATUS_META[state]
  const formattedRelease = currentReleaseAt
    ? formatReceiptTimestamp(currentReleaseAt, timeZone)
    : ""

  const StatusIcon =
    state === "available"
      ? CheckCircle2Icon
      : state === "failed"
        ? AlertCircleIcon
        : state === "scheduled"
          ? CalendarClockIcon
          : Loader2Icon

  return (
    <div className="space-y-4">
      <div
        className={cn(
          "space-y-3 rounded-2xl border p-4 transition-colors sm:p-5",
          meta.surfaceClass
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="secondary" className={meta.badgeClass}>
            {meta.badgeLabel}
          </Badge>
          {state === "grading" || state === "queued" ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Loader2Icon
                aria-hidden="true"
                className="size-3.5 text-brand-violet-ink motion-safe:animate-spin"
              />
              Auto-updating
            </span>
          ) : null}
        </div>

        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border border-border/80 bg-background/80"
          >
            <StatusIcon
              className={cn(
                "size-4.5",
                state === "available"
                  ? "text-success-ink"
                  : state === "failed"
                    ? "text-destructive"
                    : state === "scheduled"
                      ? "text-brand-amber-ink"
                      : "text-brand-violet-ink motion-safe:animate-spin"
              )}
            />
          </span>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              {meta.heading}
            </h2>
            <p role="status" aria-live="polite" className="text-sm leading-relaxed text-muted-foreground">
              {meta.description}
            </p>
          </div>
        </div>

        {state === "scheduled" ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-amber-line/70 bg-background/75 px-3.5 py-2.5 text-xs">
            <ClockIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-brand-amber-ink"
            />
            <span className="font-medium text-muted-foreground">
              Scheduled release:
            </span>
            {formattedRelease ? (
              <time
                dateTime={currentReleaseAt ?? undefined}
                className="font-mono font-semibold text-foreground tabular-nums"
              >
                {formattedRelease}
              </time>
            ) : (
              <span className="text-muted-foreground">
                Release date pending confirmation
              </span>
            )}
          </div>
        ) : null}
      </div>

      {connectionIssue ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-2xl border border-brand-amber-line bg-brand-amber-soft/75 px-3.5 py-2.5 text-xs text-brand-amber-ink"
        >
          <WifiOffIcon aria-hidden="true" className="size-4 shrink-0" />
          <p>
            Live updates are paused while offline. Status will refresh
            automatically once reconnected, or you can retry below.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          type="button"
          variant={state === "available" ? "default" : "outline"}
          disabled={checking}
          onClick={() => {
            if (state === "available") {
              hasRefreshedRef.current = false
              triggerResultsRefresh()
            } else {
              void pollOnce({ manual: true })
            }
          }}
          className={cn(
            "min-h-11 rounded-full sm:min-h-10",
            state === "available" &&
              "bg-brand-violet text-brand-violet-foreground hover:bg-brand-violet/90"
          )}
        >
          {checking ? (
            <Loader2Icon
              aria-hidden="true"
              className="size-4 motion-safe:animate-spin"
            />
          ) : (
            <RefreshCwIcon aria-hidden="true" className="size-4" />
          )}
          {state === "available"
            ? "Open results"
            : checking
              ? "Checking status..."
              : state === "failed"
                ? "Check again"
                : "Check result"}
        </Button>
      </div>
    </div>
  )
}
