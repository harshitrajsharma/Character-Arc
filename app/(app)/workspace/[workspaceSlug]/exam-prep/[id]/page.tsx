import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"

import { getExamDetail } from "@/lib/tools/definitions/exam-prep/repository"
import { getExamDashboardData } from "@/lib/tools/definitions/exam-prep/dashboard-queries"
import { SubjectsView } from "@/components/tools/exam-prep/subjects/subjects-view"
import { getSubjectOverview } from "@/components/tools/exam-prep/subjects/progress-helper"
import { ExamSubjectRecommendations } from "@/components/tools/exam-prep/subjects/exam-recommendations"
import { ExamSubjectRecommendationsSkeleton } from "@/components/tools/exam-prep/subjects/exam-recommendations/recommendations-skeleton"
import { ExamSubjectsGridSkeleton } from "@/components/tools/exam-prep/subjects/exam-subjects-grid-skeleton"
import { SetNavbarBreadcrumbs } from "@/components/navigation/breadcrumb-context"
import { ExamDetailHeader } from "@/components/tools/exam-prep/exam-detail-header"
import {
  ExamTestsSection,
  ExamTestsSectionSkeleton,
} from "@/components/tools/exam-prep/exam-tests-section"
import { generateExamSubjectRecommendations } from "@/lib/tools/exam-prep/recommendations"
import {
  getWorkspaceIdentity,
  requireActiveToolInstallation,
} from "@/lib/workspaces/workspace-access"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ workspaceSlug: string; id: string }>
}): Promise<Metadata> {
  const { workspaceSlug, id } = await params
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  await requireActiveToolInstallation(workspaceSlug, "core.exam-prep")
  const { exam } = await getExamDetail(workspace.id, workspaceSlug, id)

  return { title: exam?.title ?? "Exam Details" }
}

export default async function ExamDetailPage({
  params,
}: {
  params: Promise<{ workspaceSlug: string; id: string }>
}) {
  const { workspaceSlug, id } = await params
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  const installation = await requireActiveToolInstallation(
    workspaceSlug,
    "core.exam-prep"
  )
  const { exam, issue } = await getExamDetail(workspace.id, workspaceSlug, id)

  if (
    issue === "not_found" ||
    !exam ||
    exam.originToolInstallationId !== installation.id
  ) {
    notFound()
  }

  if (issue) {
    redirect(workspaceRoutes.examPrep.home(workspaceSlug))
  }

  return (
    <main className="w-full min-w-0 pt-20 pb-8 sm:pt-24 sm:pb-10">
      <SetNavbarBreadcrumbs
        pathname={workspaceRoutes.examPrep.exam(workspaceSlug, id)}
        segments={[
          {
            label: "Workspace",
            href: `/workspace/${encodeURIComponent(workspaceSlug)}`,
          },
          {
            label: "Exam Prep",
            href: workspaceRoutes.examPrep.home(workspaceSlug),
          },
          { label: exam.title },
        ]}
        backHref={workspaceRoutes.examPrep.home(workspaceSlug)}
        backLabel="Back to Exam Prep"
      />

      <div className="mx-auto w-full max-w-6xl px-4 md:px-6 xl:px-10">
        <ExamDetailHeader
          workspaceSlug={workspaceSlug}
          exam={exam}
          timeZone={workspace.timezone}
        />
      </div>

      <Suspense
        fallback={
          <div className="mt-4 space-y-6">
            <ExamSubjectRecommendationsSkeleton />
            <ExamSubjectsGridSkeleton />
          </div>
        }
      >
        <ExamStudySection
          workspaceSlug={workspaceSlug}
          examId={exam.id}
          workspaceId={workspace.id}
          installationId={installation.id}
          userId={workspace.userId}
          canWrite={workspace.role !== "VIEWER"}
          timeZone={workspace.timezone}
        />
      </Suspense>

      <div className="mx-auto mt-8 w-full max-w-6xl px-4 md:px-6 xl:px-10">
        <Suspense fallback={<ExamTestsSectionSkeleton />}>
          <ExamTestsSection
            workspaceSlug={workspaceSlug}
            examId={exam.id}
            examTitle={exam.title}
            viewerId={workspace.userId}
            canWrite={workspace.role !== "VIEWER"}
          />
        </Suspense>
      </div>
    </main>
  )
}

async function ExamStudySection({
  workspaceSlug,
  examId,
  workspaceId,
  installationId,
  userId,
  canWrite,
  timeZone,
}: {
  workspaceSlug: string
  examId: string
  workspaceId: string
  installationId: string
  userId: string
  canWrite: boolean
  timeZone: string
}) {
  const subjects = await getExamDashboardData(
    examId,
    workspaceId,
    installationId,
    userId
  )
  const now = new Date()
  const recommendations = generateExamSubjectRecommendations({ subjects, now })

  return (
    <>
      <div className="mt-4">
        <ExamSubjectRecommendations
          workspaceSlug={workspaceSlug}
          examId={examId}
          timeZone={timeZone}
          output={{
            ...recommendations,
            asOf: now.toISOString(),
          }}
        />
      </div>

      <div className="mx-auto w-full max-w-6xl px-4 md:px-6 xl:px-10">
        <SubjectsView
          workspaceSlug={workspaceSlug}
          examId={examId}
          subjects={subjects.map(getSubjectOverview)}
          canWrite={canWrite}
        />
      </div>
    </>
  )
}
