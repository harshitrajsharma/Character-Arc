import type { BaseTopic } from "@/types/progressapp/domain"
import type { TopicProgressState } from "@/lib/tools/exam-prep/progress/topic-progress-state"
import {
  applyTopicProgress,
  getTopicStageCount,
  type SyllabusStage,
} from "./syllabus-model"

type TopicChange =
  | { stage: "learning"; value: boolean }
  | {
      stage: Exclude<SyllabusStage, "learning">
      value: number
    }

type PendingChange = TopicChange & { changedAt: Date }
type TopicScope = { chapterId: string; topicId: string }
type PendingTopic = {
  scope: TopicScope
  startedLearned: boolean
  confirmed: TopicProgressState
  lastPublished: TopicProgressState | null
  inFlight?: PendingChange
  waiting: PendingChange[]
}

function sameInstant(
  left: Date | null | undefined,
  right: Date | null | undefined
): boolean {
  return (left?.getTime() ?? null) === (right?.getTime() ?? null)
}

export function areTopicProgressStatesEqual(
  left: TopicProgressState,
  right: TopicProgressState
): boolean {
  return (
    left.learningStatus === right.learningStatus &&
    left.revisionCount === right.revisionCount &&
    left.practiceCount === right.practiceCount &&
    left.testCount === right.testCount &&
    sameInstant(left.learningCompletedAt, right.learningCompletedAt) &&
    sameInstant(left.lastRevised, right.lastRevised) &&
    sameInstant(left.lastPracticed, right.lastPracticed) &&
    sameInstant(left.nextRevision, right.nextRevision)
  )
}

export function createTopicProgressQueue({
  save,
  publish,
  clearPending,
  reportError,
  learned,
}: {
  save: (topicId: string, change: TopicChange) => Promise<TopicProgressState>
  publish: (
    scope: TopicScope,
    progress: TopicProgressState,
    pending: boolean
  ) => void
  clearPending?: (scope: TopicScope) => void
  reportError: (error: unknown) => void
  learned: (scope: TopicScope) => void
}) {
  const pending = new Map<string, PendingTopic>()

  function publishPending(entry: PendingTopic) {
    let progress = entry.confirmed
    if (entry.inFlight) {
      const { stage, value, changedAt } = entry.inFlight
      progress = applyTopicProgress(progress, stage, value, changedAt)
    }
    for (const { stage, value, changedAt } of entry.waiting) {
      progress = applyTopicProgress(progress, stage, value, changedAt)
    }
    entry.lastPublished = progress
    publish(entry.scope, progress, true)
  }

  async function drain(entry: PendingTopic) {
    const unconfirmed = new Set<SyllabusStage>()
    for (
      let change = entry.waiting.shift();
      change;
      change = entry.waiting.shift()
    ) {
      if (
        !unconfirmed.has(change.stage) &&
        getTopicStageCount(entry.confirmed, change.stage) ===
          Number(change.value)
      )
        continue
      entry.inFlight = change
      publishPending(entry)
      try {
        entry.confirmed = await save(entry.scope.topicId, change)
        unconfirmed.delete(change.stage)
      } catch (error) {
        // The server can commit even if its response is lost. A queued
        // correction must still run when it matches the old acknowledgement.
        unconfirmed.add(change.stage)
        if (!entry.waiting.some((queued) => queued.stage === change.stage))
          reportError(error)
      } finally {
        entry.inFlight = undefined
      }
    }

    pending.delete(entry.scope.topicId)
    if (
      clearPending &&
      entry.lastPublished !== null &&
      areTopicProgressStatesEqual(entry.lastPublished, entry.confirmed)
    ) {
      clearPending(entry.scope)
    } else {
      publish(entry.scope, entry.confirmed, false)
    }
    if (!entry.startedLearned && entry.confirmed.learningStatus)
      learned(entry.scope)
  }

  return (chapterId: string, topic: BaseTopic, change: TopicChange) => {
    const next = { ...change, changedAt: new Date() }
    const active = pending.get(topic.id)
    if (active) {
      // Absolute writes for the same stage can replace consecutive later
      // intents. Preserve order across stages because learning gates practice.
      if (active.waiting.at(-1)?.stage === change.stage) active.waiting.pop()
      active.waiting.push(next)
      publishPending(active)
      return
    }

    const initialConfirmed: TopicProgressState = {
      learningStatus: topic.learningStatus,
      revisionCount: topic.revisionCount,
      practiceCount: topic.practiceCount,
      testCount: topic.testCount,
      learningCompletedAt: topic.learningCompletedAt,
      lastRevised: topic.lastRevised,
      lastPracticed: topic.lastPracticed,
      nextRevision: topic.nextRevision,
    }
    const entry: PendingTopic = {
      scope: { chapterId, topicId: topic.id },
      startedLearned: topic.learningStatus,
      confirmed: initialConfirmed,
      lastPublished: initialConfirmed,
      waiting: [next],
    }
    pending.set(topic.id, entry)
    void drain(entry)
  }
}
