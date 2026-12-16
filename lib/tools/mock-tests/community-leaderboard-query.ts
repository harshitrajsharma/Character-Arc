import type { Prisma } from "@/generated/prisma/client"
import { sharedPaperWhere } from "@/lib/tools/mock-tests/community-access"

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

function toNumeric(value: NumericLike): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value.toString())
  return Number.isFinite(parsed) ? parsed : null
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
  now = new Date()
): MappedLeaderboardEntry[] {
  return attempts
    .filter((att) => isLeaderboardAttemptReleased(att.version, now))
    .map((att, index) => {
      const score = toNumeric(att.score)
      const maxScore = toNumeric(att.maxScore)
      const percentage =
        score !== null && maxScore !== null && maxScore > 0
          ? Math.round((score / maxScore) * 100)
          : null

      return {
        rowKey: att.id,
        rank: index + 1,
        isCurrentUser: Boolean(viewerUserId && att.userId === viewerUserId),
        userName: att.user.displayName ?? `Candidate ${index + 1}`,
        userAvatarUrl: att.user.avatarUrl ?? null,
        score,
        maxScore,
        percentage,
        timeSpentSeconds: att.timeSpentSeconds,
        submittedAt: att.submittedAt?.toISOString() ?? null,
      }
    })
}
