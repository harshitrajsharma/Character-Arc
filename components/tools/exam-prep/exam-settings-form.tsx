"use client"
import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react"
import type {
  ExamSettingsSection,
  SettingsDraft,
} from "@/components/settings/settings-destination"
import { useRouter } from "next/navigation"
import {
  BotIcon,
  CalendarDaysIcon,
  Clock3Icon,
  EyeIcon,
  FileTextIcon,
  LandmarkIcon,
  TargetIcon,
  UserRoundIcon,
} from "lucide-react"
import { toast } from "sonner"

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
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { createIdempotencyKey } from "@/lib/forms/idempotency-key"
import {
  updateExamSettingsAction,
  type UpdateExamSettingsState,
} from "@/lib/tools/exam-prep/actions/create-actions"
import type { ExamDetail } from "@/lib/tools/definitions/exam-prep/repository"
import { ExamDatePicker } from "./exam-date-picker"

type ExamSettingsDraft = {
  title: string
  summary: string
  targetMarks: string
  targetRank: string
  scheduleStatus: string
  expectedStartDate: string
  expectedEndDate: string
  patternVersion: string
  durationMinutes: string
  totalMarks: string
  correctMarks: string
  incorrectMarks: string
  unansweredMarks: string
  examCode: string
  conductingBody: string
  officialUrl: string
  allowAgentAccess: boolean
  visibility: string
}

export const examSettingsSections = [
  { key: "identity", label: "Core Identity", icon: UserRoundIcon },
  { key: "preparation", label: "Goals & Timeline", icon: TargetIcon },
  { key: "pattern", label: "Paper Pattern", icon: Clock3Icon },
  { key: "reference", label: "Official Source", icon: LandmarkIcon },
  { key: "access", label: "Agent & Privacy", icon: BotIcon },
] as const

const sectionByField: Record<string, ExamSettingsSection> = {
  title: "identity",
  summary: "identity",
  targetMarks: "preparation",
  targetRank: "preparation",
  scheduleStatus: "preparation",
  expectedStartDate: "preparation",
  expectedEndDate: "preparation",
  durationMinutes: "pattern",
  totalMarks: "pattern",
  correctMarks: "pattern",
  incorrectMarks: "pattern",
  unansweredMarks: "pattern",
  examCode: "reference",
  conductingBody: "reference",
  officialUrl: "reference",
  allowAgentAccess: "access",
  visibility: "access",
}

const numericFields = new Set<keyof ExamSettingsDraft>([
  "targetMarks",
  "targetRank",
  "patternVersion",
  "durationMinutes",
  "totalMarks",
  "correctMarks",
  "incorrectMarks",
  "unansweredMarks",
])

function comparableValue(
  field: keyof ExamSettingsDraft,
  value: string | boolean
) {
  if (typeof value === "boolean") return value
  if (field === "title" || field === "summary") return value.trim()
  if (
    numericFields.has(field) &&
    value.trim() &&
    Number.isFinite(Number(value))
  )
    return Number(value)
  return value
}

const initialState: UpdateExamSettingsState = { status: "idle", message: "" }

function toInputValue(value: unknown): string {
  return value === null || value === undefined ? "" : String(value)
}

function toDraft(exam: ExamDetail): ExamSettingsDraft {
  const details = exam
  return {
    title: exam.title,
    summary: exam.summary ?? "",
    targetMarks: toInputValue(details.targetMarks),
    targetRank: toInputValue(details.targetRank),
    scheduleStatus: exam.scheduleStatus.toUpperCase(),
    expectedStartDate: toInputValue(exam.expectedStartDate),
    expectedEndDate: toInputValue(details.expectedEndDate),
    patternVersion: toInputValue(details.patternVersion || 1),
    durationMinutes: toInputValue(details.durationMinutes),
    totalMarks: toInputValue(details.totalMarks),
    correctMarks: toInputValue(details.scoringRules?.correctMarks),
    incorrectMarks: toInputValue(details.scoringRules?.incorrectMarks),
    unansweredMarks: toInputValue(details.scoringRules?.unansweredMarks),
    examCode: toInputValue(details.examCode),
    conductingBody: toInputValue(details.conductingBody),
    officialUrl: toInputValue(details.officialUrl),
    allowAgentAccess: details.allowAgentAccess ?? false,
    visibility: details.visibility?.toUpperCase() || "PRIVATE",
  }
}

