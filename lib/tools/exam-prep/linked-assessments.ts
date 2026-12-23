import "server-only"

import { prisma } from "@/lib/prisma"
import { getWorkspaceIdentity } from "@/lib/workspaces/workspace-access"
import { isDrillAssessment } from "@/lib/tools/mock-tests/targeted-drill"
import type {
  SubjectLinkedAssessment,
  SubjectWithRelations,
} from "@/types/progressapp/domain"
import type { NormalizedTestRecord } from "@/lib/tools/exam-prep/actions/test-actions"

export type SubjectAssessmentData = {
  assessments: SubjectLinkedAssessment[]
  available: boolean
  hasMore: boolean
  issue?: string
}

/** Called only after the subject dashboard has validated its exam and syllabus graph. */
export async function getSubjectAssessmentData(
  workspaceSlug: string,
  examId: string,
  subject: SubjectWithRelations
): Promise<SubjectAssessmentData> {
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  // Reading a subject must not install or reactivate the Mock Tests tool.
  const installation = await prisma.toolInstallation.findFirst({
    where: {
      workspaceId: workspace.id,
      status: "ACTIVE",
      toolDefinition: { key: "core.mock-tests" },
    },
    select: { id: true },
  })
  if (!installation)
    return { assessments: [], available: false, hasMore: false }

  const chapterByTarget = new Map<string, string>()
  for (const chapter of subject.chapters) {
    chapterByTarget.set(chapter.id, chapter.id)
    for (const topic of chapter.topics)
      chapterByTarget.set(topic.id, chapter.id)
  }
  const targetIds = [subject.id, ...chapterByTarget.keys()]
  const targetWhere = {
    workspaceId: workspace.id,
    blockId: { in: targetIds },
    block: { status: "ACTIVE" as const, archivedAt: null },
  }
  const assessments = await prisma.assessment.findMany({
    where: {
      workspaceId: workspace.id,
      status: { not: "ARCHIVED" },
      block: {
        workspaceId: workspace.id,
        status: "ACTIVE",
        archivedAt: null,
        originToolInstallationId: installation.id,
      },
      OR: [
        { examBlockId: { in: targetIds } },
        {
          questions: {
            some: {
              workspaceId: workspace.id,
              question: {
                workspaceId: workspace.id,
                status: { not: "ARCHIVED" },
                targets: { some: targetWhere },
              },
            },
          },
        },
      ],
    },
    orderBy: [{ block: { updatedAt: "desc" } }, { blockId: "asc" }],
    take: 101,
    select: {
      blockId: true,
      examBlockId: true,
      status: true,
      durationMinutes: true,
      totalMarks: true,
      blueprint: true,
      block: { select: { title: true, revision: true } },
      _count: {
        select: {
          attempts: { where: { workspaceId: workspace.id, userId: workspace.userId } },
        },
      },
      questions: {
        where: {
          workspaceId: workspace.id,
          question: {
            workspaceId: workspace.id,
            status: { not: "ARCHIVED" },
          },
        },
        select: {
          marks: true,
          question: {
            select: {
              targets: { where: targetWhere, select: { blockId: true } },
            },
          },
        },
      },
      attempts: {
        where: { workspaceId: workspace.id, userId: workspace.userId },
        orderBy: { startedAt: "desc" },
        take: 20,
        select: {
          id: true,
          status: true,
          score: true,
          maxScore: true,
          startedAt: true,
          submittedAt: true,
        },
      },
    },
  })

  const nonDrillAssessments = assessments.filter(
    (assessment) => !isDrillAssessment(assessment.blueprint)
  )
  const linked = nonDrillAssessments.slice(0, 100).map((assessment) => {
    const targets = assessment.questions.flatMap(
      ({ question }) => question.targets
    )
    const explicit =
      assessment.examBlockId !== null &&
      targetIds.includes(assessment.examBlockId)
    const contextChapter = assessment.examBlockId
      ? chapterByTarget.get(assessment.examBlockId)
      : null
    return {
      assessmentId: assessment.blockId,
      title: assessment.block.title,
      status: assessment.status,
      durationMinutes: assessment.durationMinutes,
      linkage: explicit
        ? ("context" as const)
        : assessment.examBlockId === examId
          ? ("exam" as const)
          : ("syllabus" as const),
      studyContextId: assessment.examBlockId,
      revision: Number(assessment.block.revision),
      questionCount: assessment.questions.length,
      totalMarks: assessment.questions.length
        ? assessment.questions.reduce(
            (sum, entry) => sum + Number(entry.marks),
            0
          )
        : assessment.totalMarks === null
          ? null
          : Number(assessment.totalMarks),
      attemptCount: assessment._count.attempts,
      targetsWholeSubject:
        assessment.examBlockId === subject.id ||
        targets.some((target) => target.blockId === subject.id),
      targetChapterIds: [
        ...new Set([
          ...(contextChapter ? [contextChapter] : []),
          ...targets.flatMap((target) => {
            const chapterId = chapterByTarget.get(target.blockId)
            return chapterId ? [chapterId] : []
          }),
        ]),
      ],
      attempts: assessment.attempts.map((attempt) => ({
        ...attempt,
        score: attempt.score === null ? null : Number(attempt.score),
        maxScore: attempt.maxScore === null ? null : Number(attempt.maxScore),
        startedAt: attempt.startedAt.toISOString(),
        submittedAt: attempt.submittedAt?.toISOString() ?? null,
      })),
    }
  })
  return {
    assessments: linked,
    available: true,
    hasMore: nonDrillAssessments.length > 100,
  }
}

