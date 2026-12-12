import "server-only"

import { prisma } from "@/lib/prisma"
import type { Prisma } from "@/generated/prisma/client"
import { formatDateInTimeZone } from "@/lib/dates/local-date"
import {
  getAuthorizedActiveToolInstallations,
  getWorkspaceIdentity,
} from "@/lib/workspaces/workspace-access"

const attemptSummary = {
  id: true,
  status: true,
  score: true,
  maxScore: true,
  startedAt: true,
  assessment: { select: { block: { select: { title: true } } } },
} satisfies Prisma.AttemptSelect

function summarizeAttempt(
  attempt: Prisma.AttemptGetPayload<{ select: typeof attemptSummary }>
) {
  return {
    id: attempt.id,
    title: attempt.assessment.block.title,
    status: attempt.status.toLowerCase() as Lowercase<typeof attempt.status>,
    score: attempt.score === null ? null : Number(attempt.score),
    maxScore: attempt.maxScore === null ? null : Number(attempt.maxScore),
    startedAt: attempt.startedAt.toISOString(),
  }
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
  const today = formatDateInTimeZone(new Date(), workspace.timezone)
  const attemptScope = {
    workspaceId: workspace.id,
    userId: workspace.userId,
    assessment: {
      workspaceId: workspace.id,
      block: {
        workspaceId: workspace.id,
        status: "ACTIVE",
        archivedAt: null,
      },
    },
  } satisfies Prisma.AttemptWhereInput
  const [exams, papers, attempts, activeAttempt, latestResult, scheduledTests] =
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
        ? prisma.attempt.findMany({
            where: attemptScope,
            select: attemptSummary,
            orderBy: [{ startedAt: "desc" }, { id: "desc" }],
            take: 4,
          })
        : [],
      assessments
        ? prisma.attempt.findFirst({
            where: { ...attemptScope, status: "IN_PROGRESS" },
            select: {
              id: true,
              assessment: { select: { block: { select: { title: true } } } },
            },
            orderBy: [{ startedAt: "desc" }, { id: "desc" }],
          })
        : null,
      assessments
        ? prisma.attempt.findFirst({
            where: { ...attemptScope, status: "EVALUATED" },
            select: attemptSummary,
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
    latestResult: latestResult ? summarizeAttempt(latestResult) : null,
    activeAttempt: activeAttempt
      ? { id: activeAttempt.id, title: activeAttempt.assessment.block.title }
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
    attempts: attempts
      .filter((attempt) => attempt.id !== activeAttempt?.id)
      .map(summarizeAttempt),
  }
}

export type WorkspaceHomeData = Awaited<ReturnType<typeof getWorkspaceHome>>
