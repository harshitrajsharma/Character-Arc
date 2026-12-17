export type QuestionScoringSpec = {
  questionId: string
  marks: number
  negativeMarks: number
}

export type VersionScoringSpec = {
  id: string
  gradingRules: unknown
  questions: QuestionScoringSpec[]
}

export type EvaluableAttemptRecord = {
  score: number | null
  maxScore: number | null
  versionId: string | null
  resultReleaseAt: Date | null
  versionGradingRules?: unknown
  versionQuestions?: QuestionScoringSpec[] | null
}

const SCORE_EPSILON = 0.01

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return Object.is(rounded, -0) ? 0 : rounded
}

function sumQuestionMarks(questions: readonly QuestionScoringSpec[]): number {
  return round2(
    questions.reduce((total, question) => total + question.marks, 0)
  )
}

function gradingRulesSignature(rules: unknown): string {
  if (!rules || typeof rules !== "object" || Array.isArray(rules)) {
    return "default"
  }
  const record = rules as Record<string, unknown>
  const algorithm =
    typeof record.algorithm === "number" && Number.isFinite(record.algorithm)
      ? record.algorithm
      : null
  const abs =
    typeof record.numericAbsoluteTolerance === "number" &&
    Number.isFinite(record.numericAbsoluteTolerance)
      ? record.numericAbsoluteTolerance
      : null
  const rel =
    typeof record.numericRelativeTolerance === "number" &&
    Number.isFinite(record.numericRelativeTolerance)
      ? record.numericRelativeTolerance
      : null
  if (algorithm === null) return "unknown"
  return `${algorithm}:${abs ?? "default"}:${rel ?? "default"}`
}

function questionScoringSignature(
  questions: readonly QuestionScoringSpec[]
): string {
  return [...questions]
    .sort((a, b) => a.questionId.localeCompare(b.questionId))
    .map(
      (q) =>
        `${q.questionId}:${round2(q.marks)}:${round2(Math.min(q.negativeMarks, 0))}`
    )
    .join("|")
}

function isVersionCompatible(
  attempt: EvaluableAttemptRecord,
  latestVersion: VersionScoringSpec
): boolean {
  if (attempt.versionId === latestVersion.id) return true

  const latestRules = gradingRulesSignature(latestVersion.gradingRules)
  if (attempt.versionId === null) {
    // Legacy pre-versioning attempts are comparable only if the active published
    // version keeps the default grading algorithm/tolerances and identical question marks.
    return (
      latestRules === "1:default:default" || latestRules === "1:0.01:0.01"
    )
  }

  if (!attempt.versionQuestions) return false
  if (gradingRulesSignature(attempt.versionGradingRules) !== latestRules) {
    return false
  }
  return (
    questionScoringSignature(attempt.versionQuestions) ===
    questionScoringSignature(latestVersion.questions)
  )
}

/**
 * Selects the learner's highest released, version- and mark-comparable evaluated
 * score for a workspace assessment card so raw Best score values remain strictly
 * comparable with the card's current Marks/questions and result-release policy.
 */
export function selectBestComparableAttempt({
  configuredTotalMarks,
  currentQuestions,
  latestVersion,
  attempts,
  now = new Date(),
}: {
  configuredTotalMarks: number | null
  currentQuestions: readonly QuestionScoringSpec[]
  latestVersion: VersionScoringSpec | null
  attempts: readonly EvaluableAttemptRecord[]
  now?: Date
}): { myBestScore: number | null; myBestPercentage: number | null } {
  const currentQuestionMarks = sumQuestionMarks(currentQuestions)
  const latestVersionMarks = latestVersion
    ? sumQuestionMarks(latestVersion.questions)
    : null
  const nowMs = now.getTime()

  let bestScore: number | null = null
  let bestPercentage: number | null = null

  for (const attempt of attempts) {
    if (
      attempt.score === null ||
      !Number.isFinite(attempt.score) ||
      attempt.maxScore === null ||
      !Number.isFinite(attempt.maxScore) ||
      attempt.maxScore <= 0
    ) {
      continue
    }

    if (
      attempt.resultReleaseAt &&
      attempt.resultReleaseAt.getTime() > nowMs
    ) {
      continue
    }

    if (currentQuestions.length > 0) {
      if (Math.abs(attempt.maxScore - currentQuestionMarks) > SCORE_EPSILON) {
        continue
      }
    } else if (
      !latestVersion &&
      configuredTotalMarks !== null &&
      Math.abs(attempt.maxScore - configuredTotalMarks) > SCORE_EPSILON
    ) {
      continue
    }

    if (latestVersion) {
      if (!isVersionCompatible(attempt, latestVersion)) {
        continue
      }
      if (
        latestVersion.questions.length > 0 &&
        latestVersionMarks !== null &&
        Math.abs(attempt.maxScore - latestVersionMarks) > SCORE_EPSILON
      ) {
        continue
      }
    }

    const roundedScore = round2(attempt.score)
    const rawPercentage = (attempt.score / attempt.maxScore) * 100
    const percentage = rawPercentage === 0 ? 0 : rawPercentage
    if (
      bestScore === null ||
      roundedScore > bestScore ||
      (roundedScore === bestScore &&
        bestPercentage !== null &&
        percentage > bestPercentage)
    ) {
      bestScore = roundedScore
      bestPercentage = percentage
    }
  }

  return {
    myBestScore: bestScore,
    myBestPercentage: bestPercentage,
  }
}
