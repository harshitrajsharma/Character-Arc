"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { createIdempotencyKey } from "@/lib/forms/idempotency-key"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { executeToolAction } from "@/lib/tools/execute-tool-action"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/generated/prisma/client"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import { getMockTestsWriteContext } from "@/lib/tools/definitions/mock-tests/action-context"
import { REVISION_CONFLICT_MESSAGE } from "@/lib/tools/mock-tests/revision-conflict"
import {
  decimal82Schema,
  idempotencyKeySchema,
  workspaceSlugSchema,
} from "./common"

function revalidateMockTests(workspaceSlug: string) {
  revalidatePath("/dashboard")
  revalidatePath(workspaceRoutes.home(workspaceSlug))
  revalidatePath(workspaceRoutes.examPrep.home(workspaceSlug), "layout")
  revalidatePath(workspaceRoutes.mockTests.home(workspaceSlug))
}

const assessmentSectionSchema = z.object({
  key: z.string().trim().min(1, "Section key is required"),
  title: z.string().trim().min(1, "Section title is required"),
  description: z.string().trim().nullable().optional(),
})

const assessmentTaxonomySchema = z.object({
  paperType: z
    .enum(["full_length", "multi_subject", "subject_wise", "topic_wise", "pyq"])
    .optional(),
  subjectScope: z.enum(["single_subject", "multi_subject"]).optional(),
  subjects: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  examTag: z.string().trim().max(60).nullable().optional(),
})

export type AssessmentTaxonomyInput = z.input<typeof assessmentTaxonomySchema>

const assessmentBlueprintSchema = z
  .object({
    sections: z.array(assessmentSectionSchema).optional(),
    calculatorAllowed: z.boolean().optional(),
    shuffleQuestions: z.boolean().optional(),
    taxonomy: assessmentTaxonomySchema.optional(),
    visibility: z.enum(["private", "unlisted", "public"]).optional(),
    allowCloning: z.boolean().optional(),
  })
  .passthrough()

export type AssessmentSectionInput = z.input<typeof assessmentSectionSchema>
export type AssessmentBlueprintInput = z.input<typeof assessmentBlueprintSchema>

const assessmentMetadataSchema = z.object({
  title: z.string().trim().min(1, "A test title is required").max(200),
  instructions: z.string().trim().max(20000).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  totalMarks: decimal82Schema.nullable().optional(),
  examBlockId: z.string().uuid().nullable().optional(),
  blueprint: assessmentBlueprintSchema.nullable().optional(),
  passingBenchmark: z.coerce.number().min(1).max(100).nullable().optional(),
  distinctionBenchmark: z.coerce.number().min(1).max(100).nullable().optional(),
})

const assessmentResultSchema = z.object({
  assessment: z.object({
    id: z.string(),
    title: z.string().optional(),
    revision: z.number().int().optional(),
    status: z.string().optional(),
    questionCount: z.number().int().optional(),
  }),
})

const createAssessmentSchema = assessmentMetadataSchema.and(
  z.object({
    workspaceSlug: workspaceSlugSchema,
    idempotencyKey: idempotencyKeySchema,
  })
)

export type CreateAssessmentInput = z.input<typeof createAssessmentSchema>

export async function createAssessmentAction(
  input: CreateAssessmentInput
): Promise<{ assessmentId: string; runId: string }> {
  const parsed = createAssessmentSchema.parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)
  const result = await executeToolAction({
    toolKey: "core.mock-tests",
    actionKey: "assessment.create",
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    input: {
      title: parsed.title,
      instructions: parsed.instructions ?? null,
      durationMinutes: parsed.durationMinutes ?? null,
      totalMarks: parsed.totalMarks ?? null,
      examBlockId: parsed.examBlockId ?? null,
      blueprint: parsed.blueprint ?? {},
      passingBenchmark: parsed.passingBenchmark ?? null,
      distinctionBenchmark: parsed.distinctionBenchmark ?? null,
    },
    idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
  })
  const { assessment } = assessmentResultSchema.parse(result.data)
  revalidateMockTests(parsed.workspaceSlug)
  return { assessmentId: assessment.id, runId: result.runId }
}

