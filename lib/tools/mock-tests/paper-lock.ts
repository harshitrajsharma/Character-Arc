import { Prisma } from "@/generated/prisma/client"
import { ToolActionExecutionError } from "@/lib/tools/errors"

/** Readers can start together. Changing a paper excludes a simultaneous start. */
export async function lockAssessmentPaper(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  assessmentId: string,
  exclusively: boolean
) {
  const mode = exclusively ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`
  await tx.$queryRaw`
    SELECT block_id FROM assessments
    WHERE block_id = ${assessmentId}::uuid AND workspace_id = ${workspaceId}::uuid
    ${mode}
  `
}

export async function requireUnusedPaper(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  assessmentId: string
) {
  await lockAssessmentPaper(tx, workspaceId, assessmentId, true)
  const attempt = await tx.attempt.findFirst({
    where: { assessmentId, versionId: null },
    select: { id: true },
  })
  if (attempt)
    throw new ToolActionExecutionError(
      "This assessment has attempts. Create a new version before changing its questions or marks.",
      "INVALID_INPUT"
    )
}
