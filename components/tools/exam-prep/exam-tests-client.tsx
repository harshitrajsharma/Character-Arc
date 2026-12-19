"use client"

import { useMemo, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ChevronDownIcon,
  ClipboardListIcon,
  LinkIcon,
  PlusIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { LinkedAssessmentRow } from "@/components/tools/exam-prep/subjects/tests/linked-assessment-row"
import { SubjectAssessmentLinkDialog } from "@/components/tools/exam-prep/subjects/tests/subject-assessment-link-dialog"
import { TestRecordDialog } from "@/components/tools/exam-prep/subjects/tests/test-record-dialog"
import { TestRecordSummaryDialog } from "@/components/tools/exam-prep/subjects/tests/test-record-summary-dialog"
import { UnifiedTestRow } from "@/components/tools/exam-prep/subjects/tests/unified-test-row"
import { createIdempotencyKey } from "@/lib/forms/idempotency-key"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { setExamAssessmentLinkAction } from "@/lib/tools/exam-prep/actions/assessment-actions"
import {
  deleteTestRecordAction,
  type NormalizedTestRecord,
} from "@/lib/tools/exam-prep/actions/test-actions"
import { examAssessmentCreationHref } from "@/lib/tools/exam-prep/assessment-study-context"
import type { SubjectLinkedAssessment } from "@/types/progressapp/domain"
import type { BaseTestRecord } from "@/types/progressapp/domain/assessment"

function toBaseTestRecord(record: NormalizedTestRecord): BaseTestRecord {
  return {
    id: record.id,
    examId: record.examId,
    subjectId: record.subjectId,
    chapterId: record.chapterId,
    scheduledTestId: record.scheduledTestId,
    scope: record.scope,
    source: "manual",
    targetChapterIds: record.targetChapterIds,
    attemptedAt: record.attemptedAt ? new Date(record.attemptedAt) : null,
    title: record.title,
    marksObtained: record.marksObtained,
    totalMarks: record.totalMarks,
    summary: record.summary,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt),
  }
}

