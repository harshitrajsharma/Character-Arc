import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { z } from "zod"
import { AssessmentEntryScreen } from "@/components/tools/mock-tests/assessment-entry-screen"
import { requireVerifiedClaims } from "@/lib/auth/session"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { resolveSubjectTestsReturn } from "@/lib/tools/exam-prep/assessment-context"
import { withSubjectReturn } from "@/lib/tools/exam-prep/assessment-study-context"
import { getAssessmentEntry } from "@/lib/tools/mock-tests/assessment-entry"
import { workspaceSlugSchema } from "@/lib/tools/mock-tests/actions/common"

export const metadata: Metadata = { title: "Prepare for assessment" }

export default async function AssessmentEntryPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceSlug: string; assessmentId: string }>
  searchParams: Promise<{
    community?: string
    testRun?: string
    returnTo?: string
  }>
}) {
  const parsed = z
    .object({
      workspaceSlug: workspaceSlugSchema,
      assessmentId: z.uuid(),
    })
    .safeParse(await params)
  if (!parsed.success) notFound()

  const { workspaceSlug, assessmentId } = parsed.data
  const query = await searchParams
  const community = query.community === "1"
  const testRun = !community && query.testRun === "1"
  const entry = new URLSearchParams()
  if (community) entry.set("community", "1")
  if (testRun) entry.set("testRun", "1")
  if (typeof query.returnTo === "string") entry.set("returnTo", query.returnTo)
  const startPath = workspaceRoutes.mockTests.start(workspaceSlug, assessmentId)
  await requireVerifiedClaims(entry.size ? `${startPath}?${entry}` : startPath)

  const [paper, study] = await Promise.all([
    getAssessmentEntry({ workspaceSlug, assessmentId, community }),
    resolveSubjectTestsReturn(
      workspaceSlug,
      typeof query.returnTo === "string" ? query.returnTo : undefined
    ),
  ])
  if (!paper) notFound()

  const backHref = community
    ? workspaceRoutes.mockTests.share(assessmentId)
    : withSubjectReturn(
        testRun
          ? workspaceRoutes.mockTests.edit(workspaceSlug, assessmentId)
          : workspaceRoutes.mockTests.detail(workspaceSlug, assessmentId),
        study?.returnHref
      )
  return (
    <AssessmentEntryScreen
      paper={paper}
      workspaceSlug={workspaceSlug}
      assessmentId={assessmentId}
      community={community}
      testRun={testRun}
      backHref={backHref}
      returnTo={study?.returnHref}
    />
  )
}
