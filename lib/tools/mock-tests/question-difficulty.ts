export type QuestionDifficultyLevel = 1 | 2 | 3 | 4 | 5

export type QuestionDifficultyMeta = {
  value: QuestionDifficultyLevel
  label: string
  optionLabel: string
  description: string
  badgeClassName: string
}

export const QUESTION_DIFFICULTY_LEVELS: readonly QuestionDifficultyMeta[] = [
  {
    value: 1,
    label: "Basic",
    optionLabel: "Basic (L1)",
    description: "Level 1 · Direct recall or single-formula check",
    badgeClassName: "border-success-line bg-success-soft text-success-ink",
  },
  {
    value: 2,
    label: "Easy",
    optionLabel: "Easy (L2)",
    description: "Level 2 · Standard single-step application",
    badgeClassName:
      "border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink",
  },
  {
    value: 3,
    label: "Medium",
    optionLabel: "Medium (L3)",
    description: "Level 3 · Multi-step concept or classic exam trap",
    badgeClassName:
      "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
  },
  {
    value: 4,
    label: "Hard",
    optionLabel: "Hard (L4)",
    description: "Level 4 · Deep synthesis, tricky MSQ, or multi-case NAT",
    badgeClassName: "border-destructive/40 bg-destructive/10 text-destructive",
  },
  {
    value: 5,
    label: "Advanced",
    optionLabel: "Advanced (L5)",
    description: "Level 5 · Rank-decider or proof-level challenge",
    badgeClassName:
      "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink",
  },
] as const

const DIFFICULTY_BY_VALUE = new Map<number, QuestionDifficultyMeta>(
  QUESTION_DIFFICULTY_LEVELS.map((entry) => [entry.value, entry])
)

export function getQuestionDifficultyMeta(
  level: number | null | undefined
): QuestionDifficultyMeta | null {
  if (level === null || level === undefined) return null
  return DIFFICULTY_BY_VALUE.get(level) ?? null
}
