import "server-only"

import { prisma } from "@/lib/prisma"
import type { Prisma } from "@/generated/prisma/client"
import { formatDateInTimeZone } from "@/lib/dates/local-date"
import { gradingStatus } from "@/lib/tools/mock-tests/submission-receipt"
import {
  getAuthorizedActiveToolInstallations,
  getWorkspaceIdentity,
} from "@/lib/workspaces/workspace-access"

const attemptTitle = {
  version: { select: { title: true } },
  assessment: { select: { block: { select: { title: true } } } },
} satisfies Prisma.AttemptSelect

function titleOf(
  attempt: Prisma.AttemptGetPayload<{ select: typeof attemptTitle }>
) {
  return attempt.version?.title ?? attempt.assessment.block.title
}

export async function getWorkspaceHome(workspaceSlug: string) {
  const [workspace, installations] = await Promise.all([
    getWorkspaceIdentity(workspaceSlug),
    getAuthorizedActiveToolInstallations(workspaceSlug),
  ])
  const examPrep = installations.find(
    (i) => i.toolDefinition.key === "core.exam-prep"
  )
  const assessments = installations.find(
    (i) => i.toolDefinition.key === "core.mock-tests"
  )
  const now = new Date()
  const today = formatDateInTimeZone(now, workspace.timezone)
  const attemptScope = {
    workspaceId: workspace.id,
    userId: workspace.userId,
  } satisfies Prisma.AttemptWhereInput
  const [exams, papers, receipt, activeAttempt, latestResult, scheduledTests] =
    await Promise.all([
      examPrep
        ? prisma.block.findMany({
            where: {
              workspaceId: workspace.id,
              originToolInstallationId: examPrep.id,
              blockType: { key: "exam-prep.exam" },
              status: "ACTIVE",
              archivedAt: null,
              userStates: {
                none: { userId: workspace.userId, status: "ARCHIVED" },
              },
            },
            select: {
              id: true,
              title: true,
              examDetails: { select: { examCode: true } },
              outgoingRelations: {
                where: {
                  workspaceId: workspace.id,
                  relationType: { key: "exam-prep.exam-has-subject" },
                  toBlock: {
                    workspaceId: workspace.id,
                    originToolInstallationId: examPrep.id,
                    blockType: { key: "exam-prep.subject" },
                    status: "ACTIVE",
                    archivedAt: null,
                  },
                },
                select: {
                  toBlock: { select: { id: true, title: true } },
                },
                orderBy: [{ position: "asc" }, { id: "asc" }],
                take: 3,
              },
            },
            orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
            take: 3,
          })
        : [],
      assessments
        ? prisma.assessment.findMany({
            where: {
              workspaceId: workspace.id,
              status: { in: ["DRAFT", "PUBLISHED"] },
              block: {
                workspaceId: workspace.id,
                originToolInstallationId: assessments.id,
                archivedAt: null,
                status: "ACTIVE",
              },
            },
            select: {
              blockId: true,
              status: true,
              durationMinutes: true,
              block: { select: { title: true } },
              _count: { select: { questions: true } },
            },
            orderBy: [{ block: { updatedAt: "desc" } }, { blockId: "desc" }],
            take: 4,
          })
        : [],
      assessments
        ? prisma.attempt.findFirst({
            where: {
              ...attemptScope,
              status: "SUBMITTED",
              submittedAt: { not: null },
            },
            select: {
              id: true,
              ...attemptTitle,
              gradingJob: { select: { status: true, phase: true } },
            },
            orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
          })
        : null,
      assessments
        ? prisma.attempt.findFirst({
            where: {
              ...attemptScope,
              status: "IN_PROGRESS",
              OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }],
            },
            select: {
              id: true,
              ...attemptTitle,
            },
            orderBy: [{ startedAt: "desc" }, { id: "desc" }],
          })
        : null,
      assessments
        ? prisma.attempt.findFirst({
            where: { ...attemptScope, status: "EVALUATED" },
            select: { id: true, ...attemptTitle, score: true, maxScore: true },
            orderBy: [
              { evaluatedAt: { sort: "desc", nulls: "last" } },
              { startedAt: "desc" },
              { id: "desc" },
            ],
          })
        : null,
      examPrep
        ? prisma.scheduledTest.findMany({
            where: {
              workspaceId: workspace.id,
              installationId: examPrep.id,
              userId: workspace.userId,
              status: "SCHEDULED",
              scheduledFor: { gte: new Date(`${today}T00:00:00Z`) },
              exam: {
                workspaceId: workspace.id,
                originToolInstallationId: examPrep.id,
                blockType: { key: "exam-prep.exam" },
                status: "ACTIVE",
                archivedAt: null,
                userStates: {
                  none: { userId: workspace.userId, status: "ARCHIVED" },
                },
              },
              subject: {
                workspaceId: workspace.id,
                originToolInstallationId: examPrep.id,
                blockType: { key: "exam-prep.subject" },
                status: "ACTIVE",
                archivedAt: null,
              },
            },
            select: {
              id: true,
              title: true,
              scheduledFor: true,
              examId: true,
              subject: { select: { id: true, title: true } },
            },
            orderBy: [{ scheduledFor: "asc" }, { id: "asc" }],
            take: 3,
          })
        : [],
    ])
  return {
    workspace,
    installations,
    hasExamPrep: Boolean(examPrep),
    hasAssessments: Boolean(assessments),
    today,
    scheduledTests: scheduledTests.flatMap((test) =>
      test.scheduledFor
        ? [
            {
              ...test,
              scheduledFor: test.scheduledFor.toISOString().slice(0, 10),
            },
          ]
        : []
    ),
    latestResult: latestResult
      ? {
          id: latestResult.id,
          title: titleOf(latestResult),
          score:
            latestResult.score === null ? null : Number(latestResult.score),
          maxScore:
            latestResult.maxScore === null
              ? null
              : Number(latestResult.maxScore),
        }
      : null,
    pendingSubmission: receipt
      ? {
          id: receipt.id,
          title: titleOf(receipt),
          processing: gradingStatus(
            "SUBMITTED",
            receipt.gradingJob?.status,
            receipt.gradingJob?.phase
          ),
        }
      : null,
    activeAttempt: activeAttempt
      ? { id: activeAttempt.id, title: titleOf(activeAttempt) }
      : null,
    exams: exams.map((exam) => ({
      id: exam.id,
      title: exam.title,
      code: exam.examDetails?.examCode ?? null,
      subjects: exam.outgoingRelations.map((relation) => relation.toBlock),
    })),
    papers: papers.map((paper) => ({
      id: paper.blockId,
      title: paper.block.title,
      status: paper.status,
      questionCount: paper._count.questions,
      durationMinutes: paper.durationMinutes,
    })),
  }
}

export type WorkspaceHomeData = Awaited<ReturnType<typeof getWorkspaceHome>>
