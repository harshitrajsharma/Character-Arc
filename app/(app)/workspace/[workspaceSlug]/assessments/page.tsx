import type { Metadata } from "next"
import { CircleAlertIcon } from "lucide-react"

import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { isCommunityDiscoveryEnabled } from "@/lib/tools/availability"
import { SetNavbarBreadcrumbs } from "@/components/navigation/breadcrumb-context"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { MockTestsDashboard } from "@/components/tools/mock-tests/mock-tests-dashboard"
import { prisma } from "@/lib/prisma"
import { getMockTestsOverview } from "@/lib/tools/definitions/mock-tests/repository"
import { getAttemptHistoryAction } from "@/lib/tools/mock-tests/actions/attempt-history-actions"
import { listPracticeSessions } from "@/lib/tools/mock-tests/practice-service"
import {
  getWorkspaceIdentity,
  requireActiveToolInstallation,
} from "@/lib/workspaces/workspace-access"

export const metadata: Metadata = { title: "Assessments — Dashboard" }
export const dynamic = "force-dynamic"

export default async function MockTestsPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceSlug: string }>
  searchParams: Promise<{ tab?: string | string[]; attemptPage?: string | string[] }>
}) {
  const { workspaceSlug } = await params
  const { tab, attemptPage } = await searchParams
  const communityEnabled = isCommunityDiscoveryEnabled()
  const requestedTab = Array.isArray(tab) ? tab[0] : tab
  const activeTab =
    requestedTab === "attempts"
      ? "attempts"
      : communityEnabled && requestedTab === "community"
        ? "community"
        : "workspace"
  const [workspace, installation] = await Promise.all([
    getWorkspaceIdentity(workspaceSlug),
    requireActiveToolInstallation(workspaceSlug, "core.mock-tests"),
  ])

  const [overview, attemptHistory, activePracticeSessions] = await Promise.all([
    getMockTestsOverview(workspace.id, workspaceSlug, installation.id, {
      includeWorkspacePapers: activeTab === "workspace",
      includeCommunity: communityEnabled && activeTab === "community",
    }),
    activeTab === "attempts"
      ? getAttemptHistoryAction({
          workspaceSlug,
          page: Array.isArray(attemptPage) ? attemptPage[0] : attemptPage,
        })
      : null,
    listPracticeSessions(prisma, {
      workspaceId: workspace.id,
      workspaceSlug,
      userId: workspace.userId,
      status: "ACTIVE",
      limit: 3,
    }).catch(() => []),
  ])

  const canWrite = workspace.role !== "VIEWER"

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 pt-20 pb-28 sm:pb-16 md:px-6 xl:px-10">
      <SetNavbarBreadcrumbs
        pathname={workspaceRoutes.mockTests.home(workspaceSlug)}
        segments={[
          {
            label: "Workspace",
            href: `/workspace/${encodeURIComponent(workspaceSlug)}`,
          },
          { label: "Assessments" },
        ]}
        backHref={`/workspace/${encodeURIComponent(workspaceSlug)}`}
        backLabel="Back to Workspace"
      />
      {overview.issue ? (
        <Alert variant="destructive" className="mt-6">
          <CircleAlertIcon aria-hidden="true" />
          <AlertTitle>Your tests are temporarily unavailable</AlertTitle>
          <AlertDescription>
            Your saved workspace data remains private. Refresh after the latest
            workspace setup has completed.
          </AlertDescription>
        </Alert>
      ) : null}

      <MockTestsDashboard
        workspaceSlug={workspaceSlug}
        activeTab={activeTab}
        communityEnabled={communityEnabled}
        assessments={overview.assessments}
        communityAssessments={overview.communityAssessments}
        recentAttempts={overview.recentAttempts}
        activePracticeSessions={overview.issue ? [] : activePracticeSessions}
        attemptHistory={attemptHistory}
        canWrite={canWrite}
      />
    </main>
  )
}
