import { getSubjectOverview, type SubjectOverview } from "@/components/tools/exam-prep/subjects/progress-helper"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import type { WeakTopic } from "@/lib/tools/definitions/mock-tests/repository"
import { calculateSubjectProgress } from "@/lib/tools/exam-prep/calculations/progress"
import {
  calculateExamRollup,
  formatExamDateAndCountdown,
  type ExamCountdownTone,
  type ExamScheduleStatus,
  type ExamStageProgress,
} from "@/lib/tools/exam-prep/overview"
import {
  generateExamSubjectRecommendations,
  type ExamSubjectRecommendation,
  type ExamSubjectRecommendationsOutput,
} from "@/lib/tools/exam-prep/recommendations"
import type { SubjectWithRelations } from "@/types/progressapp/domain"

export type CockpitStageKey = "Learn" | "Revise" | "Practice" | "Test"

export type CockpitStageMetric = {
  key: CockpitStageKey
  label: string
  percentage: number
  completedCount: number
  totalCount: number
  caption: string
}

export type CockpitStudyQueueItem = {
  id: string
  stage: CockpitStageKey
  title: string
  meta: string
  href: string
}

export type CockpitAttemptItem = {
  id: string
  assessmentId: string
  title: string
  assessmentTitle: string
  isShared: boolean
  score: number | null
  maxScore: number | null
  percentage: number | null
  evaluatedAt: string | null
  startedAt: string
  submittedAt: string | null
  durationSeconds: number | null
  correctCount: number | null
  incorrectCount: number | null
  unansweredCount: number | null
  href: string
}

export type CockpitActiveExamData = {
  id: string
  title: string
  examCode: string | null
  expectedStartDate: string | null
  officialStartAt: string | null
  scheduleStatus: ExamScheduleStatus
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
  subjects: SubjectOverview[]
  recommendations: ExamSubjectRecommendationsOutput & { asOf: string }
}

export type CockpitCopilotWorkflowId =
  | "weak-topic-drill"
  | "daily-plan"
  | "custom-mock"
  | "diagnose-mistakes"

export type CockpitCopilotWorkflow = {
  id: CockpitCopilotWorkflowId
  label: string
  description: string
  prompt: string
}

export type CockpitTrajectoryStats = {
  avgPercent: number | null
  bestPercent: number | null
  attemptCount: number
}

export function clampCockpitPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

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
  emptyFallback: string
): string {
  if (total <= 0) return emptyFallback
  return `${completed}/${total} ${unit}`
}

/**
 * Builds the canonical active-exam horizon metrics, 4-stage spectrum, protected
 * `SubjectCard` view models, and `ExamSubjectRecommendations` output.
 */
export function buildActiveExamSnapshot(input: {
  exam: {
    id: string
    title: string
    examCode: string | null
    expectedStartDate: string | null
    officialStartAt: string | null
    scheduleStatus: ExamScheduleStatus
  }
  rawSubjects: SubjectWithRelations[]
  timeZone: string
  referenceDateIso: string
  now: Date
}): CockpitActiveExamData {
  const calculatedSubjects = input.rawSubjects.map((subject) => ({
    raw: subject,
    computedProgress: calculateSubjectProgress(subject),
  }))

  const rollup = calculateExamRollup({
    subjects: calculatedSubjects.map(({ raw, computedProgress }) => ({
      subjectId: raw.id,
      subjectTitle: raw.name,
      weightage: raw.weightage ?? 0,
      topicCount: raw.topicCount ?? 0,
      hasActivity: subjectHasActivity(raw),
      progress: {
        overall: computedProgress.overall,
        learning: computedProgress.learning,
        revision: computedProgress.revision,
        practice: computedProgress.practice,
        test: computedProgress.test,
      },
    })),
  })

  const stageCounts = calculatedSubjects.reduce(
    (acc, { computedProgress }) => {
      acc.learnDone += computedProgress.stats.learning.completedTopics
      acc.learnTotal += computedProgress.stats.learning.totalTopics
      acc.reviseDone += computedProgress.stats.revision.completedTopics
      acc.reviseTotal += computedProgress.stats.revision.totalTopics
      acc.practiceDone += computedProgress.stats.practice.completedTopics
      acc.practiceTotal += computedProgress.stats.practice.totalTopics
      acc.testDone += computedProgress.testEvidence.completedRecords
      acc.testTotal += computedProgress.testEvidence.targetRecords
      return acc
    },
    {
      learnDone: 0,
      learnTotal: 0,
      reviseDone: 0,
      reviseTotal: 0,
      practiceDone: 0,
      practiceTotal: 0,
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
        "No topics yet"
      ),
    },
    {
      key: "Revise",
      label: "Revise",
      percentage: rollup.stageProgress.revision,
      completedCount: stageCounts.reviseDone,
      totalCount: stageCounts.reviseTotal,
      caption: formatFractionCaption(
        stageCounts.reviseDone,
        stageCounts.reviseTotal,
        "topics",
        "No topics yet"
      ),
    },
    {
      key: "Practice",
      label: "Practice",
      percentage: rollup.stageProgress.practice,
      completedCount: stageCounts.practiceDone,
      totalCount: stageCounts.practiceTotal,
      caption: formatFractionCaption(
        stageCounts.practiceDone,
        stageCounts.practiceTotal,
        "topics",
        "No topics yet"
      ),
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
        rollup.subjectCount > 0 ? "No test targets" : "No subjects yet"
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
      timeZone: input.timeZone,
    }
  )

  const subjects = input.rawSubjects.map((subject) =>
    getSubjectOverview(subject)
  )
  const recommendationsOutput = generateExamSubjectRecommendations({
    subjects: input.rawSubjects,
    now: input.now,
  })

  return {
    id: input.exam.id,
    title: input.exam.title,
    examCode: input.exam.examCode,
    expectedStartDate: input.exam.expectedStartDate,
    officialStartAt: input.exam.officialStartAt,
    scheduleStatus: input.exam.scheduleStatus,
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
    subjects,
    recommendations: {
      ...recommendationsOutput,
      asOf: input.now.toISOString(),
    },
  }
}