export type ExamLevelAssessmentRow = {
  blockId: string
  examBlockId: string | null
  status: SubjectLinkedAssessment["status"]
  durationMinutes: number | null
  totalMarks: unknown
  blueprint?: unknown
  block: {
    title: string
    revision: unknown
    status?: string
    archivedAt?: Date | null
  }
  _count: {
    attempts: number
  }
  questions: Array<{ marks: unknown }>
  attempts: Array<{
    id: string
    status: SubjectLinkedAssessment["attempts"][number]["status"]
    score: unknown
    maxScore: unknown
    startedAt: Date
    submittedAt: Date | null
  }>
}

/** Pure filter/mapper that keeps strictly active exam-level papers linked directly to examId. */
export function mapExamLevelAssessments(
  examId: string,
  rows: ExamLevelAssessmentRow[]
): SubjectLinkedAssessment[] {
  return rows
    .filter(
      (assessment) =>
        assessment.examBlockId === examId &&
        assessment.status !== "ARCHIVED" &&
        !isDrillAssessment(assessment.blueprint) &&
        (assessment.block.status === undefined ||
          assessment.block.status === "ACTIVE") &&
        (assessment.block.archivedAt === undefined ||
          assessment.block.archivedAt === null)
    )
    .map((assessment) => ({
      assessmentId: assessment.blockId,
      title: assessment.block.title,
      status: assessment.status,
      durationMinutes: assessment.durationMinutes,
      linkage: "context" as const,
      studyContextId: examId,
      revision: Number(assessment.block.revision),
      questionCount: assessment.questions.length,
      totalMarks: assessment.questions.length
        ? assessment.questions.reduce(
            (sum, entry) => sum + Number(entry.marks),
            0
          )
        : assessment.totalMarks === null
          ? null
          : Number(assessment.totalMarks),
      attemptCount: assessment._count.attempts,
      targetsWholeSubject: false,
      targetChapterIds: [],
      attempts: assessment.attempts.map((attempt) => ({
        ...attempt,
        score: attempt.score === null ? null : Number(attempt.score),
        maxScore: attempt.maxScore === null ? null : Number(attempt.maxScore),
        startedAt: attempt.startedAt.toISOString(),
        submittedAt: attempt.submittedAt?.toISOString() ?? null,
      })),
    }))
}

