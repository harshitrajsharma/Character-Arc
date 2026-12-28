import type { Metadata } from "next"
import Link from "next/link"
import { LayersIcon } from "lucide-react"

import { SetNavbarBreadcrumbs } from "@/components/navigation/breadcrumb-context"
import { buttonVariants } from "@/components/ui/button"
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
    <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6 px-4 pt-20 pb-24 sm:pb-16 md:px-6 xl:px-10">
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

      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
            Assessments
          </span>
          <h1 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">
            Practice Room
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Untimed, instant-feedback drills drawn directly from your question
            bank. Keeps mock test history clean while feeding your topic mastery.
          </p>
        </div>
        <Link
          href={workspaceRoutes.mockTests.questions(workspaceSlug)}
          className={buttonVariants({
            variant: "outline",
            className: "h-11 shrink-0 sm:h-9",
          })}
        >
          <LayersIcon data-icon="inline-start" aria-hidden="true" />
          Question Bank
        </Link>
      </header>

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
