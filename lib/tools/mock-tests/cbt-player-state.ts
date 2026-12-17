import type { QuestionKind } from "@/generated/prisma/enums"

export type CbtQuestionDescriptor = {
  id: string
  kind: QuestionKind
  selectedKeys: string[]
  answerText: string | null
  timeSpentSeconds: number | null
}

export type AnswerState = {
  selectedKeys: string[]
  answerText: string | null
  isMarkedForReview: boolean
  visited: boolean
}

export type WorkingSelection = {
  questionId: string
  selectedKeys: string[]
  answerText: string | null
}

export type PaletteStatus = ReturnType<typeof getPaletteStatus>

export const EMPTY_ANSWER: AnswerState = {
  selectedKeys: [],
  answerText: null,
  isMarkedForReview: false,
  visited: false,
}

/** Whether a selection or answer contains a non-empty candidate response. */
export function hasQuestionResponse(
  question: Pick<CbtQuestionDescriptor, "kind">,
  selection: Pick<WorkingSelection, "selectedKeys" | "answerText">
): boolean {
  if (question.kind === "SHORT_ANSWER" || question.kind === "NUMERIC") {
    return Boolean(selection.answerText?.trim())
  }
  return selection.selectedKeys.length > 0
}

/** Derives the TCS iON 5-state palette status exclusively from committed answer state. */
export function getPaletteStatus(
  question: Pick<CbtQuestionDescriptor, "kind">,
  answer: AnswerState
) {
  const answered = hasQuestionResponse(question, answer)
  if (answer.isMarkedForReview) {
    return answered ? "answeredAndMarked" : "markedForReview"
  }
  if (answered) return "answered"
  return answer.visited ? "notAnswered" : "notVisited"
}

export function countPaletteStatuses(
  questions: Array<Pick<CbtQuestionDescriptor, "id">>,
  statuses: Record<string, PaletteStatus>
) {
  const counts = {
    answered: 0,
    notAnswered: 0,
    markedForReview: 0,
    answeredAndMarked: 0,
    notVisited: 0,
  }
  for (const question of questions) {
    counts[statuses[question.id] ?? "notVisited"]++
  }
  return counts
}

export function createWorkingSelection(
  questionId: string,
  committed: AnswerState | undefined
): WorkingSelection {
  return {
    questionId,
    selectedKeys: committed ? [...committed.selectedKeys] : [],
    answerText: committed?.answerText ?? null,
  }
}

/** Returns true when the active working selection differs from the committed answer. */
export function hasUnsavedWorkingChange(
  question: Pick<CbtQuestionDescriptor, "id" | "kind">,
  committed: AnswerState | undefined,
  working: WorkingSelection | null | undefined
): boolean {
  if (!working || working.questionId !== question.id) return false
  const base = committed ?? EMPTY_ANSWER
  if (question.kind === "SHORT_ANSWER" || question.kind === "NUMERIC") {
    return (working.answerText ?? "").trim() !== (base.answerText ?? "").trim()
  }
  const workingSorted = [...working.selectedKeys].sort()
  const committedSorted = [...base.selectedKeys].sort()
  if (workingSorted.length !== committedSorted.length) return true
  return workingSorted.some((key, index) => key !== committedSorted[index])
}

/** Builds initial committed answer map from hydrated server answers + local offline draft/position. */
export function createInitialCommittedAnswers(
  questions: CbtQuestionDescriptor[],
  restoredAnswers: Map<
    string,
    { selectedOptionKeys: string[]; answerText: string | null }
  >,
  markedIds: Set<string>,
  visitedIds: Set<string>,
  initialIndex: number
): Map<string, AnswerState> {
  return new Map<string, AnswerState>(
    questions.map((question, index) => {
      const restored = restoredAnswers.get(question.id)
      return [
        question.id,
        {
          selectedKeys: restored
            ? [...restored.selectedOptionKeys]
            : [...question.selectedKeys],
          answerText: restored ? restored.answerText : question.answerText,
          isMarkedForReview: markedIds.has(question.id),
          visited: index === initialIndex || visitedIds.has(question.id),
        },
      ]
    })
  )
}

/** Computes next working selection when candidate clicks an MCQ/MSQ/TF option. */
export function applyWorkingOptionToggle(
  question: Pick<CbtQuestionDescriptor, "id" | "kind">,
  working: WorkingSelection,
  key: string
): WorkingSelection {
  const currentKeys =
    working.questionId === question.id ? working.selectedKeys : []
  let nextKeys: string[]
  if (question.kind === "SINGLE_CHOICE" || question.kind === "TRUE_FALSE") {
    nextKeys = currentKeys.includes(key) ? [] : [key]
  } else {
    nextKeys = currentKeys.includes(key)
      ? currentKeys.filter((candidate) => candidate !== key)
      : [...currentKeys, key]
  }
  return {
    questionId: question.id,
    selectedKeys: nextKeys,
    answerText: working.questionId === question.id ? working.answerText : null,
  }
}

/** Computes committed state for Save & Next or Mark for Review & Next. */
export function buildCommittedAnswerFromWorking(
  question: Pick<CbtQuestionDescriptor, "id">,
  working: WorkingSelection,
  isMarkedForReview: boolean
): AnswerState {
  const aligned = working.questionId === question.id
  return {
    selectedKeys: aligned ? [...working.selectedKeys] : [],
    answerText: aligned ? working.answerText : null,
    isMarkedForReview,
    visited: true,
  }
}

/** Computes cleared committed + working states for Clear Response. */
export function buildClearedAnswer(questionId: string): {
  committed: AnswerState
  working: WorkingSelection
} {
  return {
    committed: {
      selectedKeys: [],
      answerText: null,
      isMarkedForReview: false,
      visited: true,
    },
    working: {
      questionId,
      selectedKeys: [],
      answerText: "",
    },
  }
}

/** Ensures a visited target question has visited: true in committed state and returns its working copy. */
export function resolveTargetVisitState(
  question: Pick<CbtQuestionDescriptor, "id" | "kind">,
  previousCommitted: AnswerState | undefined
): {
  committed: AnswerState
  statusChanged: boolean
  working: WorkingSelection
} {
  const prev = previousCommitted ?? EMPTY_ANSWER
  if (prev.visited) {
    return {
      committed: prev,
      statusChanged: false,
      working: createWorkingSelection(question.id, prev),
    }
  }
  const next: AnswerState = { ...prev, visited: true }
  const statusChanged =
    getPaletteStatus(question, prev) !== getPaletteStatus(question, next)
  return {
    committed: next,
    statusChanged,
    working: createWorkingSelection(question.id, next),
  }
}
