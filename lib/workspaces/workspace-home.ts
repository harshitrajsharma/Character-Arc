import "server-only"

import { cache } from "react"
import {
  formatDateInTimeZone,
  formatIsoLocalDate,
  parseIsoLocalDate,
} from "@/lib/dates/local-date"
import { resolveAppTimeZone } from "@/lib/dates/timezone"
import { prisma } from "@/lib/prisma"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { getExamsDashboardSubjectsBatch } from "@/lib/tools/definitions/exam-prep/dashboard-queries"
import { subjectTestsHref } from "@/lib/tools/exam-prep/assessment-study-context"
import { listPracticeSessions } from "@/lib/tools/mock-tests/practice-service"
import { gradingStatus } from "@/lib/tools/mock-tests/submission-receipt"
import { isDrillAssessment } from "@/lib/tools/mock-tests/targeted-drill"
import {
  getAuthorizedActiveToolInstallations,
  getWorkspaceIdentity,
} from "./workspace-access"
import { getCandidateGreeting } from "./workspace-greeting"
import { getStudyTimelineData } from "./study-timeline"
import type { StudyTimelineMonthData } from "./study-timeline-model"
import {
  buildExamHorizonSummary,
  mergeAndSortTrajectoryPoints,
  normalizeExamScheduleStatus,
  normalizeTrajectoryTestScope,
  prioritizeReadyTests,
  type HomeExamHorizonItem,
  type UnifiedTestTrajectoryPoint,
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

export async function getWorkspaceHome(workspaceSlug: string) {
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
  const canEdit = workspace.role !== "VIEWER"

  const now = new Date()
  const timeZone = resolveAppTimeZone(workspace.timezone)
  const today = formatDateInTimeZone(now, timeZone)
  const todayUtcDate = parseIsoLocalDate(today)

  const [todayYear, todayMonth] = today.split("-").map(Number)

  const [
    examsRaw,
    cbtAttemptsRaw,
    testRecordsRaw,
    pendingSubmissionRaw,
    activeAttemptRaw,
    readyTestsRaw,
    activePracticeSessions,
    scheduledTestsRaw,
    activeMcpConnections,
    profile,
    studyTimeline,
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
                  status: { in: ["ARCHIVED", "PAUSED"] },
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
          take: 6,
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
            score: true,
            maxScore: true,
            evaluatedAt: true,
            startedAt: true,
            version: { select: { title: true } },
            assessment: {
              select: {
                examBlockId: true,
                examBlock: { select: { title: true } },
                block: { select: { title: true } },
              },
            },
          },
          orderBy: [{ evaluatedAt: "desc" }, { startedAt: "desc" }],
          take: 100,
        })
      : Promise.resolve([]),

    examPrep
      ? prisma.testRecord.findMany({
          where: {
            workspaceId: workspace.id,
            userId: workspace.userId,
          },
          select: {
            id: true,
            title: true,
            marksObtained: true,
            totalMarks: true,
            scope: true,
            examId: true,
            subjectId: true,
            attemptedAt: true,
            createdAt: true,
            exam: { select: { title: true } },
            subject: { select: { title: true } },
          },
          orderBy: [{ attemptedAt: "desc" }, { createdAt: "desc" }],
          take: 100,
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

    mockTests
      ? prisma.assessment.findMany({
          where: {
            workspaceId: workspace.id,
            status: "PUBLISHED",
            questions: { some: {} },
            block: {
              originToolInstallationId: mockTests.id,
              status: "ACTIVE",
              archivedAt: null,
            },
          },
          select: {
            blockId: true,
            durationMinutes: true,
            totalMarks: true,
            blueprint: true,
            block: { select: { title: true, updatedAt: true } },
            _count: { select: { questions: true } },
            attempts: {
              where: { userId: workspace.userId, workspaceId: workspace.id },
              select: { id: true },
              take: 1,
            },
          },
          orderBy: [{ publishedAt: "desc" }, { block: { updatedAt: "desc" } }],
          take: 12,
        })
      : Promise.resolve([]),

    mockTests
      ? listPracticeSessions(prisma, {
          workspaceId: workspace.id,
          workspaceSlug: workspace.slug,
          userId: workspace.userId,
          status: "ACTIVE",
          limit: 3,
        })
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
                    status: { in: ["ARCHIVED", "PAUSED"] },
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
          take: 4,
        })
      : Promise.resolve([]),

    prisma.mcpConnection.count({
      where: {
        workspaceId: workspace.id,
        userId: workspace.userId,
        revokedAt: null,
        providerRevokedAt: null,
      },
    }),

    prisma.profile.findUnique({
      where: { id: workspace.userId },
      select: { displayName: true },
    }),

    hasExamPrep || hasAssessments
      ? getStudyTimelineData(prisma, {
          workspaceId: workspace.id,
          workspaceSlug: workspace.slug,
          userId: workspace.userId,
          timeZone,
          year: todayYear!,
          month: todayMonth!,
          now,
        })
      : Promise.resolve<StudyTimelineMonthData | null>(null),
  ])

  const batch =
    examPrep && examsRaw.length > 0
      ? await getExamsDashboardSubjectsBatch(
          examsRaw.map((row) => row.id),
          workspace.id,
          examPrep.id,
          workspace.userId
        )
      : null

  const unsortedExams: HomeExamHorizonItem[] = examsRaw.map((row) => {
    const expectedStartDate = row.examDetails?.expectedStartDate
      ? formatIsoLocalDate(row.examDetails.expectedStartDate)
      : null
    const officialStartAt =
      row.examDetails?.officialStartAt?.toISOString() ?? null
    const scheduleStatus = normalizeExamScheduleStatus(
      row.examDetails?.scheduleStatus
    )
    const rawSubjects = batch?.subjectsByExamId.get(row.id) ?? []
    const hasExamTestActivity =
      (batch?.examTestRecordCounts.get(row.id) ?? 0) > 0

    return buildExamHorizonSummary({
      exam: {
        id: row.id,
        title: row.title,
        examCode: row.examDetails?.examCode ?? null,
        expectedStartDate,
        officialStartAt,
        scheduleStatus,
        updatedAt: row.updatedAt.toISOString(),
      },
      rawSubjects,
      hasExamTestActivity,
      timeZone,
      referenceDateIso: today,
      now,
    })
  })

  // Surface in-progress and not-started exams ahead of completed exams
  const exams: HomeExamHorizonItem[] = [
    ...unsortedExams.filter((exam) => exam.lifecycleStatus !== "completed"),
    ...unsortedExams.filter((exam) => exam.lifecycleStatus === "completed"),
  ]

  const cbtTrajectoryPoints: UnifiedTestTrajectoryPoint[] = cbtAttemptsRaw.map(
    (row) => {
      const score = toNumber(row.score)
      const maxScore = toNumber(row.maxScore)
      const title = row.version?.title ?? row.assessment.block.title
      const dateIso = (row.evaluatedAt ?? row.startedAt).toISOString()
      return {
        id: row.id,
        source: "cbt",
        kind: "cbt",
        examId: row.assessment.examBlockId ?? null,
        examTitle: row.assessment.examBlock?.title ?? null,
        subjectTitle: null,
        title,
        score,
        maxScore,
        percentage: computeAttemptPercentage(score, maxScore),
        dateIso,
        href: workspaceRoutes.mockTests.analysis(workspace.slug, row.id),
      }
    }
  )

  const loggedTrajectoryPoints: UnifiedTestTrajectoryPoint[] =
    testRecordsRaw.map((row) => {
      const marksObtained = toNumber(row.marksObtained) ?? 0
      const totalMarks = toNumber(row.totalMarks) ?? 0
      const percentage =
        totalMarks > 0
          ? Math.round((marksObtained / totalMarks) * 1000) / 10
          : 0
      const dateIso = (row.attemptedAt ?? row.createdAt).toISOString()
      return {
        id: row.id,
        source: "logged",
        kind: normalizeTrajectoryTestScope(row.scope, row.subjectId),
        examId: row.examId,
        examTitle: row.exam.title,
        subjectTitle: row.subject?.title ?? null,
        title: row.title,
        score: marksObtained,
        maxScore: totalMarks,
        percentage,
        dateIso,
        href: row.subjectId
          ? workspaceRoutes.examPrep.subject(
              workspace.slug,
              row.examId,
              row.subjectId
            )
          : workspaceRoutes.examPrep.exam(workspace.slug, row.examId),
      }
    })

  const trajectoryTests = mergeAndSortTrajectoryPoints(
    cbtTrajectoryPoints,
    loggedTrajectoryPoints
  )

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

  const readyTests = prioritizeReadyTests({
    workspaceSlug: workspace.slug,
    canEdit,
    assessments: readyTestsRaw
      .filter((item) => !isDrillAssessment(item.blueprint))
      .map((item) => ({
        id: item.blockId,
        title: item.block.title,
        durationMinutes: item.durationMinutes ?? null,
        totalMarks: toNumber(item.totalMarks),
        questionCount: item._count.questions,
        isUntaken: item.attempts.length === 0,
      })),
    limit: 3,
  })

  const scheduledTests = scheduledTestsRaw.map((item) => ({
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

  const greeting = getCandidateGreeting({
    name:
      profile?.displayName?.trim() ||
      (workspace.kind === "PERSONAL" ? workspace.name : null),
    timeZone,
    now,
  })

  return {
    workspace,
    greeting,
    installations,
    hasExamPrep,
    hasAssessments,
    activeAttempt,
    today,
    nowIso: now.toISOString(),
    exams,
    trajectoryTests,
    readyTests,
    activePracticeSessions,
    pendingSubmission,
    scheduledTests,
    studyTimeline,
    mcpStatus: {
      activeConnections: activeMcpConnections,
    },
  }
}

export const getCachedWorkspaceHome = cache(getWorkspaceHome)

export type WorkspaceHomeData = Awaited<ReturnType<typeof getWorkspaceHome>>
