"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { executeToolAction } from "@/lib/tools/execute-tool-action"
import {
  getMockTestsActionContext,
  getMockTestsWriteContext,
} from "@/lib/tools/definitions/mock-tests/action-context"
import {
  getExamAssessmentContext,
  getSubjectAssessmentContext,
} from "../assessment-context"
import {
  examAssessmentScopeSchema,
  subjectAssessmentScopeSchema,
} from "../assessment-study-context"
import { assertAssessmentLinkOperation } from "../exam-test-validation"
import { isDrillAssessment } from "@/lib/tools/mock-tests/targeted-drill"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

const scopeSchema = subjectAssessmentScopeSchema.extend({
  workspaceSlug: z.string().trim().min(1).max(100),
})
const examScopeSchema = examAssessmentScopeSchema.extend({
  workspaceSlug: z.string().trim().min(1).max(100),
})
const catalogSchema = scopeSchema.extend({
  search: z.string().trim().max(200).default(""),
  page: z.number().int().min(1).max(10000).default(1),
})
const examCatalogSchema = examScopeSchema.extend({
  search: z.string().trim().max(200).default(""),
  page: z.number().int().min(1).max(10000).default(1),
})

export type SubjectAssessmentCandidate = {
  id: string
  title: string
  revision: number
  status: "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED"
  questionCount: number
  durationMinutes: number | null
}

async function queryUnassignedAssessmentCatalog(
  context: { workspaceId: string; installationId: string },
  search: string,
  requestedPage: number
) {
  const where = {
    workspaceId: context.workspaceId,
    examBlockId: null,
    status: { not: "ARCHIVED" as const },
    block: {
      status: "ACTIVE" as const,
      archivedAt: null,
      originToolInstallationId: context.installationId,
      ...(search
        ? { title: { contains: search, mode: "insensitive" as const } }
        : {}),
    },
  }
  const allPapers = await prisma.assessment.findMany({
    where,
    orderBy: [{ block: { updatedAt: "desc" } }, { blockId: "asc" }],
    take: 200,
    select: {
      blockId: true,
      status: true,
      durationMinutes: true,
      blueprint: true,
      block: { select: { title: true, revision: true } },
      _count: {
        select: {
          questions: { where: { question: { status: { not: "ARCHIVED" } } } },
        },
      },
    },
  })
  const nonDrillPapers = allPapers.filter(
    (paper) => !isDrillAssessment(paper.blueprint)
  )
  const total = nonDrillPapers.length
  const totalPages = Math.max(1, Math.ceil(total / 20))
  const page = Math.min(requestedPage, totalPages)
  const papers = nonDrillPapers.slice((page - 1) * 20, page * 20)
  return {
    items: papers.map((paper): SubjectAssessmentCandidate => ({
      id: paper.blockId,
      title: paper.block.title,
      revision: Number(paper.block.revision),
      status: paper.status,
      questionCount: paper._count.questions,
      durationMinutes: paper.durationMinutes,
    })),
    total,
    page,
    totalPages,
  }
}

/** Bounded, authorized discovery; only unassigned papers can be linked here. */
export async function getSubjectAssessmentCatalogAction(
  input: z.input<typeof catalogSchema>
) {
  const parsed = catalogSchema.parse(input)
  await getSubjectAssessmentContext(parsed.workspaceSlug, parsed)
  const context = await getMockTestsActionContext(parsed.workspaceSlug)
  return queryUnassignedAssessmentCatalog(context, parsed.search, parsed.page)
}

/** Bounded, authorized discovery of unassigned papers to link at the exam level. */
export async function getExamAssessmentCatalogAction(
  input: z.input<typeof examCatalogSchema>
) {
  const parsed = examCatalogSchema.parse(input)
  await getExamAssessmentContext(parsed.workspaceSlug, parsed.examId)
  const context = await getMockTestsActionContext(parsed.workspaceSlug)
  return queryUnassignedAssessmentCatalog(context, parsed.search, parsed.page)
}

