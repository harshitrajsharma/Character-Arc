"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2Icon, PlayIcon, TimerIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { createTargetedDrillAction } from "@/lib/tools/mock-tests/actions/targeted-drill-actions"
import type { AttemptMasteryMatrixModel } from "@/lib/tools/mock-tests/attempt-mastery-matrix"
import {
  DRILL_CATEGORIES,
  computeProportionalDurationMinutes,
  selectDrillQuestionIds,
  type DrillCategory,
} from "@/lib/tools/mock-tests/targeted-drill"
import { cn } from "@/lib/utils"

type CategoryOption = {
  id: DrillCategory
  label: string
  hint: string
}

const CATEGORY_OPTIONS: readonly CategoryOption[] = [
  {
    id: "persistent_gap",
    label: "Persistent gaps",
    hint: "Questions still missed across evaluated takes.",
  },
  {
    id: "regression",
    label: "Regressions",
    hint: "Previously correct questions missed on a later take.",
  },
  {
    id: "unattempted",
    label: "Unattempted / Skipped",
    hint: "Questions left blank without a recorded verdict.",
  },
  {
    id: "remediated",
    label: "Remediated",
    hint: "Missed before, then answered correctly on a retake.",
  },
  {
    id: "flawless",
    label: "Flawless",
    hint: "Answered correctly on every evaluated take.",
  },
]

function buildDefaultCategories(
  model: AttemptMasteryMatrixModel
): DrillCategory[] {
  const counts = model.counts
  const defaults: DrillCategory[] = []
  if (counts.persistent_gap > 0) defaults.push("persistent_gap")
  if (counts.regression > 0) defaults.push("regression")
  if (defaults.length === 0 && counts.unattempted > 0) {
    defaults.push("unattempted")
  }
  return defaults
}

export type CreateTargetedDrillDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceSlug: string
  model: AttemptMasteryMatrixModel
  sourceAttemptId?: string | null
}

