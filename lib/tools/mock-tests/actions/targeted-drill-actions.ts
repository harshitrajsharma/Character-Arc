"use server"

import crypto from "node:crypto"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { BlockStatus, BlockVisibility, type Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import { getMockTestsWriteContext } from "@/lib/tools/definitions/mock-tests/action-context"
import { publishAssessmentVersion } from "../publication"
import {
  DRILL_CATEGORIES,
  computeProportionalDurationMinutes,
  formatDrillTitle,
  isDrillAssessment,
  type AssessmentDrillMeta,
  type DrillCategory,
} from "../targeted-drill"
import { workspaceSlugSchema } from "./common"

const createTargetedDrillSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  parentAssessmentId: z.uuid(),
  categories: z
    .array(z.enum(DRILL_CATEGORIES))
    .min(1, "Select at least one question category.")
    .transform((items) => Array.from(new Set(items))),
  sections: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .optional()
    .transform((items) => (items ? Array.from(new Set(items)) : undefined)),
  sourceAttemptId: z.uuid().nullable().optional(),
  questionIds: z
    .array(z.uuid())
    .min(1, "Select at least one question for the drill.")
    .max(200, "A drill can include at most 200 questions.")
    .transform((items) => Array.from(new Set(items))),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
})

export type CreateTargetedDrillInput = z.input<typeof createTargetedDrillSchema>

export type CreateTargetedDrillResult = {
  drillAssessmentId: string
  launchUrl: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100
}

