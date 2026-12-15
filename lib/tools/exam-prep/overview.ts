import { formatDateInTimeZone, parseIsoLocalDate, parseTimestamp } from "@/lib/dates/local-date"

export type ExamScheduleStatus =
  | "expected"
  | "announced"
  | "confirmed"
  | "postponed"
  | "cancelled"

export type ExamLifecycleStatus =
  | "not_started"
  | "active"
  | "paused"
  | "completed"
  | "archived"

export type OverviewExamCategoryKey =
  | "active"
  | "not_started"
  | "paused"
  | "past_date"
  | "completed"
  | "cancelled"

export type ExamProgressState =
  | {
      status: "ready"
      percent: number
      learningPercent: number
      revisionPercent: number
      practicePercent: number
      testPercent: number
      subjectCount: number
      topicCount: number
    }
  | {
      status: "no_syllabus"
      percent: null
      subjectCount: number
      topicCount: 0
    }
  | {
      status: "unavailable"
      percent: null
    }

export type ExamDateSource = "official" | "expected" | null

export type AuthoritativeExamDate = {
  targetYmd: string | null
  source: ExamDateSource
  timeZone: string
}

export type ExamCountdownKind =
  | "future"
  | "tomorrow"
  | "today"
  | "past"
  | "no_date"
  | "postponed"
  | "cancelled"
  | "completed_suppressed"

export type ExamCountdownUrgency = "urgent" | "normal" | "neutral" | "suppressed"

export type ExamCountdownSummary = {
  kind: ExamCountdownKind
  label: string | null
  targetYmd: string | null
  daysRemaining: number | null
  urgency: ExamCountdownUrgency
  timeZone: string
  dateSource: ExamDateSource
}

const DAY_MS = 86_400_000
const ISO_YMD_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/
/** Matches GATE_MILESTONES.QUICK_REVISION (7 days) without tight coupling. */
export const EXAM_COUNTDOWN_URGENT_DAYS = 7

function parseYmdParts(ymd: string | null | undefined): {
  ymd: string
  year: number
  month: number
  day: number
} | null {
  if (!ymd) return null
  const trimmed = ymd.trim()
  if (!parseIsoLocalDate(trimmed)) return null
  const match = ISO_YMD_REGEX.exec(trimmed)
  if (!match) return null

  return {
    ymd: trimmed,
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  }
}

export function isValidTimeZone(timeZone: string | null | undefined): timeZone is string {
  if (!timeZone || !timeZone.trim()) return false
  try {
    new Intl.DateTimeFormat("en", { timeZone: timeZone.trim() }).format(new Date(0))
    return true
  } catch {
    return false
  }
}

export function resolveExamTimeZone(
  examTimezone?: string | null,
  workspaceTimezone?: string | null
): string {
  if (isValidTimeZone(examTimezone)) return examTimezone.trim()
  if (isValidTimeZone(workspaceTimezone)) return workspaceTimezone.trim()
  return "UTC"
}

export function resolveAuthoritativeExamDate({
  expectedStartDate,
  officialStartAt,
  examTimezone,
  workspaceTimezone,
}: {
  expectedStartDate: string | null
  officialStartAt: string | null
  examTimezone?: string | null
  workspaceTimezone?: string | null
}): AuthoritativeExamDate {
  const timeZone = resolveExamTimeZone(examTimezone, workspaceTimezone)

  const officialDate = parseTimestamp(officialStartAt)
  if (officialDate) {
    const targetYmd = formatDateInTimeZone(officialDate, timeZone)
    if (parseYmdParts(targetYmd)) {
      return {
        targetYmd,
        source: "official",
        timeZone,
      }
    }
  }

  const expectedParts = parseYmdParts(expectedStartDate)
  if (expectedParts) {
    return {
      targetYmd: expectedParts.ymd,
      source: "expected",
      timeZone,
    }
  }

  return {
    targetYmd: null,
    source: null,
    timeZone,
  }
}

/**
 * Computes signed calendar-day difference (targetYmd - referenceYmd) using
 * exact UTC calendar dates, avoiding local-time/DST 23h/25h truncation drift.
 */
export function diffCalendarDays(
  targetYmd: string,
  referenceYmd: string
): number | null {
  const target = parseYmdParts(targetYmd)
  const reference = parseYmdParts(referenceYmd)
  if (!target || !reference) return null

  const targetUtc = Date.UTC(target.year, target.month - 1, target.day)
  const referenceUtc = Date.UTC(
    reference.year,
    reference.month - 1,
    reference.day
  )
  return Math.round((targetUtc - referenceUtc) / DAY_MS)
}

export function formatExamDateDisplay(ymd: string): string {
  return ymd.split("-").reverse().join("-")
}

export type ExamCountdownInput = {
  expectedStartDate: string | null
  officialStartAt: string | null
  scheduleStatus: ExamScheduleStatus
  lifecycleStatus: ExamLifecycleStatus
  examTimezone?: string | null
  workspaceTimezone?: string | null
  referenceDate?: Date
  referenceYmd?: string | null
}

