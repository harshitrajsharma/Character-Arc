"use client"

import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react"
import type {
  SubjectSettingsSection,
  SettingsDraft,
} from "@/components/settings/settings-destination"
import { useRouter } from "next/navigation"
import {
  ClipboardCheckIcon,
  HelpCircleIcon,
  RefreshCwIcon,
  TargetIcon,
} from "lucide-react"
import { toast } from "sonner"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  updateSubjectSettingsAction,
  type UpdateSubjectSettingsState,
} from "@/lib/tools/exam-prep/actions/subject-actions"
import {
  normalizeSubjectProgressPolicy,
  type SubjectProgressPolicy,
} from "@/lib/tools/exam-prep/progress/policy"
import type { SubjectWithRelations } from "@/types/progressapp/domain"
import { ProgressCalculatorExplainer } from "./progress-calculator-explainer"

const initialState: UpdateSubjectSettingsState = { status: "idle" }

export type PolicyField = keyof SubjectProgressPolicy
export type PolicyDraft = Record<PolicyField, string>

const policyFields: PolicyField[] = [
  "revisionTarget",
  "practiceTarget",
  "highYieldRevisionTarget",
  "highYieldPracticeTarget",
  "chapterTestTarget",
  "subjectTestTarget",
]

export const subjectSettingsSections = [
  { key: "standard", label: "Standard Topics", icon: TargetIcon },
  { key: "high-yield", label: "High-Yield Focus", icon: RefreshCwIcon },
  { key: "tests", label: "Testing Rules", icon: ClipboardCheckIcon },
  { key: "explainer", label: "Algorithm & Logic", icon: HelpCircleIcon },
] as const

const sectionByField: Record<PolicyField, SubjectSettingsSection> = {
  revisionTarget: "standard",
  practiceTarget: "standard",
  highYieldRevisionTarget: "high-yield",
  highYieldPracticeTarget: "high-yield",
  chapterTestTarget: "tests",
  subjectTestTarget: "tests",
}

const focusIdByField: Record<PolicyField, string> = {
  revisionTarget: "revision-target",
  practiceTarget: "practice-target",
  highYieldRevisionTarget: "high-yield-revision-target",
  highYieldPracticeTarget: "high-yield-practice-target",
  chapterTestTarget: "chapter-test-target",
  subjectTestTarget: "subject-test-target",
}

const fieldsBySection: Record<SubjectSettingsSection, readonly PolicyField[]> =
  {
    standard: ["revisionTarget", "practiceTarget"],
    "high-yield": ["highYieldRevisionTarget", "highYieldPracticeTarget"],
    tests: ["chapterTestTarget", "subjectTestTarget"],
    explainer: [],
  }

