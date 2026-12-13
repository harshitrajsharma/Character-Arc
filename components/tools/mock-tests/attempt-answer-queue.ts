import type { ToolActionErrorCode } from "@/lib/tools/errors"
import { MAX_ANSWER_BATCH } from "@/lib/tools/mock-tests/attempt-state"

export type AttemptAnswerChange = {
  questionId: string
  selectedOptionKeys: string[]
  answerText: string | null
  timeSpentSeconds: number | null
}

type SaveFailure = { error: string; code: ToolActionErrorCode }
type AnswerBatch = {
  expectedRevision: number
  idempotencyKey: string
  answers: AttemptAnswerChange[]
}
export type AttemptAnswerDraft = {
  version: 1
  revision: number
  answers: AttemptAnswerChange[]
  batch: AnswerBatch | null
}
type SaveSnapshot = {
  status: "idle" | "saving" | "saved" | "error"
  pendingCount: number
  failure: SaveFailure | null
  retryable: boolean
  backupFailed: boolean
}

const terminalErrors = new Set<ToolActionErrorCode>([
  "ATTEMPT_EXPIRED",
  "ATTEMPT_CLOSED",
  "REVISION_CONFLICT",
  "NOT_AVAILABLE",
  "FORBIDDEN",
  "INVALID_INPUT",
])

function normalizeAnswer(answer: AttemptAnswerChange): AttemptAnswerChange {
  return {
    ...answer,
    selectedOptionKeys: [...answer.selectedOptionKeys].sort(),
    answerText: answer.answerText?.trim() || null,
  }
}

function sameAnswer(
  left: AttemptAnswerChange,
  right: AttemptAnswerChange | undefined
) {
  const rightKeys = right?.selectedOptionKeys ?? []
  return (
    left.answerText === (right?.answerText ?? null) &&
    left.selectedOptionKeys.length === rightKeys.length &&
    left.selectedOptionKeys.every((key, index) => key === rightKeys[index])
  )
}

export function createAttemptAnswerQueue({
  answerRevision,
  initialAnswers,
  draft,
  persist,
  createKey,
  save,
}: {
  answerRevision: number
  initialAnswers: AttemptAnswerChange[]
  draft?: AttemptAnswerDraft | null
  persist?: (draft: AttemptAnswerDraft | null) => Promise<void>
  createKey: () => string
  save: (
    batch: AnswerBatch
  ) => Promise<{ answerRevision: number } | SaveFailure>
}) {
  const acknowledged = new Map(
    initialAnswers.map((answer) => [answer.questionId, normalizeAnswer(answer)])
  )
  const unsaved = new Map(
    (draft?.answers ?? []).map((answer) => [answer.questionId, answer])
  )
  const listeners = new Set<() => void>()
  let revision = draft?.revision ?? answerRevision
  let batch = draft?.batch ?? null
  let run: Promise<boolean> | null = null
  const revisionConflict = {
    code: "REVISION_CONFLICT",
    error:
      "Another session saved newer answers. Your draft is still on this device.",
  } satisfies SaveFailure
  let failure: SaveFailure | null =
    revision !== answerRevision && (!batch || revision > answerRevision)
      ? revisionConflict
      : null
  let closed = false
  let hasSaved = false
  let backupFailed = false
  let snapshot: SaveSnapshot = {
    status: failure ? "error" : unsaved.size ? "saving" : "idle",
    pendingCount: unsaved.size,
    failure,
    retryable: false,
    backupFailed,
  }

  function publish() {
    const retryable = !closed && !!failure && !terminalErrors.has(failure.code)
    const status = failure
      ? "error"
      : unsaved.size
        ? "saving"
        : hasSaved
          ? "saved"
          : "idle"
    if (
      status === snapshot.status &&
      failure === snapshot.failure &&
      retryable === snapshot.retryable &&
      backupFailed === snapshot.backupFailed &&
      unsaved.size === snapshot.pendingCount
    ) {
      return
    }
    snapshot = {
      status,
      pendingCount: unsaved.size,
      failure,
      retryable,
      backupFailed,
    }
    for (const listener of listeners) listener()
  }

  async function persistDraft() {
    if (!persist) return
    try {
      await persist(
        unsaved.size || batch
          ? {
              version: 1,
              revision,
              answers: [...unsaved.values()],
              batch,
            }
          : null
      )
      backupFailed = false
    } catch {
      backupFailed = true
    }
    publish()
  }

  function enqueue(change: AttemptAnswerChange) {
    if (closed) return false
    const desired = normalizeAnswer(change)
    const current = unsaved.get(desired.questionId)
    const inBatch = batch?.answers.some(
      (answer) => answer.questionId === desired.questionId
    )
    if (!inBatch && sameAnswer(desired, acknowledged.get(desired.questionId))) {
      const removed = unsaved.delete(desired.questionId)
      if (removed) {
        publish()
        void persistDraft()
      }
      return removed
    }
    if (current && sameAnswer(desired, current)) return false
    unsaved.set(desired.questionId, desired)
    publish()
    void persistDraft()
    return true
  }

  async function drain() {
    while (!closed && unsaved.size > 0) {
      // An ambiguous transport failure may already have committed. Reuse the
      // entire original request until its idempotent acknowledgement arrives.
      batch ??= {
        expectedRevision: revision,
        idempotencyKey: createKey(),
        answers: [...unsaved.values()].slice(0, MAX_ANSWER_BATCH),
      }
      failure = null
      publish()
      try {
        if (persist) await persistDraft()
        if (closed) return false
        const result = await save(batch)
        if ("error" in result) {
          failure = result
          publish()
          return false
        }
        if (result.answerRevision < answerRevision) {
          failure = revisionConflict
          publish()
          return false
        }
        revision = result.answerRevision
        for (const answer of batch.answers) {
          acknowledged.set(answer.questionId, answer)
          const latest = unsaved.get(answer.questionId)
          if (latest && sameAnswer(latest, answer))
            unsaved.delete(answer.questionId)
        }
        batch = null
        hasSaved = true
        publish()
        if (persist) await persistDraft()
      } catch {
        failure = {
          code: "RUN_FAILED",
          error:
            "The connection interrupted the save. Retry to confirm your answers.",
        }
        publish()
        return false
      }
    }
    return unsaved.size === 0
  }

  function flush() {
    if (run) return run
    if (unsaved.size === 0) return Promise.resolve(true)
    if (closed || (failure && terminalErrors.has(failure.code))) {
      return Promise.resolve(false)
    }
    run = Promise.resolve()
      .then(drain)
      .finally(() => {
        run = null
      })
    return run
  }

  return {
    enqueue,
    flush,
    async stop() {
      closed = true
      publish()
      if (run) await run
      return unsaved.size
    },
    async clearDraft() {
      closed = true
      if (run) await run
      unsaved.clear()
      batch = null
      await persistDraft()
      return !backupFailed
    },
    getRevision: () => revision,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

export type AttemptAnswerQueue = ReturnType<typeof createAttemptAnswerQueue>