const linkSchema = scopeSchema.extend({
  assessmentId: z.uuid(),
  expectedRevision: z.number().int().positive(),
  operation: z.enum(["link", "unlink"]),
  idempotencyKey: z.string().min(1).max(128),
})

const examLinkSchema = examScopeSchema.extend({
  assessmentId: z.uuid(),
  expectedRevision: z.number().int().positive(),
  operation: z.enum(["link", "unlink"]),
  idempotencyKey: z.string().min(1).max(128),
})

async function applyAssessmentStudyContextLink({
  workspaceSlug,
  assessmentId,
  expectedRevision,
  operation,
  idempotencyKey,
  targetBlockId,
}: {
  workspaceSlug: string
  assessmentId: string
  expectedRevision: number
  operation: "link" | "unlink"
  idempotencyKey: string
  targetBlockId: string
}) {
  const context = await getMockTestsWriteContext(workspaceSlug)
  const current = await prisma.assessment.findFirst({
    where: {
      blockId: assessmentId,
      workspaceId: context.workspaceId,
      status: { not: "ARCHIVED" },
      block: {
        status: "ACTIVE",
        archivedAt: null,
        originToolInstallationId: context.installationId,
      },
    },
    select: {
      examBlockId: true,
      instructions: true,
      durationMinutes: true,
      totalMarks: true,
      block: { select: { title: true, revision: true } },
    },
  })
  if (!current) throw new Error("This assessment is no longer available.")
  assertAssessmentLinkOperation({
    expectedRevision,
    currentRevision: Number(current.block.revision),
    currentExamBlockId: current.examBlockId,
    targetBlockId,
    operation,
  })
  const result = await executeToolAction({
    toolKey: "core.mock-tests",
    actionKey: "assessment.update",
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    idempotencyKey,
    input: {
      assessmentId,
      expectedRevision,
      title: current.block.title,
      instructions: current.instructions,
      durationMinutes: current.durationMinutes,
      totalMarks:
        current.totalMarks === null ? null : Number(current.totalMarks),
      examBlockId: operation === "link" ? targetBlockId : null,
    },
  })
  revalidatePath(workspaceRoutes.examPrep.home(workspaceSlug), "layout")
  revalidatePath(workspaceRoutes.mockTests.home(workspaceSlug), "layout")
  return { runId: result.runId }
}

/** Reuse the canonical revision/idempotency-aware metadata action; never copy content/results. */
export async function setSubjectAssessmentLinkAction(
  input: z.input<typeof linkSchema>
) {
  const parsed = linkSchema.parse(input)
  const study = await getSubjectAssessmentContext(parsed.workspaceSlug, parsed)
  if (!study.canWrite)
    throw new Error("You do not have permission to manage subject assessments.")
  return applyAssessmentStudyContextLink({
    workspaceSlug: parsed.workspaceSlug,
    assessmentId: parsed.assessmentId,
    expectedRevision: parsed.expectedRevision,
    operation: parsed.operation,
    idempotencyKey: parsed.idempotencyKey,
    targetBlockId: study.targetBlockId,
  })
}

/** Link or unlink an existing workspace assessment directly to an active exam block. */
export async function setExamAssessmentLinkAction(
  input: z.input<typeof examLinkSchema>
) {
  const parsed = examLinkSchema.parse(input)
  const study = await getExamAssessmentContext(
    parsed.workspaceSlug,
    parsed.examId
  )
  if (!study.canWrite)
    throw new Error("You do not have permission to manage exam assessments.")
  return applyAssessmentStudyContextLink({
    workspaceSlug: parsed.workspaceSlug,
    assessmentId: parsed.assessmentId,
    expectedRevision: parsed.expectedRevision,
    operation: parsed.operation,
    idempotencyKey: parsed.idempotencyKey,
    targetBlockId: study.targetBlockId,
  })
}