export function SubjectSettingsForm({
  workspaceSlug,
  subject,
  initialSection,
  editable,
  scope,
  onDraft,
  onSaved,
  onSaveFailure,
}: {
  workspaceSlug: string
  subject: SubjectWithRelations
  initialSection?: SubjectSettingsSection
  editable: boolean
  scope: string
  onDraft: (draft: SettingsDraft) => void
  onSaved: () => void
  onSaveFailure: () => void
}) {
  const router = useRouter()
  const initialPolicy = normalizeSubjectProgressPolicy(subject.progressPolicy)
  const [committed, setCommitted] = useState(() => policyToDraft(initialPolicy))
  const [draft, setDraft] = useState(() => policyToDraft(initialPolicy))
  const [feedback, setFeedback] = useState<
    Partial<Record<PolicyField, string>>
  >({})
  const [openSections, setOpenSections] = useState<SubjectSettingsSection[]>(
    () => (initialSection ? [initialSection] : [])
  )
  const [prevInitialSection, setPrevInitialSection] = useState(initialSection)
  if (prevInitialSection !== initialSection) {
    setPrevInitialSection(initialSection)
    if (initialSection && !openSections.includes(initialSection)) {
      setOpenSections((current) => [...current, initialSection])
    }
  }

  const [formId] = useState(() => `subject-settings-${subject.id}`)
  const [focusTick, setFocusTick] = useState(0)
  const pendingFocusId = useRef<string | null>(null)

  const revealInvalidField = useCallback((field: PolicyField) => {
    const { section: targetSection, focusId } = getSubjectFieldLocation(field)
    setOpenSections((current) =>
      current.includes(targetSection) ? current : [...current, targetSection]
    )
    pendingFocusId.current = focusId
    setFocusTick((count) => count + 1)
  }, [])

  const previewPolicy = draftToPolicy(draft, initialPolicy)
  const clientErrors = getClientErrors(draft)
  const invalidField = policyFields.find((field) => clientErrors[field])
  const valid = editable && !invalidField
  const problem = invalidField
    ? `${invalidField.startsWith("highYield") ? "High-Yield Focus" : invalidField.endsWith("TestTarget") ? "Testing Rules" : "Standard Topics"} needs attention. ${clientErrors[invalidField]}`
    : undefined
  const dirty = policyFields.some(
    (field) =>
      draft[field].trim() === "" ||
      Number(draft[field]) !== Number(committed[field])
  )

  const [state, formAction, isPending] = useActionState(
    async (
      previous: UpdateSubjectSettingsState,
      data: FormData
    ): Promise<UpdateSubjectSettingsState> => {
      if (!editable) return previous
      if (invalidField) {
        revealInvalidField(invalidField)
        return previous
      }
      data.set("workspaceSlug", workspaceSlug)
      data.set("subjectId", subject.id)
      for (const field of policyFields) data.set(field, draft[field])
      const result = await updateSubjectSettingsAction(previous, data).catch(
        (): UpdateSubjectSettingsState => ({
          status: "error",
          message: "Could not save subject settings. Try again.",
        })
      )
      if (result.status === "success") {
        const submitted = policyToDraft(draftToPolicy(draft, initialPolicy))
        setCommitted(submitted)
        setDraft(submitted)
        setFeedback({})
      } else if (result.status === "error") {
        const serverInvalidField = policyFields.find(
          (field) => result.fieldErrors?.[field]?.length
        )
        if (serverInvalidField) {
          revealInvalidField(serverInvalidField)
        }
      }
      return result
    },
    initialState
  )

  const reset = useCallback(() => {
    setDraft(committed)
    setFeedback({})
  }, [committed])

  useEffect(() => {
    onDraft({ scope, formId, dirty, pending: isPending, valid, problem, reset })
  }, [scope, formId, dirty, isPending, valid, problem, reset, onDraft])

  const handledState = useRef(state)
  useEffect(() => {
    if (handledState.current === state) return
    handledState.current = state
    if (state.status === "error") {
      onSaveFailure()
      toast.error(
        state.message ?? "Could not save subject settings. Try again."
      )
    } else if (state.status === "success") {
      pendingFocusId.current = null
      toast.success(state.message ?? "Subject progress rules updated.")
      router.refresh()
      onSaved()
    }
  }, [onSaved, onSaveFailure, router, state])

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
        if (typeof target.scrollIntoView === "function") {
          target.scrollIntoView({ block: "center", behavior: "smooth" })
        }
        target.focus({ preventScroll: true })
        return
      }
      if (attempts < 12) {
        attempts += 1
        window.requestAnimationFrame(tryFocus)
      } else {
        pendingFocusId.current = null
      }
    }
    const frame = window.requestAnimationFrame(tryFocus)
    return () => {
      cancelled = true
      window.cancelAnimationFrame(frame)
    }
  }, [openSections, isPending, state, focusTick])

  function handleValueChange(name: PolicyField) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      const edit = applySubjectPolicyEdit(
        draft,
        feedback,
        name,
        event.currentTarget.value
      )
      setDraft(edit.nextDraft)
      setFeedback(edit.nextFeedback)
      if (edit.newlyInvalidSections.length > 0) {
        setOpenSections((current) => {
          const missing = edit.newlyInvalidSections.filter(
            (sectionKey) => !current.includes(sectionKey)
          )
          return missing.length > 0 ? [...current, ...missing] : current
        })
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (!editable) {
      event.preventDefault()
      return
    }
    if (invalidField) {
      event.preventDefault()
      revealInvalidField(invalidField)
    }
  }

  function handleInvalid(event: FormEvent<HTMLFormElement>) {
    const target = event.target
    if (!(target instanceof HTMLElement)) return
    const field = policyFields.find((key) => focusIdByField[key] === target.id)
    if (field) {
      revealInvalidField(field)
    } else if (invalidField) {
      revealInvalidField(invalidField)
    }
  }

  function errorFor(name: PolicyField) {
    return (
      feedback[name] ??
      clientErrors[name] ??
      (dirty ? state.fieldErrors?.[name]?.[0] : undefined)
    )
  }

  const isSectionDirty = (sectionKey: SubjectSettingsSection) =>
    fieldsBySection[sectionKey].some(
      (field) =>
        draft[field].trim() === "" ||
        Number(draft[field]) !== Number(committed[field])
    )

  const hasSectionError = (sectionKey: SubjectSettingsSection) =>
    fieldsBySection[sectionKey].some((field) => Boolean(errorFor(field)))

  return (
    <form
      id={formId}
      action={formAction}
      onSubmit={handleSubmit}
      onInvalid={handleInvalid}
      aria-busy={isPending}
    >
      {dirty && state.status === "error" && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {state.message}
        </p>
      )}

      <Accordion
        multiple
        value={openSections}
        onValueChange={(next) =>
          setOpenSections(next as SubjectSettingsSection[])
        }
        className="rounded-2xl border border-border bg-muted/20"
      >
        {subjectSettingsSections.map((item) => {
          const Icon = item.icon
          const sectionError = hasSectionError(item.key)
          const sectionDirty = isSectionDirty(item.key)
          const summary = subjectSectionSummary(item.key, draft)
          return (
            <AccordionItem key={item.key} value={item.key}>
              <AccordionTrigger className="min-h-12 cursor-pointer items-center gap-3 px-4 py-3 text-sm font-medium transition-colors hover:bg-muted/70 hover:no-underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <Icon
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                    <span className="min-w-0 truncate">{item.label}</span>
                    <span className="min-w-0 text-xs leading-snug font-normal text-muted-foreground">
                      {summary}
                    </span>
                  </span>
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
                  {item.key === "standard" && (
                    <>
                      <p className="text-xs text-muted-foreground">
                        The baseline repetitions required to consider normal
                        topics completed.
                      </p>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field data-invalid={Boolean(errorFor("revisionTarget"))}>
                          <FieldLabel
                            htmlFor="revision-target"
                            className="text-xs font-semibold"
                          >
                            Revisions per Topic
                          </FieldLabel>
                          <Input
                            id="revision-target"
                            name="revisionTarget"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={100}
                            step={1}
                            value={draft.revisionTarget}
                            onChange={handleValueChange("revisionTarget")}
                            className="h-10 rounded-xl border-border/70 bg-background text-sm"
                            aria-invalid={Boolean(errorFor("revisionTarget"))}
                            required
                          />
                          <FieldError>{errorFor("revisionTarget")}</FieldError>
                          <p className="text-[11px] text-muted-foreground">
                            Required topic review passes.
                          </p>
                        </Field>

                        <Field data-invalid={Boolean(errorFor("practiceTarget"))}>
                          <FieldLabel
                            htmlFor="practice-target"
                            className="text-xs font-semibold"
                          >
                            Practice Sessions
                          </FieldLabel>
                          <Input
                            id="practice-target"
                            name="practiceTarget"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={100}
                            step={1}
                            value={draft.practiceTarget}
                            onChange={handleValueChange("practiceTarget")}
                            className="h-10 rounded-xl border-border/70 bg-background text-sm"
                            aria-invalid={Boolean(errorFor("practiceTarget"))}
                            required
                          />
                          <FieldError>{errorFor("practiceTarget")}</FieldError>
                          <p className="text-[11px] text-muted-foreground">
                            Required problem-solving sets.
                          </p>
                        </Field>
                      </div>
                    </>
                  )}

                  {item.key === "high-yield" && (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Elevated revision thresholds for topics with highest
                        exam weightage.
                      </p>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field
                          data-invalid={Boolean(
                            errorFor("highYieldRevisionTarget")
                          )}
                        >
                          <FieldLabel
                            htmlFor="high-yield-revision-target"
                            className="text-xs font-semibold"
                          >
                            High-Yield Revisions
                          </FieldLabel>
                          <Input
                            id="high-yield-revision-target"
                            name="highYieldRevisionTarget"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={100}
                            step={1}
                            value={draft.highYieldRevisionTarget}
                            onChange={handleValueChange(
                              "highYieldRevisionTarget"
                            )}
                            className="h-10 rounded-xl border-border/70 bg-background text-sm"
                            aria-invalid={Boolean(
                              errorFor("highYieldRevisionTarget")
                            )}
                            required
                          />
                          <FieldError>
                            {errorFor("highYieldRevisionTarget")}
                          </FieldError>
                          <p className="text-[11px] text-muted-foreground">
                            Must meet or exceed standard target.
                          </p>
                        </Field>

                        <Field
                          data-invalid={Boolean(
                            errorFor("highYieldPracticeTarget")
                          )}
                        >
                          <FieldLabel
                            htmlFor="high-yield-practice-target"
                            className="text-xs font-semibold"
                          >
                            High-Yield Practice
                          </FieldLabel>
                          <Input
                            id="high-yield-practice-target"
                            name="highYieldPracticeTarget"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={100}
                            step={1}
                            value={draft.highYieldPracticeTarget}
                            onChange={handleValueChange(
                              "highYieldPracticeTarget"
                            )}
                            className="h-10 rounded-xl border-border/70 bg-background text-sm"
                            aria-invalid={Boolean(
                              errorFor("highYieldPracticeTarget")
                            )}
                            required
                          />
                          <FieldError>
                            {errorFor("highYieldPracticeTarget")}
                          </FieldError>
                          <p className="text-[11px] text-muted-foreground">
                            Must meet or exceed standard target.
                          </p>
                        </Field>
                      </div>
                    </>
                  )}

                  {item.key === "tests" && (
                    <>
                      <p className="text-xs text-muted-foreground">
                        Test attempt requirements to reach 100% mastery in the
                        testing phase.
                      </p>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field
                          data-invalid={Boolean(errorFor("chapterTestTarget"))}
                        >
                          <FieldLabel
                            htmlFor="chapter-test-target"
                            className="text-xs font-semibold"
                          >
                            Tests per Chapter
                          </FieldLabel>
                          <Input
                            id="chapter-test-target"
                            name="chapterTestTarget"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={100}
                            step={1}
                            value={draft.chapterTestTarget}
                            onChange={handleValueChange("chapterTestTarget")}
                            className="h-10 rounded-xl border-border/70 bg-background text-sm"
                            aria-invalid={Boolean(
                              errorFor("chapterTestTarget")
                            )}
                            required
                          />
                          <FieldError>
                            {errorFor("chapterTestTarget")}
                          </FieldError>
                          <p className="text-[11px] text-muted-foreground">
                            Set 0 to exclude chapter tests.
                          </p>
                        </Field>

                        <Field
                          data-invalid={Boolean(errorFor("subjectTestTarget"))}
                        >
                          <FieldLabel
                            htmlFor="subject-test-target"
                            className="text-xs font-semibold"
                          >
                            Full-Subject Tests
                          </FieldLabel>
                          <Input
                            id="subject-test-target"
                            name="subjectTestTarget"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={100}
                            step={1}
                            value={draft.subjectTestTarget}
                            onChange={handleValueChange("subjectTestTarget")}
                            className="h-10 rounded-xl border-border/70 bg-background text-sm"
                            aria-invalid={Boolean(
                              errorFor("subjectTestTarget")
                            )}
                            required
                          />
                          <FieldError>
                            {errorFor("subjectTestTarget")}
                          </FieldError>
                          <p className="text-[11px] text-muted-foreground">
                            Full mock test records required.
                          </p>
                        </Field>
                      </div>
                    </>
                  )}

                  {item.key === "explainer" && (
                    <ProgressCalculatorExplainer policy={previewPolicy} />
                  )}
                </fieldset>
              </AccordionContent>
            </AccordionItem>
          )
        })}
      </Accordion>
    </form>
  )
}