const updateAssessmentSchema = assessmentMetadataSchema.and(
  z.object({
    workspaceSlug: workspaceSlugSchema,
    assessmentId: z.string().uuid(),
    expectedRevision: z.number().int().min(1),
    idempotencyKey: idempotencyKeySchema,
  })
)

export type UpdateAssessmentInput = z.input<typeof updateAssessmentSchema>

export async function updateAssessmentAction(
  input: UpdateAssessmentInput
): Promise<{ assessmentId: string; revision: number; runId: string }> {
  const parsed = updateAssessmentSchema.parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)
  const result = await executeToolAction({
    toolKey: "core.mock-tests",
    actionKey: "assessment.update",
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    input: {
      assessmentId: parsed.assessmentId,
      expectedRevision: parsed.expectedRevision,
      title: parsed.title,
      instructions: parsed.instructions ?? null,
      durationMinutes: parsed.durationMinutes ?? null,
      totalMarks: parsed.totalMarks ?? null,
      ...(parsed.examBlockId !== undefined
        ? { examBlockId: parsed.examBlockId }
        : {}),
      blueprint: parsed.blueprint ?? {},
      passingBenchmark: parsed.passingBenchmark ?? null,
      distinctionBenchmark: parsed.distinctionBenchmark ?? null,
    },
    idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
  })
  const { assessment } = assessmentResultSchema.parse(result.data)
  revalidateMockTests(parsed.workspaceSlug)
  return {
    assessmentId: assessment.id,
    revision: assessment.revision ?? parsed.expectedRevision,
    runId: result.runId,
  }
}

const assessmentEntrySchema = z.object({
  questionId: z.string().uuid(),
  section: z.string().trim().max(40).nullable().optional(),
  position: z.number().int().min(0).max(9999),
  marks: decimal82Schema,
  /** Penalty applied for a wrong answer; stored ≤ 0 (0 = no penalty). */
  negativeMarks: z
    .number()
    .min(-999999.99)
    .max(0)
    .refine(
      (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
      "Use at most two decimal places"
    ),
})

const saveQuestionsSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  assessmentId: z.string().uuid(),
  expectedRevision: z.number().int().min(1),
  questions: z.array(assessmentEntrySchema).max(200),
  idempotencyKey: idempotencyKeySchema,
})

export type SaveQuestionsInput = z.input<typeof saveQuestionsSchema>

export async function saveQuestionsAction(
  input: SaveQuestionsInput
): Promise<{ assessmentId: string; revision: number; runId: string }> {
  const parsed = saveQuestionsSchema.parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)
  const result = await executeToolAction({
    toolKey: "core.mock-tests",
    actionKey: "assessment.add-questions",
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    input: {
      assessmentId: parsed.assessmentId,
      expectedRevision: parsed.expectedRevision,
      questions: parsed.questions.map((entry) => ({
        questionId: entry.questionId,
        section: entry.section ?? null,
        position: entry.position,
        marks: entry.marks,
        negativeMarks: entry.negativeMarks,
      })),
    },
    idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
  })
  const { assessment } = assessmentResultSchema.parse(result.data)
  revalidateMockTests(parsed.workspaceSlug)
  return {
    assessmentId: assessment.id,
    revision: assessment.revision ?? parsed.expectedRevision,
    runId: result.runId,
  }
}

const revisionActionSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  assessmentId: z.string().uuid(),
  expectedRevision: z.number().int().min(1),
  idempotencyKey: idempotencyKeySchema,
})

