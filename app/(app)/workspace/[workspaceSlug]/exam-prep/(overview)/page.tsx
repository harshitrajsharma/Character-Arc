import type { Metadata } from "next"
import {
  CheckCircle2Icon,
  CircleAlertIcon,
  CircleDashedIcon,
  Clock3Icon,
  GraduationCapIcon,
  PauseCircleIcon,
  PlusIcon,
  type LucideIcon,
} from "lucide-react"

import { ExamListRow } from "@/components/tools/exam-prep/exam-list-row"
import { StudyFocusStrip } from "@/components/tools/exam-prep/study-focus-strip"
import { ToolPageHeader } from "@/components/tools/tool-page-header"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { formatDateInTimeZone } from "@/lib/dates/local-date"
import { resolveAppTimeZone } from "@/lib/dates/timezone"
import {
  getWorkspaceIdentity,
  requireActiveToolInstallation,
} from "@/lib/workspaces/workspace-access"
import { getExamsOverview } from "@/lib/tools/definitions/exam-prep/repository"
import { buildStudyFocusSummary } from "@/lib/tools/exam-prep/overview"
import { cn } from "@/lib/utils"
import {
  CreateExamDialogWrapper,
  CreateExamDialogTriggerButton,
} from "@/components/tools/exam-prep/create-exam-dialog"

export const metadata: Metadata = { title: "Exam Prep" }

const EXAM_GROUPS: Array<{
  key: "active" | "not_started" | "paused" | "completed"
  label: string
  icon: LucideIcon
  markerClassName: string
}> = [
  {
    key: "active",
    label: "In progress",
    icon: Clock3Icon,
    markerClassName: "bg-brand-violet",
  },
  {
    key: "not_started",
    label: "Not started",
    icon: CircleDashedIcon,
    markerClassName: "bg-muted-foreground",
  },
  {
    key: "paused",
    label: "Paused",
    icon: PauseCircleIcon,
    markerClassName: "bg-brand-amber",
  },
  {
    key: "completed",
    label: "Completed",
    icon: CheckCircle2Icon,
    markerClassName: "bg-success",
  },
]

export default async function ExamPrepPage({
  params,
}: {
  params: Promise<{ workspaceSlug: string }>
}) {
  const { workspaceSlug } = await params
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  const installation = await requireActiveToolInstallation(
    workspaceSlug,
    "core.exam-prep"
  )

  const overview = await getExamsOverview(
    workspace.id,
    workspaceSlug,
    installation.id
  )
  const now = new Date()
  const timeZone = resolveAppTimeZone(workspace.timezone)
  const todayIso = formatDateInTimeZone(now, timeZone)
  const focusSummary =
    !overview.issue && overview.exams.length > 0
      ? buildStudyFocusSummary(overview.exams, overview.quickFocusSubject, {
          now,
          referenceDateIso: todayIso,
          timeZone,
        })
      : null

  const examGroups = EXAM_GROUPS.map((group) => ({
    ...group,
    exams: overview.exams.filter((exam) => exam.lifecycleStatus === group.key),
  })).filter((group) => group.exams.length > 0)

  return (
    <CreateExamDialogWrapper workspaceSlug={workspaceSlug}>
      <main className="mx-auto w-full max-w-6xl px-4 pt-24 pb-8 sm:pb-10 md:px-6 xl:px-10">
        <ToolPageHeader
          eyebrow="Structured learning"
          title="Exam Prep"
          description="Track subjects, chapters, and topics through four study stages: Learn, Revise, Practice, and Test. Spaced repetition made simple."
          icon={<GraduationCapIcon aria-hidden="true" />}
          iconClassName="bg-brand-violet-soft text-brand-violet-ink"
          primaryAction={
            <CreateExamDialogTriggerButton className="w-full sm:w-auto">
              <PlusIcon data-icon="inline-start" aria-hidden="true" />
              New exam
            </CreateExamDialogTriggerButton>
          }
        />

        {overview.issue ? (
          <Alert variant="destructive" className="mt-6">
            <CircleAlertIcon aria-hidden="true" />
            <AlertTitle>Your exams are temporarily unavailable</AlertTitle>
            <AlertDescription>
              Your saved workspace data remains private. Refresh after the
              latest workspace setup has completed.
            </AlertDescription>
          </Alert>
        ) : overview.exams.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia
                variant="icon"
                className="bg-brand-violet-soft text-brand-violet-ink"
              >
                <GraduationCapIcon aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>Start your first exam prep</EmptyTitle>
              <EmptyDescription>
                Add an exam and break down the syllabus into subjects, chapters,
                and topics.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <CreateExamDialogTriggerButton>
                <PlusIcon data-icon="inline-start" aria-hidden="true" />
                Track an exam
              </CreateExamDialogTriggerButton>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            {focusSummary ? (
              <StudyFocusStrip
                workspaceSlug={workspaceSlug}
                summary={focusSummary}
              />
            ) : null}

            <section aria-labelledby="exams-title" className="mt-8">
              <div className="flex items-end justify-between gap-4 border-b border-border pb-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">
                    Your structured learning
                  </p>
                  <h2
                    id="exams-title"
                    className="mt-1 font-heading text-xl font-semibold"
                  >
                    Current exams
                  </h2>
                </div>
                <Badge variant="outline" className="font-mono tabular-nums">
                  {overview.exams.length} total
                </Badge>
              </div>

              <div className="mt-4 overflow-hidden rounded-lg border bg-card">
                {examGroups.map((group, index) => {
                  const GroupIcon = group.icon

                  return (
                    <section
                      key={group.key}
                      aria-labelledby={`exam-group-${group.key}`}
                      className={cn(index > 0 && "border-t border-border")}
                    >
                      <header className="flex h-11 items-center gap-2 border-b border-border bg-muted/50 px-4 text-sm font-medium text-muted-foreground">
                        <span
                          className={cn(
                            "h-1.5 w-5 rounded-full",
                            group.markerClassName
                          )}
                          aria-hidden="true"
                        />
                        <GroupIcon className="size-4" aria-hidden="true" />
                        <h3 id={`exam-group-${group.key}`}>{group.label}</h3>
                        <span className="ml-auto font-mono text-xs tabular-nums">
                          {group.exams.length}
                        </span>
                      </header>

                      <div>
                        {group.exams.map((exam) => (
                          <ExamListRow
                            key={exam.id}
                            workspaceSlug={workspaceSlug}
                            exam={exam}
                            now={now}
                            referenceDateIso={todayIso}
                            timeZone={timeZone}
                          />
                        ))}
                      </div>
                    </section>
                  )
                })}
              </div>
            </section>
          </>
        )}
      </main>
    </CreateExamDialogWrapper>
  )
}
