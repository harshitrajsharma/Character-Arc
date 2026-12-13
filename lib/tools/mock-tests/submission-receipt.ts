import { z } from "zod"
import { prisma } from "@/lib/prisma"

export async function getCandidateSubmissionReceipt(
  attemptId: string,
  userId: string,
  workspaceId?: string
) {
  if (!z.uuid().safeParse(attemptId).success) return null
  const row = await prisma.attempt.findFirst({
    where: {
      id: attemptId,
      userId,
      workspaceId,
      status: { in: ["SUBMITTED", "EVALUATED"] },
      workspace: {
        archivedAt: null,
        members: { some: { userId } },
        toolInstallations: {
          some: {
            status: "ACTIVE",
            toolDefinition: { key: "core.mock-tests" },
          },
        },
      },
    },
    select: {
      id: true,
      submittedAt: true,
      workspaceId: true,
      status: true,
      assessmentId: true,
      gradingJob: { select: { status: true, phase: true } },
      version: { select: { title: true, resultReleaseAt: true } },
      assessment: {
        select: { workspaceId: true, block: { select: { title: true } } },
      },
    },
  })
  if (!row?.submittedAt) return null
  return {
    id: row.id,
    assessmentId: row.assessmentId,
    title: row.version?.title ?? row.assessment.block.title,
    isShared: row.workspaceId !== row.assessment.workspaceId,
    submittedAt: row.submittedAt.toISOString(),
    releaseAt: row.version?.resultReleaseAt?.toISOString() ?? null,
    processing: gradingStatus(
      row.status,
      row.gradingJob?.status,
      row.gradingJob?.phase
    ),
  }
}

export type ProcessingState =
  "queued" | "grading" | "scheduled" | "failed" | "available" | null

export function gradingStatus(
  attemptStatus: string,
  jobStatus?: string,
  phase?: string
): ProcessingState {
  if (attemptStatus === "EVALUATED") return "available"
  if (attemptStatus !== "SUBMITTED") return null
  if (jobStatus === "FAILED" || jobStatus === undefined) return "failed"
  if (phase === "RELEASE") return "scheduled"
  return jobStatus === "RUNNING" ? "grading" : "queued"
}
