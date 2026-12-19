import { formatDateInTimeZone, parseTimestamp } from "@/lib/dates/local-date"
import {
  DEFAULT_APP_TIMEZONE,
  resolveAppTimeZone,
} from "@/lib/dates/timezone"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { calculateSubjectProgress } from "@/lib/tools/exam-prep/calculations/progress"
import {
  calculateExamRollup,
  formatExamDateAndCountdown,
  type ExamCountdownTone,
  type ExamLifecycleStatus,
  type ExamScheduleStatus,
  type ExamStageProgress,
} from "@/lib/tools/exam-prep/overview"
import type { SubjectWithRelations } from "@/types/progressapp/domain"

export type CockpitStageKey = "Learn" | "Revise" | "Practice" | "Test"

export type CockpitStageMetric = {
  key: CockpitStageKey
  label: string
  percentage: number
  completedCount: number
  totalCount: number
  secondaryCompletedCount?: number
  secondaryTotalCount?: number
  atTargetCount?: number
  caption: string
  tooltip?: string
}

export type HomeExamHorizonItem = {
  id: string
  title: string
  examCode: string | null
  expectedStartDate: string | null
  officialStartAt: string | null
  scheduleStatus: ExamScheduleStatus
  lifecycleStatus: ExamLifecycleStatus
  daysLeft: number | null
  dateLabel: string | null
  scheduleStatusLabel: string
  countdownLabel: string | null
  countdownTone: ExamCountdownTone | null
  subjectCount: number
  topicCount: number
  overallProgress: number
  stageProgress: ExamStageProgress
  stageMetrics: CockpitStageMetric[]
  updatedAt: string
}

export type TrajectoryTestKind =
  | "cbt"
  | "subject"
  | "chapter"
  | "multi_chapter"

export type UnifiedTestTrajectoryPoint = {
  id: string
  source: "cbt" | "logged"
  kind: TrajectoryTestKind
  examId: string | null
  examTitle: string | null
  subjectTitle: string | null
  title: string
  score: number | null
  maxScore: number | null
  percentage: number | null
  dateIso: string
  href: string
}

export type TrajectoryTimeRange = "7d" | "14d" | "30d" | "all"

export type TrajectoryTypeFilter = "all" | TrajectoryTestKind

export type TrajectoryStats = {
  avgPercent: number | null
  bestPercent: number | null
  totalCount: number
  cbtCount: number
  loggedCount: number
}

export type HomeReadyTestItem = {
  id: string
  title: string
  durationMinutes: number | null
  totalMarks: number | null
  questionCount: number
  isUntaken: boolean
  href: string
}

const MS_PER_DAY = 86_400_000

export function normalizeExamScheduleStatus(
  value: string | null | undefined
): ExamScheduleStatus {
  switch (value?.toLowerCase()) {
    case "announced":
      return "announced"
    case "confirmed":
      return "confirmed"
    case "postponed":
      return "postponed"
    case "cancelled":
      return "cancelled"
    default:
      return "expected"
  }
}

export function normalizeTrajectoryTestScope(
  scope: string | null | undefined,
  subjectId: string | null | undefined
): "subject" | "chapter" | "multi_chapter" {
  switch (scope?.toUpperCase()) {
    case "SUBJECT":
      return "subject"
    case "CHAPTER":
      return "chapter"
    case "MULTI_CHAPTER":
      return "multi_chapter"
    default:
      return subjectId ? "subject" : "chapter"
  }
}

export function mergeAndSortTrajectoryPoints(
  cbtPoints: readonly UnifiedTestTrajectoryPoint[],
  loggedPoints: readonly UnifiedTestTrajectoryPoint[]
): UnifiedTestTrajectoryPoint[] {
  return [...cbtPoints, ...loggedPoints].sort((a, b) => {
    const aMs = Date.parse(a.dateIso)
    const bMs = Date.parse(b.dateIso)
    const validA = Number.isFinite(aMs) ? aMs : 0
    const validB = Number.isFinite(bMs) ? bMs : 0
    if (validA !== validB) return validA - validB
    return a.id.localeCompare(b.id)
  })
}

export function getDefaultTrajectoryRange(
  points: readonly UnifiedTestTrajectoryPoint[],
  nowIso: string
): TrajectoryTimeRange {
  const nowMs = Date.parse(nowIso)
  if (!Number.isFinite(nowMs)) return "all"
  const cutoffMs = nowMs - 30 * MS_PER_DAY
  const count30d = points.filter((point) => {
    const ms = Date.parse(point.dateIso)
    return Number.isFinite(ms) && ms >= cutoffMs
  }).length
  return count30d >= 2 ? "30d" : "all"
}

