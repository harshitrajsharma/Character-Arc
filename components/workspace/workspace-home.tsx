import Link from "next/link"
import { BreadcrumbLink } from "@/components/navigation/breadcrumb-link"
import { examSubjectHint } from "@/components/navigation/breadcrumb-model"
import {
  ArrowDownRightIcon,
  ArrowRightIcon,
  BookOpenIcon,
  CalendarDaysIcon,
  ClipboardCheckIcon,
  Clock3Icon,
  CompassIcon,
  PlusIcon,
} from "lucide-react"

import { NavigationLinkFeedback } from "@/components/navigation/navigation-link-feedback"
import { AttemptScoreValue } from "@/components/tools/mock-tests/attempt-presentation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { isCommunityDiscoveryEnabled } from "@/lib/tools/availability"
import { subjectTestsHref } from "@/lib/tools/exam-prep/assessment-study-context"
import { cn } from "@/lib/utils"
import type { WorkspaceHomeData } from "@/lib/workspaces/workspace-home"

const panel = "min-w-0 rounded-2xl border border-border bg-card"
const actionLink =
  "relative inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
const rowLink =
  "relative flex min-h-12 min-w-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"

const submissionLabels = {
  queued: "Awaiting grading",
  grading: "Grading in progress",
  scheduled: "Result scheduled for release",
  failed: "Grading needs attention",
  available: "Result ready",
}

function getNextMove(data: WorkspaceHomeData) {
  const {
    workspace,
    activeAttempt,
    exams,
    papers,
    scheduledTests,
    latestResult,
  } = data
  const { slug, role } = workspace
  const readOnly = role === "VIEWER"
  if (activeAttempt && !readOnly) {
    return {
      label: "Test in progress",
      title: activeAttempt.title,
      description:
        "The timer continues. Resume on a tablet or laptop with a large enough screen.",
      action: "Resume test",
      href: workspaceRoutes.mockTests.attempt(slug, activeAttempt.id),
      icon: Clock3Icon,
    }
  }

  const due = scheduledTests.find((test) => test.scheduledFor === data.today)
  if (due) {
    return {
      label: "Scheduled for today",
      title: due.title,
      description: due.subject.title,
      scheduledTest: due,
      action: "Open subject tests",
      href: subjectTestsHref(slug, {
        examId: due.examId,
        subjectId: due.subject.id,
      }),
      icon: CalendarDaysIcon,
    }
  }

  const [exam] = exams
  const subject = exam?.subjects[0]
  if (exam) {
    return {
      label: "Study focus",
      title: subject?.title ?? exam.title,
      description: subject
        ? exam.title
        : "Open the study plan to see your subjects and recommended next steps.",
      action: subject ? "Open subject" : "Open exam plan",
      href: subject
        ? workspaceRoutes.examPrep.subject(slug, exam.id, subject.id)
        : workspaceRoutes.examPrep.exam(slug, exam.id),
      icon: BookOpenIcon,
    }
  }

  if (latestResult) {
    return {
      label: "Ready to review",
      title: latestResult.title,
      description:
        "Review your answers and see where to focus your next practice session.",
      action: "Review result",
      href: workspaceRoutes.mockTests.analysis(slug, latestResult.id),
      icon: ClipboardCheckIcon,
    }
  }

  const paper = papers.find((item) => item.status === "PUBLISHED")
  if (paper) {
    return {
      label: "Practice",
      title: paper.title,
      description:
        "Read the instructions and structure before you attempt the paper.",
      action: "Open assessment",
      href: workspaceRoutes.mockTests.detail(slug, paper.id),
      icon: ClipboardCheckIcon,
    }
  }

  if (data.hasExamPrep) {
    return {
      label: "Study plan",
      title: readOnly ? "Explore Exam Prep" : "Plan your first exam",
      description: readOnly
        ? "Exams will appear here when a workspace editor adds them."
        : "Add an exam and its subjects to give your study sessions a plan.",
      action: readOnly ? "Open Exam Prep" : "New exam",
      href: readOnly
        ? workspaceRoutes.examPrep.home(slug)
        : workspaceRoutes.examPrep.new(slug),
      icon: BookOpenIcon,
    }
  }

  if (data.hasAssessments) {
    return {
      label: "Practice",
      title: "Find a test to practice",
      description: isCommunityDiscoveryEnabled()
        ? "Browse the workspace papers or explore shared assessments in Community."
        : "Browse workspace papers or create an assessment to start practicing.",
      action: "Browse assessments",
      href: workspaceRoutes.mockTests.home(slug),
      icon: ClipboardCheckIcon,
    }
  }

  return {
    label: "Getting started",
    title: "Open your learning features",
    description:
      "Check the availability of Exam Prep and Assessments in your workspace.",
    action: "View learning features",
    href: workspaceRoutes.tools.home,
    icon: CompassIcon,
  }
}

