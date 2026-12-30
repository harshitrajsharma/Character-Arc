import type { Metadata } from "next"

import { SetNavbarBreadcrumbs } from "@/components/navigation/breadcrumb-context"
import { PracticeHubView } from "@/components/tools/mock-tests/practice-hub-view"
import { getPracticeHubData } from "@/lib/tools/mock-tests/practice-page"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export const metadata: Metadata = { title: "Practice Room — Assessments" }
export const dynamic = "force-dynamic"

export default async function PracticeHubPage({
  params,
}: {
  params: Promise<{ workspaceSlug: string }>
}) {
  const { workspaceSlug } = await params
  const data = await getPracticeHubData(workspaceSlug)

  return (
    <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 pt-20 pb-32 sm:pb-16 md:px-6 xl:px-10">
      <SetNavbarBreadcrumbs
        pathname={workspaceRoutes.mockTests.practice(workspaceSlug)}
        segments={[
          {
            label: "Workspace",
            href: `/workspace/${encodeURIComponent(workspaceSlug)}`,
          },
          {
            label: "Assessments",
            href: workspaceRoutes.mockTests.home(workspaceSlug),
          },
          { label: "Practice Room" },
        ]}
        backHref={workspaceRoutes.mockTests.home(workspaceSlug)}
        backLabel="Back to Assessments"
      />

      <PracticeHubView
        workspaceSlug={data.workspaceSlug}
        activeSessions={data.activeSessions}
        completedSessions={data.completedSessions}
        summary={data.insights.summary}
        availableTags={data.availableTags}
        blockOptions={data.blockOptions}
        totalQuestionCount={data.totalQuestionCount}
      />
    </main>
  )
}
