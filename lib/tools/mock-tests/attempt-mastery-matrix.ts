import type { QuestionKind } from "@/lib/tools/definitions/mock-tests/calculations/scoring"
import { formatDuration, formatNumber } from "./kind-labels"
import type {
  LatestDrillOutcome,
  TargetedDrillSummary,
} from "./targeted-drill"

export const MASTERY_MATRIX_PAGE_SIZE = 8
export const MASTERY_MATRIX_DEFAULT_ROW_LIMIT = 12
export const MASTERY_MATRIX_HISTORY_CAP = 50

export type MatrixCellStatus = "correct" | "incorrect" | "skipped"

export type MasteryStatus =
  | "flawless"
  | "remediated"
  | "regression"
  | "persistent_gap"
  | "unattempted"

export type MasteryFilter =
  | "all"
  | "persistent_gap"
  | "regression"
  | "remediated"
  | "flawless"

export type MasteryTakeInput = {
  id: string
  versionId: string | null
  startedAt: Date | string
  submittedAt: Date | string | null
  timeSpentSeconds: number | null
  score?: number | null
  maxScore?: number | null
}

export type MasteryQuestionOptionInput = {
  id: string
  key: string
  position?: number
}

export type MasteryQuestionDefinitionInput = {
  questionId: string
  position: number
  kind: QuestionKind
  marks: number
  section?: string | null
  options: MasteryQuestionOptionInput[]
  solution?: {
    correctKeys: string[]
    numericAnswer: number | null
    textAnswer: string | null
  } | null
}

export type MasteryResponseInput = {
  attemptId: string
  questionId: string
  isCorrect: boolean | null
  selectedKeys: string[]
  answerText: string | null
  timeSpentSeconds: number | null
  awardedMarks?: number | null
}

export type MasteryVerdictInput = {
  attemptId: string
  questionId: string
  isCorrect: boolean | null
}

export type MasteryTakeHeader = {
  takeNumber: number
  attemptId: string
  versionId: string | null
  startedAt: string
  submittedAt: string | null
  totalTimeSpentSeconds: number | null
  durationDisplay: string
  score: number | null
  maxScore: number | null
  isCurrentAttempt: boolean
}

export type MasteryTakeCell = {
  attemptId: string
  takeNumber: number
  presentInTake: boolean
  status: MatrixCellStatus
  answerDisplay: string
  fullAnswerText: string | null
  timeSpentSeconds: number | null
  timeDisplay: string
  awardedMarks: number | null
}

export type MasteryDiagnosis = {
  status: MasteryStatus
  correctCount: number
  incorrectCount: number
  skippedCount: number
  attemptCount: number
  streakStartTake: number | null
  streakEndTake: number | null
  lastCorrectTake: number | null
  streakLabel: string | null
  detailLabel: string
}

export type MasteryQuestionRow = {
  questionId: string
  position: number
  ordinal: number
  label: string
  kind: QuestionKind
  kindBadge: string
  marks: number
  marksDisplay: string
  section: string | null
  cells: MasteryTakeCell[]
  officialKeyDisplay: string | null
  mastery: MasteryDiagnosis
  latestDrillOutcome?: LatestDrillOutcome | null
}

export type MasteryCounts = {
  all: number
  flawless: number
  remediated: number
  regression: number
  persistent_gap: number
  unattempted: number
}

export type AttemptMasteryMatrixModel = {
  assessmentId: string
  revealSolutions: boolean
  totalTakes: number
  windowStartTake: number
  windowEndTake: number
  page: number
  pageSize: number
  totalPages: number
  hasEarlierTakes: boolean
  hasNewerTakes: boolean
  currentAttemptId: string | null
  takes: MasteryTakeHeader[]
  rows: MasteryQuestionRow[]
  counts: MasteryCounts
  canCreateDrill?: boolean
  parentTitle?: string
  parentDurationMinutes?: number | null
  targetedDrills?: TargetedDrillSummary[]
}

const QUESTION_KIND_BADGES: Record<QuestionKind, string> = {
  SINGLE_CHOICE: "MCQ",
  MULTIPLE_CHOICE: "MSQ",
  TRUE_FALSE: "T/F",
  NUMERIC: "NAT",
  SHORT_ANSWER: "SAQ",
}

