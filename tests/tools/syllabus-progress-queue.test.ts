// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, mock, test } from "bun:test"

import {
  areTopicProgressStatesEqual,
  createTopicProgressQueue,
} from "@/components/tools/exam-prep/subjects/syllabus/topic-progress-queue"
import { readTopicProgress } from "@/lib/tools/exam-prep/progress/topic-progress-state"
import type { TopicProgressState } from "@/lib/tools/exam-prep/progress/topic-progress-state"
import type { BaseTopic } from "@/types/progressapp/domain"

function makeTopic(id = "topic"): BaseTopic {
  return {
    ...readTopicProgress({}),
    id,
    name: id,
    chapterId: "chapter",
    important: false,
    position: 0,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  }
}

function createHarness() {
  const requests: PromiseWithResolvers<TopicProgressState>[] = []
  const save = mock((_topicId: string, _change: unknown) => {
    const request = Promise.withResolvers<TopicProgressState>()
    requests.push(request)
    return request.promise
  })
  const publish = mock(
    (_scope: unknown, _progress: TopicProgressState, _pending: boolean) => {}
  )
  const reportError = mock((_error: unknown) => {})
  const learned = mock((_scope: unknown) => {})
  const clearPending = mock((_scope: unknown) => {})
  const enqueue = createTopicProgressQueue({
    save,
    publish,
    clearPending,
    reportError,
    learned,
  })
  const acknowledge = async (index: number, state: unknown) => {
    requests[index]!.resolve(readTopicProgress(state))
    await requests[index]!.promise
  }
  return {
    requests,
    save,
    publish,
    clearPending,
    reportError,
    learned,
    enqueue,
    acknowledge,
  }
}

describe("syllabus progress queue", () => {
  test("renders rapid corrections immediately and does not send a redundant final write", async () => {
    const { enqueue, save, publish, learned, acknowledge } = createHarness()
    const topic = makeTopic()
    enqueue("chapter", topic, { stage: "learning", value: true })
    enqueue("chapter", topic, { stage: "learning", value: false })
    expect(publish.mock.lastCall?.[1].learningStatus).toBe(false)
    enqueue("chapter", topic, { stage: "learning", value: true })
    expect(publish.mock.lastCall).toEqual([
      { chapterId: "chapter", topicId: "topic" },
      expect.objectContaining({ learningStatus: true }),
      true,
    ])

    const completedAt = "2026-01-02T00:00:00.000Z"
    await acknowledge(0, {
      learningStatus: true,
      learningCompletedAt: completedAt,
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(publish.mock.lastCall?.[1].learningCompletedAt).toEqual(
      new Date(completedAt)
    )
    expect(publish.mock.lastCall?.[2]).toBe(false)
    expect(learned).toHaveBeenCalledTimes(1)
  })

  test("coalesces queued counts and keeps the latest visible through unrelated acknowledgements", async () => {
    const { enqueue, save, publish, acknowledge } = createHarness()
    const topic = { ...makeTopic(), learningStatus: true }
    enqueue("chapter", topic, { stage: "revision", value: 1 })
    enqueue("chapter", topic, { stage: "revision", value: 2 })
    enqueue("chapter", topic, { stage: "revision", value: 3 })
    enqueue("chapter", makeTopic("other"), { stage: "learning", value: true })
    expect(save.mock.calls.map(([id]: [string, unknown]) => id)).toEqual([
      "topic",
      "other",
    ])

    await acknowledge(1, { learningStatus: true })
    await acknowledge(0, { learningStatus: true, revisionCount: 1 })
    expect(save.mock.lastCall).toEqual([
      "topic",
      expect.objectContaining({ stage: "revision", value: 3 }),
    ])
    expect(publish.mock.lastCall?.[1].revisionCount).toBe(3)
    expect(publish.mock.lastCall?.[2]).toBe(true)
    await acknowledge(2, { learningStatus: true, revisionCount: 3 })
    expect(publish.mock.lastCall?.[2]).toBe(false)
  })

  test("sends a corrective write after a lost acknowledgement, even when it matches the initial value", async () => {
    const { enqueue, requests, save, reportError, acknowledge } =
      createHarness()
    const topic = makeTopic()
    enqueue("chapter", topic, { stage: "learning", value: true })
    enqueue("chapter", topic, { stage: "learning", value: false })

    requests[0]!.reject(new Error("Connection lost"))
    await requests[0]!.promise.catch(() => {})
    expect(save.mock.lastCall).toEqual([
      "topic",
      expect.objectContaining({ stage: "learning", value: false }),
    ])
    expect(reportError).not.toHaveBeenCalled()
    await acknowledge(1, { learningStatus: false })
  })

  test("rolls back a failed latest intent to the last confirmed progress", async () => {
    const { enqueue, requests, publish, reportError } = createHarness()
    const topic = { ...makeTopic(), learningStatus: true, practiceCount: 1 }
    const error = new Error("Could not save")
    enqueue("chapter", topic, { stage: "practice", value: 2 })
    requests[0]!.reject(error)
    await requests[0]!.promise.catch(() => {})
    expect(reportError).toHaveBeenCalledWith(error)
    expect(publish.mock.lastCall?.[1].practiceCount).toBe(1)
    expect(publish.mock.lastCall?.[2]).toBe(false)
  })

  test("skips redundant publish when confirmed progress matches optimistic state and only clears pending", async () => {
    const { enqueue, save, publish, clearPending, acknowledge } = createHarness()
    const topic = {
      ...makeTopic(),
      learningStatus: true,
      testCount: 1,
      learningCompletedAt: new Date("2026-01-01T00:00:00.000Z"),
    }

    enqueue("chapter", topic, { stage: "test", value: 2 })
    expect(save).toHaveBeenCalledTimes(1)
    expect(publish).toHaveBeenCalledTimes(1)
    expect(publish.mock.lastCall?.[1].testCount).toBe(2)
    expect(publish.mock.lastCall?.[2]).toBe(true)

    await acknowledge(0, {
      learningStatus: true,
      testCount: 2,
      learningCompletedAt: "2026-01-01T00:00:00.000Z",
    })

    // Confirmed progress matches optimistic state -> do not re-emit state update, only clear pending.
    expect(publish).toHaveBeenCalledTimes(1)
    expect(clearPending).toHaveBeenCalledTimes(1)
    expect(clearPending).toHaveBeenCalledWith({
      chapterId: "chapter",
      topicId: "topic",
    })
  })

  test("checks exact equality across counts and timestamps via areTopicProgressStatesEqual", () => {
    const base = readTopicProgress({
      learningStatus: true,
      revisionCount: 2,
      practiceCount: 1,
      testCount: 0,
      learningCompletedAt: "2026-02-01T00:00:00.000Z",
      lastRevised: "2026-02-02T00:00:00.000Z",
      lastPracticed: "2026-02-03T00:00:00.000Z",
      nextRevision: "2026-02-06T00:00:00.000Z",
    })
    expect(areTopicProgressStatesEqual(base, { ...base })).toBe(true)
    expect(
      areTopicProgressStatesEqual(base, {
        ...base,
        lastRevised: new Date("2026-02-02T00:00:01.000Z"),
      })
    ).toBe(false)
    expect(
      areTopicProgressStatesEqual(base, { ...base, practiceCount: 2 })
    ).toBe(false)
  })
})
