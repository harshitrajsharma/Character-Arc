import "server-only"

import { cache } from "react"
import { formatDateInTimeZone, formatIsoLocalDate, parseIsoLocalDate } from "@/lib/dates/local-date"
import { prisma } from "@/lib/prisma"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { getExamDashboardData } from "@/lib/tools/definitions/exam-prep/dashboard-queries"
import { getWeakTopics } from "@/lib/tools/definitions/mock-tests/repository"
import { subjectTestsHref } from "@/lib/tools/exam-prep/assessment-study-context"
import { formatExamDateAndCountdown } from "@/lib/tools/exam-prep/overview"
import { gradingStatus } from "@/lib/tools/mock-tests/submission-receipt"
import {
  getAuthorizedActiveToolInstallations,
  getWorkspaceIdentity,
} from "./workspace-access"
import {
  buildActiveExamSnapshot,
  buildStudyQueue,
  normalizeExamScheduleStatus,
  type CockpitAttemptItem,
} from "./workspace-home-cockpit"

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function computeAttemptPercentage(
  score: number | null,
  maxScore: number | null
): number | null {
  if (score === null || maxScore === null || maxScore <= 0) return null
  return Math.round((score / maxScore) * 1000) / 10
}

export async function getWorkspaceHome(
  workspaceSlug: string,
  options?: { selectedExamId?: string }
) {
  const [workspace, installations] = await Promise.all([
    getWorkspaceIdentity(workspaceSlug),
    getAuthorizedActiveToolInstallations(workspaceSlug),
  ])
  const examPrep = installations.find(
    (item) => item.toolDefinition.key === "core.exam-prep"
  )
  const mockTests = installations.find(
    (item) => item.toolDefinition.key === "core.mock-tests"
  )
  const hasExamPrep = Boolean(examPrep)
  const hasAssessments = Boolean(mockTests)
  const now = new Date()
  const today = formatDateInTimeZone(now, workspace.timezone)
  const todayUtcDate = parseIsoLocalDate(today)

  const [
    examsRaw,
    recentAttemptsRaw,
    pendingSubmissionRaw,
    activeAttemptRaw,
    weakTopics,
    activeMcpConnections,
    papersRaw,
  ] = await Promise.all([
    examPrep
      ? prisma.block.findMany({
          where: {
            workspaceId: workspace.id,
            blockType: { key: "exam-prep.exam" },
            originToolInstallationId: examPrep.id,
            status: "ACTIVE",
            archivedAt: null,
            NOT: {
              userStates: {
                some: {
                  workspaceId: workspace.id,
                  userId: workspace.userId,
                  status: "ARCHIVED",
                },
              },
            },
          },
          select: {
            id: true,
            title: true,
            updatedAt: true,
            examDetails: {
              select: {
                examCode: true,
                expectedStartDate: true,
                officialStartAt: true,
                scheduleStatus: true,
              },
            },
          },
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          take: 10,
        })
      : Promise.resolve([]),

    mockTests
      ? prisma.attempt.findMany({
          where: {
            workspaceId: workspace.id,
            userId: workspace.userId,
            status: "EVALUATED",
            OR: [
              { versionId: null },
              { version: { resultReleaseAt: null } },
              { version: { resultReleaseAt: { lte: now } } },
            ],
          },
          select: {
            id: true,
            assessmentId: true,
            workspaceId: true,
            score: true,
            maxScore: true,
            correctCount: true,
            incorrectCount: true,
            unansweredCount: true,
            timeSpentSeconds: true,
            startedAt: true,
            submittedAt: true,
            evaluatedAt: true,
            version: { select: { title: true } },
            assessment: {
              select: {
                workspaceId: true,
                block: { select: { title: true } },
              },
            },
          },
          orderBy: [
            { evaluatedAt: "desc" },
            { submittedAt: "desc" },
            { startedAt: "desc" },
          ],
          take: 6,
        })
      : Promise.resolve([]),

    mockTests
      ? prisma.attempt.findFirst({
          where: {
            workspaceId: workspace.id,
            userId: workspace.userId,
            OR: [
              { status: "SUBMITTED" },
              {
                status: "EVALUATED",
                version: { resultReleaseAt: { gt: now } },
              },
            ],
          },
          select: {
            id: true,
            assessmentId: true,
            workspaceId: true,
            status: true,
            submittedAt: true,
            gradingJob: { select: { status: true, phase: true } },
            version: { select: { title: true, resultReleaseAt: true } },
            assessment: {
              select: {
                workspaceId: true,
                block: { select: { title: true } },
              },
            },
          },
          orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
        })
      : Promise.resolve(null),

    mockTests
      ? prisma.attempt.findFirst({
          where: {
            workspaceId: workspace.id,
            userId: workspace.userId,
            status: "IN_PROGRESS",
          },
          select: {
            id: true,
            assessmentId: true,
            startedAt: true,
            deadlineAt: true,
            version: { select: { title: true } },
            assessment: {
              select: {
                block: { select: { title: true } },
              },
            },
          },
          orderBy: [{ deadlineAt: "asc" }, { startedAt: "desc" }],
        })
      : Promise.resolve(null),

    hasExamPrep || hasAssessments
      ? getWeakTopics(workspace.id, workspace.userId, 5)
      : Promise.resolve([]),

    prisma.mcpConnection.count({
      where: {
        workspaceId: workspace.id,
        userId: workspace.userId,
        revokedAt: null,
        providerRevokedAt: null,
      },
    }),

    mockTests
      ? prisma.assessment.findMany({
          where: {
            workspaceId: workspace.id,
            status: { not: "ARCHIVED" },
            block: {
              originToolInstallationId: mockTests.id,
              status: "ACTIVE",
              archivedAt: null,
            },
          },
          select: {
            blockId: true,
            status: true,
            durationMinutes: true,
            totalMarks: true,
            block: { select: { title: true, updatedAt: true } },
            _count: { select: { questions: true } },
          },
          orderBy: [{ block: { updatedAt: "desc" } }],
          take: 4,
        })
      : Promise.resolve([]),
  ])

  const exams = examsRaw.map((row) => {
    const expectedStartDate = row.examDetails?.expectedStartDate
      ? formatIsoLocalDate(row.examDetails.expectedStartDate)
      : null
    const officialStartAt =
      row.examDetails?.officialStartAt?.toISOString() ?? null
    const scheduleStatus = normalizeExamScheduleStatus(
      row.examDetails?.scheduleStatus
    )
    const dateSummary = formatExamDateAndCountdown(
      { expectedStartDate, officialStartAt, scheduleStatus },
      { now, referenceDateIso: today, timeZone: workspace.timezone }
    )
    return {
      id: row.id,
      title: row.title,
      examCode: row.examDetails?.examCode ?? null,
      expectedStartDate,
      officialStartAt,
      scheduleStatus,
      daysLeft: dateSummary.countdown?.daysRemaining ?? null,
      dateLabel: dateSummary.dateLabel,
      countdownLabel: dateSummary.countdown?.label ?? null,
      countdownTone: dateSummary.countdown?.tone ?? null,
      scheduleStatusLabel: dateSummary.scheduleStatusLabel,
      updatedAt: row.updatedAt.toISOString(),
    }
  })

  const activeExamMeta =
    (options?.selectedExamId
      ? exams.find((exam) => exam.id === options.selectedExamId)
      : undefined) ??
    exams[0] ??
    null

  const [rawSubjects, scheduledTestsRaw] = await Promise.all([
    examPrep && activeExamMeta
      ? getExamDashboardData(
          activeExamMeta.id,
          workspace.id,
          examPrep.id,
          workspace.userId
        )
      : Promise.resolve([]),

    examPrep
      ? prisma.scheduledTest.findMany({
          where: {
            workspaceId: workspace.id,
            installationId: examPrep.id,
            userId: workspace.userId,
            status: { in: ["PLANNED", "SCHEDULED"] },
            ...(todayUtcDate
              ? {
                  OR: [
                    { scheduledFor: null },
                    { scheduledFor: { gte: todayUtcDate } },
                  ],
                }
              : {}),
            exam: {
              status: "ACTIVE",
              archivedAt: null,
              NOT: {
                userStates: {
                  some: {
                    workspaceId: workspace.id,
                    userId: workspace.userId,
                    status: "ARCHIVED",
                  },
                },
              },
            },
            subject: {
              status: "ACTIVE",
              archivedAt: null,
            },
          },
          select: {
            id: true,
            title: true,
            scope: true,
            status: true,
            scheduledFor: true,
            durationMinutes: true,
            totalMarks: true,
            examId: true,
            subjectId: true,
            exam: { select: { title: true } },
            subject: { select: { title: true } },
          },
          orderBy: [{ scheduledFor: "asc" }, { createdAt: "asc" }],
          take: 12,
        })
      : Promise.resolve([]),
  ])

  const activeExam = activeExamMeta
    ? buildActiveExamSnapshot({
        exam: activeExamMeta,
        rawSubjects,
        timeZone: workspace.timezone,
        referenceDateIso: today,
        now,
      })
    : null

  const recentAttemptsDesc: CockpitAttemptItem[] = recentAttemptsRaw.map(
    (row) => {
      const score = toNumber(row.score)
      const maxScore = toNumber(row.maxScore)
      const title = row.version?.title ?? row.assessment.block.title
      return {
        id: row.id,
        assessmentId: row.assessmentId,
        title,
        assessmentTitle: title,
        isShared: row.workspaceId !== row.assessment.workspaceId,
        score,
        maxScore,
        percentage: computeAttemptPercentage(score, maxScore),
        evaluatedAt: row.evaluatedAt?.toISOString() ?? null,
        startedAt: row.startedAt.toISOString(),
        submittedAt: row.submittedAt?.toISOString() ?? null,
        durationSeconds: row.timeSpentSeconds ?? null,
        correctCount: row.correctCount ?? null,
        incorrectCount: row.incorrectCount ?? null,
        unansweredCount: row.unansweredCount ?? null,
        href: workspaceRoutes.mockTests.analysis(workspace.slug, row.id),
      }
    }
  )

  const latestResult = recentAttemptsDesc[0] ?? null
  const recentAttempts = [...recentAttemptsDesc].reverse()

  const activeAttempt = activeAttemptRaw
    ? {
        id: activeAttemptRaw.id,
        assessmentId: activeAttemptRaw.assessmentId,
        assessmentTitle:
          activeAttemptRaw.version?.title ??
          activeAttemptRaw.assessment.block.title,
        startedAt: activeAttemptRaw.startedAt.toISOString(),
        deadlineAt: activeAttemptRaw.deadlineAt?.toISOString() ?? null,
      }
    : null

  const pendingSubmission = pendingSubmissionRaw?.submittedAt
    ? {
        id: pendingSubmissionRaw.id,
        assessmentId: pendingSubmissionRaw.assessmentId,
        title:
          pendingSubmissionRaw.version?.title ??
          pendingSubmissionRaw.assessment.block.title,
        isShared:
          pendingSubmissionRaw.workspaceId !==
          pendingSubmissionRaw.assessment.workspaceId,
        submittedAt: pendingSubmissionRaw.submittedAt.toISOString(),
        releaseAt:
          pendingSubmissionRaw.version?.resultReleaseAt?.toISOString() ?? null,
        processing: gradingStatus(
          pendingSubmissionRaw.status,
          pendingSubmissionRaw.gradingJob?.status,
          pendingSubmissionRaw.gradingJob?.phase
        ),
      }
    : null

  const activeExamScheduled = activeExamMeta
    ? scheduledTestsRaw.filter((item) => item.examId === activeExamMeta.id)
    : []
  const prioritizedScheduled = (
    activeExamScheduled.length > 0 ? activeExamScheduled : scheduledTestsRaw
  ).slice(0, 4)

  const scheduledTests = prioritizedScheduled.map((item) => ({
    id: item.id,
    title: item.title,
    scope: item.scope.toLowerCase(),
    status: item.status.toLowerCase(),
    scheduledFor: item.scheduledFor
      ? formatIsoLocalDate(item.scheduledFor)
      : null,
    durationMinutes: item.durationMinutes ?? null,
    totalMarks: toNumber(item.totalMarks),
    examId: item.examId,
    examTitle: item.exam.title,
    subjectId: item.subjectId,
    subjectTitle: item.subject.title,
    href: subjectTestsHref(workspace.slug, {
      examId: item.examId,
      subjectId: item.subjectId,
    }),
  }))

  const studyQueue = buildStudyQueue({
    workspaceSlug: workspace.slug,
    activeExamId: activeExam?.id ?? null,
    rawSubjects,
    recommendations: activeExam?.recommendations ?? null,
    weakTopics,
    latestResult,
    now,
    limit: 5,
  })

  const papers = papersRaw.map((item) => ({
    id: item.blockId,
    title: item.block.title,
    status: item.status.toLowerCase() as
      | "draft"
      | "in_review"
      | "published"
      | "archived",
    durationMinutes: item.durationMinutes ?? null,
    totalMarks: toNumber(item.totalMarks),
    questionCount: item._count.questions,
  }))

  return {
    workspace,
    installations,
    hasExamPrep,
    hasAssessments,
    activeAttempt,
    today,
    selectedExamId: activeExamMeta?.id ?? null,
    exams,
    activeExam,
    studyQueue,
    recentAttempts,
    latestResult,
    pendingSubmission,
    scheduledTests,
    weakTopics,
    mcpStatus: {
      activeConnections: activeMcpConnections,
    },
    papers,
  }
}

export const getCachedWorkspaceHome = cache(getWorkspaceHome)

export type WorkspaceHomeData = Awaited<ReturnType<typeof getWorkspaceHome>>
