"use server"

import { createIdempotencyKey } from "@/lib/forms/idempotency-key"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  ExamPrepActionContextError,
  getExamPrepActionContext,
} from "@/lib/tools/definitions/exam-prep/action-context"
import { executeToolAction } from "@/lib/tools/execute-tool-action"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import { ToolInstallationUnavailableError } from "@/lib/workspaces/tool-installation-access"
import { subjectProgressPolicyUpdateSchema } from "@/lib/tools/exam-prep/progress/policy"
import { prisma } from "@/lib/prisma"

import { workspaceSlugSchema } from "@/lib/tools/exam-prep/actions/common"

const createSubjectSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  examId: z.string().uuid(),
  title: z.string().min(1, "Subject title is required").max(120),
  summary: z.string().max(4000).optional(),
  weightage: z.number().min(0).max(100),
})

export type CreateSubjectState = {
  status: "idle" | "success" | "error"
  message?: string
  fieldErrors?: Partial<
    Record<keyof z.infer<typeof createSubjectSchema>, string[]>
  >
}

export async function createSubjectAction(
  prevState: CreateSubjectState,
  formData: FormData
): Promise<CreateSubjectState> {
  const rawData = {
    workspaceSlug: formData.get("workspaceSlug"),
    examId: formData.get("examId"),
    title: formData.get("title"),
    summary: formData.get("summary") || undefined,
    weightage: Number(formData.get("weightage")),
  }

  const parsed = createSubjectSchema.safeParse(rawData)
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the errors in the form.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    }
  }

  try {
    const context = await getExamPrepActionContext(parsed.data.workspaceSlug)

    await executeToolAction({
      workspaceId: context.workspaceId,
      installationId: context.installationId,
      toolKey: "core.exam-prep",
      actionKey: "subject.create",
      idempotencyKey: createIdempotencyKey(),
      input: {
        examId: parsed.data.examId,
        title: parsed.data.title,
        ...(parsed.data.summary ? { summary: parsed.data.summary } : {}),
        weightage: parsed.data.weightage,
      },
    })
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof ExamPrepActionContextError || error instanceof Error
          ? error.message
          : "Failed to create subject. Please try again.",
    }
  }

  revalidatePath(
    workspaceRoutes.examPrep.exam(parsed.data.workspaceSlug, parsed.data.examId)
  )
  return { status: "success" }
}

const attachSubjectSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  examId: z.string().uuid(),
  subjectId: z.string().uuid(),
  weightage: z.number().min(0).max(100),
})

const reorderSubjectsSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  examId: z.string().uuid(),
  subjectIds: z.array(z.string().uuid()).max(500),
})

export type AttachSubjectState = {
  status: "idle" | "success" | "error"
  message?: string
  fieldErrors?: Partial<
    Record<keyof z.infer<typeof attachSubjectSchema>, string[]>
  >
}

/**
 * Links an existing workspace subject to this exam. The subject's syllabus and
 * foundation level remain shared; weightage and expected marks belong to this
 * specific exam-subject relationship.
 */
export async function attachSubjectAction(
  prevState: AttachSubjectState,
  formData: FormData
): Promise<AttachSubjectState> {
  const rawData = {
    workspaceSlug: formData.get("workspaceSlug"),
    examId: formData.get("examId"),
    subjectId: formData.get("subjectId"),
    weightage: Number(formData.get("weightage")),
  }

  const parsed = attachSubjectSchema.safeParse(rawData)
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the errors in the form.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    }
  }

  try {
    const context = await getExamPrepActionContext(parsed.data.workspaceSlug)

    await executeToolAction({
      workspaceId: context.workspaceId,
      installationId: context.installationId,
      toolKey: "core.exam-prep",
      actionKey: "exam.attach-subject",
      idempotencyKey: createIdempotencyKey(),
      input: {
        examId: parsed.data.examId,
        subjectId: parsed.data.subjectId,
        weightage: parsed.data.weightage,
      },
    })
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof ExamPrepActionContextError || error instanceof Error
          ? error.message
          : "Failed to attach subject. Please try again.",
    }
  }

  revalidatePath(
    workspaceRoutes.examPrep.exam(parsed.data.workspaceSlug, parsed.data.examId)
  )
  return { status: "success" }
}