function formatSummaryNumber(raw: string): { text: string; count: number | null } {
  const trimmed = raw.trim()
  if (trimmed === "") return { text: "—", count: null }
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return { text: "—", count: null }
  return { text: String(parsed), count: parsed }
}

export function subjectSectionSummary(
  sectionKey: SubjectSettingsSection,
  draft: PolicyDraft
): string {
  switch (sectionKey) {
    case "standard": {
      const rev = formatSummaryNumber(draft.revisionTarget)
      const prac = formatSummaryNumber(draft.practiceTarget)
      return `${rev.text} ${rev.count === 1 ? "revision" : "revisions"} · ${prac.text} ${prac.count === 1 ? "practice session" : "practice sessions"}`
    }
    case "high-yield": {
      const rev = formatSummaryNumber(draft.highYieldRevisionTarget)
      const prac = formatSummaryNumber(draft.highYieldPracticeTarget)
      return `${rev.text} ${rev.count === 1 ? "revision" : "revisions"} · ${prac.text} ${prac.count === 1 ? "practice session" : "practice sessions"}`
    }
    case "tests": {
      const chap = formatSummaryNumber(draft.chapterTestTarget)
      const subj = formatSummaryNumber(draft.subjectTestTarget)
      return `${chap.text} per chapter · ${subj.text} full-subject`
    }
    case "explainer":
      return "25% Learn · 30% Revise · 30% Practice · 15% Test"
  }
}