/** Loads active full-length / multi-subject assessments linked directly to the exam block. */
export async function getExamLevelAssessmentData(
  workspaceSlug: string,
  examId: string
): Promise<SubjectAssessmentData> {
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  // Reading an exam must not install or reactivate the Mock Tests tool.
  const installation = await prisma.toolInstallation.findFirst({
    where: {
      workspaceId: workspace.id,
      status: "ACTIVE",
      toolDefinition: { key: "core.mock-tests" },
    },
    select: { id: true },
  })
  if (!installation)
    return { assessments: [], available: false, hasMore: false }

  const assessments = await prisma.assessment.findMany({
    where: {
      workspaceId: workspace.id,
      examBlockId: examId,
      status: { not: "ARCHIVED" },
      block: {
        workspaceId: workspace.id,
        status: "ACTIVE",
        archivedAt: null,
        originToolInstallationId: installation.id,
      },
    },
    orderBy: [{ block: { updatedAt: "desc" } }, { blockId: "asc" }],
    take: 101,
    select: {
      blockId: true,
      examBlockId: true,
      status: true,
      durationMinutes: true,
      totalMarks: true,
      blueprint: true,
      block: {
        select: { title: true, revision: true, status: true, archivedAt: true },
      },
      _count: {
        select: {
          attempts: {
            where: { workspaceId: workspace.id, userId: workspace.userId },
          },
        },
      },
      questions: {
        where: {
          workspaceId: workspace.id,
          question: {
            workspaceId: workspace.id,
            status: { not: "ARCHIVED" },
          },
        },
        select: {
          marks: true,
        },
      },
      attempts: {
        where: { workspaceId: workspace.id, userId: workspace.userId },
        orderBy: { startedAt: "desc" },
        take: 20,
        select: {
          id: true,
          status: true,
          score: true,
          maxScore: true,
          startedAt: true,
          submittedAt: true,
        },
      },
    },
  })

  const nonDrillAssessments = assessments.filter(
    (assessment) => !isDrillAssessment(assessment.blueprint)
  )
  return {
    assessments: mapExamLevelAssessments(
      examId,
      nonDrillAssessments.slice(0, 100)
    ),
    available: true,
    hasMore: nonDrillAssessments.length > 100,
  }
}

export async function getExamLevelExternalTestRecords(
  workspaceSlug: string,
  examId: string
): Promise<NormalizedTestRecord[]> {
  const workspace = await getWorkspaceIdentity(workspaceSlug)
  const records = await prisma.testRecord.findMany({
    where: {
      workspaceId: workspace.id,
      userId: workspace.userId,
      examId,
      subjectId: null,
      chapterId: null,
    },
    orderBy: [{ attemptedAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      examId: true,
      subjectId: true,
      chapterId: true,
      scheduledTestId: true,
      scope: true,
      attemptedAt: true,
      title: true,
      marksObtained: true,
      totalMarks: true,
      summary: true,
      createdAt: true,
      updatedAt: true,
    },
  })

  return records.map((record) => ({
    id: record.id,
    examId: record.examId,
    subjectId: null,
    chapterId: null,
    scheduledTestId: record.scheduledTestId ?? null,
    scope:
      record.scope === "CHAPTER"
        ? "chapter"
        : record.scope === "MULTI_CHAPTER"
          ? "multi-chapter"
          : record.scope === "SUBJECT"
            ? "subject"
            : null,
    targetChapterIds: [],
    attemptedAt: (record.attemptedAt ?? record.createdAt).toISOString(),
    title: record.title,
    marksObtained: Number(record.marksObtained),
    totalMarks: Number(record.totalMarks),
    summary: record.summary,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }))
}

export async function getSubjectLinkedAssessments(
  workspaceSlug: string,
  examId: string,
  subject: SubjectWithRelations
) {
  return (await getSubjectAssessmentData(workspaceSlug, examId, subject))
    .assessments
}
