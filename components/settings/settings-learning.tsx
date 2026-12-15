"use client"

import { useCallback, useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import { BookOpenIcon, ChevronRightIcon, GraduationCapIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  listSettingsExams,
  listSettingsSubjects,
  readSettingsExam,
  readSettingsSubject,
} from "@/lib/tools/exam-prep/actions/settings-queries"
import {
  ExamSettingsForm,
  examSettingsSections,
} from "@/components/tools/exam-prep/exam-settings-form"
import {
  SubjectSettingsForm,
  subjectSettingsSections,
} from "@/components/tools/exam-prep/subjects/settings/subject-settings-form"
import {
  type ExamSettingsSection,
  type SettingsDestination,
  type SettingsDraft,
  settingsScope,
} from "./settings-destination"

type LearningDestination = Exclude<
  SettingsDestination,
  { kind: "root" | "section" }
>

export function SettingsLearning({
  destination,
  workspaceSlug,
  navigate,
  onTitle,
  onContextMeta,
  onDraft,
  onSaved,
  onSaveFailure,
  viewerKey,
}: {
  destination: LearningDestination
  workspaceSlug: string
  navigate: (destination: SettingsDestination) => void
  onTitle: (title: string) => void
  onContextMeta?: (meta: { examTitle?: string; subjectTitle?: string }) => void
  onDraft: (draft: SettingsDraft) => void
  onSaved: () => void
  onSaveFailure: () => void
  viewerKey: string
}) {
  const examId = "examId" in destination ? destination.examId : undefined
  const subjectId =
    destination.kind === "subject" ? destination.subjectId : undefined
  const exams = useQuery({
    queryKey: ["settings-exams", viewerKey, workspaceSlug],
    queryFn: () => listSettingsExams(workspaceSlug),
    enabled: destination.kind === "exams" || Boolean(examId),
  })
  const exam = useQuery({
    queryKey: ["settings-exam", viewerKey, workspaceSlug, examId],
    gcTime: 0,
    queryFn: () => readSettingsExam(workspaceSlug, examId!),
    enabled: Boolean(examId) && destination.kind === "exam",
  })
  const subjects = useQuery({
    queryKey: ["settings-subjects", viewerKey, workspaceSlug, examId],
    queryFn: () => listSettingsSubjects(workspaceSlug, examId!),
    enabled: destination.kind === "subjects" || Boolean(subjectId),
  })
  const subject = useQuery({
    queryKey: ["settings-subject", viewerKey, workspaceSlug, examId, subjectId],
    gcTime: 0,
    queryFn: () => readSettingsSubject(workspaceSlug, examId!, subjectId!),
    enabled: destination.kind === "subject",
  })
  const resolvedExamTitle =
    exam.data?.exam.title ??
    exams.data?.find((item) => item.id === examId)?.title
  const resolvedSubjectTitle =
    subject.data?.subject.name ??
    subjects.data?.find((item) => item.id === subjectId)?.title

  const title =
    destination.kind === "exam"
      ? (examSettingsSections.find((item) => item.key === destination.section)
          ?.label ??
        resolvedExamTitle ??
        "Examination")
      : destination.kind === "subject"
        ? (subjectSettingsSections.find(
            (item) => item.key === destination.section
          )?.label ??
          resolvedSubjectTitle ??
          "Subject")
        : destination.kind === "subjects"
          ? "Subjects"
          : "Exam Prep"

  useEffect(() => onTitle(title), [onTitle, title, destination])
  useEffect(() => {
    onContextMeta?.({
      examTitle: resolvedExamTitle,
      subjectTitle: resolvedSubjectTitle,
    })
  }, [onContextMeta, resolvedExamTitle, resolvedSubjectTitle])
  const showInvalidExamSection = useCallback(
    (section: ExamSettingsSection) => {
      if (examId) navigate({ kind: "exam", examId, section })
    },
    [examId, navigate]
  )
  const query = { exams, exam, subjects, subject }[destination.kind]

  if (!query.data) {
    if (query.isError) {
      return (
        <div role="alert" className="space-y-3">
          <p>Could not load {title.toLowerCase()} settings.</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      )
    }
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading {title.toLowerCase()}…
      </p>
    )
  }

  if (destination.kind === "exams" || destination.kind === "subjects") {
    const entries = destination.kind === "exams" ? exams.data : subjects.data
    const Icon = destination.kind === "exams" ? GraduationCapIcon : BookOpenIcon
    return entries?.length ? (
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-muted/20">
        {entries.map(({ id, title }) => (
          <SettingsRow
            key={id}
            label={title}
            icon={Icon}
            onClick={() =>
              navigate(
                destination.kind === "exams"
                  ? { kind: "exam", examId: id }
                  : {
                      kind: "subject",
                      examId: destination.examId,
                      subjectId: id,
                    }
              )
            }
          />
        ))}
      </div>
    ) : (
      <p className="text-sm text-muted-foreground">
        {destination.kind === "exams"
          ? "There are no examinations in this workspace."
          : "There are no subjects in this examination."}
      </p>
    )
  }

  const scope = settingsScope(destination)!
  if (destination.kind === "exam" && exam.data) {
    return (
      <div className="space-y-5">
        {!destination.section && (
          <>
            <SettingsIdentity
              icon={GraduationCapIcon}
              title={exam.data.exam.title}
              subtitle={exam.data.exam.expectedStartDate}
            />
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-muted/20">
              {examSettingsSections.map((item) => (
                <SettingsRow
                  key={item.key}
                  label={item.label}
                  icon={item.icon}
                  onClick={() =>
                    navigate({ ...destination, section: item.key })
                  }
                />
              ))}
              <SettingsRow
                label="Subjects"
                icon={BookOpenIcon}
                onClick={() =>
                  navigate({ kind: "subjects", examId: destination.examId })
                }
              />
            </div>
          </>
        )}
        <ExamSettingsForm
          key={scope}
          workspaceSlug={workspaceSlug}
          exam={exam.data.exam}
          section={destination.section}
          editable={exam.data.editable}
          scope={scope}
          onDraft={onDraft}
          onSaved={onSaved}
          onSaveFailure={onSaveFailure}
          onInvalid={showInvalidExamSection}
        />
      </div>
    )
  }

  if (destination.kind === "subject" && subject.data) {
    const { subject: detail, editable } = subject.data
    return (
      <div className="space-y-5">
        {!destination.section && (
          <>
            <SettingsIdentity
              icon={BookOpenIcon}
              title={detail.name}
              subtitle={`${detail.chapterCount ?? 0} chapters · ${detail.topicCount ?? 0} topics`}
            />
            <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-muted/20">
              {subjectSettingsSections.map((item) => (
                <SettingsRow
                  key={item.key}
                  label={item.label}
                  icon={item.icon}
                  onClick={() =>
                    navigate({ ...destination, section: item.key })
                  }
                />
              ))}
            </div>
          </>
        )}
        <SubjectSettingsForm
          key={scope}
          workspaceSlug={workspaceSlug}
          subject={detail}
          section={destination.section}
          editable={editable}
          scope={scope}
          onDraft={onDraft}
          onSaved={onSaved}
          onSaveFailure={onSaveFailure}
        />
      </div>
    )
  }
}

export function SettingsRow({
  label,
  icon: Icon,
  onClick,
}: {
  label: string
  icon: React.ComponentType<{ className?: string }>
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full min-w-0 items-center gap-3 px-4 py-3 text-left text-sm font-medium hover:bg-muted/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
      <ChevronRightIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
    </button>
  )
}

function SettingsIdentity({
  title,
  subtitle,
  icon: Icon,
}: {
  title: string
  subtitle?: string | null
  icon: React.ComponentType<{ className?: string }>
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-violet-soft text-brand-violet-ink">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <h2 className="font-heading text-lg font-semibold wrap-anywhere">
          {title}
        </h2>
        {subtitle && (
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        )}
      </div>
    </div>
  )
}