export function getSubjectFieldLocation(field: PolicyField): {
  section: SubjectSettingsSection
  focusId: string
} {
  return {
    section: sectionByField[field],
    focusId: focusIdByField[field],
  }
}

export function applySubjectPolicyEdit(
  currentDraft: PolicyDraft,
  currentFeedback: Partial<Record<PolicyField, string>>,
  field: PolicyField,
  rawValue: string
): {
  nextDraft: PolicyDraft
  nextFeedback: Partial<Record<PolicyField, string>>
  newlyInvalidSections: SubjectSettingsSection[]
} {
  const prevErrors = getClientErrors(currentDraft)
  const parsed = Number(rawValue)
  const clamped =
    rawValue.trim() !== "" && Number.isFinite(parsed) && parsed > 100
  const nextValue = clamped ? "100" : rawValue
  const nextDraft: PolicyDraft = { ...currentDraft, [field]: nextValue }
  const nextFeedback: Partial<Record<PolicyField, string>> = {
    ...currentFeedback,
    [field]: clamped ? "Maximum is 100." : undefined,
  }
  const nextErrors = getClientErrors(nextDraft)
  const newlyInvalidSections: SubjectSettingsSection[] = []
  for (const key of policyFields) {
    if (nextErrors[key] && !prevErrors[key]) {
      const targetSection = sectionByField[key]
      if (!newlyInvalidSections.includes(targetSection)) {
        newlyInvalidSections.push(targetSection)
      }
    }
  }
  return { nextDraft, nextFeedback, newlyInvalidSections }
}