export function CreateTargetedDrillDialog({
  open,
  onOpenChange,
  workspaceSlug,
  model,
  sourceAttemptId = null,
}: CreateTargetedDrillDialogProps) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [selectedCategories, setSelectedCategories] = useState<DrillCategory[]>(
    () => buildDefaultCategories(model)
  )
  const [selectedSections, setSelectedSections] = useState<string[]>([])
  const [customDuration, setCustomDuration] = useState<string | null>(null)
  const [untimed, setUntimed] = useState<boolean>(
    model.parentDurationMinutes == null
  )

  const distinctSections = useMemo(() => {
    const seen = new Set<string>()
    for (const row of model.rows) {
      if (row.section && row.section.trim().length > 0) {
        seen.add(row.section)
      }
    }
    return Array.from(seen)
  }, [model.rows])

  const countsByCategory = useMemo(() => {
    const counts: Record<DrillCategory, number> = {
      persistent_gap: 0,
      regression: 0,
      unattempted: 0,
      remediated: 0,
      flawless: 0,
    }
    const sectionSet = new Set(selectedSections)
    const allSections = sectionSet.size === 0
    for (const row of model.rows) {
      if (!allSections && (row.section === null || !sectionSet.has(row.section))) {
        continue
      }
      counts[row.mastery.status] += 1
    }
    return counts
  }, [model.rows, selectedSections])

  const activeCategories = useMemo(
    () =>
      selectedCategories.filter(
        (category) => countsByCategory[category] > 0
      ),
    [selectedCategories, countsByCategory]
  )

  const questionIds = useMemo(
    () =>
      selectDrillQuestionIds(model.rows, activeCategories, selectedSections),
    [model.rows, activeCategories, selectedSections]
  )

  const suggestedDuration = useMemo(
    () =>
      computeProportionalDurationMinutes(
        model.parentDurationMinutes ?? null,
        questionIds.length,
        model.rows.length
      ),
    [model.parentDurationMinutes, questionIds.length, model.rows.length]
  )

  const effectiveDurationValue =
    customDuration !== null
      ? customDuration
      : suggestedDuration !== null
        ? String(suggestedDuration)
        : ""

  const parsedDuration = useMemo(() => {
    if (untimed) return null
    if (effectiveDurationValue.trim() === "") return undefined
    if (!/^\d+$/.test(effectiveDurationValue.trim())) return Number.NaN
    const num = Number(effectiveDurationValue.trim())
    if (!Number.isInteger(num) || num < 1 || num > 1440) return Number.NaN
    return num
  }, [untimed, effectiveDurationValue])

  const durationValid =
    untimed ||
    parsedDuration === undefined ||
    (typeof parsedDuration === "number" && Number.isFinite(parsedDuration))

  const durationLabel = untimed
    ? "Untimed"
    : typeof parsedDuration === "number" && Number.isFinite(parsedDuration)
      ? `${parsedDuration}m`
      : suggestedDuration !== null
        ? `${suggestedDuration}m`
        : "Untimed"

  function toggleCategory(category: DrillCategory, checked: boolean) {
    setSelectedCategories((current) => {
      if (checked) {
        return current.includes(category) ? current : [...current, category]
      }
      return current.filter((item) => item !== category)
    })
  }

  function toggleSection(section: string) {
    setSelectedSections((current) =>
      current.includes(section)
        ? current.filter((item) => item !== section)
        : [...current, section]
    )
  }

  function handleSubmit() {
    if (questionIds.length === 0 || activeCategories.length === 0 || !durationValid) {
      return
    }
    const orderedCategories = DRILL_CATEGORIES.filter((cat) =>
      activeCategories.includes(cat)
    )
    startTransition(async () => {
      try {
        const result = await createTargetedDrillAction({
          workspaceSlug,
          parentAssessmentId: model.assessmentId,
          categories: orderedCategories,
          sections: selectedSections.length > 0 ? selectedSections : undefined,
          sourceAttemptId: sourceAttemptId ?? null,
          questionIds,
          durationMinutes: untimed
            ? null
            : typeof parsedDuration === "number"
              ? parsedDuration
              : null,
        })
        toast.success(
          `Targeted drill ready (${questionIds.length} ${questionIds.length === 1 ? "question" : "questions"}).`
        )
        onOpenChange(false)
        router.push(result.launchUrl)
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "Could not create targeted drill."
        )
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg font-semibold">
            Create targeted drill
          </DialogTitle>
          <DialogDescription>
            Mix question mastery categories from this paper into a focused mini
            assessment. Drills stay separate from your full-paper attempts and
            Exam Prep counts.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Categories */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Include categories
            </legend>
            <div className="space-y-2">
              {CATEGORY_OPTIONS.map((option) => {
                const count = countsByCategory[option.id]
                const disabled = count === 0
                const checked = !disabled && selectedCategories.includes(option.id)
                const id = `drill-cat-${option.id}`
                return (
                  <label
                    key={option.id}
                    htmlFor={id}
                    className={cn(
                      "flex min-h-11 items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors",
                      disabled
                        ? "cursor-not-allowed border-border/60 bg-surface-inset/40 opacity-60"
                        : checked
                          ? "cursor-pointer border-primary/40 bg-primary/5"
                          : "cursor-pointer border-border bg-card hover:bg-muted/40"
                    )}
                  >
                    <Checkbox
                      id={id}
                      checked={checked}
                      disabled={disabled || pending}
                      onCheckedChange={(next) =>
                        toggleCategory(option.id, Boolean(next))
                      }
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-foreground">
                          {option.label}
                        </span>
                        <span className="rounded-full border border-border bg-surface-inset px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                          {count}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {option.hint}
                      </p>
                    </div>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {/* Optional section filter */}
          {distinctSections.length >= 2 ? (
            <fieldset className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <legend className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Sections (optional)
                </legend>
                {selectedSections.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSelectedSections([])}
                    className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                  >
                    All sections
                  </button>
                ) : (
                  <span className="text-[11px] text-muted-foreground">
                    All sections included
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {distinctSections.map((section) => {
                  const active = selectedSections.includes(section)
                  return (
                    <button
                      key={section}
                      type="button"
                      aria-pressed={active}
                      disabled={pending}
                      onClick={() => toggleSection(section)}
                      className={cn(
                        "inline-flex min-h-10 items-center rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:bg-muted"
                      )}
                    >
                      {section}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          ) : null}

          {/* Timer */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="drill-duration-minutes"
                className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase"
              >
                <TimerIcon aria-hidden="true" className="size-3.5" />
                Timer (minutes)
              </label>
              <button
                type="button"
                aria-pressed={untimed}
                disabled={pending}
                onClick={() => {
                  setUntimed((current) => !current)
                  if (untimed && suggestedDuration !== null && customDuration === null) {
                    setCustomDuration(String(suggestedDuration))
                  }
                }}
                className={cn(
                  "inline-flex min-h-10 items-center rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                  untimed
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                Untimed
              </button>
            </div>
            <input
              id="drill-duration-minutes"
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              disabled={untimed || pending}
              value={untimed ? "" : effectiveDurationValue}
              placeholder={untimed ? "No time limit" : "e.g. 10"}
              onChange={(event) => {
                setCustomDuration(event.target.value)
              }}
              className="flex h-11 w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground tabular-nums outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:bg-surface-inset/50 disabled:text-muted-foreground"
            />
            {!durationValid ? (
              <p className="text-xs text-destructive">
                Enter a whole number of minutes between 1 and 1440, or select
                Untimed.
              </p>
            ) : null}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="min-h-11 gap-1.5"
            disabled={questionIds.length === 0 || !durationValid || pending}
            onClick={handleSubmit}
          >
            {pending ? (
              <>
                <Loader2Icon
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
                Creating drill…
              </>
            ) : (
              <>
                <PlayIcon aria-hidden="true" className="size-3.5" />
                Start drill ({questionIds.length} Qs · {durationLabel})
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
