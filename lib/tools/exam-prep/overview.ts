import {
  formatDateInTimeZone,
  formatIsoLocalDate,
  parseIsoLocalDate,
  parseTimestamp,
} from "@/lib/dates/local-date"

export type ExamLifecycleStatus =
  | "not_started"
  | "active"
  | "paused"
  | "completed"
  | "archived"

export type ExamScheduleStatus =
  | "expected"
  | "announced"
  | "confirmed"
  | "postponed"
  | "cancelled"

export type ExamStageProgress = {
  learning: number
  revision: number
  practice: number
  test: number
}

export type QuickFocusSubjectTarget = {
  examId: string
  examTitle: string
  subjectId: string
  subjectTitle: string
  overallProgress: number
}

export type ExamSubjectRollupInput = {
  subjectId: string
  subjectTitle: string
  weightage: number
  topicCount: number
  hasActivity: boolean
  progress: {
    overall: number
    learning: number
    revision: number
    practice: number
    test: number
  }
}

export type ExamRollupSubjectScore = {
  subjectId: string
  subjectTitle: string
  overallProgress: number
  rawOverallProgress: number
}

export type ExamRollupResult = {
  progressPercent: number
  subjectCount: number
  topicCount: number
  stageProgress: ExamStageProgress
  lifecycleStatus: ExamLifecycleStatus
  subjectScores: ExamRollupSubjectScore[]
}

export type ExamCountdownTone =
  | "upcoming"
  | "soon"
  | "today"
  | "past"
  | "cancelled"

export type ExamCountdownInfo = {
  label: string
  tone: ExamCountdownTone
  daysRemaining: number | null
}

export type ExamDateSummary = {
  targetIsoDate: string | null
  dateLabel: string | null
  scheduleStatusLabel: string
  countdown: ExamCountdownInfo | null
}

export type ExamOverviewCardData = {
  id: string
  title: string
  expectedStartDate: string | null
  officialStartAt: string | null
  scheduleStatus: ExamScheduleStatus
  lifecycleStatus: ExamLifecycleStatus
  progressPercent: number
  subjectCount: number
  topicCount: number
}

export type StudyFocusSummary = {
  milestone: {
    exam: ExamOverviewCardData
    dateSummary: ExamDateSummary
  } | null
  coverage: {
    averageProgress: number
    subjectCount: number
    topicCount: number
    activeExamCount: number
  }
  quickAction:
    | {
        kind: "subject"
        target: QuickFocusSubjectTarget
      }
    | {
        kind: "exam"
        exam: ExamOverviewCardData
      }
    | null
}

const MS_PER_DAY = 86_400_000

const EXAM_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
})

const SCHEDULE_STATUS_LABELS: Record<ExamScheduleStatus, string> = {
  expected: "Expected",
  announced: "Announced",
  confirmed: "Confirmed",
  postponed: "Postponed",
  cancelled: "Cancelled",
}

