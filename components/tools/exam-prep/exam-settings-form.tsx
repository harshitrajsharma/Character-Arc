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
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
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

export const scheduleStatusLabels: Record<string, string> = {
  EXPECTED: "Expected",
  ANNOUNCED: "Announced",
  CONFIRMED: "Confirmed",
  POSTPONED: "Postponed",
  CANCELLED: "Cancelled",
}

export const visibilityLabels: Record<string, string> = {
  PRIVATE: "Private",
  WORKSPACE: "Workspace",
  PUBLIC: "Public",
}

const sectionByField: Record<keyof ExamSettingsDraft, ExamSettingsSection> = {
  title: "identity",
  summary: "identity",
  targetMarks: "preparation",
  targetRank: "preparation",
  scheduleStatus: "preparation",
  expectedStartDate: "preparation",
  expectedEndDate: "preparation",
  patternVersion: "pattern",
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

const focusIdByField: Record<keyof ExamSettingsDraft, string> = {
  title: "exam-title",
  summary: "exam-summary",
  targetMarks: "target-marks",
  targetRank: "target-rank",
  scheduleStatus: "schedule-status",
  expectedStartDate: "start-date",
  expectedEndDate: "end-date",
  patternVersion: "durationMinutes",
  durationMinutes: "durationMinutes",
  totalMarks: "totalMarks",
  correctMarks: "correct-marks",
  incorrectMarks: "incorrect-marks",
  unansweredMarks: "unanswered-marks",
  examCode: "exam-code",
  conductingBody: "conducting-body",
  officialUrl: "official-url",
  allowAgentAccess: "agent-access",
  visibility: "exam-visibility",
}

const fieldsBySection: Record<
  ExamSettingsSection,
  readonly (keyof ExamSettingsDraft)[]
> = {
  identity: ["title", "summary"],
  preparation: [
    "targetMarks",
    "targetRank",
    "scheduleStatus",
    "expectedStartDate",
    "expectedEndDate",
  ],
  pattern: [
    "patternVersion",
    "durationMinutes",
    "totalMarks",
    "correctMarks",
    "incorrectMarks",
    "unansweredMarks",
  ],
  reference: ["examCode", "conductingBody", "officialUrl"],
  access: ["allowAgentAccess", "visibility"],
}

const trimmedFields = new Set<keyof ExamSettingsDraft>([
  "title",
  "summary",
  "examCode",
  "conductingBody",
  "officialUrl",
])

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
  if (trimmedFields.has(field)) return value.trim()
  if (
    numericFields.has(field) &&
    value.trim() &&
    Number.isFinite(Number(value))
  ) {
    return Number(value)
  }
  return value
}

const initialState: UpdateExamSettingsState = { status: "idle", message: "" }

function toInputValue(value: unknown): string {
  return value === null || value === undefined ? "" : String(value)
}

function toDraft(exam: ExamDetail): ExamSettingsDraft {
  return {
    title: exam.title,
    summary: exam.summary ?? "",
    targetMarks: toInputValue(exam.targetMarks),
    targetRank: toInputValue(exam.targetRank),
    scheduleStatus: exam.scheduleStatus.toUpperCase(),
    expectedStartDate: toInputValue(exam.expectedStartDate),
    expectedEndDate: toInputValue(exam.expectedEndDate),
    patternVersion: toInputValue(exam.patternVersion || 1),
    durationMinutes: toInputValue(exam.durationMinutes),
    totalMarks: toInputValue(exam.totalMarks),
    correctMarks: toInputValue(exam.scoringRules?.correctMarks),
    incorrectMarks: toInputValue(exam.scoringRules?.incorrectMarks),
    unansweredMarks: toInputValue(exam.scoringRules?.unansweredMarks),
    examCode: toInputValue(exam.examCode),
    conductingBody: toInputValue(exam.conductingBody),
    officialUrl: toInputValue(exam.officialUrl),
    allowAgentAccess: exam.allowAgentAccess ?? false,
    visibility: exam.visibility?.toUpperCase() || "PRIVATE",
  }
}

function normalizeSubmittedDraft(draft: ExamSettingsDraft): ExamSettingsDraft {
  return {
    ...draft,
    title: draft.title.trim(),
    summary: draft.summary.trim(),
    examCode: draft.examCode.trim(),
    conductingBody: draft.conductingBody.trim(),
    officialUrl: draft.officialUrl.trim(),
  }
}

