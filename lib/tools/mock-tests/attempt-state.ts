import { ToolActionExecutionError } from "@/lib/tools/errors"

export const MAX_ANSWER_BATCH = 50

export function getAttemptDeadline(
  startedAt: Date,
  durationMinutes: number | null
) {
  return durationMinutes === null
    ? null
    : new Date(startedAt.getTime() + durationMinutes * 60_000)
}

export function requireAnswerRevision(
  actual: number,
  expected: number | undefined
) {
  if (
    expected === undefined ||
    !Number.isSafeInteger(expected) ||
    expected < 0
  ) {
    throw new ToolActionExecutionError(
      "Confirm the latest saved answer revision before changing this attempt.",
      "INVALID_INPUT"
    )
  }
  if (expected !== actual) {
    throw new ToolActionExecutionError(
      "This attempt has newer saved changes. Reopen the attempt to load them.",
      "REVISION_CONFLICT"
    )
  }
}

export function requireOpenAnswerWindow(deadlineAt: Date | null, now: Date) {
  if (deadlineAt !== null && now >= deadlineAt) {
    throw new ToolActionExecutionError(
      "The exam deadline has passed. Only answers saved before the deadline can be graded.",
      "ATTEMPT_EXPIRED"
    )
  }
}
