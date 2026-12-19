import { Skeleton } from "@/components/ui/skeleton"
import { ExamTestsClient } from "@/components/tools/exam-prep/exam-tests-client"
import {
  getExamLevelAssessmentData,
  getExamLevelExternalTestRecords,
} from "@/lib/tools/exam-prep/linked-assessments"

type ExamTestsSectionProps = {
  workspaceSlug: string
  examId: string
  examTitle: string
  viewerId: string
  canWrite: boolean
}

export async function ExamTestsSection({
  workspaceSlug,
  examId,
  examTitle,
  viewerId,
  canWrite,
}: ExamTestsSectionProps) {
  const [{ assessments, available, hasMore }, externalRecords] =
    await Promise.all([
      getExamLevelAssessmentData(workspaceSlug, examId),
      getExamLevelExternalTestRecords(workspaceSlug, examId),
    ])
  if (!available) return null

  return (
    <ExamTestsClient
      workspaceSlug={workspaceSlug}
      examId={examId}
      examTitle={examTitle}
      viewerId={viewerId}
      canWrite={canWrite}
      assessments={assessments}
      externalRecords={externalRecords}
      hasMore={hasMore}
    />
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
          <div className="flex w-full gap-2 sm:w-auto">
            <Skeleton className="h-11 flex-1 rounded-md sm:h-9 sm:w-40" />
            <Skeleton className="h-11 w-20 rounded-md sm:h-9" />
          </div>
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
