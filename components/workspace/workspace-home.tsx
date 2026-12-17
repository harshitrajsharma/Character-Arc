import Link from "next/link"
import {
  ArrowRightIcon,
  BookOpenIcon,
  CompassIcon,
  GraduationCapIcon,
  PlusIcon,
  TimerIcon,
} from "lucide-react"
import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { ExamSubjectRecommendations } from "@/components/tools/exam-prep/subjects/exam-recommendations/exam-subject-recommendations"
import { SubjectCard } from "@/components/tools/exam-prep/subjects/subject-card"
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
import { formatSyllabusCounts } from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"
import type { WorkspaceHomeData } from "@/lib/workspaces/workspace-home"
import {
  buildCopilotWorkflows,
  type CockpitActiveExamData,
  type CockpitAttemptItem,
  type CockpitStudyQueueItem,
} from "@/lib/workspaces/workspace-home-cockpit"
import { ExamHorizonCard } from "./exam-horizon-card"
import type { CockpitScheduledTestItem } from "./upcoming-tests-card"
import { WorkspaceCockpitBody } from "./workspace-cockpit-body"
import {
  WorkspaceCockpitHeader,
  type SwitcherExamTab,
} from "./workspace-cockpit-header"

type LegacyExamShape = {
  id: string
  title: string
  code?: string | null
  subjects?: unknown[]
  countdownLabel?: string | null
  countdownTone?: SwitcherExamTab["countdownTone"]
}

type LegacyAttemptShape = {
  id: string
  assessmentId?: string
  title?: string
  assessmentTitle?: string
  status?: string
  isShared?: boolean
  score: number | null
  maxScore: number | null
  percentage?: number | null
  startedAt: string
  submittedAt?: string | null
  evaluatedAt?: string | null
  durationSeconds?: number | null
  correctCount?: number | null
  incorrectCount?: number | null
  unansweredCount?: number | null
  href?: string
}

