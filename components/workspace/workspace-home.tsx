import Link from "next/link"
import {
  ArrowRightIcon,
  CompassIcon,
  GraduationCapIcon,
  PlusIcon,
  TimerIcon,
} from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { formatAttemptDate, formatAttemptTime } from "@/lib/dates/attempt-date"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { isCommunityDiscoveryEnabled } from "@/lib/tools/availability"
import { cn } from "@/lib/utils"
import type { WorkspaceHomeData } from "@/lib/workspaces/workspace-home"
import { getCandidateGreeting } from "@/lib/workspaces/workspace-greeting"
import type {
  HomeExamHorizonItem,
  HomeReadyTestItem,
  UnifiedTestTrajectoryPoint,
} from "@/lib/workspaces/workspace-home-cockpit"
import { ExamHorizonCard } from "./exam-horizon-card"
import { ReadyTestsCard } from "./ready-tests-card"
import { StudyTimelineCard } from "./study-timeline-card"
import { TestTrajectoryCard } from "./test-trajectory-card"
import {
  UpcomingTestsCard,
  type CockpitScheduledTestItem,
} from "./upcoming-tests-card"
import { WorkspaceCockpitHeader } from "./workspace-cockpit-header"

type MinimalLegacyExam = {
  id: string
  title: string
  code?: string | null
  examCode?: string | null
  expectedStartDate?: string | null
  officialStartAt?: string | null
  scheduleStatus?: HomeExamHorizonItem["scheduleStatus"]
  lifecycleStatus?: HomeExamHorizonItem["lifecycleStatus"]
  daysLeft?: number | null
  dateLabel?: string | null
  scheduleStatusLabel?: string
  countdownLabel?: string | null
  countdownTone?: HomeExamHorizonItem["countdownTone"]
  subjectCount?: number
  topicCount?: number
  overallProgress?: number
  stageProgress?: HomeExamHorizonItem["stageProgress"]
  stageMetrics?: HomeExamHorizonItem["stageMetrics"]
  updatedAt?: string
}

type MinimalLegacyAttempt = {
  id: string
  assessmentId?: string
  title?: string
  assessmentTitle?: string
  score: number | null
  maxScore: number | null
  percentage?: number | null
  startedAt: string
  evaluatedAt?: string | null
  href?: string
}

type MinimalLegacyScheduled = {
  id: string
  title: string
  scope?: string
  status?: string
  scheduledFor?: string | null
  durationMinutes?: number | null
  totalMarks?: number | null
  examId: string
  examTitle?: string
  subjectId: string
  subject?: string | { id: string; title: string }
  subjectTitle?: string
  href?: string
}

type MinimalLegacyActiveAttempt = {
  id: string
  assessmentId?: string
  assessmentTitle?: string
  title?: string
  startedAt?: string
  deadlineAt?: string | null
}

type MinimalLegacyPendingSubmission = {
  id: string
  assessmentId?: string
  title: string
  isShared?: boolean
  submittedAt?: string
  releaseAt?: string | null
  processing: string | null
}

type LegacyPaperShape = {
  id: string
  title: string
  status: string
  durationMinutes?: number | null
  totalMarks?: number | null
  questionCount?: number
}

export type WorkspaceHomeInput = Omit<
  WorkspaceHomeData,
  | "greeting"
  | "exams"
  | "trajectoryTests"
  | "readyTests"
  | "nowIso"
  | "scheduledTests"
  | "activeAttempt"
  | "pendingSubmission"
  | "studyTimeline"
  | "mcpStatus"
> & {
  studyTimeline?: WorkspaceHomeData["studyTimeline"]
  greeting?: WorkspaceHomeData["greeting"]
  nowIso?: string
  exams: Array<HomeExamHorizonItem | MinimalLegacyExam>
  trajectoryTests?: UnifiedTestTrajectoryPoint[]
  latestResult?: MinimalLegacyAttempt | null
  readyTests?: HomeReadyTestItem[]
  scheduledTests: Array<
    WorkspaceHomeData["scheduledTests"][number] | MinimalLegacyScheduled
  >
  activeAttempt:
    | WorkspaceHomeData["activeAttempt"]
    | MinimalLegacyActiveAttempt
    | null
  pendingSubmission:
    | WorkspaceHomeData["pendingSubmission"]
    | MinimalLegacyPendingSubmission
    | null
  mcpStatus?: WorkspaceHomeData["mcpStatus"]
  papers?: LegacyPaperShape[]
}

