import Link from "next/link"
import { PlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { LinkedAssessmentRow } from "@/components/tools/exam-prep/subjects/tests/linked-assessment-row"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { examAssessmentCreationHref } from "@/lib/tools/exam-prep/assessment-study-context"
import { getExamLevelAssessmentData } from "@/lib/tools/exam-prep/linked-assessments"

type ExamTestsSectionProps = {
  workspaceSlug: string
  examId: string
  canWrite: boolean
}

export async function ExamTestsSection({
  workspaceSlug,
  examId,
  canWrite,
}: ExamTestsSectionProps) {
  const { assessments, available, hasMore } = await getExamLevelAssessmentData(
    workspaceSlug,
    examId
  )
  if (!available) return null

  const createHref = examAssessmentCreationHref(workspaceSlug, examId)
  const returnHref = workspaceRoutes.examPrep.exam(workspaceSlug, examId)
  const headingId = "exam-tests-heading"

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={headingId}
            className="text-base font-semibold text-foreground"
          >
            Exam tests
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {assessments.length}{" "}
            {assessments.length === 1 ? "assessment" : "assessments"} ·
            full-length exam mocks
          </p>
        </div>
        {canWrite ? (
          <Button
            size="sm"
            className="min-h-11 w-full sm:min-h-9 sm:w-auto sm:shrink-0"
            render={<Link href={createHref} />}
          >
            <PlusIcon data-icon="inline-start" aria-hidden="true" />
            Create assessment
          </Button>
        ) : null}
      </div>

      {assessments.length === 0 ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-lg bg-muted/30 px-4 py-5 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              No exam-level tests yet
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {canWrite
                ? "Create a full-length mock test linked to this exam to practice across all subjects."
                : "Full-length mock tests linked directly to this exam will appear here."}
            </p>
          </div>
          {canWrite ? (
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 shrink-0 sm:min-h-9"
              render={<Link href={createHref} />}
            >
              <PlusIcon data-icon="inline-start" aria-hidden="true" />
              Create assessment
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="min-w-0 divide-y divide-border">
          {assessments.map((assessment) => (
            <LinkedAssessmentRow
              key={assessment.assessmentId}
              assessment={assessment}
              workspaceSlug={workspaceSlug}
              returnHref={returnHref}
              canWrite={canWrite}
              scopeLabel="Full exam"
            />
          ))}
        </div>
      )}

      {hasMore ? (
        <p className="border-t border-border pt-3 text-xs text-muted-foreground">
          Showing the latest 100 matching assessments. Older papers remain
          available in the assessment library.
        </p>
      ) : null}
    </section>
  )
}

export function ExamTestsSectionSkeleton() {
  return (
    <section
      aria-label="Loading exam tests"
      aria-busy="true"
      className="rounded-xl border border-border bg-card p-4 sm:p-6"
    >
      <div
        role="status"
        className="space-y-4 [&_*]:motion-reduce:animate-none"
      >
        <span className="sr-only">Loading exam tests…</span>
        <div
          aria-hidden="true"
          className="flex flex-wrap items-start justify-between gap-3"
        >
          <div className="space-y-2">
            <Skeleton className="h-5 w-28 rounded-md" />
            <Skeleton className="h-3.5 w-48 rounded-md" />
          </div>
          <Skeleton className="h-11 w-full rounded-md sm:h-9 sm:w-40" />
        </div>
        <div aria-hidden="true" className="divide-y divide-border">
          {[0, 1].map((index) => (
            <div key={index} className="space-y-2.5 py-4">
              <Skeleton className="h-4 w-2/3 max-w-sm rounded-md" />
              <div className="flex flex-wrap gap-3">
                <Skeleton className="h-3.5 w-20 rounded-md" />
                <Skeleton className="h-3.5 w-16 rounded-md" />
                <Skeleton className="h-3.5 w-24 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
