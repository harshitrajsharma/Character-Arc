import type { BaseTopic } from "@/types/progressapp/domain"

export type TopicProgressState = Pick<
  BaseTopic,
  | "learningStatus"
  | "revisionCount"
  | "practiceCount"
  | "testCount"
  | "learningCompletedAt"
  | "lastRevised"
  | "lastPracticed"
  | "nextRevision"
>

function toDate(value: unknown) {
  if (typeof value !== "string") return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function readTopicProgress(properties: unknown): TopicProgressState {
  const values =
    properties && typeof properties === "object" && !Array.isArray(properties)
      ? (properties as Record<string, unknown>)
      : {}
  return {
    learningStatus: values.learningStatus === true,
    revisionCount:
      typeof values.revisionCount === "number" ? values.revisionCount : 0,
    practiceCount:
      typeof values.practiceCount === "number" ? values.practiceCount : 0,
    testCount: typeof values.testCount === "number" ? values.testCount : 0,
    learningCompletedAt: toDate(values.learningCompletedAt),
    lastRevised: toDate(values.lastRevised),
    lastPracticed: toDate(values.lastPracticed),
    nextRevision: toDate(values.nextRevision),
  }
}

export function serializeTopicProgress(properties: unknown) {
  const progress = readTopicProgress(properties)
  return {
    learningStatus: progress.learningStatus,
    revisionCount: progress.revisionCount,
    practiceCount: progress.practiceCount,
    testCount: progress.testCount,
    learningCompletedAt: progress.learningCompletedAt?.toISOString() ?? null,
    lastRevised: progress.lastRevised?.toISOString() ?? null,
    lastPracticed: progress.lastPracticed?.toISOString() ?? null,
    nextRevision: progress.nextRevision?.toISOString() ?? null,
  }
}
