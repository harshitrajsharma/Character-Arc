// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import { createAttemptAnswerQueue } from "@/components/tools/mock-tests/attempt-answer-queue"
import type { AttemptAnswerDraft } from "@/components/tools/mock-tests/attempt-answer-queue"

type QueueOptions = Parameters<typeof createAttemptAnswerQueue>[0]
type Batch = Parameters<QueueOptions["save"]>[0]
type SaveResult = Awaited<ReturnType<QueueOptions["save"]>>

function draft(
  questionId: string,
  answerText: string | null,
  selectedOptionKeys: string[] = []
) {
  return { questionId, selectedOptionKeys, answerText, timeSpentSeconds: 4 }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function setup(
  save: QueueOptions["save"],
  initialAnswers: QueueOptions["initialAnswers"] = []
) {
  let key = 0
  return createAttemptAnswerQueue({
    answerRevision: 5,
    initialAnswers,
    createKey: () => `key-${++key}`,
    save,
  })
}

describe("attempt answer persistence", () => {
  test("coalesces rapid drafts and makes no request for unchanged answers", async () => {
    const requests: Batch[] = []
    const queue = setup(
      async (batch) => {
        requests.push(batch)
        return { answerRevision: 6 }
      },
      [draft("unchanged", null, ["B", "A"])]
    )
    expect(queue.enqueue(draft("unchanged", " ", ["A", "B"]))).toBe(false)
    queue.enqueue(draft("number", "1"))
    queue.enqueue(draft("number", "12"))
    queue.enqueue(draft("number", "123"))
    queue.enqueue(draft("choice", null, ["B"]))

    expect(queue.getSnapshot().pendingCount).toBe(2)
    expect(await queue.flush()).toBe(true)
    expect(await queue.flush()).toBe(true)
    expect(queue.enqueue(draft("number", "123"))).toBe(false)
    expect(requests).toEqual([
      {
        expectedRevision: 5,
        idempotencyKey: "key-1",
        answers: [draft("number", "123"), draft("choice", null, ["B"])],
      },
    ])
    expect(queue.getRevision()).toBe(6)
    expect(queue.getSnapshot().status).toBe("saved")
  })

  test("waits for the original acknowledgement before sending the latest edit", async () => {
    const first = deferred<SaveResult>()
    const requests: Batch[] = []
    const queue = setup(
      async (batch) => {
        requests.push(batch)
        return requests.length === 1 ? first.promise : { answerRevision: 7 }
      },
      [draft("same-question", "original")]
    )
    queue.enqueue(draft("same-question", "replacement"))
    const saving = queue.flush()
    await Promise.resolve()
    queue.enqueue(draft("same-question", "original"))
    expect(queue.flush()).toBe(saving)
    expect(requests).toHaveLength(1)
    expect(queue.getSnapshot().status).toBe("saving")

    first.resolve({ answerRevision: 6 })
    expect(await saving).toBe(true)
    expect(
      requests.map(({ expectedRevision, answers }) => [
        expectedRevision,
        answers,
      ])
    ).toEqual([
      [5, [draft("same-question", "replacement")]],
      [6, [draft("same-question", "original")]],
    ])
    expect(queue.getRevision()).toBe(7)
  })

  test("retries an ambiguous batch exactly and keeps failures on other questions pending", async () => {
    const requests: Batch[] = []
    const queue = setup(async (batch) => {
      requests.push(batch)
      if (requests.length === 1) throw new Error("Connection dropped")
      return { answerRevision: requests.length === 2 ? 6 : 7 }
    })
    queue.enqueue(draft("first", "1"))
    expect(await queue.flush()).toBe(false)
    queue.enqueue(draft("second", "2"))
    queue.enqueue(draft("first", "3"))
    expect(queue.getSnapshot()).toMatchObject({
      status: "error",
      pendingCount: 2,
      retryable: true,
    })
    expect(await queue.flush()).toBe(true)
    expect(requests[1]).toEqual(requests[0])
    expect(requests[2]).toEqual({
      expectedRevision: 6,
      idempotencyKey: "key-2",
      answers: [draft("first", "3"), draft("second", "2")],
    })
    expect(queue.getSnapshot().pendingCount).toBe(0)
  })

  test("keeps a revision conflict visible and prevents stale retries", async () => {
    const requests: Batch[] = []
    const queue = setup(async (batch) => {
      requests.push(batch)
      return { error: "Saved elsewhere", code: "REVISION_CONFLICT" }
    })
    queue.enqueue(draft("first", "1"))
    expect(await queue.flush()).toBe(false)
    queue.enqueue(draft("second", "2"))
    expect(await queue.flush()).toBe(false)
    expect(queue.getSnapshot()).toMatchObject({
      status: "error",
      failure: { code: "REVISION_CONFLICT" },
      pendingCount: 2,
      retryable: false,
    })
    expect(requests).toHaveLength(1)
    expect(queue.getRevision()).toBe(5)
  })

  test("journals an exact request before use and replays it after a reload", async () => {
    const answer = draft("number", "42")
    const journal: { current: AttemptAnswerDraft | null } = { current: null }
    const persist = async (value: AttemptAnswerDraft | null) => {
      journal.current = structuredClone(value)
    }
    const queue = createAttemptAnswerQueue({
      answerRevision: 5,
      initialAnswers: [],
      persist,
      createKey: () => "committed-key",
      save: async (batch) => {
        expect(journal.current?.batch).toEqual(batch)
        throw new Error("The server committed but its reply was lost")
      },
    })
    queue.enqueue(answer)
    expect(await queue.flush()).toBe(false)
    const original = journal.current?.batch
    const resumed = createAttemptAnswerQueue({
      answerRevision: 6,
      initialAnswers: [answer],
      draft: journal.current,
      persist,
      createKey: () => {
        throw new Error("Replay must reuse the original key")
      },
      save: async (batch) => {
        expect(batch).toEqual(original)
        return { answerRevision: 6 }
      },
    })
    expect(await resumed.flush()).toBe(true)
    expect(resumed.getRevision()).toBe(6)
    expect(journal.current).toBeNull()
  })

  test("an old successful replay never replaces the newer loaded revision", async () => {
    const answer = draft("number", "old edit")
    const stored = {
      version: 1,
      revision: 5,
      answers: [answer],
      batch: {
        expectedRevision: 5,
        answers: [answer],
        idempotencyKey: "old-key",
      },
    } satisfies AttemptAnswerDraft
    const queue = createAttemptAnswerQueue({
      answerRevision: 7,
      initialAnswers: [draft("number", "newer server edit")],
      draft: stored,
      createKey: () => {
        throw new Error("Creating a new mutation would overwrite newer answers")
      },
      save: async () => ({ answerRevision: 6 }),
    })
    expect(await queue.flush()).toBe(false)
    expect(queue.getSnapshot()).toMatchObject({
      failure: { code: "REVISION_CONFLICT" },
      pendingCount: 1,
      retryable: false,
    })
  })

  test("still attempts server persistence when browser storage fails", async () => {
    const queue = createAttemptAnswerQueue({
      answerRevision: 5,
      initialAnswers: [],
      persist: async () => {
        throw new Error("Storage quota is unavailable")
      },
      createKey: () => "a-key",
      save: async () => ({ answerRevision: 6 }),
    })
    queue.enqueue(draft("number", "42"))
    expect(await queue.flush()).toBe(true)
    expect(queue.getSnapshot()).toMatchObject({
      status: "saved",
      backupFailed: true,
    })
  })

  test("stopping at the deadline settles an in-flight batch and leaves later edits unconfirmed", async () => {
    const first = deferred<SaveResult>()
    const requests: Batch[] = []
    const queue = setup((batch) => {
      requests.push(batch)
      return first.promise
    })
    queue.enqueue(draft("first", "1"))
    const saving = queue.flush()
    await Promise.resolve()
    queue.enqueue(draft("second", "2"))
    const stopping = queue.stop()
    expect(queue.enqueue(draft("third", "3"))).toBe(false)

    first.resolve({ answerRevision: 6 })
    expect(await saving).toBe(false)
    expect(await stopping).toBe(1)
    expect(await queue.flush()).toBe(false)
    expect(requests).toHaveLength(1)
    expect(queue.getRevision()).toBe(6)
  })

  test("bounds each batch and advances the revision before the next batch", async () => {
    const requests: Batch[] = []
    const queue = setup(async (batch) => {
      requests.push(batch)
      return { answerRevision: batch.expectedRevision + 1 }
    })
    for (let i = 0; i < 55; i++) queue.enqueue(draft(String(i), String(i)))
    expect(await queue.flush()).toBe(true)
    expect(
      requests.map((batch) => [batch.expectedRevision, batch.answers.length])
    ).toEqual([
      [5, 50],
      [6, 5],
    ])
  })
})