function recommendationStageToCockpitStage(
  stage: ExamSubjectRecommendation["stage"]
): CockpitStageKey {
  switch (stage) {
    case "revision":
      return "Revise"
    case "practice":
      return "Practice"
    case "test":
      return "Test"
    default:
      return "Learn"
  }
}

function buildSubjectRecommendationHref(
  workspaceSlug: string,
  examId: string,
  item: ExamSubjectRecommendation
): string {
  const base = workspaceRoutes.examPrep.subject(
    workspaceSlug,
    examId,
    item.subjectId
  )
  if (item.stage === "setup") return base
  const params = new URLSearchParams({ stage: item.stage })
  if (item.chapterId) params.set("chapterId", item.chapterId)
  if (item.topicId) params.set("topicId", item.topicId)
  return `${base}?${params.toString()}`
}

const RECENT_RESULT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Deterministically derives Today's Study Queue (capped at 4–5 actionable items).
 */
export function buildStudyQueue(input: {
  workspaceSlug: string
  activeExamId: string | null
  rawSubjects: SubjectWithRelations[]
  recommendations: ExamSubjectRecommendationsOutput | null
  weakTopics: WeakTopic[]
  latestResult: CockpitAttemptItem | null
  now: Date
  limit?: number
}): CockpitStudyQueueItem[] {
  const cap = Math.max(1, Math.min(5, input.limit ?? 5))
  const items: CockpitStudyQueueItem[] = []
  const seenHrefs = new Set<string>()
  const seenTopicIds = new Set<string>()

  const pushItem = (item: CockpitStudyQueueItem, topicId?: string) => {
    if (items.length >= cap) return false
    if (seenHrefs.has(item.href)) return false
    if (topicId && seenTopicIds.has(topicId)) return false
    seenHrefs.add(item.href)
    if (topicId) seenTopicIds.add(topicId)
    items.push(item)
    return true
  }

  // 1. Prioritize reviewing the latest evaluated attempt when recent or below mastery threshold
  if (input.latestResult) {
    const evaluatedMs = input.latestResult.evaluatedAt
      ? Date.parse(input.latestResult.evaluatedAt)
      : NaN
    const isRecent =
      Number.isFinite(evaluatedMs) &&
      input.now.getTime() - evaluatedMs <= RECENT_RESULT_WINDOW_MS
    const isLowScore =
      input.latestResult.percentage === null ||
      input.latestResult.percentage < 80
    if (isRecent || isLowScore) {
      const scoreSummary =
        input.latestResult.percentage !== null
          ? `${Math.round(input.latestResult.percentage)}% score`
          : "Evaluation ready"
      pushItem({
        id: `review-attempt-${input.latestResult.id}`,
        stage: "Test",
        title: `Review ${input.latestResult.title}`,
        meta: `${scoreSummary} · Inspect answers and mistakes`,
        href: input.latestResult.href,
      })
    }
  }

  // Index active-exam topics & chapters so weak-topic findings link directly into study targets
  const topicLocations = new Map<
    string,
    {
      subjectId: string
      subjectName: string
      chapterId: string
      chapterName: string
      topicName: string
      learningStatus: boolean
    }
  >()
  const chapterLocations = new Map<
    string,
    {
      subjectId: string
      subjectName: string
      chapterId: string
      chapterName: string
      firstTopicId?: string
    }
  >()

  for (const subject of input.rawSubjects) {
    for (const chapter of subject.chapters ?? []) {
      const topics = chapter.topics ?? []
      chapterLocations.set(chapter.id, {
        subjectId: subject.id,
        subjectName: subject.name,
        chapterId: chapter.id,
        chapterName: chapter.name,
        firstTopicId: topics[0]?.id,
      })
      for (const topic of topics) {
        topicLocations.set(topic.id, {
          subjectId: subject.id,
          subjectName: subject.name,
          chapterId: chapter.id,
          chapterName: chapter.name,
          topicName: topic.name,
          learningStatus: topic.learningStatus,
        })
      }
    }
  }

  // 2. Weakest topics mapped to Revise / Practice
  if (input.activeExamId) {
    let weakAdded = 0
    for (const weak of input.weakTopics) {
      if (weakAdded >= 2 || items.length >= cap) break
      const topicLoc = topicLocations.get(weak.blockId)
      const chapterLoc = !topicLoc
        ? chapterLocations.get(weak.blockId)
        : undefined
      if (!topicLoc && !chapterLoc) continue

      const stageKey: CockpitStageKey =
        weak.proficiency < 50 ? "Revise" : "Practice"
      const queryStage = stageKey === "Revise" ? "revision" : "practice"
      const subjectId = topicLoc?.subjectId ?? chapterLoc!.subjectId
      const subjectName = topicLoc?.subjectName ?? chapterLoc!.subjectName
      const chapterId = topicLoc?.chapterId ?? chapterLoc!.chapterId
      const targetTopicId = topicLoc ? weak.blockId : chapterLoc?.firstTopicId

      const params = new URLSearchParams({ stage: queryStage, chapterId })
      if (targetTopicId) params.set("topicId", targetTopicId)

      const title =
        weak.title?.trim() ||
        topicLoc?.topicName ||
        chapterLoc?.chapterName ||
        "Weak topic"

      const added = pushItem(
        {
          id: `weak-${weak.blockId}`,
          stage: stageKey,
          title,
          meta: `${subjectName} · ${Math.round(weak.proficiency)}% proficiency`,
          href: `${workspaceRoutes.examPrep.subject(
            input.workspaceSlug,
            input.activeExamId,
            subjectId
          )}?${params.toString()}`,
        },
        targetTopicId
      )
      if (added) weakAdded += 1
    }
  }

  // 3. Highest-priority recommendations from canonical Exam Prep engine
  if (input.activeExamId && input.recommendations) {
    for (const rec of input.recommendations.recommendations) {
      if (items.length >= cap) break
      const stage = recommendationStageToCockpitStage(rec.stage)
      const topicName = rec.topicId
        ? topicLocations.get(rec.topicId)?.topicName
        : undefined
      pushItem(
        {
          id: `rec-${rec.subjectId}-${rec.stage}`,
          stage,
          title: topicName
            ? `${rec.subjectName}: ${topicName}`
            : `${rec.subjectName} · ${rec.actionLabel}`,
          meta: rec.reason || rec.evidence,
          href: buildSubjectRecommendationHref(
            input.workspaceSlug,
            input.activeExamId,
            rec
          ),
        },
        rec.topicId ?? undefined
      )
    }
  }

  // 4. Fallback: surface next unlearned topic if queue still has slots
  if (input.activeExamId && items.length < cap) {
    for (const subject of input.rawSubjects) {
      if (items.length >= cap) break
      for (const chapter of subject.chapters ?? []) {
        if (items.length >= cap) break
        const unlearned = (chapter.topics ?? []).find(
          (topic) => !topic.learningStatus
        )
        if (!unlearned) continue
        const params = new URLSearchParams({
          stage: "learning",
          chapterId: chapter.id,
          topicId: unlearned.id,
        })
        pushItem(
          {
            id: `learn-${unlearned.id}`,
            stage: "Learn",
            title: unlearned.name,
            meta: `${subject.name} · ${chapter.name}`,
            href: `${workspaceRoutes.examPrep.subject(
              input.workspaceSlug,
              input.activeExamId,
              subject.id
            )}?${params.toString()}`,
          },
          unlearned.id
        )
      }
    }
  }

  return items
}

