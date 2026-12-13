import type { Metadata } from "next"
import { notFound } from "next/navigation"

import {
  getCommunityPaperDetail,
  getCommunityPaperLeaderboard,
} from "@/lib/tools/definitions/mock-tests/repository"
import { getAppShellData } from "@/lib/workspaces/workspace-access"
import { getVerifiedClaims } from "@/lib/auth/session"
import { CommunityPaperLanding } from "@/components/tools/mock-tests/community-paper-landing"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ assessmentId: string }>
}): Promise<Metadata> {
  const { assessmentId } = await params
  const paper = await getCommunityPaperDetail(assessmentId)
  if (!paper) {
    return { title: "Mock Test Paper Not Found" }
  }
  return {
    title: `${paper.title} — Mock Test Paper`,
    description:
      paper.summary ??
      `Practice ${paper.title} with ${paper.questionCount} questions and live cohort leaderboard.`,
  }
}

export default async function CommunityPaperSharePage({
  params,
}: {
  params: Promise<{ assessmentId: string }>
}) {
  const { assessmentId } = await params
  const paper = await getCommunityPaperDetail(assessmentId)
  if (!paper) notFound()

  const [leaderboard, memberships] = await Promise.all([
    getCommunityPaperLeaderboard(assessmentId),
    getVerifiedClaims().then((claims) => (claims ? getAppShellData() : [])),
  ])

  const authorWorkspace = memberships.find((membership) =>
    membership.slug === paper.workspaceSlug && membership.role !== "VIEWER"
  )
  const personalWorkspace = memberships.find((membership) =>
    membership.kind === "PERSONAL" && membership.role === "OWNER" &&
    membership.installations.some(({ toolDefinition }) => toolDefinition.key === "core.mock-tests")
  )

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pt-20 pb-12 sm:pb-16 md:px-6 xl:px-8">
      <CommunityPaperLanding
        paper={paper}
        leaderboard={leaderboard}
        userWorkspaceSlug={authorWorkspace?.slug ?? personalWorkspace?.slug}
        isAuthorOrInSameWorkspace={Boolean(authorWorkspace)}
        signedIn={memberships.length > 0}
      />
    </main>
  )
}
