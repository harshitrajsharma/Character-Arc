import Link from "next/link"
import {
  ArrowRightIcon,
  BookOpenIcon,
  ClockIcon,
  LibraryIcon,
  PlusIcon,
  UsersIcon,
} from "lucide-react"
import type { ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  AttemptAction,
  AttemptScoreValue,
  AttemptStatusBadge,
} from "@/components/tools/mock-tests/attempt-presentation"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { subjectTestsHref } from "@/lib/tools/exam-prep/assessment-study-context"
import { formatAttemptDate } from "@/lib/dates/attempt-date"
import { cn } from "@/lib/utils"
import type { WorkspaceHomeData } from "@/lib/workspaces/workspace-home"

const textLink =
  "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-medium outline-none hover:bg-accent active:bg-muted focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-colors"
const rowLink =
  "flex min-h-16 min-w-0 items-center gap-3 px-4 py-3 outline-none hover:bg-accent active:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-safe:transition-colors"
const panel = "min-w-0 overflow-hidden rounded-2xl border border-border bg-card"

function HomeSection({
  id,
  title,
  href,
  action,
  children,
}: {
  id: string
  title: string
  href: string
  action: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="min-w-0">
      <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-x-2">
        <h2
          id={id}
          className="font-heading text-lg font-semibold tracking-tight"
        >
          {title}
        </h2>
        <Link href={href} prefetch={false} className={textLink}>
          {action}
          <ArrowRightIcon className="size-4" aria-hidden="true" />
        </Link>
      </div>
      {children}
    </section>
  )
}

function EmptySection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className={cn(panel, "px-4 py-5 sm:px-5")}>
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{children}</p>
    </div>
  )
}