type LegacyScheduledShape = {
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

type LegacyActiveAttemptShape = {
  id: string
  assessmentId?: string
  assessmentTitle?: string
  title?: string
  startedAt?: string
  deadlineAt?: string | null
}

type LegacyPendingSubmissionShape = {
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
  | "selectedExamId"
  | "activeExam"
  | "studyQueue"
  | "recentAttempts"
  | "weakTopics"
  | "mcpStatus"
  | "exams"
  | "latestResult"
  | "scheduledTests"
  | "activeAttempt"
  | "pendingSubmission"
  | "papers"
> & {
  selectedExamId?: string | null
  activeExam?: CockpitActiveExamData | null
  studyQueue?: CockpitStudyQueueItem[]
  recentAttempts?: CockpitAttemptItem[]
  weakTopics?: WorkspaceHomeData["weakTopics"]
  mcpStatus?: WorkspaceHomeData["mcpStatus"]
  exams: Array<WorkspaceHomeData["exams"][number] | LegacyExamShape>
  latestResult: WorkspaceHomeData["latestResult"] | LegacyAttemptShape | null
  scheduledTests: Array<
    WorkspaceHomeData["scheduledTests"][number] | LegacyScheduledShape
  >
  activeAttempt:
    | WorkspaceHomeData["activeAttempt"]
    | LegacyActiveAttemptShape
    | null
  pendingSubmission:
    | WorkspaceHomeData["pendingSubmission"]
    | LegacyPendingSubmissionShape
    | null
  papers: Array<WorkspaceHomeData["papers"][number] | LegacyPaperShape>
}

function normalizeAttempt(
  workspaceSlug: string,
  attempt: LegacyAttemptShape
): CockpitAttemptItem {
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
    assessmentId: attempt.assessmentId ?? attempt.id,
    title,
    assessmentTitle: attempt.assessmentTitle ?? title,
    isShared: Boolean(attempt.isShared),
    score: attempt.score,
    maxScore: attempt.maxScore,
    percentage: computedPercentage,
    evaluatedAt: attempt.evaluatedAt ?? attempt.submittedAt ?? attempt.startedAt,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt ?? null,
    durationSeconds: attempt.durationSeconds ?? null,
    correctCount: attempt.correctCount ?? null,
    incorrectCount: attempt.incorrectCount ?? null,
    unansweredCount: attempt.unansweredCount ?? null,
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

  const activeExam = data.activeExam ?? null
  const selectedExamId = data.selectedExamId ?? activeExam?.id ?? data.exams[0]?.id ?? null

  const switcherExams: SwitcherExamTab[] = data.exams.map((exam) => ({
    id: exam.id,
    title: exam.title,
    countdownLabel: "countdownLabel" in exam ? (exam.countdownLabel ?? null) : null,
    countdownTone: "countdownTone" in exam ? (exam.countdownTone ?? null) : null,
  }))

  const normalizedRecentAttempts: CockpitAttemptItem[] = data.recentAttempts
    ? data.recentAttempts
    : data.latestResult
      ? [normalizeAttempt(slug, data.latestResult)]
      : []

  const latestResult: CockpitAttemptItem | null = data.latestResult
    ? normalizeAttempt(slug, data.latestResult)
    : normalizedRecentAttempts[normalizedRecentAttempts.length - 1] ?? null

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
  const studyQueue = data.studyQueue ?? []
  const weakTopics = data.weakTopics ?? []
  const copilotWorkflows = buildCopilotWorkflows({
    workspaceName: workspace.name,
    activeExam,
    weakTopics,
    latestResult,
  })

  const activeExamSubjects = activeExam ? activeExam.subjects.slice(0, 6) : []
  const containerClass = "mx-auto w-full max-w-6xl px-4 md:px-6 xl:px-10"

  return (
    <main className="w-full min-w-0 space-y-6 pt-20 pb-28 sm:pt-24 lg:pb-12">
      {/* 1. Top Workspace Header & Exam Switcher */}
      <div className={containerClass}>
        <WorkspaceCockpitHeader
          workspaceName={workspace.name}
          workspaceSlug={slug}
          exams={switcherExams}
          selectedExamId={selectedExamId}
          activeConnections={mcpActiveConnections}
          hasExamPrep={hasExamPrep}
          canEdit={canEdit}
        />
      </div>

      {/* 2. Urgent Live CBT Banner (Conditional) */}
      {activeAttempt ? (
        <section aria-label="Active mock test" className={containerClass}>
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
                  "min-h-10 shrink-0 gap-1.5 rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90 motion-reduce:transition-none"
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

      {/* Tool / Onboarding Empty States */}
      {!hasExamPrep && !hasAssessments ? (
        <div className={containerClass}>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CompassIcon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Set up your study cockpit</EmptyTitle>
              <EmptyDescription>
                Install Exam Prep to track syllabi and revision, or Mock Tests
                to author timed assessments and analyze scores.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center gap-2">
              <Link
                href={workspaceRoutes.tools.detail("exam-prep")}
                className={cn(buttonVariants({ size: "sm" }), "min-h-10 rounded-full")}
              >
                Explore Exam Prep
                <NavigationLinkFeedback />
              </Link>
              <Link
                href="/tools"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "min-h-10 rounded-full"
                )}
              >
                Browse tools
                <NavigationLinkFeedback />
              </Link>
            </EmptyContent>
          </Empty>
        </div>
      ) : null}

      {!hasExamPrep && hasAssessments ? (
        <div className={cn(containerClass, "space-y-6")}>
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
                  "min-h-9 rounded-full"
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
                    "min-h-9 gap-1 rounded-full"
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
                  "min-h-9 rounded-full"
                )}
              >
                Add Exam Prep
                <NavigationLinkFeedback />
              </Link>
            </div>
          </section>

          <WorkspaceCockpitBody
            workspaceName={workspace.name}
            workspaceSlug={slug}
            activeExamId={null}
            activeExamTitle={null}
            studyQueue={studyQueue}
            copilotWorkflows={copilotWorkflows}
            mcpActiveConnections={mcpActiveConnections}
            recentAttempts={normalizedRecentAttempts}
            pendingSubmission={pendingSubmission}
            scheduledTests={scheduledTests}
            today={today}
            hasExamPrep={false}
            hasAssessments={hasAssessments}
          />
        </div>
      ) : null}

      {hasExamPrep && !activeExam ? (
        <div className={cn(containerClass, "space-y-6")}>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GraduationCapIcon className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Create your first exam</EmptyTitle>
              <EmptyDescription>
                Add an exam target to track Learn, Revise, Practice, and Test
                readiness across your subjects in one daily study cockpit.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center gap-2">
              {canEdit ? (
                <Link
                  href={workspaceRoutes.examPrep.new(slug)}
                  className={cn(
                    buttonVariants({ size: "sm" }),
                    "min-h-10 gap-1.5 rounded-full"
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
                  "min-h-10 rounded-full"
                )}
              >
                Open Exam Prep
                <NavigationLinkFeedback />
              </Link>
            </EmptyContent>
          </Empty>

          {hasAssessments ? (
            <WorkspaceCockpitBody
              workspaceName={workspace.name}
              workspaceSlug={slug}
              activeExamId={null}
              activeExamTitle={null}
              studyQueue={studyQueue}
              copilotWorkflows={copilotWorkflows}
              mcpActiveConnections={mcpActiveConnections}
              recentAttempts={normalizedRecentAttempts}
              pendingSubmission={pendingSubmission}
              scheduledTests={scheduledTests}
              today={today}
              hasExamPrep={false}
              hasAssessments={true}
            />
          ) : null}
        </div>
      ) : null}

      {/* Full Daily Study Cockpit when active exam exists */}
      {hasExamPrep && activeExam ? (
        <>
          {/* 3. Exam Horizon / Overall Card */}
          <div className={containerClass}>
            <ExamHorizonCard workspaceSlug={slug} exam={activeExam} />
          </div>

          {/* 4. Recommended Next (VERBATIM protected ExamSubjectRecommendations at full inset width) */}
          <ExamSubjectRecommendations
            workspaceSlug={slug}
            examId={activeExam.id}
            output={activeExam.recommendations}
          />

          {/* 5. Two-Column Operational Body */}
          <section aria-label="Study operations" className={containerClass}>
            <WorkspaceCockpitBody
              workspaceName={workspace.name}
              workspaceSlug={slug}
              activeExamId={activeExam.id}
              activeExamTitle={activeExam.title}
              studyQueue={studyQueue}
              copilotWorkflows={copilotWorkflows}
              mcpActiveConnections={mcpActiveConnections}
              recentAttempts={normalizedRecentAttempts}
              pendingSubmission={pendingSubmission}
              scheduledTests={scheduledTests}
              today={today}
              hasExamPrep={hasExamPrep}
              hasAssessments={hasAssessments}
            />
          </section>

          {/* 6. Full-Width Jump Into A Subject Section (VERBATIM protected SubjectCard) */}
          <section
            aria-labelledby="jump-into-subject-heading"
            className={cn(containerClass, "space-y-4")}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="jump-into-subject-heading"
                  className="font-heading text-lg font-semibold tracking-tight text-foreground sm:text-xl"
                >
                  Jump into a subject
                </h2>
                <p className="font-mono text-xs text-muted-foreground tabular-nums">
                  {formatSyllabusCounts(
                    activeExam.subjectCount,
                    activeExam.topicCount
                  )}
                </p>
              </div>

              <Link
                href={workspaceRoutes.examPrep.exam(slug, activeExam.id)}
                className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-brand-violet-ink transition-colors hover:bg-brand-violet-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
              >
                <span>View all {activeExam.subjectCount} subjects</span>
                <ArrowRightIcon className="size-4" aria-hidden="true" />
                <NavigationLinkFeedback />
              </Link>
            </div>

            {activeExamSubjects.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {activeExamSubjects.map((subject) => (
                  <SubjectCard
                    key={subject.id}
                    workspaceSlug={slug}
                    examId={activeExam.id}
                    subject={subject}
                  />
                ))}
              </div>
            ) : (
              <Empty
                variant="compact"
                className="border border-dashed border-border bg-card py-10"
              >
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BookOpenIcon className="size-5" aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle className="text-base">
                    No subjects in {activeExam.title} yet
                  </EmptyTitle>
                  <EmptyDescription>
                    Add your first syllabus subject to unlock per-subject
                    progress tracking and smart recommendations.
                  </EmptyDescription>
                </EmptyHeader>
                <Link
                  href={workspaceRoutes.examPrep.exam(slug, activeExam.id)}
                  className={cn(
                    buttonVariants({ size: "sm" }),
                    "min-h-9 rounded-full"
                  )}
                >
                  Open syllabus
                  <NavigationLinkFeedback />
                </Link>
              </Empty>
            )}
          </section>
        </>
      ) : null}
    </main>
  )
}