export async function createTargetedDrillAction(
  input: CreateTargetedDrillInput
): Promise<CreateTargetedDrillResult> {
  const parsed = createTargetedDrillSchema.parse(input)
  const context = await getMockTestsWriteContext(parsed.workspaceSlug)

  const parent = await prisma.assessment.findFirst({
    where: {
      blockId: parsed.parentAssessmentId,
      workspaceId: context.workspaceId,
      status: { not: "ARCHIVED" },
      block: {
        workspaceId: context.workspaceId,
        archivedAt: null,
      },
    },
    select: {
      blockId: true,
      durationMinutes: true,
      blueprint: true,
      block: {
        select: {
          title: true,
          properties: true,
        },
      },
      _count: {
        select: { questions: true },
      },
    },
  })

  if (!parent) {
    throw new Error("Parent assessment was not found or is archived.")
  }
  if (isDrillAssessment(parent.blueprint)) {
    throw new Error("Cannot create a targeted drill from another drill.")
  }

  const requestedSet = new Set(parsed.questionIds)
  const parentQuestions = await prisma.assessmentQuestion.findMany({
    where: {
      workspaceId: context.workspaceId,
      assessmentId: parsed.parentAssessmentId,
      questionId: { in: parsed.questionIds },
    },
    orderBy: [{ position: "asc" }],
    select: {
      questionId: true,
      section: true,
      marks: true,
      negativeMarks: true,
      isRequired: true,
    },
  })

  if (parentQuestions.length !== requestedSet.size) {
    throw new Error(
      "One or more selected questions do not belong to the parent assessment."
    )
  }

  const parentBlueprint = isRecord(parent.blueprint) ? parent.blueprint : {}
  const parentProps = isRecord(parent.block.properties)
    ? parent.block.properties
    : {}
  const usedSections = new Set(
    parentQuestions
      .map((row) => row.section)
      .filter((section): section is string => typeof section === "string" && section.length > 0)
  )
  const preservedSections = Array.isArray(parentBlueprint.sections)
    ? parentBlueprint.sections.filter(
        (entry) =>
          isRecord(entry) &&
          typeof entry.key === "string" &&
          usedSections.has(entry.key)
      )
    : []

  const drillTitle = formatDrillTitle(
    parent.block.title,
    parsed.categories as DrillCategory[],
    parentQuestions.length
  )
  const totalMarks = roundToTwoDecimals(
    parentQuestions.reduce((sum, row) => sum + Number(row.marks), 0)
  )
  const durationMinutes =
    parsed.durationMinutes !== undefined
      ? parsed.durationMinutes
      : computeProportionalDurationMinutes(
          parent.durationMinutes,
          parentQuestions.length,
          parent._count.questions
        )

  const drillMeta: AssessmentDrillMeta = {
    parentAssessmentId: parsed.parentAssessmentId,
    categories: parsed.categories as DrillCategory[],
    ...(parsed.sections?.length ? { sections: parsed.sections } : {}),
    sourceAttemptId: parsed.sourceAttemptId ?? null,
    createdAt: new Date().toISOString(),
  }

  const childBlueprint: Record<string, unknown> = {
    sections: preservedSections,
    calculatorAllowed: Boolean(parentBlueprint.calculatorAllowed),
    shuffleQuestions: parentBlueprint.shuffleQuestions !== false,
    drill: drillMeta,
  }

  const blockId = crypto.randomUUID()
  const now = new Date()

  await prisma.$transaction(
    async (tx) => {
      const installation = await tx.toolInstallation.findFirstOrThrow({
        where: {
          id: context.installationId,
          workspaceId: context.workspaceId,
          status: "ACTIVE",
        },
        select: { toolDefinitionId: true },
      })
      const blockType = await tx.blockType.findFirstOrThrow({
        where: {
          key: "mock-tests.assessment",
          toolDefinitionId: installation.toolDefinitionId,
        },
        select: { id: true },
      })

      await tx.block.create({
        data: {
          id: blockId,
          workspaceId: context.workspaceId,
          originToolInstallationId: context.installationId,
          createdById: context.userId,
          blockTypeId: blockType.id,
          status: BlockStatus.ACTIVE,
          visibility: BlockVisibility.WORKSPACE,
          allowAgentAccess: true,
          title: drillTitle,
          slug: `test-${blockId.replace(/-/g, "")}`,
          summary: null,
          properties: {
            passingBenchmark:
              typeof parentProps.passingBenchmark === "number"
                ? parentProps.passingBenchmark
                : 33,
            distinctionBenchmark:
              typeof parentProps.distinctionBenchmark === "number"
                ? parentProps.distinctionBenchmark
                : 70,
          },
          schemaVersion: 1,
          revision: 1,
        },
      })

      await tx.assessment.create({
        data: {
          blockId,
          workspaceId: context.workspaceId,
          // Deliberately null so targeted drills never inflate Exam Prep test counts.
          examBlockId: null,
          status: "DRAFT",
          durationMinutes,
          totalMarks,
          instructions: `Targeted drill created from "${parent.block.title}".`,
          blueprint: childBlueprint as Prisma.InputJsonValue,
          publishedAt: null,
        },
      })

      await tx.assessmentQuestion.createMany({
        data: parentQuestions.map((row, position) => ({
          workspaceId: context.workspaceId,
          assessmentId: blockId,
          questionId: row.questionId,
          section: row.section,
          position,
          marks: row.marks,
          negativeMarks: row.negativeMarks,
          isRequired: row.isRequired,
        })),
      })

      await publishAssessmentVersion(tx, context.workspaceId, blockId, 1, {
        resultReleaseAt: null,
        revealSolutions: true,
      })

      // Prisma Assessment model has no currentVersionId column; latest published version is resolved by revision desc.
      await tx.assessment.update({
        where: { blockId },
        data: {
          status: "PUBLISHED",
          publishedAt: now,
        },
      })
    },
    { timeout: 15_000 }
  )

  revalidatePath(
    workspaceRoutes.mockTests.detail(
      parsed.workspaceSlug,
      parsed.parentAssessmentId
    )
  )
  if (parsed.sourceAttemptId) {
    revalidatePath(
      workspaceRoutes.mockTests.analysis(
        parsed.workspaceSlug,
        parsed.sourceAttemptId
      )
    )
  }

  return {
    drillAssessmentId: blockId,
    launchUrl: workspaceRoutes.mockTests.start(parsed.workspaceSlug, blockId),
  }
}
