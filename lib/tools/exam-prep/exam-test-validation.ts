import { z } from "zod"

export const testRecordDecimal82Schema = z
  .number()
  .min(0)
  .max(999_999.99)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8,
    "Use at most two decimal places"
  )

export const testRecordPositiveDecimal82Schema =
  testRecordDecimal82Schema.refine(
    (value) => value > 0,
    "Value must be greater than zero"
  )

/**
 * Shared input refinement for manual test records:
 * - subject/chapter records require `subjectId` (and optional `chapterId`)
 * - exam-level records set both `subjectId: null` and `chapterId: null`
 */
export function buildCreateTestRecordSchema(
  workspaceSlugSchema: z.ZodType<string>
) {
  return z
    .object({
      workspaceSlug: workspaceSlugSchema,
      examId: z.string().uuid(),
      subjectId: z.string().uuid().optional().nullable(),
      chapterId: z.string().uuid().optional().nullable(),
      title: z.string().trim().min(1, "Title is required").max(120),
      marksObtained: testRecordDecimal82Schema,
      totalMarks: testRecordPositiveDecimal82Schema,
      summary: z.string().max(4000).optional().nullable(),
      idempotencyKey: z.string().min(1).max(128).optional(),
    })
    .refine((data) => data.marksObtained <= data.totalMarks, {
      message: "Marks obtained must not exceed total marks",
      path: ["marksObtained"],
    })
    .refine((data) => !(data.chapterId && !data.subjectId), {
      message: "A chapter test record requires a subject.",
      path: ["chapterId"],
    })
}

export function assertAssessmentLinkOperation({
  expectedRevision,
  currentRevision,
  currentExamBlockId,
  targetBlockId,
  operation,
}: {
  expectedRevision: number
  currentRevision: number
  currentExamBlockId: string | null
  targetBlockId: string
  operation: "link" | "unlink"
}) {
  // Exact current revision matches; uncertain retries pass through to idempotency replay.
  if (currentRevision !== expectedRevision) return

  if (operation === "link" && currentExamBlockId !== null) {
    throw new Error(
      "This assessment already has a study context. Open it to change that context explicitly."
    )
  }
  if (operation === "unlink" && currentExamBlockId !== targetBlockId) {
    throw new Error(
      "This assessment is not directly linked to this study area."
    )
  }
}