export function getExamCountdownSummary({
  expectedStartDate,
  officialStartAt,
  scheduleStatus,
  lifecycleStatus,
  examTimezone,
  workspaceTimezone,
  referenceDate,
  referenceYmd,
}: ExamCountdownInput): ExamCountdownSummary {
  const resolved = resolveAuthoritativeExamDate({
    expectedStartDate,
    officialStartAt,
    examTimezone,
    workspaceTimezone,
  })

  const validReferenceYmd = parseYmdParts(referenceYmd)?.ymd
  const todayYmd =
    validReferenceYmd ??
    formatDateInTimeZone(referenceDate ?? new Date(), resolved.timeZone)

  const daysRemaining = resolved.targetYmd
    ? diffCalendarDays(resolved.targetYmd, todayYmd)
    : null

  if (scheduleStatus === "cancelled") {
    return {
      kind: "cancelled",
      label: "Cancelled",
      targetYmd: null,
      daysRemaining: null,
      urgency: "neutral",
      timeZone: resolved.timeZone,
      dateSource: null,
    }
  }

  if (lifecycleStatus === "completed") {
    return {
      kind: "completed_suppressed",
      label: null,
      targetYmd: resolved.targetYmd,
      daysRemaining,
      urgency: "suppressed",
      timeZone: resolved.timeZone,
      dateSource: resolved.source,
    }
  }

  if (scheduleStatus === "postponed") {
    const hasValidReplacementDate =
      resolved.targetYmd !== null &&
      daysRemaining !== null &&
      daysRemaining >= 0
    if (!hasValidReplacementDate) {
      return {
        kind: "postponed",
        label: "Postponed",
        targetYmd: resolved.targetYmd,
        daysRemaining: null,
        urgency: "neutral",
        timeZone: resolved.timeZone,
        dateSource: resolved.source,
      }
    }
  }

  if (resolved.targetYmd === null || daysRemaining === null) {
    return {
      kind: "no_date",
      label: "No countdown",
      targetYmd: null,
      daysRemaining: null,
      urgency: "neutral",
      timeZone: resolved.timeZone,
      dateSource: null,
    }
  }

  if (daysRemaining < 0) {
    return {
      kind: "past",
      label: "Exam date passed",
      targetYmd: resolved.targetYmd,
      daysRemaining,
      urgency: "neutral",
      timeZone: resolved.timeZone,
      dateSource: resolved.source,
    }
  }

  if (daysRemaining === 0) {
    return {
      kind: "today",
      label: "Exam today",
      targetYmd: resolved.targetYmd,
      daysRemaining: 0,
      urgency: "urgent",
      timeZone: resolved.timeZone,
      dateSource: resolved.source,
    }
  }

  if (daysRemaining === 1) {
    return {
      kind: "tomorrow",
      label: "1 day left",
      targetYmd: resolved.targetYmd,
      daysRemaining: 1,
      urgency: "urgent",
      timeZone: resolved.timeZone,
      dateSource: resolved.source,
    }
  }

  return {
    kind: "future",
    label: `${daysRemaining} days left`,
    targetYmd: resolved.targetYmd,
    daysRemaining,
    urgency: daysRemaining <= EXAM_COUNTDOWN_URGENT_DAYS ? "urgent" : "normal",
    timeZone: resolved.timeZone,
    dateSource: resolved.source,
  }
}

export function categorizeExamForOverview(
  input: ExamCountdownInput
): OverviewExamCategoryKey | null {
  if (input.lifecycleStatus === "archived") {
    return null
  }

  if (input.lifecycleStatus === "completed") {
    return "completed"
  }

  if (input.scheduleStatus === "cancelled") {
    return "cancelled"
  }

  if (input.scheduleStatus === "postponed") {
    return input.lifecycleStatus
  }

  const countdown = getExamCountdownSummary(input)
  if (countdown.kind === "past") {
    return "past_date"
  }

  return input.lifecycleStatus
}

export function groupExamsForOverview<
  T extends {
    id: string
    expectedStartDate: string | null
    officialStartAt: string | null
    scheduleStatus: ExamScheduleStatus
    lifecycleStatus: ExamLifecycleStatus
    examTimezone?: string | null
  },
>(
  exams: T[],
  {
    workspaceTimezone,
    referenceDate,
    referenceYmd,
  }: {
    workspaceTimezone?: string | null
    referenceDate?: Date
    referenceYmd?: string | null
  } = {}
): Record<OverviewExamCategoryKey, T[]> {
  const buckets: Record<OverviewExamCategoryKey, T[]> = {
    active: [],
    not_started: [],
    paused: [],
    past_date: [],
    completed: [],
    cancelled: [],
  }
  const seen = new Set<string>()

  for (const exam of exams) {
    if (seen.has(exam.id)) continue
    seen.add(exam.id)

    const category = categorizeExamForOverview({
      expectedStartDate: exam.expectedStartDate,
      officialStartAt: exam.officialStartAt,
      scheduleStatus: exam.scheduleStatus,
      lifecycleStatus: exam.lifecycleStatus,
      examTimezone: exam.examTimezone ?? null,
      workspaceTimezone,
      referenceDate,
      referenceYmd,
    })

    if (category) {
      buckets[category].push(exam)
    }
  }

  return buckets
}