const MAX_COMPACT_TEXT_LENGTH = 20

export function questionKindBadge(kind: QuestionKind): string {
  return QUESTION_KIND_BADGES[kind] ?? kind
}

function toIsoString(value: Date | string | null | undefined): string | null {
  if (!value) return null
  if (typeof value === "string") return value
  return value.toISOString()
}

function toTimestampMs(value: Date | string | null | undefined): number {
  if (!value) return 0
  if (value instanceof Date) return value.getTime()
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function sortByStartedAsc(
  left: MasteryTakeInput,
  right: MasteryTakeInput
): number {
  const diff = toTimestampMs(left.startedAt) - toTimestampMs(right.startedAt)
  if (diff !== 0) return diff
  return left.id.localeCompare(right.id)
}

function compactText(text: string): string {
  const trimmed = text.trim()
  if (trimmed.length <= MAX_COMPACT_TEXT_LENGTH) return trimmed
  return `${trimmed.slice(0, MAX_COMPACT_TEXT_LENGTH - 1)}…`
}

function formatOptionKey(key: string): string {
  const trimmed = key.trim()
  if (trimmed.toUpperCase() === "TRUE") return "True"
  if (trimmed.toUpperCase() === "FALSE") return "False"
  return trimmed
}

function orderChoiceKeys(
  keys: readonly string[],
  options: readonly MasteryQuestionOptionInput[]
): string[] {
  const unique = Array.from(new Set(keys.filter((key) => key.trim().length > 0)))
  if (unique.length <= 1) return unique.map(formatOptionKey)

  const positionByKey = new Map<string, number>()
  for (let index = 0; index < options.length; index++) {
    const option = options[index]
    positionByKey.set(option.key, option.position ?? index)
  }

  return unique
    .sort((left, right) => {
      const leftPos = positionByKey.get(left)
      const rightPos = positionByKey.get(right)
      if (leftPos !== undefined && rightPos !== undefined) {
        return leftPos - rightPos
      }
      if (leftPos !== undefined) return -1
      if (rightPos !== undefined) return 1
      return left.localeCompare(right)
    })
    .map(formatOptionKey)
}

export function formatTakeDuration(
  seconds: number | null | undefined,
  startedAt?: Date | string | null,
  submittedAt?: Date | string | null
): { totalSeconds: number | null; display: string } {
  if (typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0) {
    const rounded = Math.round(seconds)
    return { totalSeconds: rounded, display: formatDuration(rounded) }
  }
  const startMs = toTimestampMs(startedAt)
  const endMs = toTimestampMs(submittedAt)
  if (startMs > 0 && endMs > startMs) {
    const derived = Math.max(1, Math.round((endMs - startMs) / 1000))
    return { totalSeconds: derived, display: formatDuration(derived) }
  }
  return { totalSeconds: null, display: "—" }
}

export function formatCellTime(seconds: number | null | undefined): string {
  if (
    typeof seconds === "number" &&
    Number.isFinite(seconds) &&
    seconds > 0
  ) {
    return formatDuration(seconds)
  }
  return "—"
}

export function formatAnswerDisplay(input: {
  kind: QuestionKind
  options: readonly MasteryQuestionOptionInput[]
  selectedKeys: readonly string[]
  answerText: string | null
}): { display: string; fullText: string | null; hasAnswer: boolean } {
  if (input.kind === "NUMERIC" || input.kind === "SHORT_ANSWER") {
    const trimmed = input.answerText?.trim() ?? ""
    if (!trimmed) {
      return { display: "Skipped", fullText: null, hasAnswer: false }
    }
    return {
      display:
        input.kind === "NUMERIC" ? trimmed : compactText(trimmed),
      fullText: trimmed,
      hasAnswer: true,
    }
  }

  const ordered = orderChoiceKeys(input.selectedKeys, input.options)
  if (ordered.length === 0) {
    return { display: "Skipped", fullText: null, hasAnswer: false }
  }
  const joined = ordered.join(", ")
  return { display: joined, fullText: joined, hasAnswer: true }
}

export function formatOfficialKeyDisplay(
  question: Pick<MasteryQuestionDefinitionInput, "kind" | "options" | "solution">,
  revealSolutions: boolean
): string | null {
  if (revealSolutions !== true || !question.solution) {
    return null
  }

  if (question.kind === "NUMERIC") {
    if (
      question.solution.numericAnswer !== null &&
      Number.isFinite(question.solution.numericAnswer)
    ) {
      return formatNumber(question.solution.numericAnswer)
    }
    const text = question.solution.textAnswer?.trim()
    return text ? compactText(text) : null
  }

  if (question.kind === "SHORT_ANSWER") {
    const text = question.solution.textAnswer?.trim()
    return text ? compactText(text) : null
  }

  const ordered = orderChoiceKeys(
    question.solution.correctKeys,
    question.options
  )
  return ordered.length > 0 ? ordered.join(", ") : null
}

export function resolveCellStatus(
  isCorrect: boolean | null | undefined,
  hasAnswer = true
): MatrixCellStatus {
  if (isCorrect === true) return "correct"
  if (isCorrect === false) return "incorrect"
  return hasAnswer ? "skipped" : "skipped"
}

export type QuestionOccurrence = {
  takeNumber: number
  status: MatrixCellStatus
}

export function classifyQuestionMastery(
  occurrences: readonly QuestionOccurrence[]
): MasteryDiagnosis {
  const attemptCount = occurrences.length
  if (attemptCount === 0) {
    return {
      status: "unattempted",
      correctCount: 0,
      incorrectCount: 0,
      skippedCount: 0,
      attemptCount: 0,
      streakStartTake: null,
      streakEndTake: null,
      lastCorrectTake: null,
      streakLabel: null,
      detailLabel: "Skipped",
    }
  }

  let correctCount = 0
  let incorrectCount = 0
  let skippedCount = 0
  let lastCorrectTake: number | null = null

  for (const occurrence of occurrences) {
    if (occurrence.status === "correct") {
      correctCount += 1
      lastCorrectTake = occurrence.takeNumber
    } else if (occurrence.status === "incorrect") {
      incorrectCount += 1
    } else {
      skippedCount += 1
    }
  }

  if (correctCount === attemptCount) {
    return {
      status: "flawless",
      correctCount,
      incorrectCount,
      skippedCount,
      attemptCount,
      streakStartTake: occurrences[0].takeNumber,
      streakEndTake: occurrences[attemptCount - 1].takeNumber,
      lastCorrectTake,
      streakLabel: null,
      detailLabel: `${correctCount}/${attemptCount}`,
    }
  }

  const latest = occurrences[attemptCount - 1]

  if (latest.status === "correct") {
    let streakStartIndex = attemptCount - 1
    while (
      streakStartIndex > 0 &&
      occurrences[streakStartIndex - 1].status === "correct"
    ) {
      streakStartIndex -= 1
    }
    const streakStartTake = occurrences[streakStartIndex].takeNumber
    const streakEndTake = latest.takeNumber
    const streakLabel =
      streakStartTake === streakEndTake
        ? `Take ${streakStartTake}`
        : `Take ${streakStartTake}–${streakEndTake}`

    return {
      status: "remediated",
      correctCount,
      incorrectCount,
      skippedCount,
      attemptCount,
      streakStartTake,
      streakEndTake,
      lastCorrectTake,
      streakLabel,
      detailLabel: streakLabel,
    }
  }

  if (correctCount > 0) {
    return {
      status: "regression",
      correctCount,
      incorrectCount,
      skippedCount,
      attemptCount,
      streakStartTake: null,
      streakEndTake: null,
      lastCorrectTake,
      streakLabel: null,
      detailLabel:
        lastCorrectTake !== null
          ? `${correctCount}/${attemptCount} · Lost after Take ${lastCorrectTake}`
          : `${correctCount}/${attemptCount}`,
    }
  }

  if (incorrectCount > 0) {
    return {
      status: "persistent_gap",
      correctCount,
      incorrectCount,
      skippedCount,
      attemptCount,
      streakStartTake: null,
      streakEndTake: null,
      lastCorrectTake: null,
      streakLabel: null,
      detailLabel: `0/${attemptCount}`,
    }
  }

  return {
    status: "unattempted",
    correctCount,
    incorrectCount,
    skippedCount,
    attemptCount,
    streakStartTake: null,
    streakEndTake: null,
    lastCorrectTake: null,
    streakLabel: null,
    detailLabel: attemptCount === 1 ? "Skipped" : `${attemptCount}/${attemptCount} skipped`,
  }
}

export function resolveTakeWindow(input: {
  totalTakes: number
  requestedPage?: number | null
  currentAttemptIndex?: number | null
  pageSize?: number
}): {
  page: number
  pageSize: number
  totalPages: number
  startIndex: number
  endIndex: number
} {
  const pageSize = Math.max(1, input.pageSize ?? MASTERY_MATRIX_PAGE_SIZE)
  const totalTakes = Math.max(0, input.totalTakes)
  const totalPages = Math.max(1, Math.ceil(totalTakes / pageSize))

  let page = 1
  if (
    typeof input.requestedPage === "number" &&
    Number.isFinite(input.requestedPage) &&
    input.requestedPage >= 1
  ) {
    page = Math.min(totalPages, Math.floor(input.requestedPage))
  } else if (
    typeof input.currentAttemptIndex === "number" &&
    input.currentAttemptIndex >= 0 &&
    input.currentAttemptIndex < totalTakes
  ) {
    const offsetFromEnd = totalTakes - 1 - input.currentAttemptIndex
    page = Math.min(totalPages, Math.floor(offsetFromEnd / pageSize) + 1)
  }

  // Page 1 shows the latest pageSize takes chronologically (e.g. Takes 3..10).
  // Page 2 steps back to earlier takes (e.g. Takes 1..2).
  const endIndex = Math.max(0, totalTakes - (page - 1) * pageSize)
  const startIndex = Math.max(0, endIndex - pageSize)

  return {
    page,
    pageSize,
    totalPages,
    startIndex,
    endIndex,
  }
}

export function filterMasteryRows(
  rows: readonly MasteryQuestionRow[],
  filter: MasteryFilter
): MasteryQuestionRow[] {
  if (filter === "all") return [...rows]
  return rows.filter((row) => row.mastery.status === filter)
}

export function sliceMasteryRows(
  rows: readonly MasteryQuestionRow[],
  showAll: boolean,
  limit = MASTERY_MATRIX_DEFAULT_ROW_LIMIT
): {
  visibleRows: MasteryQuestionRow[]
  hiddenCount: number
} {
  if (showAll || rows.length <= limit) {
    return { visibleRows: [...rows], hiddenCount: 0 }
  }
  return {
    visibleRows: rows.slice(0, limit),
    hiddenCount: rows.length - limit,
  }
}

export function getMasteryCounts(
  rows: readonly MasteryQuestionRow[]
): MasteryCounts {
  const counts: MasteryCounts = {
    all: rows.length,
    flawless: 0,
    remediated: 0,
    regression: 0,
    persistent_gap: 0,
    unattempted: 0,
  }
  for (const row of rows) {
    counts[row.mastery.status] += 1
  }
  return counts
}

export function buildMasteryPageHref(
  pathname: string,
  preservedParams: Record<string, string | undefined>,
  targetPage: number
): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(preservedParams)) {
    if (key === "masteryPage") continue
    if (typeof value === "string" && value.length > 0) {
      search.set(key, value)
    }
  }
  if (targetPage >= 1) {
    search.set("masteryPage", String(targetPage))
  }
  const query = search.toString()
  return query ? `${pathname}?${query}` : pathname
}

