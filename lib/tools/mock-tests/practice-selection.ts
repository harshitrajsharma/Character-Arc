/**
 * Pure, I/O-free question selection and interleaving logic for the Practice Room.
 */
import type { QuestionKind } from "@/lib/tools/definitions/mock-tests/calculations/scoring"
import {
  normalizeQuestionTag,
  readQuestionMetadata,
} from "./question-metadata"

export type PracticePyqFilter = "ALL" | "PYQ" | "NON_PYQ"
export type PracticeHistoryStatus = "unseen" | "wrong_before" | "mastered"
export type PracticeOrder = "interleaved" | "weak_first" | "random"

export const PRACTICE_SESSION_MAX_QUESTIONS = 50
export const PRACTICE_SESSION_DEFAULT_LIMIT = 20

export type PracticeFilterInput = {
  blockIds?: string[]
  pyq?: PracticePyqFilter
  tags?: string[]
  difficulties?: number[]
  kinds?: QuestionKind[]
  historyStatus?: PracticeHistoryStatus | "ALL"
  order?: PracticeOrder
  limit?: number
}

export type PracticeQuestionHistory = {
  attempts: number
  misses: number
  lastIsCorrect: boolean | null
  lastMissedAtMs: number | null
}

export type PracticeCandidateQuestion = {
  id: string
  kind: QuestionKind
  difficulty: number | null
  metadata: unknown
  targets: Array<{ blockId: string; isPrimary?: boolean }>
  createdAtMs?: number
}

export function clampPracticeLimit(limit?: number | null): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return PRACTICE_SESSION_DEFAULT_LIMIT
  }
  return Math.max(1, Math.min(PRACTICE_SESSION_MAX_QUESTIONS, Math.trunc(limit)))
}

export function getQuestionHistoryStatus(
  history?: PracticeQuestionHistory
): PracticeHistoryStatus {
  if (!history || history.attempts === 0) return "unseen"
  if (history.lastIsCorrect === true) return "mastered"
  return "wrong_before"
}

/** Simple deterministic PRNG (Mulberry32) for reproducible seeded shuffles. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffleArray<T>(items: T[], rng: () => number): T[] {
  const copy = items.slice()
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = copy[i]!
    copy[i] = copy[j]!
    copy[j] = tmp
  }
  return copy
}

function primaryGroupKey(question: PracticeCandidateQuestion): string {
  const primary = question.targets.find((t) => t.isPrimary)
  return primary?.blockId ?? question.targets[0]?.blockId ?? "__unlinked__"
}

/**
 * Filters candidate questions and returns ordered question IDs clamped to `1..50`.
 */
