export const DRILL_CATEGORIES = [
  "persistent_gap",
  "regression",
  "unattempted",
  "remediated",
  "flawless",
] as const

export type DrillCategory = (typeof DRILL_CATEGORIES)[number]

export type AssessmentDrillMeta = {
  parentAssessmentId: string
  categories: DrillCategory[]
  sections?: string[]
  sourceAttemptId?: string | null
  createdAt: string
}

export type TargetedDrillLatestAttempt = {
  attemptId: string
  score: number | null
  maxScore: number | null
  submittedAt: string
}

export type TargetedDrillSummary = {
  id: string
  title: string
  categories: DrillCategory[]
  sections: string[]
  questionCount: number
  durationMinutes: number | null
  createdAt: string
  latestAttempt: TargetedDrillLatestAttempt | null
}

export type LatestDrillOutcome = {
  status: "remediated" | "missed"
  drillAssessmentId: string
  drillAttemptId: string
  submittedAt: string
}

export type DrillAttemptVerdictSource = {
  drillAssessmentId: string
  drillAttemptId: string
  submittedAt: Date | string
  verdicts: Array<{ questionId: string; isCorrect: boolean | null }>
}

const DRILL_CATEGORY_SET = new Set<string>(DRILL_CATEGORIES)
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const CATEGORY_TITLE_LABELS: Record<DrillCategory, string> = {
  persistent_gap: "Persistent Gaps",
  regression: "Regressions",
  unattempted: "Skipped",
  remediated: "Remediated",
  flawless: "Flawless",
}

const CATEGORY_BADGE_LABELS: Record<DrillCategory, string> = {
  persistent_gap: "Persistent gaps",
  regression: "Regressions",
  unattempted: "Skipped",
  remediated: "Remediated",
  flawless: "Flawless",
}

const CATEGORY_SHORT_LABELS: Record<DrillCategory, string> = {
  persistent_gap: "Gaps",
  regression: "Regressions",
  unattempted: "Skipped",
  remediated: "Remediated",
  flawless: "Flawless",
}

const MAX_DRILL_TITLE_LENGTH = 200

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function dedupeCategories(categories: readonly DrillCategory[]): DrillCategory[] {
  const seen = new Set<DrillCategory>()
  const result: DrillCategory[] = []
  for (const cat of categories) {
    if (DRILL_CATEGORY_SET.has(cat) && !seen.has(cat)) {
      seen.add(cat)
      result.push(cat)
    }
  }
  return result
}

export function readDrillMeta(blueprint: unknown): AssessmentDrillMeta | null {
  if (!isRecord(blueprint)) return null
  const raw = blueprint.drill
  if (!isRecord(raw)) return null
  const parentAssessmentId =
    typeof raw.parentAssessmentId === "string" &&
    UUID_RE.test(raw.parentAssessmentId)
      ? raw.parentAssessmentId
      : null
  if (!parentAssessmentId) return null

  const categories = Array.isArray(raw.categories)
    ? dedupeCategories(
        raw.categories.filter(
          (entry): entry is DrillCategory =>
            typeof entry === "string" && DRILL_CATEGORY_SET.has(entry)
        )
      )
    : []
  if (categories.length === 0) return null

  const createdAt =
    typeof raw.createdAt === "string" && raw.createdAt.length > 0
      ? raw.createdAt
      : ""
  if (!createdAt) return null

  const sections = Array.isArray(raw.sections)
    ? Array.from(
        new Set(
          raw.sections.filter(
            (entry): entry is string =>
              typeof entry === "string" && entry.trim().length > 0
          )
        )
      )
    : undefined

  const sourceAttemptId =
    raw.sourceAttemptId === null
      ? null
      : typeof raw.sourceAttemptId === "string" &&
          UUID_RE.test(raw.sourceAttemptId)
        ? raw.sourceAttemptId
        : undefined

  return {
    parentAssessmentId,
    categories,
    ...(sections && sections.length > 0 ? { sections } : {}),
    ...(sourceAttemptId !== undefined ? { sourceAttemptId } : {}),
    createdAt,
  }
}

export function isDrillAssessment(blueprint: unknown): boolean {
  return readDrillMeta(blueprint) !== null
}

export function formatDrillTitle(
  parentTitle: string,
  categories: readonly DrillCategory[],
  questionCount: number
): string {
  const unique = dedupeCategories(categories)
  const label =
    unique.length === 1
      ? `${CATEGORY_TITLE_LABELS[unique[0]]} Drill`
      : "Custom Drill"
  const suffix = ` — ${label} (${questionCount} Qs)`
  const cleanedParent = parentTitle.trim() || "Assessment"
  const full = `${cleanedParent}${suffix}`
  if (full.length <= MAX_DRILL_TITLE_LENGTH) {
    return full
  }
  const available = Math.max(1, MAX_DRILL_TITLE_LENGTH - suffix.length - 1)
  return `${cleanedParent.slice(0, available).trimEnd()}…${suffix}`
}

