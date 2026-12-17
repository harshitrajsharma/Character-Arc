import type { Prisma } from "@/generated/prisma/client"
import { sharedPaperWhere } from "@/lib/tools/mock-tests/community-access"

export const LEADERBOARD_PAGE_SIZE = 10

type NumericLike = { toString(): string } | number | null

export type LeaderboardAttemptRecord = {
  id: string
  userId: string
  score: NumericLike
  maxScore: NumericLike
  timeSpentSeconds: number | null
  submittedAt: Date | null
  version?: { resultReleaseAt: Date | null } | null
  user: {
    displayName: string | null
    avatarUrl: string | null
  }
}

export type MappedLeaderboardEntry = {
  rowKey: string
  rank: number
  isCurrentUser: boolean
  userName: string
  userAvatarUrl: string | null
  score: number | null
  maxScore: number | null
  percentage: number | null
  timeSpentSeconds: number | null
  submittedAt: string | null
}

export type CommunityLeaderboardPage = {
  items: MappedLeaderboardEntry[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

function toNumeric(value: NumericLike): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value.toString())
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Computes bounded leaderboard pagination metadata and offset for a total entry count.
 */
export function leaderboardPageBounds(requested: unknown, total: number) {
  const numeric =
    typeof requested === "number"
      ? requested
      : typeof requested === "string" && /^\d+$/.test(requested.trim())
        ? Number(requested.trim())
        : 1
  const totalPages = Math.max(1, Math.ceil(total / LEADERBOARD_PAGE_SIZE))
  const page = Math.min(
    totalPages,
    Number.isSafeInteger(numeric) && numeric > 0 ? numeric : 1
  )
  return {
    page,
    pageSize: LEADERBOARD_PAGE_SIZE,
    totalPages,
    skip: (page - 1) * LEADERBOARD_PAGE_SIZE,
  }
}

/**
 * Returns true when an attempt's version has no scheduled hold or its release time has passed.
 */
export function isLeaderboardAttemptReleased(
  version: { resultReleaseAt: Date | null } | null | undefined,
  now = new Date()
): boolean {
  if (!version || !version.resultReleaseAt) return true
  return version.resultReleaseAt.getTime() <= now.getTime()
}

/**
 * Prisma where predicate for evaluated, opt-in, result-released shared-paper leaderboard rows.
 */
export function buildCommunityLeaderboardWhere(
  assessmentId: string,
  now = new Date()
): Prisma.AttemptWhereInput {
  return {
    assessmentId,
    assessment: sharedPaperWhere,
    status: "EVALUATED",
    showOnLeaderboard: true,
    score: { not: null },
    OR: [
      { versionId: null },
      {
        version: {
          OR: [
            { resultReleaseAt: null },
            { resultReleaseAt: { lte: now } },
          ],
        },
      },
    ],
  }
}

/**
 * Projects authorized leaderboard attempts to sanitized UI entries without exposing raw userId.
 */
export function mapCommunityLeaderboardEntries(
  attempts: LeaderboardAttemptRecord[],
  viewerUserId?: string,
  now = new Date(),
  rankOffset = 0
): MappedLeaderboardEntry[] {
  return attempts
    .filter((att) => isLeaderboardAttemptReleased(att.version, now))
    .map((att, index) => {
      const rank = rankOffset + index + 1
      const score = toNumeric(att.score)
      const maxScore = toNumeric(att.maxScore)
      const percentage =
        score !== null && maxScore !== null && maxScore > 0
          ? Math.round((score / maxScore) * 100)
          : null

      return {
        rowKey: att.id,
        rank,
        isCurrentUser: Boolean(viewerUserId && att.userId === viewerUserId),
        userName: att.user.displayName?.trim() || `Candidate ${rank}`,
        userAvatarUrl: att.user.avatarUrl ?? null,
        score,
        maxScore,
        percentage,
        timeSpentSeconds: att.timeSpentSeconds,
        submittedAt: att.submittedAt?.toISOString() ?? null,
      }
    })
}