const scheduleDate = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
})

export function WorkspaceHomeView({ data }: { data: WorkspaceHomeData }) {
  const {
    workspace,
    hasExamPrep,
    hasAssessments,
    exams,
    papers,
    pendingSubmission,
    scheduledTests,
    latestResult,
  } = data
  const slug = workspace.slug
  const canEdit = workspace.role !== "VIEWER"
  const examHome = workspaceRoutes.examPrep.home(slug)
  const paperHome = workspaceRoutes.mockTests.home(slug)
  const next = getNextMove(data)
  const upcoming = scheduledTests.filter(
    (test) => test.id !== next.scheduledTest?.id
  )

  return (
    <main className="mx-auto w-full max-w-7xl min-w-0 px-4 pt-20 pb-28 sm:px-6 sm:pt-24 lg:px-10 lg:pb-14">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div className="min-w-0">
          <p className="text-sm wrap-anywhere text-muted-foreground">
            {workspace.name}
          </p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
            Workspace
          </h1>
        </div>
        {canEdit && hasAssessments ? (
          <Button
            variant="outline"
            className="min-h-11"
            render={
              <Link
                href={workspaceRoutes.mockTests.new(slug)}
                prefetch={false}
              />
            }
          >
            <PlusIcon aria-hidden="true" />
            Create assessment
          </Button>
        ) : null}
      </header>

      <div
        className={cn(
          "grid gap-4",
          (hasExamPrep || hasAssessments) &&
            "lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"
        )}
      >
        <section
          aria-labelledby="study-next-title"
          className={cn(
            "relative flex min-h-72 min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-brand-violet-line bg-card px-5 py-6 sm:min-h-84 sm:px-8 sm:py-8",
            "bg-[radial-gradient(ellipse_at_top_right,var(--brand-violet-soft),transparent_72%)]"
          )}
        >
          <div className="relative">
            <div className="flex items-center gap-2 text-sm font-medium text-brand-violet-ink">
              <next.icon className="size-4 shrink-0" aria-hidden="true" />
              {next.scheduledTest ? (
                <time dateTime={next.scheduledTest.scheduledFor}>
                  {next.label}
                </time>
              ) : (
                next.label
              )}
            </div>
            <h2
              id="study-next-title"
              className="mt-6 max-w-2xl font-heading text-3xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-5xl"
            >
              {next.title}
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed wrap-anywhere text-muted-foreground sm:text-base">
              {next.description}
            </p>
            {!canEdit && data.activeAttempt ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Your read-only access prevents resuming an attempt.
              </p>
            ) : null}
          </div>
          <Button
            className="relative mt-6 min-h-11 self-start"
            render={<Link href={next.href} />}
          >
            {next.action}
            <ArrowRightIcon aria-hidden="true" />
            <NavigationLinkFeedback />
          </Button>
        </section>

        {hasExamPrep || hasAssessments ? (
          <div className="grid min-w-0 auto-rows-auto gap-4">
            {hasExamPrep ? (
              <section
                aria-labelledby="study-schedule-title"
                className={cn(panel, "p-4 sm:p-5")}
              >
                <div className="flex items-center gap-2">
                  <CalendarDaysIcon
                    className="size-4 text-brand-violet-ink"
                    aria-hidden="true"
                  />
                  <h2
                    id="study-schedule-title"
                    className="font-heading text-base font-semibold"
                  >
                    Coming up
                  </h2>
                </div>
                {upcoming.length ? (
                  <ul className="mt-2 divide-y divide-border">
                    {upcoming.map((test) => (
                      <li key={test.id}>
                        <Link
                          className={cn(rowLink, "px-1")}
                          href={subjectTestsHref(slug, {
                            examId: test.examId,
                            subjectId: test.subject.id,
                          })}
                        >
                          <span className="min-w-0">
                            <span className="block font-medium wrap-anywhere">
                              {test.title}
                            </span>
                            <span className="block text-xs wrap-anywhere text-muted-foreground">
                              {test.subject.title}
                            </span>
                          </span>
                          <time
                            dateTime={test.scheduledFor}
                            className="shrink-0 text-xs font-medium text-brand-violet-ink"
                          >
                            {test.scheduledFor === data.today
                              ? "Today"
                              : scheduleDate.format(
                                  new Date(`${test.scheduledFor}T00:00:00Z`)
                                )}
                          </time>
                          <NavigationLinkFeedback />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                    {next.scheduledTest
                      ? "No other tests scheduled."
                      : "No upcoming tests. Schedule practice from a subject’s Tests tab."}
                  </p>
                )}
              </section>
            ) : null}

            {hasAssessments ? (
              <section
                aria-labelledby="study-result-title"
                className={cn(panel, "flex flex-col justify-center p-4 sm:p-5")}
              >
                <div className="flex items-center gap-2">
                  <ClipboardCheckIcon
                    className="size-4 text-brand-violet-ink"
                    aria-hidden="true"
                  />
                  <h2
                    id="study-result-title"
                    className="font-heading text-base font-semibold"
                  >
                    Latest result
                  </h2>
                </div>
                {latestResult ? (
                  <Link
                    href={workspaceRoutes.mockTests.analysis(
                      slug,
                      latestResult.id
                    )}
                    className={cn(rowLink, "mt-2 px-1")}
                  >
                    <span className="min-w-0">
                      <span className="block font-medium wrap-anywhere">
                        {latestResult.title}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        Review answers
                      </span>
                    </span>
                    <span className="shrink-0 font-heading text-lg font-semibold tabular-nums">
                      <AttemptScoreValue
                        score={latestResult.score}
                        maxScore={latestResult.maxScore}
                      />
                    </span>
                    <NavigationLinkFeedback />
                  </Link>
                ) : (
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                    Your latest score and answer review will appear here when
                    the result is released.
                  </p>
                )}
                {pendingSubmission ? (
                  <Link
                    href={workspaceRoutes.mockTests.analysis(
                      slug,
                      pendingSubmission.id
                    )}
                    className={cn(rowLink, "mt-2 border-t border-border px-1")}
                  >
                    <span className="min-w-0">
                      <span className="block font-medium wrap-anywhere">
                        {pendingSubmission.title}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {
                          submissionLabels[
                            pendingSubmission.processing ?? "queued"
                          ]
                        }
                      </span>
                    </span>
                    <ArrowRightIcon
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <NavigationLinkFeedback />
                  </Link>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        className={cn(
          "mt-9 grid items-start gap-6",
          hasExamPrep &&
            hasAssessments &&
            "lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"
        )}
      >
        {hasExamPrep ? (
          <section aria-labelledby="study-plan-title" className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2">
              <h2
                id="study-plan-title"
                className="font-heading text-xl font-semibold tracking-tight"
              >
                Study plans
              </h2>
              <div className="flex flex-wrap items-center">
                {canEdit && exams.length ? (
                  <Link
                    className={actionLink}
                    prefetch={false}
                    href={workspaceRoutes.examPrep.new(slug)}
                  >
                    <PlusIcon className="size-4" aria-hidden="true" /> New exam
                  </Link>
                ) : null}
                <Link className={actionLink} href={examHome}>
                  All exams{" "}
                  <ArrowRightIcon className="size-4" aria-hidden="true" />
                  <NavigationLinkFeedback />
                </Link>
              </div>
            </div>
            {exams.length ? (
              <ul className="grid gap-3 sm:grid-cols-2">
                {exams.map((exam) => (
                  <li key={exam.id} className={cn(panel, "p-3 sm:p-4")}>
                    <BreadcrumbLink
                      breadcrumb={{ label: exam.title }}
                      href={workspaceRoutes.examPrep.exam(slug, exam.id)}
                      className={cn(rowLink, "font-semibold")}
                    >
                      <span className="min-w-0 font-heading text-base wrap-anywhere">
                        {exam.title}
                      </span>
                      <ArrowDownRightIcon
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <NavigationLinkFeedback />
                    </BreadcrumbLink>
                    {exam.subjects.length ? (
                      <ul className="mt-2 border-t border-border pt-1">
                        {exam.subjects.map((subject) => (
                          <li
                            key={subject.id}
                            className="flex items-center gap-1"
                          >
                            <BreadcrumbLink
                              breadcrumb={examSubjectHint(
                                slug,
                                exam.id,
                                exam.title,
                                subject.title
                              )}
                              href={workspaceRoutes.examPrep.subject(
                                slug,
                                exam.id,
                                subject.id
                              )}
                              className={cn(
                                rowLink,
                                "min-h-11 flex-1 wrap-anywhere"
                              )}
                            >
                              {subject.title}
                              <NavigationLinkFeedback />
                            </BreadcrumbLink>
                            <BreadcrumbLink
                              breadcrumb={examSubjectHint(
                                slug,
                                exam.id,
                                exam.title,
                                subject.title
                              )}
                              href={subjectTestsHref(slug, {
                                examId: exam.id,
                                subjectId: subject.id,
                              })}
                              prefetch={false}
                              aria-label={`Tests for ${subject.title} in ${exam.title}`}
                              className={cn(
                                actionLink,
                                "text-xs text-muted-foreground"
                              )}
                            >
                              Tests
                            </BreadcrumbLink>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="px-3 pb-2 text-sm text-muted-foreground">
                        No subjects added yet.
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={cn(panel, "p-5 text-sm text-muted-foreground")}>
                No study plans yet.
              </p>
            )}
          </section>
        ) : null}

        {hasAssessments ? (
          <section aria-labelledby="study-practice-title" className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2">
              <h2
                id="study-practice-title"
                className="font-heading text-xl font-semibold tracking-tight"
              >
                Practice library
              </h2>
              <Link className={actionLink} href={paperHome}>
                All papers{" "}
                <ArrowRightIcon className="size-4" aria-hidden="true" />
                <NavigationLinkFeedback />
              </Link>
            </div>
            <div className={cn(panel, "p-2")}>
              {papers.length ? (
                <ul className="divide-y divide-border">
                  {papers.map((paper) => (
                    <li key={paper.id}>
                      <BreadcrumbLink
                        breadcrumb={{
                          label: paper.title,
                          id: workspaceRoutes.mockTests.detail(slug, paper.id),
                        }}
                        href={
                          paper.status === "DRAFT" && canEdit
                            ? workspaceRoutes.mockTests.edit(slug, paper.id)
                            : workspaceRoutes.mockTests.detail(slug, paper.id)
                        }
                        prefetch={paper.status === "DRAFT" ? false : undefined}
                        className={rowLink}
                      >
                        <span className="min-w-0">
                          <span className="block font-medium wrap-anywhere">
                            {paper.title}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {paper.questionCount}{" "}
                            {paper.questionCount === 1
                              ? "question"
                              : "questions"}
                            {paper.durationMinutes !== null
                              ? ` · ${paper.durationMinutes} min`
                              : ""}
                          </span>
                        </span>
                        {paper.status === "DRAFT" ? (
                          <Badge variant="secondary">Draft</Badge>
                        ) : (
                          <ArrowRightIcon
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <NavigationLinkFeedback />
                      </BreadcrumbLink>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-3 text-sm text-muted-foreground">
                  {isCommunityDiscoveryEnabled()
                    ? "No papers yet. Browse Community to find a test."
                    : canEdit
                      ? "No papers yet. Create your first paper to begin."
                      : "No workspace papers are available yet."}
                </p>
              )}
              <nav
                aria-label="Assessment resources"
                className="flex flex-wrap gap-x-2 border-t border-border pt-1"
              >
                <Link
                  className={actionLink}
                  href={workspaceRoutes.mockTests.questions(slug)}
                >
                  Question bank
                </Link>
                {isCommunityDiscoveryEnabled() ? (
                  <Link
                    className={actionLink}
                    href={`${paperHome}?tab=community`}
                  >
                    Community
                  </Link>
                ) : null}
                <Link className={actionLink} href={`${paperHome}?tab=attempts`}>
                  Attempt history
                </Link>
              </nav>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  )
}