export async function reorderSubjectsAction(
  input: z.input<typeof reorderSubjectsSchema>
) {
  const parsed = reorderSubjectsSchema.parse(input)
  const context = await getExamPrepActionContext(parsed.workspaceSlug)

  await executeToolAction({
    workspaceId: context.workspaceId,
    installationId: context.installationId,
    toolKey: "core.exam-prep",
    actionKey: "exam.reorder-subjects",
    idempotencyKey: createIdempotencyKey(),
    input: {
      examId: parsed.examId,
      subjectIds: parsed.subjectIds,
    },
  })
}

export type AttachableSubject = {
  id: string
  title: string
  summary: string | null
  foundationLevel: "Beginner" | "Moderate" | "Advanced"
}

/**
 * Returns active, Exam Prep subjects in this workspace that are not already
 * linked to the selected exam. This stays server-side so the workspace and
 * installation scope is verified before exposing reusable syllabus records.
 */
export async function getAttachableSubjectsAction(
  workspaceSlug: string,
  examId: string
): Promise<{ subjects: AttachableSubject[]; message?: string }> {
  const parsed = z
    .object({ workspaceSlug: workspaceSlugSchema, examId: z.string().uuid() })
    .safeParse({ workspaceSlug, examId })

  if (!parsed.success) {
    return { subjects: [], message: "The selected exam is invalid." }
  }

  try {
    const context = await getExamPrepActionContext(parsed.data.workspaceSlug)
    const [exam, relationType] = await Promise.all([
      prisma.block.findFirst({
        where: {
          id: parsed.data.examId,
          workspaceId: context.workspaceId,
          status: "ACTIVE",
          archivedAt: null,
          originToolInstallationId: context.installationId,
          blockType: { key: "exam-prep.exam" },
        },
        select: { id: true },
      }),
      prisma.blockRelationType.findUnique({
        where: { key: "exam-prep.exam-has-subject" },
        select: { id: true },
      }),
    ])

    if (!exam || !relationType) {
      return { subjects: [], message: "This exam is no longer available." }
    }

    const attachedRelations = await prisma.blockRelation.findMany({
      where: {
        workspaceId: context.workspaceId,
        fromBlockId: exam.id,
        relationTypeId: relationType.id,
      },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      take: 500,
      select: { toBlockId: true },
    })

    const attachedSubjectIds = attachedRelations.map(
      (relation) => relation.toBlockId
    )
    const subjects = await prisma.block.findMany({
      where: {
        workspaceId: context.workspaceId,
        status: "ACTIVE",
        archivedAt: null,
        originToolInstallationId: context.installationId,
        blockType: { key: "exam-prep.subject" },
        ...(attachedSubjectIds.length > 0
          ? { id: { notIn: attachedSubjectIds } }
          : {}),
      },
      select: {
        id: true,
        title: true,
        summary: true,
        subjectDetails: { select: { foundationLevel: true } },
      },
      orderBy: [{ title: "asc" }, { id: "asc" }],
      take: 500,
    })

    return {
      subjects: subjects.map((subject) => ({
        id: subject.id,
        title: subject.title,
        summary: subject.summary,
        foundationLevel:
          subject.subjectDetails?.foundationLevel === "ADVANCED"
            ? "Advanced"
            : subject.subjectDetails?.foundationLevel === "MODERATE"
              ? "Moderate"
              : "Beginner",
      })),
    }
  } catch (error) {
    return {
      subjects: [],
      message:
        error instanceof ExamPrepActionContextError || error instanceof Error
          ? error.message
          : "Unable to load reusable subjects right now.",
    }
  }
}

const updateSubjectSettingsSchema = z
  .object({
    workspaceSlug: workspaceSlugSchema,
    subjectId: z.string().uuid(),
  })
  .and(subjectProgressPolicyUpdateSchema)

export type UpdateSubjectSettingsState = {
  status: "idle" | "success" | "error"
  message?: string
  fieldErrors?: Partial<
    Record<keyof z.infer<typeof updateSubjectSettingsSchema>, string[]>
  >
}