export type BuildAttemptMasteryMatrixInput = {
  assessmentId: string
  /** Chronological evaluated attempts (or unsorted; helper sorts deterministically). */
  allTakes: readonly MasteryTakeInput[]
  /** Offset when allTakes is already sliced from a larger total (0 when full). */
  takeNumberOffset?: number
  /** Canonical ordered question roster (latest version or live assessment paper). */
  canonicalQuestions: readonly MasteryQuestionDefinitionInput[]
  /** Versioned question snapshots keyed by versionId ("__live__" for unversioned). */
  questionsByVersion?: ReadonlyMap<
    string,
    ReadonlyMap<string, MasteryQuestionDefinitionInput>
  >
  /** All lightweight verdicts across allTakes for accurate diagnosis. */
  verdicts: readonly MasteryVerdictInput[]
  /** Detailed responses for the visible take window. */
  windowResponses: readonly MasteryResponseInput[]
  /** Strict server-enforced flag; keys are NEVER included unless explicitly true. */
  revealSolutions: boolean
  currentAttemptId?: string | null
  requestedPage?: number | null
  pageSize?: number
}

export function buildAttemptMasteryMatrix(
  input: BuildAttemptMasteryMatrixInput
): AttemptMasteryMatrixModel | null {
  const orderedTakes = [...input.allTakes].sort(sortByStartedAsc)
  const totalTakes = orderedTakes.length
  if (totalTakes === 0) {
    return null
  }

  const takeNumberOffset = input.takeNumberOffset ?? 0
  const currentAttemptIndex = input.currentAttemptId
    ? orderedTakes.findIndex((take) => take.id === input.currentAttemptId)
    : -1

  const window = resolveTakeWindow({
    totalTakes,
    requestedPage: input.requestedPage,
    currentAttemptIndex,
    pageSize: input.pageSize,
  })

  const visibleSlice = orderedTakes.slice(window.startIndex, window.endIndex)
  const visibleAttemptIds = new Set(visibleSlice.map((take) => take.id))

  // Index responses per (attemptId, questionId) for visible columns
  const responseLookup = new Map<string, MasteryResponseInput>()
  const responseDurationSum = new Map<string, number>()
  for (const response of input.windowResponses) {
    if (!visibleAttemptIds.has(response.attemptId)) continue
    responseLookup.set(`${response.attemptId}:${response.questionId}`, response)
    if (
      typeof response.timeSpentSeconds === "number" &&
      Number.isFinite(response.timeSpentSeconds) &&
      response.timeSpentSeconds > 0
    ) {
      responseDurationSum.set(
        response.attemptId,
        (responseDurationSum.get(response.attemptId) ?? 0) +
          response.timeSpentSeconds
      )
    }
  }

  // Index lightweight verdicts across all evaluated attempts for accurate streaks
  const verdictLookup = new Map<string, boolean | null>()
  for (const verdict of input.verdicts) {
    verdictLookup.set(`${verdict.attemptId}:${verdict.questionId}`, verdict.isCorrect)
  }

  const takes: MasteryTakeHeader[] = visibleSlice.map((take, idx) => {
    const takeNumber = takeNumberOffset + window.startIndex + idx + 1
    const sumSeconds = responseDurationSum.get(take.id) ?? null
    const candidateSeconds =
      typeof take.timeSpentSeconds === "number" && take.timeSpentSeconds > 0
        ? take.timeSpentSeconds
        : sumSeconds
    const duration = formatTakeDuration(
      candidateSeconds,
      take.startedAt,
      take.submittedAt
    )
    return {
      takeNumber,
      attemptId: take.id,
      versionId: take.versionId,
      startedAt: toIsoString(take.startedAt) ?? "",
      submittedAt: toIsoString(take.submittedAt),
      totalTimeSpentSeconds: duration.totalSeconds,
      durationDisplay: duration.display,
      score: take.score ?? null,
      maxScore: take.maxScore ?? null,
      isCurrentAttempt: input.currentAttemptId === take.id,
    }
  })

  // Build ordered question list anchored to canonicalQuestions, plus any historical
  // questions from older versions that appeared in verdicts/responses.
  const questionOrder: MasteryQuestionDefinitionInput[] = [
    ...input.canonicalQuestions,
  ]
  const knownQuestionIds = new Set(
    questionOrder.map((question) => question.questionId)
  )

  if (input.questionsByVersion) {
    const extraQuestions: MasteryQuestionDefinitionInput[] = []
    for (const versionMap of input.questionsByVersion.values()) {
      for (const question of versionMap.values()) {
        if (!knownQuestionIds.has(question.questionId)) {
          knownQuestionIds.add(question.questionId)
          extraQuestions.push(question)
        }
      }
    }
    extraQuestions.sort((left, right) => {
      if (left.position !== right.position) return left.position - right.position
      return left.questionId.localeCompare(right.questionId)
    })
    questionOrder.push(...extraQuestions)
  }

  const canonicalById = new Map(
    questionOrder.map((question) => [question.questionId, question])
  )

  const rows: MasteryQuestionRow[] = questionOrder.map((baseQuestion, idx) => {
    const ordinal = idx + 1
    const label = `Q${String(ordinal).padStart(2, "0")}`

    // Gather diagnosis occurrences across all evaluated attempts
    const occurrences: QuestionOccurrence[] = []
    for (let takeIdx = 0; takeIdx < orderedTakes.length; takeIdx++) {
      const take = orderedTakes[takeIdx]
      const takeNumber = takeNumberOffset + takeIdx + 1
      const verdictKey = `${take.id}:${baseQuestion.questionId}`
      const versionMap = take.versionId
        ? input.questionsByVersion?.get(take.versionId)
        : undefined
      const inVersion = versionMap
        ? versionMap.has(baseQuestion.questionId)
        : true
      const hasVerdict = verdictLookup.has(verdictKey)
      if (!inVersion && !hasVerdict) {
        continue
      }
      const rawIsCorrect = verdictLookup.get(verdictKey)
      occurrences.push({
        takeNumber,
        status: resolveCellStatus(rawIsCorrect),
      })
    }

    const cells: MasteryTakeCell[] = visibleSlice.map((take, sliceIdx) => {
      const takeNumber = takeNumberOffset + window.startIndex + sliceIdx + 1
      const key = `${take.id}:${baseQuestion.questionId}`
      const versionQuestion =
        (take.versionId
          ? input.questionsByVersion
              ?.get(take.versionId)
              ?.get(baseQuestion.questionId)
          : undefined) ?? canonicalById.get(baseQuestion.questionId)
      const response = responseLookup.get(key)
      const inVersion = take.versionId
        ? input.questionsByVersion?.get(take.versionId)?.has(baseQuestion.questionId) ?? true
        : true

      if (!inVersion && !response) {
        return {
          attemptId: take.id,
          takeNumber,
          presentInTake: false,
          status: "skipped",
          answerDisplay: "—",
          fullAnswerText: null,
          timeSpentSeconds: null,
          timeDisplay: "—",
          awardedMarks: null,
        }
      }

      const activeQuestion = versionQuestion ?? baseQuestion
      const formatted = formatAnswerDisplay({
        kind: activeQuestion.kind,
        options: activeQuestion.options,
        selectedKeys: response?.selectedKeys ?? [],
        answerText: response?.answerText ?? null,
      })

      const isCorrect =
        response?.isCorrect !== undefined
          ? response.isCorrect
          : verdictLookup.get(key)
      const status = resolveCellStatus(isCorrect, formatted.hasAnswer)

      return {
        attemptId: take.id,
        takeNumber,
        presentInTake: true,
        status,
        answerDisplay: status === "skipped" ? "Skipped" : formatted.display,
        fullAnswerText: formatted.fullText,
        timeSpentSeconds: response?.timeSpentSeconds ?? null,
        timeDisplay: formatCellTime(response?.timeSpentSeconds),
        awardedMarks: response?.awardedMarks ?? null,
      }
    })

    return {
      questionId: baseQuestion.questionId,
      position: baseQuestion.position,
      ordinal,
      label,
      kind: baseQuestion.kind,
      kindBadge: questionKindBadge(baseQuestion.kind),
      marks: baseQuestion.marks,
      marksDisplay: `${formatNumber(baseQuestion.marks)}M`,
      section: baseQuestion.section ?? null,
      cells,
      officialKeyDisplay: formatOfficialKeyDisplay(
        baseQuestion,
        input.revealSolutions
      ),
      mastery: classifyQuestionMastery(occurrences),
    }
  })

  return {
    assessmentId: input.assessmentId,
    revealSolutions: input.revealSolutions === true,
    totalTakes,
    windowStartTake: takes[0]?.takeNumber ?? 1,
    windowEndTake: takes[takes.length - 1]?.takeNumber ?? 1,
    page: window.page,
    pageSize: window.pageSize,
    totalPages: window.totalPages,
    hasEarlierTakes: window.page < window.totalPages,
    hasNewerTakes: window.page > 1,
    currentAttemptId: input.currentAttemptId ?? null,
    takes,
    rows,
    counts: getMasteryCounts(rows),
  }
}