export function selectPracticeQuestionIds(
  candidates: PracticeCandidateQuestion[],
  filters: PracticeFilterInput,
  options?: {
    /** Expanded allowed block IDs (including descendants of selected subjects/chapters). */
    allowedBlockIds?: ReadonlySet<string>
    historyByQuestion?: ReadonlyMap<string, PracticeQuestionHistory>
    proficiencyByBlock?: ReadonlyMap<string, number>
    seed?: number
  }
): string[] {
  const pyq = filters.pyq ?? "ALL"
  const normalizedTags = (filters.tags ?? [])
    .map(normalizeQuestionTag)
    .filter((tag) => tag.length > 0)
  const tagSet = new Set(normalizedTags)
  const difficultySet =
    filters.difficulties && filters.difficulties.length > 0
      ? new Set(filters.difficulties)
      : null
  const kindSet =
    filters.kinds && filters.kinds.length > 0 ? new Set(filters.kinds) : null
  const historyStatus = filters.historyStatus ?? "ALL"
  const allowedBlocks = options?.allowedBlockIds
  const historyMap = options?.historyByQuestion
  const proficiencyMap = options?.proficiencyByBlock

  const filtered = candidates.filter((question) => {
    if (allowedBlocks) {
      const hasMatchingTarget = question.targets.some((target) =>
        allowedBlocks.has(target.blockId)
      )
      if (!hasMatchingTarget) return false
    }

    const meta = readQuestionMetadata(question.metadata)
    const isPyq = meta.source?.isPyq === true
    if (pyq === "PYQ" && !isPyq) return false
    if (pyq === "NON_PYQ" && isPyq) return false

    if (tagSet.size > 0) {
      const qTags = meta.tags ?? []
      if (!qTags.some((tag) => tagSet.has(tag))) return false
    }

    if (difficultySet) {
      if (question.difficulty === null || !difficultySet.has(question.difficulty)) {
        return false
      }
    }

    if (kindSet && !kindSet.has(question.kind)) return false

    if (historyStatus !== "ALL") {
      const status = getQuestionHistoryStatus(historyMap?.get(question.id))
      if (status !== historyStatus) return false
    }

    return true
  })

  if (filtered.length === 0) return []

  const limit = clampPracticeLimit(filters.limit)
  const order: PracticeOrder = filters.order ?? "interleaved"
  const rng =
    options?.seed !== undefined ? seededRandom(options.seed) : Math.random

  if (order === "random") {
    return shuffleArray(filtered, rng)
      .slice(0, limit)
      .map((q) => q.id)
  }

  if (order === "weak_first") {
    const rankOf = (question: PracticeCandidateQuestion): number => {
      const status = getQuestionHistoryStatus(historyMap?.get(question.id))
      if (status === "wrong_before") return 0
      if (status === "unseen") return 1
      return 2
    }
    const lowestProficiencyOf = (question: PracticeCandidateQuestion): number => {
      if (!proficiencyMap || question.targets.length === 0) return 101
      let min = 101
      for (const target of question.targets) {
        const value = proficiencyMap.get(target.blockId)
        if (value !== undefined && value < min) min = value
      }
      return min
    }
    return filtered
      .slice()
      .sort((a, b) => {
        const rankDiff = rankOf(a) - rankOf(b)
        if (rankDiff !== 0) return rankDiff
        const profDiff = lowestProficiencyOf(a) - lowestProficiencyOf(b)
        if (profDiff !== 0) return profDiff
        const missA = historyMap?.get(a.id)?.lastMissedAtMs ?? 0
        const missB = historyMap?.get(b.id)?.lastMissedAtMs ?? 0
        if (missA !== missB) return missB - missA
        return a.id.localeCompare(b.id)
      })
      .slice(0, limit)
      .map((q) => q.id)
  }

  // Default: "interleaved" — round-robin across primary target block/topic.
  const buckets = new Map<string, PracticeCandidateQuestion[]>()
  for (const question of filtered) {
    const key = primaryGroupKey(question)
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.push(question)
    } else {
      buckets.set(key, [question])
    }
  }

  // Sort bucket keys deterministically, keeping unlinked questions after linked blocks
  // so multi-topic interleaving alternates linked topics cleanly first.
  const orderedKeys = [...buckets.keys()]
    .filter((key) => key !== "__unlinked__")
    .sort((a, b) => a.localeCompare(b))
  const queues = orderedKeys.map((key) => {
    const items = buckets.get(key)!
    return options?.seed !== undefined
      ? shuffleArray(items, rng)
      : items.slice().sort((a, b) => {
          const createdDiff = (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0)
          return createdDiff !== 0 ? createdDiff : a.id.localeCompare(b.id)
        })
  })
  const unlinkedItems = buckets.get("__unlinked__")
  const unlinkedQueue = unlinkedItems
    ? options?.seed !== undefined
      ? shuffleArray(unlinkedItems, rng)
      : unlinkedItems.slice().sort((a, b) => {
          const createdDiff = (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0)
          return createdDiff !== 0 ? createdDiff : a.id.localeCompare(b.id)
        })
    : []

  const interleaved: string[] = []
  let round = 0
  while (interleaved.length < limit) {
    let added = false
    for (const queue of queues) {
      if (round < queue.length) {
        interleaved.push(queue[round]!.id)
        added = true
        if (interleaved.length >= limit) break
      }
    }
    if (!added) break
    round += 1
  }

  for (const item of unlinkedQueue) {
    if (interleaved.length >= limit) break
    interleaved.push(item.id)
  }

  return interleaved
}

export function buildDefaultPracticeTitle(
  filters: PracticeFilterInput,
  questionCount: number
): string {
  const parts: string[] = []
  if (filters.pyq === "PYQ") parts.push("PYQ")
  else if (filters.pyq === "NON_PYQ") parts.push("Practice")

  if (filters.tags && filters.tags.length > 0) {
    parts.push(filters.tags.slice(0, 2).join(" & "))
  } else if (filters.historyStatus === "wrong_before") {
    parts.push("Missed Review")
  } else if (filters.historyStatus === "unseen") {
    parts.push("Unseen Drill")
  } else if (filters.order === "weak_first") {
    parts.push("Weak-Area Focus")
  } else {
    parts.push("Mixed Practice")
  }

  return `${parts.join(" · ")} (${questionCount} Qs)`
}