export function filterTrajectoryPoints(
  points: readonly UnifiedTestTrajectoryPoint[],
  filters: {
    range: TrajectoryTimeRange
    typeFilter: TrajectoryTypeFilter
    examFilter: string
    nowIso: string
  }
): UnifiedTestTrajectoryPoint[] {
  const nowMs = Date.parse(filters.nowIso)
  const rangeDays =
    filters.range === "7d"
      ? 7
      : filters.range === "14d"
        ? 14
        : filters.range === "30d"
          ? 30
          : null
  const cutoffMs =
    rangeDays !== null && Number.isFinite(nowMs)
      ? nowMs - rangeDays * MS_PER_DAY
      : null

  return points.filter((point) => {
    if (cutoffMs !== null) {
      const pointMs = Date.parse(point.dateIso)
      if (!Number.isFinite(pointMs) || pointMs < cutoffMs) return false
    }
    if (filters.typeFilter !== "all" && point.kind !== filters.typeFilter) {
      return false
    }
    if (filters.examFilter !== "all" && point.examId !== filters.examFilter) {
      return false
    }
    return true
  })
}

export function computeTrajectoryStats(
  points: readonly UnifiedTestTrajectoryPoint[]
): TrajectoryStats {
  const validPercentages = points
    .map((point) => point.percentage)
    .filter((value): value is number => value !== null && Number.isFinite(value))

  const cbtCount = points.filter((point) => point.source === "cbt").length
  const loggedCount = points.length - cbtCount

  if (validPercentages.length === 0) {
    return {
      avgPercent: null,
      bestPercent: null,
      totalCount: points.length,
      cbtCount,
      loggedCount,
    }
  }

  const sum = validPercentages.reduce((acc, value) => acc + value, 0)
  return {
    avgPercent: Math.round(sum / validPercentages.length),
    bestPercent: Math.round(Math.max(...validPercentages)),
    totalCount: points.length,
    cbtCount,
    loggedCount,
  }
}

/**
 * Formats compact X-axis labels across visible points: includes the short date
 * and time (`MMM d, HH:mm`) when multiple visible tests share the same calendar
 * day, otherwise shows the short date (`MMM d`).
 */
export function formatTrajectoryAxisLabels(
  points: readonly UnifiedTestTrajectoryPoint[],
  timeZone = DEFAULT_APP_TIMEZONE
): string[] {
  const safeZone = resolveAppTimeZone(timeZone)

  const dayFormatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: safeZone,
  })
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: safeZone,
  })

  const dayCounts = new Map<string, number>()
  const parsedDates = points.map((point) => {
    const parsed = parseTimestamp(point.dateIso)
    const dayKey = parsed ? formatDateInTimeZone(parsed, safeZone) : ""
    if (dayKey) {
      dayCounts.set(dayKey, (dayCounts.get(dayKey) ?? 0) + 1)
    }
    return { parsed, dayKey }
  })

  return parsedDates.map(({ parsed, dayKey }) => {
    if (!parsed || !dayKey) return "—"
    return (dayCounts.get(dayKey) ?? 0) > 1
      ? `${dayFormatter.format(parsed)}, ${timeFormatter.format(parsed)}`
      : dayFormatter.format(parsed)
  })
}

function subjectHasActivity(subject: SubjectWithRelations): boolean {
  if ((subject.testRecords?.length ?? 0) > 0) return true
  if ((subject.tests?.length ?? 0) > 0) return true
  if ((subject.mockTests?.length ?? 0) > 0) return true

  return (subject.chapters ?? []).some((chapter) =>
    (chapter.topics ?? []).some(
      (topic) =>
        topic.learningStatus ||
        topic.revisionCount > 0 ||
        topic.practiceCount > 0 ||
        topic.testCount > 0
    )
  )
}

function formatFractionCaption(
  completed: number,
  total: number,
  unit: string,
  emptyFallback: string,
  percentage = 0
): string {
  if (total <= 0) return emptyFallback
  if (completed === 0 && percentage > 0) return "In progress"
  return `${completed}/${total} ${unit}`
}

/**
 * Builds canonical Horizon metrics and 4-stage spectrum for an exam
 * from a pre-fetched subject list (no extra per-exam queries).
 */
