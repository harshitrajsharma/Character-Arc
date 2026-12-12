import { ToolActionExecutionError } from "@/lib/tools/errors"

export const MAX_ANSWER_BATCH = 50

export function readAttemptState(
  value: unknown,
  startedAt: Date,
  durationMinutes: number | null
) {
  const metadata =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const calculatedDeadline =
    durationMinutes == null
      ? null
      : new Date(startedAt.getTime() + durationMinutes * 60_000).toISOString()
  const storedDeadline = metadata.deadlineAt
  const deadlineAt =
    storedDeadline === null ||
    (typeof storedDeadline === "string" &&
      Number.isFinite(Date.parse(storedDeadline)))
      ? storedDeadline
      : calculatedDeadline
  const revision = metadata.answerRevision

  return {
    metadata,
    deadlineAt,
    answerRevision:
      typeof revision === "number" &&
      Number.isSafeInteger(revision) &&
      revision >= 0
        ? revision
        : 0,
  }
}

export function requireAnswerRevision(actual: number, expected?: number) {
  if (expected !== undefined && expected !== actual) {
    throw new ToolActionExecutionError(
      "This attempt has newer saved changes. Reopen the attempt to load them.",
      "REVISION_CONFLICT"
    )
  }
}

export function requireOpenAnswerWindow(deadlineAt: string | null, now: Date) {
  if (deadlineAt !== null && now.getTime() >= Date.parse(deadlineAt)) {
    throw new ToolActionExecutionError(
      "The exam deadline has passed. Only answers saved before the deadline can be graded.",
      "ATTEMPT_EXPIRED"
    )
  }
}