export function ExamTestsClient({
  workspaceSlug,
  examId,
  examTitle,
  viewerId,
  canWrite,
  assessments,
  externalRecords,
  hasMore,
}: {
  workspaceSlug: string
  examId: string
  examTitle: string
  viewerId: string
  canWrite: boolean
  assessments: SubjectLinkedAssessment[]
  externalRecords: NormalizedTestRecord[]
  hasMore: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [isRefreshing, startRefresh] = useTransition()
  const [records, setRecords] = useState(externalRecords)
  const [prevRecords, setPrevRecords] = useState(externalRecords)
  if (externalRecords !== prevRecords) {
    setPrevRecords(externalRecords)
    setRecords(externalRecords)
  }

  const [linkOpen, setLinkOpen] = useState(false)
  const [recordOpen, setRecordOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<BaseTestRecord>()
  const [viewingRecord, setViewingRecord] = useState<BaseTestRecord>()
  const [deletingRecord, setDeletingRecord] = useState<BaseTestRecord>()
  const [isDeleting, setIsDeleting] = useState(false)
  const deleteKeys = useRef(new Map<string, string>())

  const [unlinking, setUnlinking] = useState<SubjectLinkedAssessment | null>(
    null
  )
  const [unlinkError, setUnlinkError] = useState("")
  const unlinkKey = useRef<string | null>(null)

  const createHref = examAssessmentCreationHref(workspaceSlug, examId)
  const returnHref = workspaceRoutes.examPrep.exam(workspaceSlug, examId)
  const headingId = "exam-tests-heading"

  const displayRecords = useMemo(
    () => records.map(toBaseTestRecord),
    [records]
  )

  function upsertRecord(next: NormalizedTestRecord) {
    setRecords((current) => {
      const exists = current.some((item) => item.id === next.id)
      return exists
        ? current.map((item) => (item.id === next.id ? next : item))
        : [next, ...current]
    })
  }

  function requestDelete(record: BaseTestRecord) {
    if (!deleteKeys.current.has(record.id)) {
      deleteKeys.current.set(record.id, createIdempotencyKey())
    }
    setDeletingRecord(record)
  }

  async function deleteRecord() {
    if (!deletingRecord || isDeleting) return
    setIsDeleting(true)
    try {
      const { deletedRecord } = await deleteTestRecordAction(
        workspaceSlug,
        deletingRecord.id,
        deleteKeys.current.get(deletingRecord.id)
      )
      deleteKeys.current.delete(deletingRecord.id)
      setRecords((current) =>
        current.filter((item) => item.id !== deletedRecord.id)
      )
      setDeletingRecord(undefined)
      toast.success("Test record deleted")
      startRefresh(() => router.refresh())
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not delete the test record"
      )
    } finally {
      setIsDeleting(false)
    }
  }

  function requestUnlink(assessment: SubjectLinkedAssessment) {
    unlinkKey.current = createIdempotencyKey()
    setUnlinkError("")
    setUnlinking(assessment)
  }

  function unlinkAssessment() {
    if (!unlinking || !unlinkKey.current) return
    const target = unlinking
    const idempotencyKey = unlinkKey.current
    startTransition(async () => {
      try {
        await setExamAssessmentLinkAction({
          workspaceSlug,
          examId,
          assessmentId: target.assessmentId,
          expectedRevision: target.revision ?? 1,
          operation: "unlink",
          idempotencyKey,
        })
        setUnlinking(null)
        unlinkKey.current = null
        toast.success("Direct link removed", {
          description:
            "The assessment and its attempt history are retained in the assessment library.",
        })
        startRefresh(() => router.refresh())
      } catch (cause) {
        setUnlinkError(
          cause instanceof Error
            ? cause.message
            : "Could not remove the link. Try again."
        )
      }
    })
  }

  const totalCount = assessments.length + displayRecords.length
  const busy = isPending || isRefreshing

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
            {assessments.length === 1 ? "assessment" : "assessments"}
            {displayRecords.length > 0
              ? ` · ${displayRecords.length} external ${displayRecords.length === 1 ? "result" : "results"}`
              : ""}{" "}
            · full-length exam mocks
          </p>
        </div>

        {canWrite ? (
          <div className="grid w-full grid-cols-[1fr_auto] items-center gap-2 sm:flex sm:w-auto sm:shrink-0">
            <Button
              size="sm"
              className="min-h-11 w-full sm:min-h-9 sm:w-auto"
              render={<Link href={createHref} />}
            >
              <PlusIcon data-icon="inline-start" aria-hidden="true" />
              <span className="sm:hidden">New test</span>
              <span className="hidden sm:inline">Create assessment</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11 shrink-0 sm:min-h-9"
                  />
                }
              >
                More <ChevronDownIcon aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-60">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    className="min-h-11"
                    onClick={() => setLinkOpen(true)}
                  >
                    <LinkIcon aria-hidden="true" /> Link existing assessment
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11"
                    render={
                      <Link
                        href={workspaceRoutes.mockTests.home(workspaceSlug)}
                      />
                    }
                  >
                    <ClipboardListIcon aria-hidden="true" /> All assessments
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11"
                    onClick={() => {
                      setEditingRecord(undefined)
                      setRecordOpen(true)
                    }}
                  >
                    <PlusIcon aria-hidden="true" /> Record external result
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>

      {totalCount === 0 ? (
        <div className="rounded-lg bg-muted/30 px-4 py-5">
          <p className="text-sm font-medium text-foreground">
            No exam-level tests yet
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Create a full-length mock test for this exam, link an existing one,
            or record an external result.
          </p>
        </div>
      ) : (
        <div className="min-w-0">
          {assessments.length > 0 ? (
            <div className="divide-y divide-border">
              {assessments.map((assessment) => (
                <LinkedAssessmentRow
                  key={assessment.assessmentId}
                  assessment={assessment}
                  workspaceSlug={workspaceSlug}
                  returnHref={returnHref}
                  canWrite={canWrite}
                  scopeLabel="Full exam"
                  onUnlink={
                    canWrite && assessment.linkage === "context"
                      ? () => requestUnlink(assessment)
                      : undefined
                  }
                />
              ))}
            </div>
          ) : null}

          {displayRecords.length > 0 ? (
            <div
              className={
                assessments.length > 0 ? "border-t border-border pt-5" : ""
              }
            >
              <h3 className="pb-2 text-sm font-semibold text-foreground">
                External recorded results
              </h3>
              <div className="divide-y divide-border">
                {displayRecords.map((record) => (
                  <UnifiedTestRow
                    key={record.id}
                    record={record}
                    status="completed"
                    pending={busy}
                    onView={() => setViewingRecord(record)}
                    onEdit={
                      canWrite && !record.scheduledTestId
                        ? () => {
                            setEditingRecord(record)
                            setRecordOpen(true)
                          }
                        : undefined
                    }
                    onDelete={
                      canWrite && !record.scheduledTestId
                        ? () => requestDelete(record)
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {hasMore ? (
        <p className="border-t border-border pt-3 text-xs text-muted-foreground">
          Showing the latest 100 matching assessments. Older papers remain
          available in the assessment library.
        </p>
      ) : null}

      <SubjectAssessmentLinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        workspaceSlug={workspaceSlug}
        scope={{ examId }}
        scopeTitle={examTitle}
        viewerId={viewerId}
      />

      <TestRecordDialog
        open={recordOpen}
        onOpenChange={setRecordOpen}
        workspaceSlug={workspaceSlug}
        examId={examId}
        subjectId={null}
        initialData={editingRecord}
        onSuccess={upsertRecord}
      />

      <TestRecordSummaryDialog
        open={Boolean(viewingRecord)}
        onOpenChange={(open) => {
          if (!open) setViewingRecord(undefined)
        }}
        record={viewingRecord}
      />

      <AlertDialog
        open={Boolean(unlinking)}
        onOpenChange={(open) => {
          if (!open && !isPending) setUnlinking(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this direct link?</AlertDialogTitle>
            <AlertDialogDescription>
              The assessment and its attempt history are retained in the
              assessment library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {unlinkError ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{unlinkError}</AlertDescription>
            </Alert>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={(event) => {
                event.preventDefault()
                unlinkAssessment()
              }}
            >
              {isPending ? "Unlinking…" : "Unlink assessment"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(deletingRecord)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeletingRecord(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete test record?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingRecord?.title} and its saved summary will be permanently
              removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault()
                void deleteRecord()
              }}
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