export function buildExamHorizonSummary(input: {
  exam: {
    id: string
    title: string
    examCode: string | null
    expectedStartDate: string | null
    officialStartAt: string | null
    scheduleStatus: ExamScheduleStatus
    userStateStatus?: string | null
    updatedAt?: string
  }
  rawSubjects: readonly SubjectWithRelations[]
  hasExamTestActivity?: boolean
  timeZone: string
  referenceDateIso: string
  now: Date
}): HomeExamHorizonItem {
  const calculatedSubjects = input.rawSubjects.map((subject) => ({
    raw: subject,
    computedProgress: calculateSubjectProgress(subject),
  }))

  const rollup = calculateExamRollup({
    subjects: calculatedSubjects.map(({ raw, computedProgress }) => ({
      subjectId: raw.id,
      subjectTitle: raw.name,
      weightage: raw.weightage ?? 0,
      topicCount:
        raw.topicCount ??
        raw.chapters.reduce((total, ch) => total + ch.topics.length, 0),
      hasActivity: subjectHasActivity(raw),
      progress: {
        overall: computedProgress.overall,
        learning: computedProgress.learning,
        revision: computedProgress.revision,
        practice: computedProgress.practice,
        test: computedProgress.test,
      },
    })),
    userStateStatus: input.exam.userStateStatus,
    hasExamTestActivity: Boolean(input.hasExamTestActivity),
  })

  const stageCounts = calculatedSubjects.reduce(
    (acc, { computedProgress }) => {
      acc.learnDone += computedProgress.stats.learning.completedTopics
      acc.learnTotal += computedProgress.stats.learning.totalTopics
      acc.reviseRepsDone +=
        computedProgress.stats.revision.completedReps ??
        computedProgress.stats.revision.completedTopics
      acc.reviseRepsTarget +=
        computedProgress.stats.revision.targetReps ??
        computedProgress.stats.revision.totalTopics
      acc.reviseTouched +=
        computedProgress.stats.revision.touchedTopics ??
        computedProgress.stats.revision.completedTopics
      acc.reviseAtTarget += computedProgress.stats.revision.completedTopics
      acc.reviseTopicsTotal += computedProgress.stats.revision.totalTopics
      acc.practiceRepsDone +=
        computedProgress.stats.practice.completedReps ??
        computedProgress.stats.practice.completedTopics
      acc.practiceRepsTarget +=
        computedProgress.stats.practice.targetReps ??
        computedProgress.stats.practice.totalTopics
      acc.practiceTouched +=
        computedProgress.stats.practice.touchedTopics ??
        computedProgress.stats.practice.completedTopics
      acc.practiceAtTarget += computedProgress.stats.practice.completedTopics
      acc.practiceTopicsTotal += computedProgress.stats.practice.totalTopics
      acc.testDone += computedProgress.testEvidence.completedRecords
      acc.testTotal += computedProgress.testEvidence.targetRecords
      return acc
    },
    {
      learnDone: 0,
      learnTotal: 0,
      reviseRepsDone: 0,
      reviseRepsTarget: 0,
      reviseTouched: 0,
      reviseAtTarget: 0,
      reviseTopicsTotal: 0,
      practiceRepsDone: 0,
      practiceRepsTarget: 0,
      practiceTouched: 0,
      practiceAtTarget: 0,
      practiceTopicsTotal: 0,
      testDone: 0,
      testTotal: 0,
    }
  )

  const stageMetrics: CockpitStageMetric[] = [
    {
      key: "Learn",
      label: "Learn",
      percentage: rollup.stageProgress.learning,
      completedCount: stageCounts.learnDone,
      totalCount: stageCounts.learnTotal,
      caption: formatFractionCaption(
        stageCounts.learnDone,
        stageCounts.learnTotal,
        "topics",
        "No topics",
        rollup.stageProgress.learning
      ),
    },
    {
      key: "Revise",
      label: "Revise",
      percentage: rollup.stageProgress.revision,
      completedCount: stageCounts.reviseRepsDone,
      totalCount: stageCounts.reviseRepsTarget,
      secondaryCompletedCount: stageCounts.reviseTouched,
      secondaryTotalCount: stageCounts.reviseTopicsTotal,
      atTargetCount: stageCounts.reviseAtTarget,
      caption:
        stageCounts.reviseTopicsTotal === 0
          ? "No topics"
          : formatFractionCaption(
              stageCounts.reviseRepsDone,
              stageCounts.reviseRepsTarget,
              "reps",
              "No topics",
              rollup.stageProgress.revision
            ),
      tooltip: `${stageCounts.reviseRepsDone} of ${stageCounts.reviseRepsTarget} revision reps done (${rollup.stageProgress.revision}%). ${stageCounts.reviseTouched} of ${stageCounts.reviseTopicsTotal} topics revised at least once · ${stageCounts.reviseAtTarget} at full target.`,
    },
    {
      key: "Practice",
      label: "Practice",
      percentage: rollup.stageProgress.practice,
      completedCount: stageCounts.practiceRepsDone,
      totalCount: stageCounts.practiceRepsTarget,
      secondaryCompletedCount: stageCounts.practiceTouched,
      secondaryTotalCount: stageCounts.practiceTopicsTotal,
      atTargetCount: stageCounts.practiceAtTarget,
      caption:
        stageCounts.practiceTopicsTotal === 0
          ? "No topics"
          : formatFractionCaption(
              stageCounts.practiceRepsDone,
              stageCounts.practiceRepsTarget,
              "sets",
              "No topics",
              rollup.stageProgress.practice
            ),
      tooltip: `${stageCounts.practiceRepsDone} of ${stageCounts.practiceRepsTarget} practice sets done (${rollup.stageProgress.practice}%). ${stageCounts.practiceTouched} of ${stageCounts.practiceTopicsTotal} topics practiced at least once · ${stageCounts.practiceAtTarget} at full target.`,
    },
    {
      key: "Test",
      label: "Test",
      percentage: rollup.stageProgress.test,
      completedCount: stageCounts.testDone,
      totalCount: stageCounts.testTotal,
      caption: formatFractionCaption(
        stageCounts.testDone,
        stageCounts.testTotal,
        "targets",
        rollup.subjectCount > 0 ? "No targets" : "No subjects",
        rollup.stageProgress.test
      ),
    },
  ]

  const dateSummary = formatExamDateAndCountdown(
    {
      expectedStartDate: input.exam.expectedStartDate,
      officialStartAt: input.exam.officialStartAt,
      scheduleStatus: input.exam.scheduleStatus,
    },
    {
      now: input.now,
      referenceDateIso: input.referenceDateIso,
      timeZone: resolveAppTimeZone(input.timeZone),
    }
  )

  return {
    id: input.exam.id,
    title: input.exam.title,
    examCode: input.exam.examCode,
    expectedStartDate: input.exam.expectedStartDate,
    officialStartAt: input.exam.officialStartAt,
    scheduleStatus: input.exam.scheduleStatus,
    lifecycleStatus: rollup.lifecycleStatus,
    daysLeft: dateSummary.countdown?.daysRemaining ?? null,
    dateLabel: dateSummary.dateLabel,
    scheduleStatusLabel: dateSummary.scheduleStatusLabel,
    countdownLabel: dateSummary.countdown?.label ?? null,
    countdownTone: dateSummary.countdown?.tone ?? null,
    subjectCount: rollup.subjectCount,
    topicCount: rollup.topicCount,
    overallProgress: rollup.progressPercent,
    stageProgress: rollup.stageProgress,
    stageMetrics,
    updatedAt: input.exam.updatedAt ?? input.now.toISOString(),
  }
}

/**
 * Sorts published assessments with untaken ("New") tests first while preserving recency order.
 */
export function prioritizeReadyTests(input: {
  workspaceSlug: string
  canEdit: boolean
  assessments: ReadonlyArray<{
    id: string
    title: string
    durationMinutes: number | null
    totalMarks: number | null
    questionCount: number
    isUntaken: boolean
  }>
  limit?: number
}): HomeReadyTestItem[] {
  const cap = Math.max(1, input.limit ?? 3)
  const valid = input.assessments.filter((item) => item.questionCount > 0)
  const untaken = valid.filter((item) => item.isUntaken)
  const taken = valid.filter((item) => !item.isUntaken)

  return [...untaken, ...taken].slice(0, cap).map((item) => ({
    id: item.id,
    title: item.title,
    durationMinutes: item.durationMinutes,
    totalMarks: item.totalMarks,
    questionCount: item.questionCount,
    isUntaken: item.isUntaken,
    href: input.canEdit
      ? workspaceRoutes.mockTests.start(input.workspaceSlug, item.id)
      : workspaceRoutes.mockTests.detail(input.workspaceSlug, item.id),
  }))
}