export function ExamSettingsForm({
  workspaceSlug,
  exam,
  section,
  editable,
  scope,
  onDraft,
  onSaved,
  onSaveFailure,
  onInvalid,
}: {
  workspaceSlug: string
  exam: ExamDetail
  section?: ExamSettingsSection
  editable: boolean
  scope: string
  onDraft: (draft: SettingsDraft) => void
  onSaved: () => void
  onSaveFailure: () => void
  onInvalid: (section: ExamSettingsSection) => void
}) {
  const router = useRouter()
  const [committed, setCommitted] = useState(() => toDraft(exam))
  const [draft, setDraft] = useState(() => toDraft(exam))
  const [formId] = useState(() => `exam-settings-${exam.id}`)
  const [isAgentAccessConfirmationOpen, setIsAgentAccessConfirmationOpen] =
    useState(false)
  const request = useRef<{ draft: string; key: string } | null>(null)
  const [state, formAction, isPending] = useActionState(
    async (
      previous: UpdateExamSettingsState,
      data: FormData
    ): Promise<UpdateExamSettingsState> => {
      if (!editable) return previous
      const submitted = {
        ...draft,
        title: draft.title.trim(),
        summary: draft.summary.trim(),
      }
      for (const [field, value] of Object.entries(submitted)) {
        data.set(
          field,
          typeof value === "boolean" ? (value ? "on" : "off") : value
        )
      }
      data.set("workspaceSlug", workspaceSlug)
      data.set("examId", exam.id)
      const fingerprint = JSON.stringify(submitted)
      if (request.current?.draft !== fingerprint) {
        request.current = { draft: fingerprint, key: createIdempotencyKey() }
      }
      data.set("idempotencyKey", request.current.key)
      const result = await updateExamSettingsAction(previous, data).catch(
        () => ({
          status: "error" as const,
          message: "Could not save exam settings. Try again.",
        })
      )
      if (result.status === "success") {
        request.current = null
        setCommitted(submitted)
        setDraft(submitted)
      }
      return result
    },
    initialState
  )

  const reset = useCallback(() => setDraft(committed), [committed])
  const dirty = (Object.keys(draft) as Array<keyof ExamSettingsDraft>).some(
    (field) =>
      comparableValue(field, draft[field]) !==
      comparableValue(field, committed[field])
  )
  const problem = draft.title.trim()
    ? undefined
    : "Enter an examination name in Core Identity."
  useEffect(() => {
    onDraft({
      scope,
      formId,
      dirty,
      pending: isPending,
      valid: editable && !problem,
      problem,
      reset,
    })
  }, [scope, formId, dirty, isPending, editable, problem, reset, onDraft])

  useEffect(() => {
    if (state.status === "error") {
      onSaveFailure()
      toast.error(state.message)
      const invalid = Object.keys(state.fieldErrors ?? {}).find(
        (field) => state.fieldErrors?.[field]?.length
      )
      if (invalid && sectionByField[invalid]) onInvalid(sectionByField[invalid])
    }
    if (state.status === "success") {
      toast.success(state.message)
      router.refresh()
      onSaved()
    }
  }, [onInvalid, onSaved, onSaveFailure, router, state])

  function handleChange(field: keyof ExamSettingsDraft) {
    return (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setDraft((current) => ({
        ...current,
        [field]: event.currentTarget.value,
      }))
    }
  }

  function handleAgentAccessChange(checked: boolean) {
    if (checked && !draft.allowAgentAccess) {
      setIsAgentAccessConfirmationOpen(true)
      return
    }
    setDraft((current) => ({ ...current, allowAgentAccess: checked }))
  }

  const errorFor = (field: keyof ExamSettingsDraft) =>
    dirty ? state.fieldErrors?.[field]?.[0] : undefined
  const visibleSection = section
  return (
    <>
      <form
        id={formId}
        action={formAction}
        hidden={!section}
        aria-busy={isPending}
      >
        {dirty && state.status === "error" && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {state.message}
          </p>
        )}
        <fieldset disabled={isPending || !editable} className="min-w-0">
          {visibleSection === "identity" && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  Core Identity
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Name and overview for this preparation roadmap.
                </p>
              </div>

              <div className="space-y-4 rounded-2xl border border-border/60 bg-muted/20 p-5">
                <Field data-invalid={Boolean(errorFor("title"))}>
                  <FieldLabel
                    htmlFor="exam-title"
                    className="text-xs font-semibold"
                  >
                    Exam Name <span className="text-destructive">*</span>
                  </FieldLabel>
                  <Input
                    id="exam-title"
                    name="title"
                    value={draft.title}
                    onChange={handleChange("title")}
                    maxLength={120}
                    className="h-10 rounded-xl border-border/70 bg-background text-sm"
                    aria-invalid={Boolean(errorFor("title"))}
                    required
                  />
                  <FieldError>{errorFor("title")}</FieldError>
                </Field>

                <Field data-invalid={Boolean(errorFor("summary"))}>
                  <FieldLabel
                    htmlFor="exam-summary"
                    className="text-xs font-semibold"
                  >
                    Notes & Context{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </FieldLabel>
                  <Textarea
                    id="exam-summary"
                    name="summary"
                    value={draft.summary}
                    onChange={handleChange("summary")}
                    maxLength={4000}
                    placeholder="Brief notes or reminders for this exam..."
                    className="min-h-[120px] resize-none rounded-xl border-border/70 bg-background text-sm"
                    aria-invalid={Boolean(errorFor("summary"))}
                  />
                  <FieldError>{errorFor("summary")}</FieldError>
                </Field>
              </div>
            </div>
          )}

          {visibleSection === "preparation" && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  Target Score & Timeline
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Define the targets and timeline you are pacing toward.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-border/60 bg-muted/20 p-5">
                  <Field data-invalid={Boolean(errorFor("targetMarks"))}>
                    <FieldLabel
                      htmlFor="target-marks"
                      className="text-xs font-semibold"
                    >
                      Target Score
                    </FieldLabel>
                    <Input
                      id="target-marks"
                      name="targetMarks"
                      type="number"
                      min="0"
                      step="any"
                      placeholder="e.g. 75"
                      value={draft.targetMarks}
                      onChange={handleChange("targetMarks")}
                      className="mt-1 h-10 rounded-xl border-border/70 bg-background text-sm"
                      aria-invalid={Boolean(errorFor("targetMarks"))}
                    />
                    <FieldError>{errorFor("targetMarks")}</FieldError>
                  </Field>
                </div>

                <div className="rounded-2xl border border-border/60 bg-muted/20 p-5">
                  <Field data-invalid={Boolean(errorFor("targetRank"))}>
                    <FieldLabel
                      htmlFor="target-rank"
                      className="text-xs font-semibold"
                    >
                      Target Rank
                    </FieldLabel>
                    <Input
                      id="target-rank"
                      name="targetRank"
                      type="number"
                      min="1"
                      step="1"
                      placeholder="e.g. 500"
                      value={draft.targetRank}
                      onChange={handleChange("targetRank")}
                      className="mt-1 h-10 rounded-xl border-border/70 bg-background text-sm"
                      aria-invalid={Boolean(errorFor("targetRank"))}
                    />
                    <FieldError>{errorFor("targetRank")}</FieldError>
                  </Field>
                </div>
              </div>

              <div className="space-y-4 rounded-2xl border border-border/60 bg-muted/20 p-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <CalendarDaysIcon className="size-4 text-brand-amber-ink" />
                  <span>Exam Timeline & Schedule</span>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field data-invalid={Boolean(errorFor("scheduleStatus"))}>
                    <FieldLabel
                      htmlFor="schedule-status"
                      className="text-xs font-semibold"
                    >
                      Status
                    </FieldLabel>
                    <Select
                      name="scheduleStatus"
                      value={draft.scheduleStatus}
                      onValueChange={(val) =>
                        val &&
                        setDraft((curr) => ({
                          ...curr,
                          scheduleStatus: val,
                        }))
                      }
                    >
                      <SelectTrigger
                        id="schedule-status"
                        className="h-10 w-full rounded-xl border-border/70 bg-background text-xs"
                        aria-invalid={Boolean(errorFor("scheduleStatus"))}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent align="start">
                        <SelectGroup>
                          <SelectItem value="EXPECTED">Expected</SelectItem>
                          <SelectItem value="ANNOUNCED">Announced</SelectItem>
                          <SelectItem value="CONFIRMED">Confirmed</SelectItem>
                          <SelectItem value="POSTPONED">Postponed</SelectItem>
                          <SelectItem value="CANCELLED">Cancelled</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldError>{errorFor("scheduleStatus")}</FieldError>
                  </Field>

                  <Field data-invalid={Boolean(errorFor("expectedStartDate"))}>
                    <FieldLabel
                      htmlFor="start-date"
                      className="text-xs font-semibold"
                    >
                      Preparation Start
                    </FieldLabel>
                    <ExamDatePicker
                      id="start-date"
                      name="expectedStartDate"
                      defaultValue={draft.expectedStartDate}
                      hasError={Boolean(errorFor("expectedStartDate"))}
                      className="h-10 rounded-xl border-border/70 bg-background"
                    />
                    <FieldError>{errorFor("expectedStartDate")}</FieldError>
                  </Field>

                  <Field data-invalid={Boolean(errorFor("expectedEndDate"))}>
                    <FieldLabel
                      htmlFor="end-date"
                      className="text-xs font-semibold"
                    >
                      Expected Exam Date
                    </FieldLabel>
                    <ExamDatePicker
                      id="end-date"
                      name="expectedEndDate"
                      defaultValue={draft.expectedEndDate}
                      hasError={Boolean(errorFor("expectedEndDate"))}
                      className="h-10 rounded-xl border-border/70 bg-background"
                    />
                    <FieldError>{errorFor("expectedEndDate")}</FieldError>
                  </Field>
                </div>
              </div>
            </div>
          )}

          {visibleSection === "pattern" && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  Paper Pattern & Marking Rules
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Structure and scoring scheme for automated evaluation.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-border/60 bg-muted/20 p-4">
                  <Field data-invalid={Boolean(errorFor("durationMinutes"))}>
                    <FieldLabel
                      htmlFor="durationMinutes"
                      className="text-xs font-semibold"
                    >
                      Duration (Minutes)
                    </FieldLabel>
                    <Input
                      id="durationMinutes"
                      name="durationMinutes"
                      type="number"
                      min="1"
                      placeholder="e.g. 180"
                      value={draft.durationMinutes}
                      onChange={handleChange("durationMinutes")}
                      className="mt-1 h-10 rounded-xl border-border/70 bg-background text-sm"
                      aria-invalid={Boolean(errorFor("durationMinutes"))}
                    />
                    <FieldError>{errorFor("durationMinutes")}</FieldError>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Total paper duration in minutes.
                    </p>
                  </Field>
                </div>

                <div className="rounded-2xl border border-border/60 bg-muted/20 p-4">
                  <Field data-invalid={Boolean(errorFor("totalMarks"))}>
                    <FieldLabel
                      htmlFor="totalMarks"
                      className="text-xs font-semibold"
                    >
                      Total Marks
                    </FieldLabel>
                    <Input
                      id="totalMarks"
                      name="totalMarks"
                      type="number"
                      min="1"
                      placeholder="e.g. 100"
                      value={draft.totalMarks}
                      onChange={handleChange("totalMarks")}
                      className="mt-1 h-10 rounded-xl border-border/70 bg-background text-sm"
                      aria-invalid={Boolean(errorFor("totalMarks"))}
                    />
                    <FieldError>{errorFor("totalMarks")}</FieldError>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Total maximum marks of the entire exam.
                    </p>
                  </Field>
                </div>
              </div>

              <div className="space-y-4 rounded-2xl border border-border/60 bg-muted/20 p-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <FileTextIcon className="size-4 text-brand-violet-ink" />
                  <span>Scoring & Marking Breakdown</span>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field data-invalid={Boolean(errorFor("correctMarks"))}>
                    <FieldLabel
                      htmlFor="correct-marks"
                      className="text-xs font-semibold"
                    >
                      Correct Answer (+)
                    </FieldLabel>
                    <Input
                      id="correct-marks"
                      name="correctMarks"
                      type="number"
                      step="any"
                      placeholder="e.g. 4"
                      value={draft.correctMarks}
                      onChange={handleChange("correctMarks")}
                      className="h-10 rounded-xl border-border/70 bg-background text-sm"
                      aria-invalid={Boolean(errorFor("correctMarks"))}
                    />
                    <FieldError>{errorFor("correctMarks")}</FieldError>
                  </Field>

                  <Field data-invalid={Boolean(errorFor("incorrectMarks"))}>
                    <FieldLabel
                      htmlFor="incorrect-marks"
                      className="text-xs font-semibold"
                    >
                      Incorrect Answer (-)
                    </FieldLabel>
                    <Input
                      id="incorrect-marks"
                      name="incorrectMarks"
                      type="number"
                      step="any"
                      max="0"
                      placeholder="e.g. -1"
                      value={draft.incorrectMarks}
                      onChange={handleChange("incorrectMarks")}
                      className="h-10 rounded-xl border-border/70 bg-background text-sm"
                      aria-invalid={Boolean(errorFor("incorrectMarks"))}
                    />
                    <FieldError>{errorFor("incorrectMarks")}</FieldError>
                  </Field>

                  <Field data-invalid={Boolean(errorFor("unansweredMarks"))}>
                    <FieldLabel
                      htmlFor="unanswered-marks"
                      className="text-xs font-semibold"
                    >
                      Unanswered
                    </FieldLabel>
                    <Input
                      id="unanswered-marks"
                      name="unansweredMarks"
                      type="number"
                      step="any"
                      placeholder="e.g. 0"
                      value={draft.unansweredMarks}
                      onChange={handleChange("unansweredMarks")}
                      className="h-10 rounded-xl border-border/70 bg-background text-sm"
                      aria-invalid={Boolean(errorFor("unansweredMarks"))}
                    />
                    <FieldError>{errorFor("unansweredMarks")}</FieldError>
                  </Field>
                </div>
              </div>
            </div>
          )}

          {visibleSection === "reference" && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  Official Reference & Authority
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Authority links and verification details.
                </p>
              </div>

              <div className="space-y-4 rounded-2xl border border-border/60 bg-muted/20 p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel
                      htmlFor="exam-code"
                      className="text-xs font-semibold"
                    >
                      Exam Code{" "}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                    </FieldLabel>
                    <Input
                      id="exam-code"
                      name="examCode"
                      value={draft.examCode}
                      onChange={handleChange("examCode")}
                      maxLength={80}
                      placeholder="e.g. GATE-CS-2027"
                      className="h-10 rounded-xl border-border/70 bg-background text-sm"
                    />
                  </Field>

                  <Field>
                    <FieldLabel
                      htmlFor="conducting-body"
                      className="text-xs font-semibold"
                    >
                      Conducting Body{" "}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                    </FieldLabel>
                    <Input
                      id="conducting-body"
                      name="conductingBody"
                      value={draft.conductingBody}
                      onChange={handleChange("conductingBody")}
                      maxLength={120}
                      placeholder="e.g. IIT Roorkee / NTA"
                      className="h-10 rounded-xl border-border/70 bg-background text-sm"
                    />
                  </Field>
                </div>

                <Field data-invalid={Boolean(errorFor("officialUrl"))}>
                  <FieldLabel
                    htmlFor="official-url"
                    className="text-xs font-semibold"
                  >
                    Official Portal URL
                  </FieldLabel>
                  <Input
                    id="official-url"
                    name="officialUrl"
                    type="url"
                    value={draft.officialUrl}
                    onChange={handleChange("officialUrl")}
                    maxLength={512}
                    placeholder="https://gate2027.iitr.ac.in"
                    className="h-10 rounded-xl border-border/70 bg-background text-sm"
                    aria-invalid={Boolean(errorFor("officialUrl"))}
                  />
                  <FieldError>{errorFor("officialUrl")}</FieldError>
                </Field>
              </div>
            </div>
          )}

          {visibleSection === "access" && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h2 className="font-heading text-lg font-semibold text-foreground">
                  Agent Access & Privacy
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Control how connected AI assistants and workspace members
                  interact with this roadmap.
                </p>
              </div>

              <div className="divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/60 bg-muted/20">
                <div className="flex items-start justify-between gap-4 p-5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <BotIcon className="size-4 text-brand-cyan-ink" />
                      <p className="text-sm font-semibold text-foreground">
                        MCP Agent Access
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Allow connected AI assistants (Claude, Cursor, ChatGPT) to
                      read topics and log study progress.
                    </p>
                  </div>
                  <Switch
                    id="agent-access"
                    checked={draft.allowAgentAccess}
                    onCheckedChange={handleAgentAccessChange}
                  />
                  <input
                    type="hidden"
                    name="allowAgentAccess"
                    value={draft.allowAgentAccess ? "on" : "off"}
                  />
                </div>

                <div className="flex items-center justify-between gap-4 p-5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <EyeIcon className="size-4 text-muted-foreground" />
                      <p className="text-sm font-semibold text-foreground">
                        Workspace Visibility
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Who in this workspace can view this exam roadmap.
                    </p>
                  </div>
                  <Select
                    name="visibility"
                    value={draft.visibility}
                    onValueChange={(val) =>
                      val && setDraft((curr) => ({ ...curr, visibility: val }))
                    }
                  >
                    <SelectTrigger
                      id="exam-visibility"
                      className="h-9 w-36 rounded-xl border-border/70 bg-background text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="end">
                      <SelectGroup>
                        <SelectItem value="PRIVATE">Private</SelectItem>
                        <SelectItem value="WORKSPACE">Workspace</SelectItem>
                        <SelectItem value="PUBLIC">Public</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}
        </fieldset>
      </form>

      {/* Agent Access Confirmation */}
      <AlertDialog
        open={isAgentAccessConfirmationOpen}
        onOpenChange={setIsAgentAccessConfirmationOpen}
      >
        <AlertDialogContent className="rounded-3xl p-6">
          <AlertDialogHeader>
            <AlertDialogTitle>Enable Agent Access?</AlertDialogTitle>
            <AlertDialogDescription>
              Authorized AI assistants can read this exam plan, inspect
              chapters, and record practice attempts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">
              Not Now
            </AlertDialogCancel>
            <AlertDialogAction
              className="rounded-full"
              onClick={() => {
                setDraft((curr) => ({ ...curr, allowAgentAccess: true }))
                setIsAgentAccessConfirmationOpen(false)
              }}
            >
              Enable Access
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
