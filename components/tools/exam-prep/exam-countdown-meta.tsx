"use client"

import { useEffect, useState } from "react"

import { formatDateInTimeZone } from "@/lib/dates/local-date"
import {
  getExamCountdownSummary,
  resolveExamTimeZone,
  type ExamLifecycleStatus,
  type ExamScheduleStatus,
} from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"

export type ExamCountdownMetaProps = {
  expectedStartDate: string | null
  officialStartAt: string | null
  scheduleStatus: ExamScheduleStatus
  lifecycleStatus: ExamLifecycleStatus
  examTimezone: string | null
  workspaceTimezone: string | null
  initialReferenceYmd: string
}

const DAY_TICK_FALLBACK_MS = 60_000

export function ExamCountdownMeta({
  expectedStartDate,
  officialStartAt,
  scheduleStatus,
  lifecycleStatus,
  examTimezone,
  workspaceTimezone,
  initialReferenceYmd,
}: ExamCountdownMetaProps) {
  const [rolloverYmd, setRolloverYmd] = useState<{
    base: string
    current: string
  } | null>(null)
  const resolvedTimeZone = resolveExamTimeZone(examTimezone, workspaceTimezone)
  const referenceYmd =
    rolloverYmd && rolloverYmd.base === initialReferenceYmd
      ? rolloverYmd.current
      : initialReferenceYmd

  useEffect(() => {
    const syncDate = () => {
      const todayYmd = formatDateInTimeZone(new Date(), resolvedTimeZone)
      setRolloverYmd((prev) => {
        if (todayYmd === initialReferenceYmd) {
          return prev ? null : prev
        }
        if (
          prev &&
          prev.base === initialReferenceYmd &&
          prev.current === todayYmd
        ) {
          return prev
        }
        return { base: initialReferenceYmd, current: todayYmd }
      })
    }

    let timeoutId: ReturnType<typeof setTimeout>
    const scheduleNextCheck = () => {
      const now = new Date()
      const msUntilNextMinute =
        DAY_TICK_FALLBACK_MS - (now.getSeconds() * 1_000 + now.getMilliseconds())
      timeoutId = setTimeout(
        () => {
          syncDate()
          scheduleNextCheck()
        },
        Math.max(1_000, msUntilNextMinute)
      )
    }

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncDate()
      }
    }

    scheduleNextCheck()
    document.addEventListener("visibilitychange", handleVisibility)
    return () => {
      clearTimeout(timeoutId)
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [initialReferenceYmd, resolvedTimeZone])

  const summary = getExamCountdownSummary({
    expectedStartDate,
    officialStartAt,
    scheduleStatus,
    lifecycleStatus,
    examTimezone,
    workspaceTimezone,
    referenceYmd,
  })

  if (!summary.label) {
    return null
  }

  return (
    <span
      data-testid="exam-countdown-meta"
      data-countdown-kind={summary.kind}
      className={cn(
        "inline-flex max-w-full shrink-0 items-center gap-1.5 text-xs font-medium tabular-nums",
        summary.urgency === "urgent"
          ? "rounded-full bg-brand-amber-soft px-2 py-0.5 text-brand-amber-ink"
          : "text-muted-foreground"
      )}
    >
      {summary.urgency !== "urgent" ? (
        <span aria-hidden="true" className="text-muted-foreground/60">
          ·
        </span>
      ) : null}
      <span className="truncate">{summary.label}</span>
    </span>
  )
}