export function WorkspaceHomeView({ data }: { data: WorkspaceHomeData }) {
  const {
    workspace,
    hasExamPrep,
    hasAssessments,
    exams,
    papers,
    attempts,
    activeAttempt,
  } = data
  const slug = workspace.slug
  const canCreate = workspace.role !== "VIEWER"
  const examHome = workspaceRoutes.examPrep.home(slug)
  const paperHome = workspaceRoutes.mockTests.home(slug)
  const showNewExam = canCreate && hasExamPrep
  const showNewAssessment = canCreate && hasAssessments

  return (
    <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-7 px-4 pt-20 pb-8 sm:gap-8 sm:px-6 sm:pt-24 sm:pb-12 lg:px-10">
      <header className="flex min-w-0 flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-1 text-sm font-medium wrap-anywhere text-muted-foreground">
            {workspace.name}
          </p>
          <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
            Workspace
          </h1>
        </div>
        {showNewExam || showNewAssessment ? (
          <div className="flex flex-wrap gap-2">
            {showNewExam ? (
              <Button
                variant={
                  exams.length && showNewAssessment ? "outline" : "default"
                }
                className="h-11"
                render={
                  <Link
                    href={workspaceRoutes.examPrep.new(slug)}
                    prefetch={false}
                  />
                }
              >
                <PlusIcon aria-hidden="true" />
                New exam
              </Button>
            ) : null}
            {showNewAssessment ? (
              <Button
                variant={showNewExam && !exams.length ? "outline" : "default"}
                className="h-11"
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
          </div>
        ) : null}
      </header>

      {activeAttempt ? (
        <section
          aria-labelledby="home-active-attempt"
          className="flex min-w-0 flex-wrap items-center gap-4 rounded-2xl border border-brand-amber-line bg-brand-amber-soft px-4 py-4 sm:px-5"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-brand-amber-ink">
            <ClockIcon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 basis-44">
            <p className="text-xs font-medium text-brand-amber-ink">
              Test in progress
            </p>
            <h2
              id="home-active-attempt"
              className="mt-1 font-heading text-base font-semibold wrap-anywhere"
            >
              {activeAttempt.title}
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {canCreate
                ? "The timer continues. Resume on a tablet or laptop with a large enough screen."
                : "Your workspace access is read-only. Ask an owner to restore editing access before resuming."}
            </p>
          </div>
          {canCreate ? (
            <AttemptAction
              href={workspaceRoutes.mockTests.attempt(slug, activeAttempt.id)}
              action="resume"
              label="Resume test"
              accessibleLabel={`Resume ${activeAttempt.title}`}
              prefetch={false}
            />
          ) : null}
        </section>
      ) : null}

      {!hasExamPrep && !hasAssessments ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Set up your learning workspace</EmptyTitle>
            <EmptyDescription>
              Add Exam Prep and Assessments to organize subjects, build tests
              and track your practice.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              className="h-11"
              render={<Link href="/tools" prefetch={false} />}
            >
              Browse tools
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          </EmptyContent>
        </Empty>
      ) : null}

      <div
        className={cn(
          "grid min-w-0 gap-7 sm:gap-8",
          hasExamPrep &&
            hasAssessments &&
            "xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
        )}
      >
        {hasExamPrep ? (
          <HomeSection
            id="home-exams"
            title="Exams & subjects"
            href={examHome}
            action="All exams"
          >
            {exams.length ? (
              <ul className={cn(panel, "divide-y divide-border")}>
                {exams.map((exam) => (
                  <li key={exam.id} className="min-w-0">
                    <Link
                      href={workspaceRoutes.examPrep.exam(slug, exam.id)}
                      prefetch={false}
                      className={rowLink}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-violet-soft text-brand-violet-ink">
                        <BookOpenIcon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-semibold wrap-anywhere">
                          {exam.title}
                        </span>
                        {exam.code ? (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {exam.code}
                          </span>
                        ) : null}
                      </span>
                      <ArrowRightIcon
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Link>
                    {exam.subjects.length ? (
                      <ul className="mx-4 mb-3 min-w-0 border-l border-border pl-2 sm:ml-8">
                        {exam.subjects.map((subject) => (
                          <li
                            key={subject.id}
                            className="flex min-w-0 items-center gap-1"
                          >
                            <Link
                              href={workspaceRoutes.examPrep.subject(
                                slug,
                                exam.id,
                                subject.id
                              )}
                              prefetch={false}
                              className="flex min-h-11 min-w-0 flex-1 items-center rounded-lg px-3 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-colors"
                            >
                              <span className="wrap-anywhere">
                                {subject.title}
                              </span>
                            </Link>
                            <Link
                              href={subjectTestsHref(slug, {
                                examId: exam.id,
                                subjectId: subject.id,
                              })}
                              prefetch={false}
                              aria-label={`Tests for ${subject.title} in ${exam.title}`}
                              className={cn(textLink, "text-xs")}
                            >
                              Tests
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="px-4 pb-4 text-sm text-muted-foreground">
                        No subjects linked to this exam yet.
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptySection title="No exams yet">
                {canCreate
                  ? "Create an exam to organize its subjects and syllabus."
                  : "Exams will appear here when a workspace editor adds them."}
              </EmptySection>
            )}
          </HomeSection>
        ) : null}

        {hasAssessments ? (
          <div
            className={cn(
              "grid min-w-0 content-start gap-6",
              !hasExamPrep && "md:grid-cols-2"
            )}
          >
            <HomeSection
              id="home-assessments"
              title="Recent assessments"
              href={paperHome}
              action="All papers"
            >
              {papers.length ? (
                <ul className={cn(panel, "divide-y divide-border")}>
                  {papers.map((paper) => (
                    <li key={paper.id}>
                      <Link
                        href={
                          paper.status === "DRAFT" && canCreate
                            ? workspaceRoutes.mockTests.edit(slug, paper.id)
                            : workspaceRoutes.mockTests.detail(slug, paper.id)
                        }
                        prefetch={false}
                        className={rowLink}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold wrap-anywhere">
                            {paper.title}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                            <Badge variant="secondary">
                              {paper.status === "DRAFT" ? "Draft" : "Published"}
                            </Badge>
                            <span>
                              {paper.questionCount}{" "}
                              {paper.questionCount === 1
                                ? "question"
                                : "questions"}
                            </span>
                            <span>
                              {paper.durationMinutes === null
                                ? "Untimed"
                                : `${paper.durationMinutes} min`}
                            </span>
                          </div>
                        </div>
                        <ArrowRightIcon
                          className="size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptySection title="No assessments yet">
                  {canCreate
                    ? "Create a paper or find a shared one in Community."
                    : "Published workspace assessments will appear here."}
                </EmptySection>
              )}
            </HomeSection>
            <HomeSection
              id="home-attempts"
              title="Your recent attempts"
              href={`${paperHome}?tab=attempts`}
              action="Full history"
            >
              {attempts.length ? (
                <ul className={cn(panel, "divide-y divide-border")}>
                  {attempts.map((attempt) => (
                    <li
                      key={attempt.id}
                      className="flex min-h-16 min-w-0 flex-wrap items-center gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-32">
                        <p className="text-sm font-semibold wrap-anywhere">
                          {attempt.title}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                          <AttemptStatusBadge status={attempt.status} />
                          <time dateTime={attempt.startedAt}>
                            {formatAttemptDate(attempt.startedAt)}
                          </time>
                          {attempt.status === "evaluated" &&
                          attempt.score !== null ? (
                            <span className="font-medium text-foreground">
                              <AttemptScoreValue
                                score={attempt.score}
                                maxScore={attempt.maxScore}
                              />
                            </span>
                          ) : null}
                        </div>
                      </div>
                      {attempt.status === "evaluated" ||
                      (attempt.status === "in_progress" && canCreate) ? (
                        <AttemptAction
                          href={
                            attempt.status === "in_progress"
                              ? workspaceRoutes.mockTests.attempt(
                                  slug,
                                  attempt.id
                                )
                              : workspaceRoutes.mockTests.analysis(
                                  slug,
                                  attempt.id
                                )
                          }
                          prefetch={false}
                          action={
                            attempt.status === "in_progress"
                              ? "resume"
                              : "review"
                          }
                          accessibleLabel={`${attempt.status === "in_progress" ? "Resume" : "Review"} ${attempt.title}`}
                        />
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {attempt.status === "submitted"
                            ? "Awaiting evaluation"
                            : attempt.status === "abandoned"
                              ? "Not completed"
                              : "Read-only access"}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptySection title="No attempts yet">
                  Your results and unfinished attempts will appear here after
                  you start a test.
                </EmptySection>
              )}
            </HomeSection>
          </div>
        ) : null}
      </div>

      {hasAssessments ? (
        <nav
          aria-label="Assessment resources"
          className="flex flex-wrap gap-1 border-t border-border pt-2"
        >
          <Link
            href={workspaceRoutes.mockTests.questions(slug)}
            prefetch={false}
            className={textLink}
          >
            <LibraryIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            Question bank
          </Link>
          <Link
            href={`${paperHome}?tab=community`}
            prefetch={false}
            className={textLink}
          >
            <UsersIcon
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
            Community
          </Link>
        </nav>
      ) : null}

      {hasExamPrep !== hasAssessments ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">
            {!hasExamPrep
              ? "Add Exam Prep to organize exams and subjects."
              : "Add Assessments to create papers, take tests and review results."}
          </p>
          <Button
            variant="outline"
            className="h-11"
            render={<Link href="/tools" prefetch={false} />}
          >
            Browse tools
          </Button>
        </div>
      ) : null}
    </main>
  )
}
