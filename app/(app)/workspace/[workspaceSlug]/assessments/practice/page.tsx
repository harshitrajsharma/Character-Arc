import type { Metadata } from "next"

import { SetNavbarBreadcrumbs } from "@/components/navigation/breadcrumb-context"
import { PracticeHubView } from "@/components/tools/mock-tests/practice-hub-view"
import { getPracticeHubData } from "@/lib/tools/mock-tests/practice-page"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export const metadata: Metadata = { title: "Practice Room — Assessments" }
export const dynamic = "force-dynamic"

function parsePracticeTab(
  raw: string | string[] | undefined
): "ready" | "builder" | "history" | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (value === "ready" || value === "builder" || value === "history") {
    return value
  }
  return undefined
}

export default async function PracticeHubPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceSlug: string }>
  searchParams: Promise<{ tab?: string | string[] }>
}) {
  const [{ workspaceSlug }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams,
  ])
  const initialTab = parsePracticeTab(resolvedSearchParams.tab)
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
        initialTab={initialTab}
      />
    </main>
  )
}
