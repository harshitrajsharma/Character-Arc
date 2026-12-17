"use server"

import { z } from "zod"
import { getMockTestsActionContext } from "@/lib/tools/definitions/mock-tests/action-context"
import { loadAttemptMasteryMatrix } from "../attempt-mastery-loader"
import type { AttemptMasteryMatrixModel } from "../attempt-mastery-matrix"
import { workspaceSlugSchema } from "./common"

const schema = z.object({
  workspaceSlug: workspaceSlugSchema,
  assessmentId: z.uuid(),
  currentAttemptId: z.uuid().optional(),
  takePage: z.coerce
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),
})

export async function getAttemptMasteryMatrixAction(input: {
  workspaceSlug: string
  assessmentId: string
  currentAttemptId?: string
  takePage?: unknown
}): Promise<AttemptMasteryMatrixModel | null> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return null

  const { workspaceSlug, assessmentId, currentAttemptId, takePage } =
    parsed.data
  const context = await getMockTestsActionContext(workspaceSlug)

  return loadAttemptMasteryMatrix({
    workspaceId: context.workspaceId,
    userId: context.userId,
    assessmentId,
    currentAttemptId: currentAttemptId ?? null,
    takePage: takePage ?? null,
    routeHint: `/workspace/${encodeURIComponent(workspaceSlug)}/assessments/${encodeURIComponent(assessmentId)}`,
  })
}