function normalizeExam(
  item: HomeExamHorizonItem | MinimalLegacyExam
): HomeExamHorizonItem {
  if ("stageMetrics" in item && Array.isArray(item.stageMetrics)) {
    return item as HomeExamHorizonItem
  }
  const sp = item.stageProgress ?? {
    learning: 0,
    revision: 0,
    practice: 0,
    test: 0,
  }
  return {
    id: item.id,
    title: item.title,
    examCode: item.examCode ?? ("code" in item ? (item.code ?? null) : null),
    expectedStartDate: item.expectedStartDate ?? null,
    officialStartAt: item.officialStartAt ?? null,
    scheduleStatus: item.scheduleStatus ?? "expected",
    lifecycleStatus: item.lifecycleStatus ?? "active",
    daysLeft: item.daysLeft ?? null,
    dateLabel: item.dateLabel ?? null,
    scheduleStatusLabel: item.scheduleStatusLabel ?? "Expected",
    countdownLabel: item.countdownLabel ?? null,
    countdownTone: item.countdownTone ?? null,
    subjectCount: item.subjectCount ?? 0,
    topicCount: item.topicCount ?? 0,
    overallProgress: item.overallProgress ?? 0,
    stageProgress: sp,
    stageMetrics: [
      {
        key: "Learn",
        label: "Learn",
        percentage: sp.learning,
        completedCount: 0,
        totalCount: 0,
        caption: "No topics",
      },
      {
        key: "Revise",
        label: "Revise",
        percentage: sp.revision,
        completedCount: 0,
        totalCount: 0,
        caption: "No topics",
      },
      {
        key: "Practice",
        label: "Practice",
        percentage: sp.practice,
        completedCount: 0,
        totalCount: 0,
        caption: "No topics",
      },
      {
        key: "Test",
        label: "Test",
        percentage: sp.test,
        completedCount: 0,
        totalCount: 0,
        caption: "No targets",
      },
    ],
    updatedAt: item.updatedAt ?? "",
  }
}

function normalizeLegacyAttemptPoint(
  workspaceSlug: string,
  attempt: MinimalLegacyAttempt
): UnifiedTestTrajectoryPoint {
  const title = attempt.title ?? attempt.assessmentTitle ?? "Assessment"
  const computedPercentage =
    attempt.percentage !== undefined
      ? attempt.percentage
      : attempt.score !== null &&
          attempt.maxScore !== null &&
          attempt.maxScore > 0
        ? Math.round((attempt.score / attempt.maxScore) * 1000) / 10
        : null
  return {
    id: attempt.id,
    source: "cbt",
    kind: "cbt",
    examId: null,
    examTitle: null,
    subjectTitle: null,
    title,
    score: attempt.score,
    maxScore: attempt.maxScore,
    percentage: computedPercentage,
    dateIso: attempt.evaluatedAt ?? attempt.startedAt,
    href:
      attempt.href ??
      workspaceRoutes.mockTests.analysis(workspaceSlug, attempt.id),
  }
}