export async function removeQuestionAction(
  input: z.input<typeof revisionActionSchema> & { questionId: string }
): Promise<{ assessmentId: string; revision: number; runId: string }> {
  const parsed = revisionActionSchema
    .extend({
      questionId: z.string().uuid(),
    })
    .parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)
  const result = await executeToolAction({
    toolKey: "core.mock-tests",
    actionKey: "assessment.remove-question",
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    input: {
      assessmentId: parsed.assessmentId,
      expectedRevision: parsed.expectedRevision,
      questionId: parsed.questionId,
    },
    idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
  })
  const { assessment } = assessmentResultSchema.parse(result.data)
  revalidateMockTests(parsed.workspaceSlug)
  return {
    assessmentId: assessment.id,
    revision: assessment.revision ?? parsed.expectedRevision,
    runId: result.runId,
  }
}

export async function reorderQuestionsAction(
  input: z.input<typeof revisionActionSchema> & { questionIds: string[] }
): Promise<{ assessmentId: string; revision: number; runId: string }> {
  const parsed = revisionActionSchema
    .extend({ questionIds: z.array(z.string().uuid()) })
    .parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)
  const result = await executeToolAction({
    toolKey: "core.mock-tests",
    actionKey: "assessment.reorder-questions",
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    input: {
      assessmentId: parsed.assessmentId,
      expectedRevision: parsed.expectedRevision,
      questionIds: parsed.questionIds,
    },
    idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
  })
  const { assessment } = assessmentResultSchema.parse(result.data)
  revalidateMockTests(parsed.workspaceSlug)
  return {
    assessmentId: assessment.id,
    revision: assessment.revision ?? parsed.expectedRevision,
    runId: result.runId,
  }
}

export type PublishResult = {
  assessmentId: string
  status: string
  questionCount: number
  revision: number
  runId: string
}

export async function publishAssessmentAction(
  input: z.input<typeof revisionActionSchema> & {
    resultReleaseAt?: string | null
    revealSolutions?: boolean
  }
): Promise<PublishResult> {
  const parsed = revisionActionSchema
    .extend({
      resultReleaseAt: z.iso.datetime().nullable().optional(),
      revealSolutions: z.boolean().optional(),
    })
    .parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)
  const result = await executeToolAction({
    toolKey: "core.mock-tests",
    actionKey: "assessment.publish",
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    input: {
      assessmentId: parsed.assessmentId,
      expectedRevision: parsed.expectedRevision,
      ...(parsed.resultReleaseAt !== undefined
        ? { resultReleaseAt: parsed.resultReleaseAt }
        : {}),
      ...(parsed.revealSolutions !== undefined
        ? { revealSolutions: parsed.revealSolutions }
        : {}),
    },
    idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
  })
  const { assessment } = assessmentResultSchema.parse(result.data)
  revalidateMockTests(parsed.workspaceSlug)
  revalidatePath(
    workspaceRoutes.mockTests.detail(parsed.workspaceSlug, parsed.assessmentId)
  )
  revalidatePath(
    workspaceRoutes.mockTests.edit(parsed.workspaceSlug, parsed.assessmentId)
  )
  return {
    assessmentId: assessment.id,
    status: assessment.status ?? "published",
    questionCount: assessment.questionCount ?? 0,
    revision: assessment.revision ?? parsed.expectedRevision,
    runId: result.runId,
  }
}

const cloneAssessmentSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  sourceAssessmentId: z.string().uuid(),
  targetTitle: z.string().trim().min(1).max(120).nullable().optional(),
  idempotencyKey: idempotencyKeySchema,
})

export type CloneAssessmentInput = z.input<typeof cloneAssessmentSchema>

export async function cloneAssessmentAction(
  input: CloneAssessmentInput
): Promise<{ assessmentId: string; runId: string }> {
  const parsed = cloneAssessmentSchema.parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)
  const result = await executeToolAction({
    toolKey: "core.mock-tests",
    actionKey: "assessment.clone",
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    input: {
      sourceAssessmentId: parsed.sourceAssessmentId,
      targetTitle: parsed.targetTitle ?? null,
    },
    idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
  })
  const { assessment } = assessmentResultSchema.parse(result.data)
  revalidateMockTests(parsed.workspaceSlug)
  return { assessmentId: assessment.id, runId: result.runId }
}

const updateAssessmentSharingSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  assessmentId: z.string().uuid(),
  expectedRevision: z.number().int().min(1).optional(),
  visibility: z.enum(["private", "unlisted", "public"]),
  allowCloning: z.boolean().optional(),
  taxonomy: assessmentTaxonomySchema.optional(),
  calculatorAllowed: z.boolean().optional(),
  idempotencyKey: idempotencyKeySchema,
})

export type UpdateAssessmentSharingInput = z.input<
  typeof updateAssessmentSharingSchema
>

export async function updateAssessmentSharingAction(
  input: UpdateAssessmentSharingInput
): Promise<{ assessmentId: string; revision: number; runId: string }> {
  const parsed = updateAssessmentSharingSchema.parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)

  const updated = await prisma.$transaction(
    async (tx) => {
      const member = await tx.workspaceMember.findFirst({
        where: {
          workspaceId: context.workspaceId,
          userId: context.userId,
          workspace: { archivedAt: null },
        },
        select: { role: true },
      })
      if (!member || member.role === "VIEWER") {
        throw new Error(
          "You do not have permission to change sharing settings for this assessment."
        )
      }

      const current = await tx.assessment.findFirst({
        where: {
          blockId: parsed.assessmentId,
          workspaceId: context.workspaceId,
          status: { not: "ARCHIVED" },
          block: {
            workspaceId: context.workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: context.installationId,
            blockType: { key: "mock-tests.assessment" },
          },
        },
        select: {
          blueprint: true,
          block: { select: { revision: true } },
        },
      })

      if (!current) {
        throw new Error("Assessment not found in workspace.")
      }

      const targetRevision =
        parsed.expectedRevision ?? Number(current.block.revision) ?? 1
      if (Number(current.block.revision) !== targetRevision) {
        throw new Error(REVISION_CONFLICT_MESSAGE)
      }

      const currentBlueprint =
        current.blueprint &&
        typeof current.blueprint === "object" &&
        !Array.isArray(current.blueprint)
          ? (current.blueprint as Record<string, unknown>)
          : {}

      const updatedBlueprint = {
        ...currentBlueprint,
        visibility: parsed.visibility,
        allowCloning:
          parsed.allowCloning ?? currentBlueprint.allowCloning !== false,
        ...(parsed.taxonomy !== undefined ? { taxonomy: parsed.taxonomy } : {}),
        ...(parsed.calculatorAllowed !== undefined
          ? { calculatorAllowed: parsed.calculatorAllowed }
          : {}),
      }

      const changed = await tx.block.updateMany({
        where: {
          id: parsed.assessmentId,
          workspaceId: context.workspaceId,
          status: "ACTIVE",
          archivedAt: null,
          originToolInstallationId: context.installationId,
          revision: BigInt(targetRevision),
        },
        data: { revision: { increment: 1 } },
      })
      if (changed.count !== 1) {
        throw new Error(REVISION_CONFLICT_MESSAGE)
      }

      await tx.assessment.update({
        where: { blockId: parsed.assessmentId },
        data: {
          blueprint: updatedBlueprint as Prisma.InputJsonValue,
        },
      })

      return {
        assessmentId: parsed.assessmentId,
        revision: targetRevision + 1,
        runId: createIdempotencyKey(),
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  )

  revalidateMockTests(parsed.workspaceSlug)
  revalidatePath(
    workspaceRoutes.mockTests.detail(parsed.workspaceSlug, parsed.assessmentId)
  )
  return updated
}

const updateAssessmentAgentAccessSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  assessmentId: z.string().uuid(),
  expectedRevision: z.number().int().min(1),
  allowAgentAccess: z.boolean(),
})

/**
 * Authorized native control for workspace owners/editors to allow or restrict
 * AI agent access on drafts/assessments independently of community visibility
 * and cloning permissions. Agents cannot invoke this control.
 */