/**
 * Computes average score %, best score %, and attempt count across evaluated attempts.
 */
export function computeTrajectoryStats(
  attempts: readonly CockpitAttemptItem[]
): CockpitTrajectoryStats {
  const validPercentages = attempts
    .map((attempt) => attempt.percentage)
    .filter((value): value is number => value !== null && Number.isFinite(value))

  if (validPercentages.length === 0) {
    return {
      avgPercent: null,
      bestPercent: null,
      attemptCount: attempts.length,
    }
  }

  const sum = validPercentages.reduce((acc, value) => acc + value, 0)
  return {
    avgPercent: Math.round(sum / validPercentages.length),
    bestPercent: Math.round(Math.max(...validPercentages)),
    attemptCount: attempts.length,
  }
}

/**
 * Builds the 4 exam-aware AI Co-Pilot workflow prompts grounded in live workspace telemetry.
 */
export function buildCopilotWorkflows(input: {
  workspaceName: string
  activeExam: CockpitActiveExamData | null
  weakTopics: WeakTopic[]
  latestResult: CockpitAttemptItem | null
}): CockpitCopilotWorkflow[] {
  const exam = input.activeExam
  const examLabel = exam ? exam.title : `${input.workspaceName} study workspace`
  const horizonContext = exam
    ? exam.daysLeft !== null
      ? `${exam.title} (${exam.daysLeft >= 0 ? `${exam.daysLeft} days remaining` : "target date passed"}, ${exam.overallProgress}% overall mastery: Learn ${exam.stageProgress.learning}%, Revise ${exam.stageProgress.revision}%, Practice ${exam.stageProgress.practice}%, Test ${exam.stageProgress.test}%)`
      : `${exam.title} (${exam.overallProgress}% overall mastery: Learn ${exam.stageProgress.learning}%, Revise ${exam.stageProgress.revision}%, Practice ${exam.stageProgress.practice}%, Test ${exam.stageProgress.test}%)`
    : input.workspaceName

  const weakTopicSummary =
    input.weakTopics.length > 0
      ? input.weakTopics
          .slice(0, 5)
          .map(
            (topic) =>
              `${topic.title?.trim() || "Topic"} (${Math.round(topic.proficiency)}% proficiency)`
          )
          .join(", ")
      : exam && exam.subjects.length > 0
        ? exam.subjects
            .slice()
            .sort((a, b) => a.progress.overall - b.progress.overall)
            .slice(0, 3)
            .map(
              (subject) =>
                `${subject.name} (${Math.round(subject.progress.overall)}% mastery)`
            )
            .join(", ")
        : "lowest-progress workspace topics"

  const topPriorities =
    exam && exam.recommendations.recommendations.length > 0
      ? exam.recommendations.recommendations
          .slice(0, 3)
          .map(
            (rec) => `${rec.subjectName} [${rec.stage}] — ${rec.reason}`
          )
          .join("; ")
      : exam && exam.subjects.length > 0
        ? exam.subjects
            .slice(0, 4)
            .map(
              (subject) =>
                `${subject.name} (${Math.round(subject.progress.overall)}%)`
            )
            .join("; ")
        : "current active study goals"

  const latestAttemptSummary = input.latestResult
    ? `${input.latestResult.title} (${input.latestResult.score ?? "—"}/${input.latestResult.maxScore ?? "—"}, ${input.latestResult.percentage !== null ? `${Math.round(input.latestResult.percentage)}%` : "unscored"})`
    : "my recent mock test attempts"

  return [
    {
      id: "weak-topic-drill",
      label: "Weak-Topic Drill",
      description:
        "Run a targeted Concept Check + practice drill on your lowest-proficiency topics.",
      prompt: `Using the Character Arc MCP tools for ${horizonContext}, inspect my weakest topics and schedule/topic readiness. Focus especially on: ${weakTopicSummary}. Give me a 35-minute active recall and practice drill with 5 diagnostic questions, common traps to avoid, and tell me which Character Arc topic statuses to update afterward.`,
    },
    {
      id: "daily-plan",
      label: "Daily Plan",
      description:
        "Build a realistic time-boxed study plan balanced across Learn, Revise, Practice, and Test.",
      prompt: `Use Character Arc MCP tools to review ${horizonContext}. My top priority areas right now are: ${topPriorities}. Build a focused 2-hour today study plan that balances Learn, Revise, Practice, and Test, respects exam weightage, and links directly to exact chapters/topics in my syllabus.`,
    },
    {
      id: "custom-mock",
      label: "Custom Mock",
      description:
        "Generate and publish a targeted mock test targeting weak concepts and exam weightage.",
      prompt: `Using Character Arc MCP tools for ${horizonContext}, design a 15-question, 30-minute custom practice assessment targeting ${weakTopicSummary}. Include realistic exam-style questions (MCQ, MSQ, and numerical where appropriate), create/update the draft assessment in Character Arc with clear explanations, and tell me when it is ready to take.`,
    },
    {
      id: "diagnose-mistakes",
      label: "Diagnose Mistakes",
      description:
        "Turn your latest evaluated test errors into specific revision and practice fixes.",
      prompt: `Use Character Arc MCP tools in ${examLabel} to inspect ${latestAttemptSummary} alongside my topic proficiency (${weakTopicSummary}). Categorize errors into conceptual gaps vs speed/silly mistakes, surface high-ROI fixes, and map each weakness to exact topics to revise next.`,
    },
  ]
}
