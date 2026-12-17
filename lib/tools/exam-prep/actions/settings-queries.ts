"use server"

import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { getExamPrepActionContext } from "@/lib/tools/definitions/exam-prep/action-context"
import {
  getExamDetail,
  getExamSubjects,
} from "@/lib/tools/definitions/exam-prep/repository"
import { getSubjectForSettings } from "@/lib/tools/definitions/exam-prep/dashboard-queries"

const SETTINGS_EXAMS_QUERY_LIMIT = 200

export async function listSettingsExams(workspaceSlug: string) {
  const { workspaceId, installationId } =
    await getExamPrepActionContext(workspaceSlug)
  return prisma.block.findMany({
    where: {
      workspaceId,
      blockType: { key: "exam-prep.exam" },
      originToolInstallationId: installationId,
      status: "ACTIVE",
      archivedAt: null,
    },
    orderBy: [{ title: "asc" }, { id: "asc" }],
    take: SETTINGS_EXAMS_QUERY_LIMIT,
    select: { id: true, title: true },
  })
}

async function settingsExam(workspaceSlug: string, examId: string) {
  const context = await getExamPrepActionContext(workspaceSlug)
  const { exam, issue } = await getExamDetail(
    context.workspaceId,
    workspaceSlug,
    z.uuid().parse(examId)
  )
  if (
    issue ||
    !exam ||
    exam.originToolInstallationId !== context.installationId ||
    exam.lifecycleStatus === "archived"
  ) {
    throw new Error("This examination is unavailable in this workspace.")
  }
  return { context, exam }
}

export async function readSettingsExam(workspaceSlug: string, examId: string) {
  const { context, exam } = await settingsExam(workspaceSlug, examId)
  return { exam, editable: context.role !== "VIEWER" }
}

export async function listSettingsSubjects(
  workspaceSlug: string,
  examId: string
) {
  const { context } = await settingsExam(workspaceSlug, examId)
  const { subjects, issue } = await getExamSubjects(context.workspaceId, examId)
  if (issue) throw new Error("Could not load subjects.")
  return subjects.map(({ id, title }) => ({ id, title }))
}

export async function readSettingsSubject(
  workspaceSlug: string,
  examId: string,
  subjectId: string
) {
  const { context } = await settingsExam(workspaceSlug, examId)
  const link = await prisma.blockRelation.findFirst({
    where: {
      workspaceId: context.workspaceId,
      fromBlockId: examId,
      toBlockId: z.uuid().parse(subjectId),
      relationType: { key: "exam-prep.exam-has-subject" },
    },
    select: { id: true },
  })
  const subject =
    link &&
    (await getSubjectForSettings(
      context.workspaceId,
      context.installationId,
      subjectId
    ))
  if (!subject)
    throw new Error("This subject is unavailable for this examination.")
  return { subject, editable: context.role !== "VIEWER" }
}