function sanitizeMetric(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

/**
 * Clamps and rounds a progress percentage to an integer in 0..100.
 */
export function clampExamProgress(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

/**
 * Resolves an exam's lifecycle status while preserving explicit userState
 * paused/archived overrides.
 */
export function resolveExamLifecycleStatus({
  progressPercent,
  hasActivity,
  userStateStatus,
}: {
  progressPercent: number
  hasActivity: boolean
  userStateStatus?: string | null
}): ExamLifecycleStatus {
  const normalized = userStateStatus?.toUpperCase()
  if (normalized === "PAUSED") return "paused"
  if (normalized === "ARCHIVED") return "archived"

  const clamped = clampExamProgress(progressPercent)
  if (clamped === 100) return "completed"
  if (clamped > 0 || hasActivity) return "active"
  return "not_started"
}

/**
 * Computes exam-level overall progress, stage progress, counts, and lifecycle
 * status from its active subjects' canonical progress rollups.
 */
export function calculateExamRollup({
  subjects,
  userStateStatus,
  hasExamTestActivity = false,
}: {
  subjects: readonly ExamSubjectRollupInput[]
  userStateStatus?: string | null
  hasExamTestActivity?: boolean
}): ExamRollupResult {
  if (subjects.length === 0) {
    const hasActivity = Boolean(hasExamTestActivity)
    return {
      progressPercent: 0,
      subjectCount: 0,
      topicCount: 0,
      stageProgress: { learning: 0, revision: 0, practice: 0, test: 0 },
      lifecycleStatus: resolveExamLifecycleStatus({
        progressPercent: 0,
        hasActivity,
        userStateStatus,
      }),
      subjectScores: [],
    }
  }

  const weights = subjects.map((subject) =>
    Number.isFinite(subject.weightage) && subject.weightage > 0
      ? subject.weightage
      : 0
  )
  const weightSum = weights.reduce((total, weight) => total + weight, 0)
  const useWeightage = weightSum > 0
  const denominator = useWeightage ? weightSum : subjects.length

  const computeWeightedStage = (
    pick: (subject: ExamSubjectRollupInput) => number
  ) => {
    const sum = subjects.reduce((acc, subject, index) => {
      const weight = useWeightage ? weights[index] : 1
      return acc + sanitizeMetric(pick(subject)) * weight
    }, 0)
    return clampExamProgress(sum / denominator)
  }

  const progressPercent = computeWeightedStage(
    (subject) => subject.progress.overall
  )
  const stageProgress: ExamStageProgress = {
    learning: computeWeightedStage((subject) => subject.progress.learning),
    revision: computeWeightedStage((subject) => subject.progress.revision),
    practice: computeWeightedStage((subject) => subject.progress.practice),
    test: computeWeightedStage((subject) => subject.progress.test),
  }

  const topicCount = subjects.reduce(
    (total, subject) => total + Math.max(0, subject.topicCount),
    0
  )
  const hasActivity =
    Boolean(hasExamTestActivity) ||
    subjects.some((subject) => subject.hasActivity)

  return {
    progressPercent,
    subjectCount: subjects.length,
    topicCount,
    stageProgress,
    lifecycleStatus: resolveExamLifecycleStatus({
      progressPercent,
      hasActivity,
      userStateStatus,
    }),
    subjectScores: subjects.map((subject) => {
      const rawOverallProgress = sanitizeMetric(subject.progress.overall)
      return {
        subjectId: subject.subjectId,
        subjectTitle: subject.subjectTitle,
        overallProgress: clampExamProgress(rawOverallProgress),
        rawOverallProgress,
      }
    }),
  }
}

/**
 * Selects the lowest-progress active subject across active (non-paused,
 * non-archived) exams from already-computed rollup data.
 */
export function selectQuickFocusSubject(
  exams: readonly {
    id: string
    title: string
    lifecycleStatus: ExamLifecycleStatus
    subjects: readonly {
      subjectId: string
      subjectTitle: string
      overallProgress: number
      rawOverallProgress?: number
    }[]
  }[]
): QuickFocusSubjectTarget | null {
  const nonPausedWithSubjects = exams.filter(
    (exam) =>
      exam.lifecycleStatus !== "paused" &&
      exam.lifecycleStatus !== "archived" &&
      exam.subjects.length > 0
  )
  if (nonPausedWithSubjects.length === 0) return null

  const unfinishedExams = nonPausedWithSubjects.filter(
    (exam) => exam.lifecycleStatus !== "completed"
  )
  const candidateExams =
    unfinishedExams.length > 0 ? unfinishedExams : nonPausedWithSubjects

  let best:
    | (QuickFocusSubjectTarget & {
        rawOverallProgress: number
        examLifecycle: ExamLifecycleStatus
      })
    | null = null

  for (const exam of candidateExams) {
    for (const subject of exam.subjects) {
      const overallProgress = clampExamProgress(subject.overallProgress)
      const rawOverallProgress =
        subject.rawOverallProgress ?? overallProgress

      if (!best) {
        best = {
          examId: exam.id,
          examTitle: exam.title,
          subjectId: subject.subjectId,
          subjectTitle: subject.subjectTitle,
          overallProgress,
          rawOverallProgress,
          examLifecycle: exam.lifecycleStatus,
        }
        continue
      }

      if (overallProgress !== best.overallProgress) {
        if (overallProgress < best.overallProgress) {
          best = {
            examId: exam.id,
            examTitle: exam.title,
            subjectId: subject.subjectId,
            subjectTitle: subject.subjectTitle,
            overallProgress,
            rawOverallProgress,
            examLifecycle: exam.lifecycleStatus,
          }
        }
        continue
      }

      if (rawOverallProgress !== best.rawOverallProgress) {
        if (rawOverallProgress < best.rawOverallProgress) {
          best = {
            examId: exam.id,
            examTitle: exam.title,
            subjectId: subject.subjectId,
            subjectTitle: subject.subjectTitle,
            overallProgress,
            rawOverallProgress,
            examLifecycle: exam.lifecycleStatus,
          }
        }
        continue
      }

      if (
        best.examLifecycle !== "active" &&
        exam.lifecycleStatus === "active"
      ) {
        best = {
          examId: exam.id,
          examTitle: exam.title,
          subjectId: subject.subjectId,
          subjectTitle: subject.subjectTitle,
          overallProgress,
          rawOverallProgress,
          examLifecycle: exam.lifecycleStatus,
        }
      }
    }
  }

  if (!best) return null

  return {
    examId: best.examId,
    examTitle: best.examTitle,
    subjectId: best.subjectId,
    subjectTitle: best.subjectTitle,
    overallProgress: best.overallProgress,
  }
}

function toUtcDayNumber(isoDate: string): number | null {
  const parsed = parseIsoLocalDate(isoDate)
  if (!parsed) return null
  return (
    Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()) /
    MS_PER_DAY
  )
}

function resolveTargetIsoDate(
  exam: {
    expectedStartDate: string | null
    officialStartAt: string | null
    scheduleStatus: ExamScheduleStatus
  },
  timeZone: string
): string | null {
  const officialDate = parseTimestamp(exam.officialStartAt)
  const officialIso = officialDate
    ? formatDateInTimeZone(officialDate, timeZone)
    : null
  const expectedIso = parseIsoLocalDate(exam.expectedStartDate)
    ? exam.expectedStartDate
    : null

  if (exam.scheduleStatus === "confirmed") {
    return officialIso ?? expectedIso
  }
  return expectedIso ?? officialIso
}

export function formatSyllabusCounts(
  subjectCount: number,
  topicCount: number
): string {
  const subjectLabel = subjectCount === 1 ? "subject" : "subjects"
  const topicLabel = topicCount === 1 ? "topic" : "topics"
  return `${subjectCount} ${subjectLabel} · ${topicCount} ${topicLabel}`
}

export function getCountdownPillClassName(tone: ExamCountdownTone): string {
  switch (tone) {
    case "upcoming":
      return "bg-brand-violet-soft text-brand-violet-ink"
    case "soon":
    case "today":
      return "bg-brand-amber-soft text-brand-amber-ink"
    case "past":
    case "cancelled":
      return "bg-muted text-muted-foreground"
  }
}

/**
 * Formats an exam's readable date and countdown badge using `@/lib/dates/local-date`.
 */
export function formatExamDateAndCountdown(
  exam: {
    expectedStartDate: string | null
    officialStartAt: string | null
    scheduleStatus: ExamScheduleStatus
  },
  options?: {
    now?: Date
    referenceDateIso?: string
    timeZone?: string
  }
): ExamDateSummary {
  const timeZone = options?.timeZone ?? "UTC"
  const targetIsoDate = resolveTargetIsoDate(exam, timeZone)
  const parsedTarget = parseIsoLocalDate(targetIsoDate)
  const dateLabel = parsedTarget ? EXAM_DATE_FORMATTER.format(parsedTarget) : null
  const scheduleStatusLabel =
    SCHEDULE_STATUS_LABELS[exam.scheduleStatus] ?? "Expected"

  if (exam.scheduleStatus === "cancelled") {
    return {
      targetIsoDate,
      dateLabel,
      scheduleStatusLabel,
      countdown: {
        label: "Cancelled",
        tone: "cancelled",
        daysRemaining: null,
      },
    }
  }

  if (!targetIsoDate) {
    return {
      targetIsoDate: null,
      dateLabel: null,
      scheduleStatusLabel,
      countdown: null,
    }
  }

  const now = options?.now ?? new Date()
  const todayIso =
    options?.referenceDateIso && parseIsoLocalDate(options.referenceDateIso)
      ? options.referenceDateIso
      : options?.timeZone
        ? formatDateInTimeZone(now, options.timeZone)
        : formatIsoLocalDate(now)

  const targetDay = toUtcDayNumber(targetIsoDate)
  const todayDay = toUtcDayNumber(todayIso)

  if (targetDay === null || todayDay === null) {
    return {
      targetIsoDate,
      dateLabel,
      scheduleStatusLabel,
      countdown: null,
    }
  }

  const daysRemaining = Math.round(targetDay - todayDay)
  let countdown: ExamCountdownInfo
  if (daysRemaining > 30) {
    countdown = {
      label: `${daysRemaining}d left`,
      tone: "upcoming",
      daysRemaining,
    }
  } else if (daysRemaining >= 1) {
    countdown = {
      label: `${daysRemaining}d left`,
      tone: "soon",
      daysRemaining,
    }
  } else if (daysRemaining === 0) {
    countdown = {
      label: "Today",
      tone: "today",
      daysRemaining: 0,
    }
  } else {
    countdown = {
      label: "Past",
      tone: "past",
      daysRemaining,
    }
  }

  return {
    targetIsoDate,
    dateLabel,
    scheduleStatusLabel,
    countdown,
  }
}

/**
 * Derives the 3 Study Focus Strip cards from the already-loaded exam overview.
 */
export function buildStudyFocusSummary(
  exams: readonly ExamOverviewCardData[],
  quickFocusSubject: QuickFocusSubjectTarget | null,
  options?: {
    now?: Date
    referenceDateIso?: string
    timeZone?: string
  }
): StudyFocusSummary {
  const activeExams = exams.filter(
    (exam) =>
      exam.lifecycleStatus !== "paused" && exam.lifecycleStatus !== "archived"
  )

  const milestoneCandidates = activeExams
    .filter((exam) => exam.scheduleStatus !== "cancelled")
    .map((exam) => ({
      exam,
      dateSummary: formatExamDateAndCountdown(exam, options),
    }))

  const upcomingDated = milestoneCandidates
    .filter(
      (candidate) =>
        candidate.dateSummary.countdown !== null &&
        candidate.dateSummary.countdown.daysRemaining !== null &&
        candidate.dateSummary.countdown.daysRemaining >= 0
    )
    .sort(
      (left, right) =>
        (left.dateSummary.countdown?.daysRemaining ?? Infinity) -
        (right.dateSummary.countdown?.daysRemaining ?? Infinity)
    )

  const pastDated = milestoneCandidates
    .filter(
      (candidate) =>
        candidate.dateSummary.countdown !== null &&
        candidate.dateSummary.countdown.daysRemaining !== null &&
        candidate.dateSummary.countdown.daysRemaining < 0
    )
    .sort(
      (left, right) =>
        (right.dateSummary.countdown?.daysRemaining ?? -Infinity) -
        (left.dateSummary.countdown?.daysRemaining ?? -Infinity)
    )

  const milestone =
    upcomingDated[0] ?? pastDated[0] ?? milestoneCandidates[0] ?? null

  const activeExamCount = activeExams.length
  const averageProgress =
    activeExamCount > 0
      ? clampExamProgress(
          activeExams.reduce((sum, exam) => sum + exam.progressPercent, 0) /
            activeExamCount
        )
      : 0
  const subjectCount = activeExams.reduce(
    (sum, exam) => sum + exam.subjectCount,
    0
  )
  const topicCount = activeExams.reduce((sum, exam) => sum + exam.topicCount, 0)

  const fallbackExam = milestone?.exam ?? activeExams[0] ?? exams[0] ?? null
  const quickAction = quickFocusSubject
    ? { kind: "subject" as const, target: quickFocusSubject }
    : fallbackExam
      ? { kind: "exam" as const, exam: fallbackExam }
      : null

  return {
    milestone,
    coverage: {
      averageProgress,
      subjectCount,
      topicCount,
      activeExamCount,
    },
    quickAction,
  }
}
