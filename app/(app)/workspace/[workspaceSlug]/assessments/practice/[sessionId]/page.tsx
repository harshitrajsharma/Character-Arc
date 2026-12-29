import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { z } from "zod"

import { SetNavbarBreadcrumbs } from "@/components/navigation/breadcrumb-context"
import { PracticeRunner } from "@/components/tools/mock-tests/practice-runner"
import { getPracticeRunnerData } from "@/lib/tools/mock-tests/practice-page"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export const metadata: Metadata = { title: "Practice Session — Assessments" }
export const dynamic = "force-dynamic"

export default async function PracticeSessionPage({
  params,
}: {
  params: Promise<{ workspaceSlug: string; sessionId: string }>
}) {
  const { workspaceSlug, sessionId } = await params
  if (!z.uuid().safeParse(sessionId).success) notFound()

  const session = await getPracticeRunnerData(workspaceSlug, sessionId)
  if (!session) notFound()

  return (
    <main className="mx-auto flex w-full max-w-4xl min-w-0 flex-col gap-4 px-3 pt-18 pb-32 sm:gap-6 sm:px-6 sm:pt-20 sm:pb-16">
      <SetNavbarBreadcrumbs
        pathname={workspaceRoutes.mockTests.practiceSession(
          workspaceSlug,
          sessionId
        )}
        segments={[
          {
            label: "Workspace",
            href: `/workspace/${encodeURIComponent(workspaceSlug)}`,
          },
          {
            label: "Assessments",
            href: workspaceRoutes.mockTests.home(workspaceSlug),
          },
          {
            label: "Practice Room",
            href: workspaceRoutes.mockTests.practice(workspaceSlug),
          },
          { label: session.title },
        ]}
        backHref={workspaceRoutes.mockTests.practice(workspaceSlug)}
        backLabel="Back to Practice"
      />

      <PracticeRunner workspaceSlug={workspaceSlug} initialSession={session} />
    </main>
  )
}