export async function updateSubjectSettingsAction(
  prevState: UpdateSubjectSettingsState,
  formData: FormData
): Promise<UpdateSubjectSettingsState> {
  const rawData = {
    workspaceSlug: formData.get("workspaceSlug"),
    subjectId: formData.get("subjectId"),
    revisionTarget: readRequiredNumber(formData, "revisionTarget"),
    practiceTarget: readRequiredNumber(formData, "practiceTarget"),
    highYieldRevisionTarget: readRequiredNumber(
      formData,
      "highYieldRevisionTarget"
    ),
    highYieldPracticeTarget: readRequiredNumber(
      formData,
      "highYieldPracticeTarget"
    ),
    chapterTestTarget: readRequiredNumber(formData, "chapterTestTarget"),
    subjectTestTarget: readRequiredNumber(formData, "subjectTestTarget"),
  }

  const parsed = updateSubjectSettingsSchema.safeParse(rawData)
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the errors in the form.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    }
  }

  try {
    const context = await getExamPrepActionContext(parsed.data.workspaceSlug)

    await executeToolAction({
      workspaceId: context.workspaceId,
      installationId: context.installationId,
      toolKey: "core.exam-prep",
      actionKey: "subject.update-settings",
      idempotencyKey: createIdempotencyKey(),
      input: {
        subjectId: parsed.data.subjectId,
        revisionTarget: parsed.data.revisionTarget,
        practiceTarget: parsed.data.practiceTarget,
        highYieldRevisionTarget: parsed.data.highYieldRevisionTarget,
        highYieldPracticeTarget: parsed.data.highYieldPracticeTarget,
        chapterTestTarget: parsed.data.chapterTestTarget,
        subjectTestTarget: parsed.data.subjectTestTarget,
      },
    })
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof ExamPrepActionContextError || error instanceof Error
          ? error.message
          : "Failed to update subject settings. Please try again.",
    }
  }

  revalidatePath(
    workspaceRoutes.examPrep.home(parsed.data.workspaceSlug),
    "layout"
  )

  return {
    status: "success",
    message: "Subject progress rules updated everywhere this subject is used.",
  }
}

function readRequiredNumber(formData: FormData, name: string) {
  const value = formData.get(name)
  if (typeof value !== "string" || value.trim() === "") return undefined

  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : value
}

const subjectIdempotencyKeySchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[!-~]+$/)
  .optional()

const updateSubjectInputSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  examId: z.string().uuid(),
  subjectId: z.string().uuid(),
  title: z.string().trim().min(1, "Subject title is required.").max(120),
  summary: z.string().trim().max(4000).nullable().optional(),
  weightage: z.number().min(0).max(100),
  expectedRevision: z.number().int().min(1).optional(),
  idempotencyKey: subjectIdempotencyKeySchema,
})

const detachSubjectInputSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  examId: z.string().uuid(),
  subjectId: z.string().uuid(),
  idempotencyKey: subjectIdempotencyKeySchema,
})

const deleteSubjectInputSchema = z.object({
  workspaceSlug: workspaceSlugSchema,
  examId: z.string().uuid(),
  subjectId: z.string().uuid(),
  expectedRevision: z.number().int().min(1).optional(),
  idempotencyKey: subjectIdempotencyKeySchema,
})

export type SubjectMutationActionResult =
  | { ok: true; revision?: number }
  | { ok: false; error: string }

function toActionFailure(
  error: unknown,
  fallback: string
): SubjectMutationActionResult {
  if (
    error instanceof ToolActionExecutionError ||
    error instanceof ExamPrepActionContextError ||
    error instanceof ToolInstallationUnavailableError
  ) {
    return { ok: false, error: error.message }
  }
  if (error instanceof z.ZodError) {
    return {
      ok: false,
      error: error.issues[0]?.message ?? fallback,
    }
  }
  return { ok: false, error: fallback }
}

async function requireWritableSubjectContext(workspaceSlug: string) {
  const context = await getExamPrepActionContext(workspaceSlug)
  if (context.role === "VIEWER") {
    throw new ExamPrepActionContextError(
      "You do not have permission to modify Exam Prep data in this workspace."
    )
  }
  return context
}

/**
 * Updates a subject's shared identity (`title`, `summary`) and per-exam
 * `weightage` through the transactional `subject.update` tool action.
 */