export function formatDrillBadgeLabel(
  categories: readonly DrillCategory[]
): string {
  const unique = dedupeCategories(categories)
  if (unique.length === 0) return "Drill"
  if (unique.length === 1) return CATEGORY_BADGE_LABELS[unique[0]]
  if (unique.length === 2) {
    return `Mixed: ${CATEGORY_SHORT_LABELS[unique[0]]} + ${CATEGORY_SHORT_LABELS[unique[1]]}`
  }
  return `Mixed (${unique.length} types)`
}

export function computeProportionalDurationMinutes(
  parentDurationMinutes: number | null,
  drillCount: number,
  parentQuestionCount: number
): number | null {
  if (
    parentDurationMinutes === null ||
    !Number.isFinite(parentDurationMinutes) ||
    parentDurationMinutes <= 0 ||
    !Number.isFinite(drillCount) ||
    drillCount <= 0 ||
    !Number.isFinite(parentQuestionCount) ||
    parentQuestionCount <= 0
  ) {
    return null
  }
  return Math.max(
    1,
    Math.round((parentDurationMinutes * drillCount) / parentQuestionCount)
  )
}

export function selectDrillQuestionIds<
  T extends {
    questionId: string
    section: string | null
    mastery: { status: DrillCategory }
  },
>(
  rows: readonly T[],
  categories: readonly DrillCategory[],
  selectedSections: readonly string[] = []
): string[] {
  const categorySet = new Set(categories)
  const sectionSet = new Set(
    selectedSections.filter((section) => section.trim().length > 0)
  )
  const includeAllSections = sectionSet.size === 0
  return rows
    .filter(
      (row) =>
        categorySet.has(row.mastery.status) &&
        (includeAllSections ||
          (row.section !== null && sectionSet.has(row.section)))
    )
    .map((row) => row.questionId)
}

function toTimestampMs(value: Date | string | null | undefined): number {
  if (!value) return 0
  const date = value instanceof Date ? value : new Date(value)
  const ms = date.getTime()
  return Number.isFinite(ms) ? ms : 0
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

/**
 * Computes per-question latest drill outcomes from evaluated child drill attempts
 * without mutating the primary full-paper mastery status or take history.
 */
export function computeLatestDrillOutcomes(input: {
  rows: ReadonlyArray<{
    questionId: string
    mastery: { status: DrillCategory }
    latestFullPaperTakeAtMs: number
  }>
  drillAttempts: readonly DrillAttemptVerdictSource[]
}): Map<string, LatestDrillOutcome> {
  const sortedAttempts = [...input.drillAttempts].sort((left, right) => {
    const diff = toTimestampMs(right.submittedAt) - toTimestampMs(left.submittedAt)
    if (diff !== 0) return diff
    return right.drillAttemptId.localeCompare(left.drillAttemptId)
  })

  // Track the single most recent evaluated drill verdict per question.
  const latestByQuestion = new Map<
    string,
    {
      isCorrect: boolean | null
      drillAssessmentId: string
      drillAttemptId: string
      submittedAtMs: number
      submittedAtIso: string
    }
  >()

  for (const attempt of sortedAttempts) {
    const submittedAtMs = toTimestampMs(attempt.submittedAt)
    const submittedAtIso = toIso(attempt.submittedAt)
    for (const verdict of attempt.verdicts) {
      if (latestByQuestion.has(verdict.questionId)) continue
      latestByQuestion.set(verdict.questionId, {
        isCorrect: verdict.isCorrect,
        drillAssessmentId: attempt.drillAssessmentId,
        drillAttemptId: attempt.drillAttemptId,
        submittedAtMs,
        submittedAtIso,
      })
    }
  }

  const outcomes = new Map<string, LatestDrillOutcome>()
  for (const row of input.rows) {
    const candidate = latestByQuestion.get(row.questionId)
    if (!candidate) continue
    const isGapOrRegression =
      row.mastery.status === "persistent_gap" ||
      row.mastery.status === "regression"
    const isNewerThanFullPaper =
      candidate.submittedAtMs > row.latestFullPaperTakeAtMs
    if (!isGapOrRegression && !isNewerThanFullPaper) continue

    outcomes.set(row.questionId, {
      status: candidate.isCorrect === true ? "remediated" : "missed",
      drillAssessmentId: candidate.drillAssessmentId,
      drillAttemptId: candidate.drillAttemptId,
      submittedAt: candidate.submittedAtIso,
    })
  }

  return outcomes
}