export function WorkspaceHomeView({ data }: { data: WorkspaceHomeInput }) {
  const { workspace, hasExamPrep, hasAssessments, today } = data
  const slug = workspace.slug
  const canEdit = workspace.role !== "VIEWER"
  const communityEnabled = isCommunityDiscoveryEnabled()

  const exams = data.exams.map(normalizeExam)
  const nowIso = data.nowIso ?? `${today}T23:59:59.000Z`

  const trajectoryTests: UnifiedTestTrajectoryPoint[] = data.trajectoryTests
    ? data.trajectoryTests
    : data.latestResult
      ? [normalizeLegacyAttemptPoint(slug, data.latestResult)]
      : []

  const activeAttempt = data.activeAttempt
    ? {
        id: data.activeAttempt.id,
        assessmentId: data.activeAttempt.assessmentId ?? data.activeAttempt.id,
        assessmentTitle:
          ("assessmentTitle" in data.activeAttempt
            ? data.activeAttempt.assessmentTitle
            : undefined) ??
          ("title" in data.activeAttempt ? data.activeAttempt.title : undefined) ??
          "In-progress test",
        startedAt: data.activeAttempt.startedAt ?? today,
        deadlineAt: data.activeAttempt.deadlineAt ?? null,
      }
    : null

  const pendingSubmission = data.pendingSubmission
    ? {
        id: data.pendingSubmission.id,
        assessmentId:
          data.pendingSubmission.assessmentId ?? data.pendingSubmission.id,
        title: data.pendingSubmission.title,
        isShared: Boolean(data.pendingSubmission.isShared),
        submittedAt: data.pendingSubmission.submittedAt ?? today,
        releaseAt: data.pendingSubmission.releaseAt ?? null,
        processing: data.pendingSubmission.processing,
      }
    : null

  const readyTests: HomeReadyTestItem[] = data.readyTests ?? []

  const scheduledTests: CockpitScheduledTestItem[] = data.scheduledTests.map(
    (item) => {
      const legacySubject = "subject" in item ? item.subject : undefined
      const resolvedSubjectId =
        item.subjectId ||
        (legacySubject && typeof legacySubject === "object"
          ? legacySubject.id
          : "")
      const resolvedSubjectTitle =
        item.subjectTitle ??
        (typeof legacySubject === "string"
          ? legacySubject
          : legacySubject?.title) ??
        "Subject"
      return {
        id: item.id,
        title: item.title,
        scope: item.scope ?? "subject",
        status: item.status ?? "scheduled",
        scheduledFor: item.scheduledFor ?? null,
        durationMinutes: item.durationMinutes ?? null,
        totalMarks: item.totalMarks ?? null,
        examId: item.examId,
        examTitle: item.examTitle ?? "Exam",
        subjectId: resolvedSubjectId,
        subjectTitle: resolvedSubjectTitle,
        href:
          item.href ??
          workspaceRoutes.examPrep.subject(slug, item.examId, resolvedSubjectId),
      }
    }
  )

  const mcpActiveConnections = data.mcpStatus?.activeConnections ?? 0
  const greeting =
    data.greeting ??
    getCandidateGreeting({
      name: workspace.kind === "PERSONAL" ? workspace.name : null,
      timeZone: workspace.timezone,
      now: new Date(nowIso),
    })
  const showTrajectory =
    hasAssessments || (hasExamPrep && exams.length > 0) || trajectoryTests.length > 0
  const showBottomRow = hasAssessments || (hasExamPrep && exams.length > 0)

  return (
    <main className="w-full min-w-0 pt-14 pb-24 sm:pt-18 lg:pb-8">
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* 1. Compact Single-Row Header */}
        <WorkspaceCockpitHeader
          workspaceName={workspace.name}
          workspaceSlug={slug}
          greeting={greeting}
          examCount={exams.length}
          activeConnections={mcpActiveConnections}
          hasExamPrep={hasExamPrep}
          canEdit={canEdit}
        />

        {/* 2. Urgent Live CBT Banner (Conditional) */}
        {activeAttempt ? (
          <section aria-label="Active mock test">
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 sm:flex-row sm:items-center sm:px-5">
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-destructive text-destructive-foreground">
                  <TimerIcon className="size-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wide text-destructive uppercase">
                    Test in progress
                  </p>
                  <p className="truncate font-heading text-base font-semibold text-foreground">
                    {activeAttempt.assessmentTitle}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {activeAttempt.deadlineAt
                      ? `The timer continues — due ${formatAttemptDate(activeAttempt.deadlineAt)} at ${formatAttemptTime(activeAttempt.deadlineAt)}`
                      : `The timer continues — started ${formatAttemptDate(activeAttempt.startedAt)}`}
                  </p>
                </div>
              </div>

              {canEdit ? (
                <Link
                  href={workspaceRoutes.mockTests.attempt(slug, activeAttempt.id)}
                  className={cn(
                    buttonVariants({ size: "sm" }),
                    "relative min-h-10 shrink-0 gap-1.5 overflow-hidden rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90 motion-reduce:transition-none"
                  )}
                >
                  <span>Resume test</span>
                  <ArrowRightIcon className="size-4" aria-hidden="true" />
                  <NavigationLinkFeedback />
                </Link>
              ) : (
                <span className="text-xs font-medium text-muted-foreground">
                  Access is read-only
                </span>
              )}
            </div>
          </section>
        ) : null}

        {/* Onboarding Empty States */}
        {!hasExamPrep && !hasAssessments ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CompassIcon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Set up your study workspace</EmptyTitle>
              <EmptyDescription>
                Install Exam Prep to track syllabi and revision, or Mock Tests
                to take timed assessments and review scores.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center gap-2">
              <Link
                href={workspaceRoutes.tools.detail("exam-prep")}
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "relative min-h-10 overflow-hidden rounded-full motion-reduce:transition-none"
                )}
              >
                Explore Exam Prep
                <NavigationLinkFeedback />
              </Link>
              <Link
                href="/tools"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "relative min-h-10 overflow-hidden rounded-full motion-reduce:transition-none"
                )}
              >
                Browse tools
                <NavigationLinkFeedback />
              </Link>
            </EmptyContent>
          </Empty>
        ) : null}

        {!hasExamPrep && hasAssessments ? (
          <section className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center">
            <div className="min-w-0 space-y-1">
              <h2 className="font-heading text-lg font-semibold text-foreground">
                Assessments workspace ready
              </h2>
              <p className="text-sm text-muted-foreground">
                {communityEnabled
                  ? "Browse workspace papers, explore shared assessments in Community, or create an assessment to start practicing."
                  : "Browse workspace papers or create an assessment to start practicing."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={workspaceRoutes.mockTests.home(slug)}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "relative min-h-9 overflow-hidden rounded-full motion-reduce:transition-none"
                )}
              >
                Open Assessments
                <NavigationLinkFeedback />
              </Link>
              {canEdit ? (
                <Link
                  href={workspaceRoutes.mockTests.new(slug)}
                  className={cn(
                    buttonVariants({ size: "sm" }),
                    "relative min-h-9 gap-1 overflow-hidden rounded-full motion-reduce:transition-none"
                  )}
                >
                  <PlusIcon className="size-3.5" aria-hidden="true" />
                  <span>Create assessment</span>
                  <NavigationLinkFeedback />
                </Link>
              ) : null}
              <Link
                href={workspaceRoutes.tools.detail("exam-prep")}
                className={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  "relative min-h-9 overflow-hidden rounded-full motion-reduce:transition-none"
                )}
              >
                Add Exam Prep
                <NavigationLinkFeedback />
              </Link>
            </div>
          </section>
        ) : null}

        {hasExamPrep && exams.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GraduationCapIcon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Create your first exam</EmptyTitle>
              <EmptyDescription>
                Add an exam target to track Learn, Revise, Practice, and Test
                readiness across your subjects.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center gap-2">
              {canEdit ? (
                <Link
                  href={workspaceRoutes.examPrep.new(slug)}
                  className={cn(
                    buttonVariants({ size: "sm" }),
                    "relative min-h-10 gap-1.5 overflow-hidden rounded-full motion-reduce:transition-none"
                  )}
                >
                  <PlusIcon className="size-4" aria-hidden="true" />
                  <span>Create exam</span>
                  <NavigationLinkFeedback />
                </Link>
              ) : null}
              <Link
                href={workspaceRoutes.examPrep.home(slug)}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "relative min-h-10 overflow-hidden rounded-full motion-reduce:transition-none"
                )}
              >
                Open Exam Prep
                <NavigationLinkFeedback />
              </Link>
            </EmptyContent>
          </Empty>
        ) : null}

        {/* 3. Stacked Compact Exam Horizon Cards */}
        {hasExamPrep && exams.length > 0 ? (
          <section aria-label="Active exams" className="space-y-3.5">
            {exams.map((exam) => (
              <ExamHorizonCard key={exam.id} workspaceSlug={slug} exam={exam} />
            ))}
          </section>
        ) : null}

        {/* 3.5. Study Timeline (Calendar Heatmap, Streaks & Day Activity Feed) */}
        {data.studyTimeline ? (
          <StudyTimelineCard
            workspaceSlug={slug}
            initialData={data.studyTimeline}
          />
        ) : null}

        {/* 4. Full-Width Unified Test Trajectory Segmented Card */}
        {showTrajectory ? (
          <TestTrajectoryCard
            workspaceSlug={slug}
            points={trajectoryTests}
            examOptions={exams.map((e) => ({ id: e.id, title: e.title }))}
            nowIso={nowIso}
            timeZone={workspace.timezone}
            pendingSubmission={pendingSubmission}
            hasAssessments={hasAssessments}
            hasExamPrep={hasExamPrep}
          />
        ) : null}

        {/* 5. Compact 2-Column Bottom Row: Ready to take | Upcoming tests */}
        {showBottomRow ? (
          <div
            className={cn(
              "grid grid-cols-1 gap-5",
              hasAssessments && hasExamPrep && exams.length > 0
                ? "lg:grid-cols-2"
                : "lg:grid-cols-1"
            )}
          >
            {hasAssessments ? (
              <ReadyTestsCard
                workspaceSlug={slug}
                readyTests={readyTests}
                canEdit={canEdit}
              />
            ) : null}

            {hasExamPrep && exams.length > 0 ? (
              <UpcomingTestsCard
                workspaceSlug={slug}
                activeExamId={exams[0]?.id ?? null}
                scheduledTests={scheduledTests}
                today={today}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  )
}
