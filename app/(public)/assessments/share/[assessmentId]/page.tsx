import type { Metadata } from "next"
import { notFound } from "next/navigation"

import {
  getCommunityPaperDetail,
  getCommunityPaperLeaderboard,
} from "@/lib/tools/definitions/mock-tests/repository"
import { getAppShellData } from "@/lib/workspaces/workspace-access"
import { getVerifiedClaims } from "@/lib/auth/session"
import {
  buildAssessmentMetaDescription,
  resolveShareWorkspace,
} from "@/lib/tools/mock-tests/share-page-model"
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
    return { title: "Assessment Not Found" }
  }
  return {
    title: { absolute: `${paper.title} — Character Arc Assessment` },
    description: buildAssessmentMetaDescription(paper),
  }
}

export default async function CommunityPaperSharePage({
  params,
  searchParams,
}: {
  params: Promise<{ assessmentId: string }>
  searchParams: Promise<{ leaderboardPage?: string }>
}) {
  const [{ assessmentId }, query] = await Promise.all([params, searchParams])
  const [paper, claims] = await Promise.all([
    getCommunityPaperDetail(assessmentId),
    getVerifiedClaims(),
  ])
  if (!paper) notFound()

  const viewerUserId = claims?.sub ?? undefined
  const [leaderboard, memberships] = await Promise.all([
    getCommunityPaperLeaderboard(
      assessmentId,
      viewerUserId,
      query.leaderboardPage
    ),
    claims ? getAppShellData() : Promise.resolve([]),
  ])

  const {
    takeWorkspaceSlug,
    cloneWorkspaceSlug,
    cloneWorkspaceIsPersonal,
    navigationWorkspaceSlug,
    isAuthorOrInSameWorkspace,
  } = resolveShareWorkspace(memberships, paper.workspaceSlug)

  return (
    <main className="mx-auto w-full max-w-5xl px-3.5 pt-4 pb-10 sm:px-6 sm:pt-10 sm:pb-16 xl:px-8">
      <CommunityPaperLanding
        paper={paper}
        leaderboard={leaderboard}
        takeWorkspaceSlug={takeWorkspaceSlug}
        cloneWorkspaceSlug={cloneWorkspaceSlug}
        cloneWorkspaceIsPersonal={cloneWorkspaceIsPersonal}
        navigationWorkspaceSlug={navigationWorkspaceSlug}
        isAuthorOrInSameWorkspace={isAuthorOrInSameWorkspace}
        signedIn={Boolean(claims?.sub)}
      />
    </main>
  )
}