export function policyToDraft(policy: SubjectProgressPolicy): PolicyDraft {
  return {
    revisionTarget: String(policy.revisionTarget),
    practiceTarget: String(policy.practiceTarget),
    highYieldRevisionTarget: String(policy.highYieldRevisionTarget),
    highYieldPracticeTarget: String(policy.highYieldPracticeTarget),
    chapterTestTarget: String(policy.chapterTestTarget),
    subjectTestTarget: String(policy.subjectTestTarget),
  }
}

export function draftToPolicy(
  draft: PolicyDraft,
  fallback: SubjectProgressPolicy
): SubjectProgressPolicy {
  return policyFields.reduce<SubjectProgressPolicy>(
    (policy, field) => {
      const minimum =
        field === "chapterTestTarget" || field === "subjectTestTarget" ? 0 : 1
      const value = Number(draft[field])
      policy[field] =
        draft[field].trim() !== "" &&
        Number.isInteger(value) &&
        value >= minimum &&
        value <= 100
          ? value
          : fallback[field]
      return policy
    },
    { ...fallback }
  )
}

export function getClientErrors(
  draft: PolicyDraft
): Partial<Record<PolicyField, string>> {
  const errors: Partial<Record<PolicyField, string>> = {}
  for (const field of policyFields) {
    const value = draft[field]
    const numberValue = Number(value)
    const minimum =
      field === "chapterTestTarget" || field === "subjectTestTarget" ? 0 : 1
    if (!value.trim()) errors[field] = "Enter a target."
    else if (!Number.isInteger(numberValue))
      errors[field] = "Use a whole number."
    else if (numberValue < minimum)
      errors[field] =
        minimum === 0
          ? "Target cannot be negative."
          : "Target must be at least 1."
    else if (numberValue > 100) errors[field] = "Target cannot exceed 100."
  }
  if (
    !errors.highYieldRevisionTarget &&
    !errors.revisionTarget &&
    Number(draft.highYieldRevisionTarget) < Number(draft.revisionTarget)
  )
    errors.highYieldRevisionTarget = "Use at least the standard target."
  if (
    !errors.highYieldPracticeTarget &&
    !errors.practiceTarget &&
    Number(draft.highYieldPracticeTarget) < Number(draft.practiceTarget)
  )
    errors.highYieldPracticeTarget = "Use at least the standard target."
  return errors
}