export async function updateAssessmentAgentAccessAction(
  input: z.input<typeof updateAssessmentAgentAccessSchema>
): Promise<{
  assessmentId: string
  allowAgentAccess: boolean
  revision: number
}> {
  const parsed = updateAssessmentAgentAccessSchema.parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)

  const updated = await prisma.$transaction(
    async (tx) => {
      const member = await tx.workspaceMember.findFirst({
        where: {
          workspaceId: context.workspaceId,
          userId: context.userId,
          workspace: { archivedAt: null },
        },
        select: { role: true },
      })
      if (!member || member.role === "VIEWER") {
        throw new Error(
          "You do not have permission to change agent access for this assessment."
        )
      }

      const existing = await tx.assessment.findFirst({
        where: {
          blockId: parsed.assessmentId,
          workspaceId: context.workspaceId,
          status: { not: "ARCHIVED" },
          block: {
            workspaceId: context.workspaceId,
            status: "ACTIVE",
            archivedAt: null,
            originToolInstallationId: context.installationId,
            blockType: { key: "mock-tests.assessment" },
          },
        },
        select: {
          blockId: true,
          block: { select: { revision: true } },
        },
      })
      if (!existing) {
        throw new Error(
          "This assessment is no longer editable in this workspace."
        )
      }
      if (Number(existing.block.revision) !== parsed.expectedRevision) {
        throw new Error(REVISION_CONFLICT_MESSAGE)
      }

      const changed = await tx.block.updateMany({
        where: {
          id: parsed.assessmentId,
          workspaceId: context.workspaceId,
          status: "ACTIVE",
          archivedAt: null,
          originToolInstallationId: context.installationId,
          revision: BigInt(parsed.expectedRevision),
        },
        data: {
          allowAgentAccess: parsed.allowAgentAccess,
          revision: { increment: 1 },
        },
      })
      if (changed.count !== 1) {
        throw new Error(REVISION_CONFLICT_MESSAGE)
      }

      return {
        assessmentId: parsed.assessmentId,
        allowAgentAccess: parsed.allowAgentAccess,
        revision: parsed.expectedRevision + 1,
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  )

  revalidateMockTests(parsed.workspaceSlug)
  revalidatePath(
    workspaceRoutes.mockTests.detail(parsed.workspaceSlug, parsed.assessmentId)
  )
  revalidatePath(
    workspaceRoutes.mockTests.edit(parsed.workspaceSlug, parsed.assessmentId)
  )
  return updated
}

const manageAssessmentSchema = revisionActionSchema.extend({
  operation: z.enum(["rename", "delete"]),
  title: z.string().trim().min(1).max(200).optional(),
})

export async function manageAssessmentAction(
  input: z.input<typeof manageAssessmentSchema>
) {
  const parsed = manageAssessmentSchema.parse(input)
  if (parsed.operation === "rename" && !parsed.title)
    throw new Error("An assessment name is required.")
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)
  try {
    const result = await executeToolAction({
      toolKey: "core.mock-tests",
      actionKey: `assessment.${parsed.operation}`,
      workspaceId: context.workspaceId,
      installationId: context.installationId,
      input: {
        assessmentId: parsed.assessmentId,
        expectedRevision: parsed.expectedRevision,
        ...(parsed.operation === "rename" ? { title: parsed.title } : {}),
      },
      idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
    })
    revalidateMockTests(parsed.workspaceSlug)
    revalidatePath(
      `/workspace/${encodeURIComponent(parsed.workspaceSlug)}/exam-prep`,
      "layout"
    )
    const { assessment } = assessmentResultSchema.parse(result.data)
    return {
      ok: true as const,
      assessmentId: assessment.id,
      revision: assessment.revision ?? parsed.expectedRevision + 1,
    }
  } catch (error) {
    if (error instanceof ToolActionExecutionError)
      return { ok: false as const, error: error.message }
    throw error
  }
}