export function ExamSettingsForm({
  workspaceSlug,
  exam,
  initialSection,
  editable,
  scope,
  onDraft,
  onSaved,
  onSaveFailure,
  onInvalid,
}: {
  workspaceSlug: string
  exam: ExamDetail
  initialSection?: ExamSettingsSection
  editable: boolean
  scope: string
  onDraft: (draft: SettingsDraft) => void
  onSaved: () => void
  onSaveFailure: () => void
  onInvalid?: (section: ExamSettingsSection) => void
}) {
  const router = useRouter()
  const [committed, setCommitted] = useState(() => toDraft(exam))
  const [draft, setDraft] = useState(() => toDraft(exam))
  const [openSections, setOpenSections] = useState<ExamSettingsSection[]>(() =>
    initialSection ? [initialSection] : []
  )
  const [prevInitialSection, setPrevInitialSection] = useState(initialSection)
  if (prevInitialSection !== initialSection) {
    setPrevInitialSection(initialSection)
    if (initialSection && !openSections.includes(initialSection)) {
      setOpenSections((current) => [...current, initialSection])
    }
  }

  const [formId] = useState(() => `exam-settings-${exam.id}`)
  const [isAgentAccessConfirmationOpen, setIsAgentAccessConfirmationOpen] =
    useState(false)
  const request = useRef<{ draft: string; key: string } | null>(null)
  const pendingFocusId = useRef<string | null>(null)

  const [state, formAction, isPending] = useActionState(
    async (
      previous: UpdateExamSettingsState,
      data: FormData
    ): Promise<UpdateExamSettingsState> => {
      if (!editable) return previous
      const submitted = normalizeSubmittedDraft(draft)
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
        (): UpdateExamSettingsState => ({
          status: "error",
          message: "Could not save exam settings. Try again.",
        })
      )
      if (result.status === "success") {
        request.current = null
        setCommitted(submitted)
        setDraft(submitted)
      } else if (result.status === "error") {
        const invalidField = (
          Object.keys(result.fieldErrors ?? {}) as Array<keyof ExamSettingsDraft>
        ).find((field) => result.fieldErrors?.[field]?.length)
        const targetSection = invalidField
          ? sectionByField[invalidField]
          : undefined
        if (targetSection) {
          setOpenSections((current) =>
            current.includes(targetSection)
              ? current
              : [...current, targetSection]
          )
        }
        if (invalidField) {
          pendingFocusId.current = focusIdByField[invalidField]
        }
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
  const dateRangeError =
    draft.expectedStartDate &&
    draft.expectedEndDate &&
    draft.expectedEndDate < draft.expectedStartDate
      ? "Window end date cannot be earlier than the expected exam date."
      : undefined
  const problem = !draft.title.trim()
    ? "Enter an examination name in Core Identity."
    : dateRangeError
      ? "Window end date cannot be earlier than the expected exam date in Goals & Timeline."
      : undefined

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

  const handledState = useRef(state)
  useEffect(() => {
    if (handledState.current === state) return
    handledState.current = state
    if (state.status === "error") {
      onSaveFailure()
      toast.error(state.message)
      const invalidField = (
        Object.keys(state.fieldErrors ?? {}) as Array<keyof ExamSettingsDraft>
      ).find((field) => state.fieldErrors?.[field]?.length)
      const targetSection = invalidField
        ? sectionByField[invalidField]
        : undefined
      if (targetSection) {
        onInvalid?.(targetSection)
      }
    } else if (state.status === "success") {
      pendingFocusId.current = null
      toast.success(state.message)
      router.refresh()
      onSaved()
    }
  }, [onInvalid, onSaved, onSaveFailure, router, state])

  useEffect(() => {
    const focusId = pendingFocusId.current
    if (!focusId || isPending) return
    let cancelled = false
    let attempts = 0
    const tryFocus = () => {
      if (cancelled) return
      const target = document.getElementById(focusId)
      if (target instanceof HTMLElement && !target.matches(":disabled")) {
        pendingFocusId.current = null
        target.scrollIntoView({ block: "center", behavior: "smooth" })
        target.focus({ preventScroll: true })
        return
      }
      if (attempts < 12) {
        attempts += 1
        window.requestAnimationFrame(tryFocus)
      }
    }
    const frame = window.requestAnimationFrame(tryFocus)
    return () => {
      cancelled = true
      window.cancelAnimationFrame(frame)
    }
  }, [openSections, isPending, state])

  function updateField<K extends keyof ExamSettingsDraft>(
    field: K,
    value: ExamSettingsDraft[K]
  ) {
    setDraft((current) => ({
      ...current,
      [field]: value,
    }))
  }

  function handleChange(field: keyof ExamSettingsDraft) {
    return (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const nextValue = event.currentTarget.value
      setDraft((current) => ({
        ...current,
        [field]: nextValue,
      }))
    }
  }

  function handleAgentAccessChange(checked: boolean) {
    if (checked && !draft.allowAgentAccess) {
      setIsAgentAccessConfirmationOpen(true)
      return
    }
    updateField("allowAgentAccess", checked)
  }

  const errorFor = (field: keyof ExamSettingsDraft) => {
    if (field === "expectedEndDate" && dateRangeError) return dateRangeError
    return dirty ? state.fieldErrors?.[field]?.[0] : undefined
  }

  const isSectionDirty = (sectionKey: ExamSettingsSection) =>
    fieldsBySection[sectionKey].some(
      (field) =>
        comparableValue(field, draft[field]) !==
        comparableValue(field, committed[field])
    )

  const hasSectionError = (sectionKey: ExamSettingsSection) =>
    fieldsBySection[sectionKey].some((field) => Boolean(errorFor(field)))

  return (
    <>
      <form id={formId} action={formAction} aria-busy={isPending}>
        {dirty && state.status === "error" && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {state.message}
          </p>
        )}

        <Accordion
          multiple
          value={openSections}
          onValueChange={(next) =>
            setOpenSections(next as ExamSettingsSection[])
          }
          className="rounded-2xl border border-border bg-muted/20"
        >
          {examSettingsSections.map((item) => {
            const Icon = item.icon
            const sectionError = hasSectionError(item.key)
            const sectionDirty = isSectionDirty(item.key)
            return (
              <AccordionItem key={item.key} value={item.key}>
                <AccordionTrigger className="cursor-pointer items-center gap-3 px-4 py-3 text-sm font-medium transition-colors hover:bg-muted/70 hover:no-underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring min-h-12">
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <Icon
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                    <span className="min-w-0 truncate">{item.label}</span>
                  </span>
                  {sectionError ? (
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full bg-destructive"
                    />
                  ) : sectionDirty ? (
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full bg-brand-violet"
                    />
                  ) : null}
                </AccordionTrigger>

                <AccordionContent className="pt-1 pb-5">
                  <fieldset
                    disabled={isPending || !editable}
                    className="min-w-0 space-y-4 border-t border-border/50 pt-4"
                  >
                    {item.key === "identity" && (
                      <>
                        <p className="text-xs text-muted-foreground">
                          Name and overview for this preparation roadmap.
                        </p>
                        <div className="space-y-4">
                          <Field data-invalid={Boolean(errorFor("title"))}>
                            <FieldLabel
                              htmlFor="exam-title"
                              className="text-xs font-semibold"
                            >
                              Exam Name{" "}
                              <span className="text-destructive">*</span>
                            </FieldLabel>
                            <Input
                              id="exam-title"
                              name="title"
                              value={draft.title}
                              onChange={handleChange("title")}
                              placeholder="Enter the name of your exam"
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
                              Notes &amp; Context{" "}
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
                              className="min-h-[112px] resize-none rounded-xl border-border/70 bg-background text-sm"
                              aria-invalid={Boolean(errorFor("summary"))}
                            />
                            <FieldError>{errorFor("summary")}</FieldError>
                          </Field>
                        </div>
                      </>
                    )}

                    {item.key === "preparation" && (
                      <>
                        <p className="text-xs text-muted-foreground">
                          Define the score targets and exam dates you are pacing
                          toward.
                        </p>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field
                            data-invalid={Boolean(errorFor("targetMarks"))}
                          >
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
                              className="h-10 rounded-xl border-border/70 bg-background text-sm"
                              aria-invalid={Boolean(errorFor("targetMarks"))}
                            />
                            <FieldError>{errorFor("targetMarks")}</FieldError>
                          </Field>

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
                              className="h-10 rounded-xl border-border/70 bg-background text-sm"
                              aria-invalid={Boolean(errorFor("targetRank"))}
                            />
                            <FieldError>{errorFor("targetRank")}</FieldError>
                          </Field>
                        </div>

                        <div className="space-y-3 border-t border-border/50 pt-4">
                          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <CalendarDaysIcon
                              aria-hidden="true"
                              className="size-4 text-brand-amber-ink"
                            />
                            <span>Exam Timeline &amp; Schedule</span>
                          </div>

                          <div className="space-y-4">
                            <Field
                              data-invalid={Boolean(errorFor("scheduleStatus"))}
                              className="sm:max-w-xs"
                            >
                              <FieldLabel
                                htmlFor="schedule-status"
                                className="text-xs font-semibold"
                              >
                                Schedule Status
                              </FieldLabel>
                              <Select
                                name="scheduleStatus"
                                value={draft.scheduleStatus}
                                onValueChange={(val) =>
                                  val && updateField("scheduleStatus", val)
                                }
                              >
                                <SelectTrigger
                                  id="schedule-status"
                                  className="h-10 w-full rounded-xl border-border/70 bg-background text-xs"
                                  aria-invalid={Boolean(
                                    errorFor("scheduleStatus")
                                  )}
                                >
                                  <SelectValue>
                                    {(value: string | null) =>
                                      value
                                        ? (scheduleStatusLabels[value] ?? value)
                                        : "Expected"
                                    }
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent align="start">
                                  <SelectGroup>
                                    <SelectItem value="EXPECTED">
                                      Expected
                                    </SelectItem>
                                    <SelectItem value="ANNOUNCED">
                                      Announced
                                    </SelectItem>
                                    <SelectItem value="CONFIRMED">
                                      Confirmed
                                    </SelectItem>
                                    <SelectItem value="POSTPONED">
                                      Postponed
                                    </SelectItem>
                                    <SelectItem value="CANCELLED">
                                      Cancelled
                                    </SelectItem>
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                              <FieldError>
                                {errorFor("scheduleStatus")}
                              </FieldError>
                            </Field>

                            <div className="grid gap-4 sm:grid-cols-2">
                              <Field
                                data-invalid={Boolean(
                                  errorFor("expectedStartDate")
                                )}
                              >
                                <FieldLabel
                                  htmlFor="start-date"
                                  className="text-xs font-semibold"
                                >
                                  Expected Exam Date
                                </FieldLabel>
                                <ExamDatePicker
                                  id="start-date"
                                  name="expectedStartDate"
                                  value={draft.expectedStartDate}
                                  onValueChange={(next) =>
                                    updateField("expectedStartDate", next)
                                  }
                                  placeholder="Select exam date"
                                  hasError={Boolean(
                                    errorFor("expectedStartDate")
                                  )}
                                  className="h-10 rounded-xl border-border/70 bg-background"
                                />
                                <FieldError>
                                  {errorFor("expectedStartDate")}
                                </FieldError>
                              </Field>

                              <Field
                                data-invalid={Boolean(
                                  errorFor("expectedEndDate")
                                )}
                              >
                                <FieldLabel
                                  htmlFor="end-date"
                                  className="text-xs font-semibold"
                                >
                                  Exam Window End{" "}
                                  <span className="font-normal text-muted-foreground">
                                    (optional)
                                  </span>
                                </FieldLabel>
                                <ExamDatePicker
                                  id="end-date"
                                  name="expectedEndDate"
                                  value={draft.expectedEndDate}
                                  onValueChange={(next) =>
                                    updateField("expectedEndDate", next)
                                  }
                                  placeholder="Select end date"
                                  hasError={Boolean(
                                    errorFor("expectedEndDate")
                                  )}
                                  className="h-10 rounded-xl border-border/70 bg-background"
                                />
                                <FieldError>
                                  {errorFor("expectedEndDate")}
                                </FieldError>
                              </Field>
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    {item.key === "pattern" && (
                      <>
                        <p className="text-xs text-muted-foreground">
                          Structure and scoring scheme for automated evaluation.
                        </p>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field
                            data-invalid={Boolean(errorFor("durationMinutes"))}
                          >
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
                              className="h-10 rounded-xl border-border/70 bg-background text-sm"
                              aria-invalid={Boolean(
                                errorFor("durationMinutes")
                              )}
                            />
                            <FieldError>
                              {errorFor("durationMinutes")}
                            </FieldError>
                            <p className="text-[11px] text-muted-foreground">
                              Total paper duration in minutes.
                            </p>
                          </Field>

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
                              step="any"
                              placeholder="e.g. 100"
                              value={draft.totalMarks}
                              onChange={handleChange("totalMarks")}
                              className="h-10 rounded-xl border-border/70 bg-background text-sm"
                              aria-invalid={Boolean(errorFor("totalMarks"))}
                            />
                            <FieldError>{errorFor("totalMarks")}</FieldError>
                            <p className="text-[11px] text-muted-foreground">
                              Total maximum marks of the entire exam.
                            </p>
                          </Field>
                        </div>

                        <div className="space-y-3 border-t border-border/50 pt-4">
                          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <FileTextIcon
                              aria-hidden="true"
                              className="size-4 text-brand-violet-ink"
                            />
                            <span>Scoring &amp; Marking Breakdown</span>
                          </div>

                          <div className="grid gap-4 sm:grid-cols-3">
                            <Field
                              data-invalid={Boolean(errorFor("correctMarks"))}
                            >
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
                              <FieldError>
                                {errorFor("correctMarks")}
                              </FieldError>
                            </Field>

                            <Field
                              data-invalid={Boolean(errorFor("incorrectMarks"))}
                            >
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
                                aria-invalid={Boolean(
                                  errorFor("incorrectMarks")
                                )}
                              />
                              <FieldError>
                                {errorFor("incorrectMarks")}
                              </FieldError>
                            </Field>

                            <Field
                              data-invalid={Boolean(
                                errorFor("unansweredMarks")
                              )}
                            >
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
                                aria-invalid={Boolean(
                                  errorFor("unansweredMarks")
                                )}
                              />
                              <FieldError>
                                {errorFor("unansweredMarks")}
                              </FieldError>
                            </Field>
                          </div>
                        </div>
                      </>
                    )}

                    {item.key === "reference" && (
                      <>
                        <p className="text-xs text-muted-foreground">
                          Authority links and verification details.
                        </p>

                        <div className="space-y-4">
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
                                placeholder="Enter official exam code or paper ID"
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
                                placeholder="Enter conducting body or exam board"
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
                              placeholder="Enter official portal URL (https://...)"
                              className="h-10 rounded-xl border-border/70 bg-background text-sm"
                              aria-invalid={Boolean(errorFor("officialUrl"))}
                            />
                            <FieldError>{errorFor("officialUrl")}</FieldError>
                          </Field>
                        </div>
                      </>
                    )}

                    {item.key === "access" && (
                      <>
                        <p className="text-xs text-muted-foreground">
                          Control how connected AI assistants and workspace
                          members interact with this roadmap.
                        </p>

                        <div className="divide-y divide-border/50">
                          <div className="flex items-start justify-between gap-4 pb-4">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2">
                                <BotIcon
                                  aria-hidden="true"
                                  className="size-4 text-brand-cyan-ink"
                                />
                                <p className="text-sm font-semibold text-foreground">
                                  MCP Agent Access
                                </p>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                Allow connected AI assistants (Claude, Cursor,
                                ChatGPT) to read topics and log study progress.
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

                          <div className="flex flex-wrap items-center justify-between gap-4 pt-4">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2">
                                <EyeIcon
                                  aria-hidden="true"
                                  className="size-4 text-muted-foreground"
                                />
                                <p className="text-sm font-semibold text-foreground">
                                  Workspace Visibility
                                </p>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                Who in this workspace can view this exam
                                roadmap.
                              </p>
                            </div>
                            <Select
                              name="visibility"
                              value={draft.visibility}
                              onValueChange={(val) =>
                                val && updateField("visibility", val)
                              }
                            >
                              <SelectTrigger
                                id="exam-visibility"
                                className="h-9 w-36 rounded-xl border-border/70 bg-background text-xs"
                              >
                                <SelectValue>
                                  {(value: string | null) =>
                                    value
                                      ? (visibilityLabels[value] ?? value)
                                      : "Private"
                                  }
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent align="end">
                                <SelectGroup>
                                  <SelectItem value="PRIVATE">Private</SelectItem>
                                  <SelectItem value="WORKSPACE">
                                    Workspace
                                  </SelectItem>
                                  <SelectItem value="PUBLIC">Public</SelectItem>
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                      </>
                    )}
                  </fieldset>
                </AccordionContent>
              </AccordionItem>
            )
          })}
        </Accordion>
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
                updateField("allowAgentAccess", true)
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