export async function updateSubjectAction(
  input: z.input<typeof updateSubjectInputSchema>
): Promise<SubjectMutationActionResult> {
  const parsedResult = updateSubjectInputSchema.safeParse(input)
  if (!parsedResult.success) {
    return toActionFailure(parsedResult.error, "Invalid subject details.")
  }
  const parsed = parsedResult.data

  try {
    const context = await requireWritableSubjectContext(parsed.workspaceSlug)
    const result = await executeToolAction({
      workspaceId: context.workspaceId,
      installationId: context.installationId,
      toolKey: "core.exam-prep",
      actionKey: "subject.update",
      idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
      input: {
        subjectId: parsed.subjectId,
        examId: parsed.examId,
        title: parsed.title,
        summary: parsed.summary ? parsed.summary : null,
        weightage: parsed.weightage,
        ...(parsed.expectedRevision !== undefined
          ? { expectedRevision: parsed.expectedRevision }
          : {}),
      },
    })

    revalidatePath(workspaceRoutes.home(parsed.workspaceSlug))
    revalidatePath(workspaceRoutes.examPrep.home(parsed.workspaceSlug), "layout")
    revalidatePath(
      workspaceRoutes.examPrep.exam(parsed.workspaceSlug, parsed.examId)
    )
    revalidatePath(
      workspaceRoutes.examPrep.subject(
        parsed.workspaceSlug,
        parsed.examId,
        parsed.subjectId
      )
    )

    const nextRevision =
      result.data &&
      typeof result.data === "object" &&
      "revision" in result.data &&
      typeof (result.data as { revision?: unknown }).revision === "number"
        ? (result.data as { revision: number }).revision
        : undefined
    return {
      ok: true,
      ...(nextRevision !== undefined ? { revision: nextRevision } : {}),
    }
  } catch (error) {
    return toActionFailure(
      error,
      "The subject could not be updated. Please try again."
    )
  }
}

/**
 * Unlinks a subject from the current exam only while keeping the shared subject
 * and its syllabus available for other exams or future attachment.
 */
export async function detachSubjectAction(
  input: z.input<typeof detachSubjectInputSchema>
): Promise<SubjectMutationActionResult> {
  const parsedResult = detachSubjectInputSchema.safeParse(input)
  if (!parsedResult.success) {
    return toActionFailure(parsedResult.error, "Invalid exam or subject.")
  }
  const parsed = parsedResult.data

  try {
    const context = await requireWritableSubjectContext(parsed.workspaceSlug)
    await executeToolAction({
      workspaceId: context.workspaceId,
      installationId: context.installationId,
      toolKey: "core.exam-prep",
      actionKey: "exam.detach-subject",
      idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
      input: {
        examId: parsed.examId,
        subjectId: parsed.subjectId,
      },
    })

    revalidatePath(workspaceRoutes.home(parsed.workspaceSlug))
    revalidatePath(workspaceRoutes.examPrep.home(parsed.workspaceSlug))
    revalidatePath(
      workspaceRoutes.examPrep.exam(parsed.workspaceSlug, parsed.examId)
    )
    return { ok: true }
  } catch (error) {
    return toActionFailure(
      error,
      "Could not remove this subject from the exam. Please try again."
    )
  }
}

/**
 * Archives a subject and its exclusive syllabus across the workspace and
 * unlinks it from all exams sharing it.
 */
export async function deleteSubjectAction(
  input: z.input<typeof deleteSubjectInputSchema>
): Promise<SubjectMutationActionResult> {
  const parsedResult = deleteSubjectInputSchema.safeParse(input)
  if (!parsedResult.success) {
    return toActionFailure(parsedResult.error, "Invalid subject.")
  }
  const parsed = parsedResult.data

  try {
    const context = await requireWritableSubjectContext(parsed.workspaceSlug)
    await executeToolAction({
      workspaceId: context.workspaceId,
      installationId: context.installationId,
      toolKey: "core.exam-prep",
      actionKey: "subject.delete",
      idempotencyKey: parsed.idempotencyKey ?? createIdempotencyKey(),
      input: {
        subjectId: parsed.subjectId,
        ...(parsed.expectedRevision !== undefined
          ? { expectedRevision: parsed.expectedRevision }
          : {}),
      },
    })

    revalidatePath(workspaceRoutes.home(parsed.workspaceSlug))
    revalidatePath(workspaceRoutes.examPrep.home(parsed.workspaceSlug), "layout")
    revalidatePath(
      workspaceRoutes.examPrep.exam(parsed.workspaceSlug, parsed.examId)
    )
    return { ok: true }
  } catch (error) {
    return toActionFailure(
      error,
      "The subject could not be deleted. Please try again."
    )
  }
}
