import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"

/** Callers hold the attempt rows and have checked authority and revisions. */
export async function freezeAttempts(
  tx: Prisma.TransactionClient,
  attemptIds: string[],
  submittedAt: Date,
  submissionRunId: string | null
) {
  if (!attemptIds.length) return 0
  const frozen = await tx.attempt.updateManyAndReturn({
    where: { id: { in: attemptIds }, status: "IN_PROGRESS" },
    data: { status: "SUBMITTED", submittedAt },
    select: { id: true },
  })
  await tx.assessmentGradingJob.createMany({
    data: frozen.map(({ id }) => ({
      attemptId: id,
      autoSubmitted: submissionRunId === null,
      submissionRunId,
      availableAt: submittedAt,
    })),
  })
  return frozen.length
}

export function finalizeExpiredAttempts(limit = 100) {
  return prisma.$transaction(async (tx) => {
    const { rows: candidates, submittedAt } = await selectExpired(tx, limit)
    return freezeAttempts(
      tx,
      candidates.map(({ id }) => id),
      submittedAt,
      null
    )
  })
}

async function selectExpired(tx: Prisma.TransactionClient, limit: number) {
  const rows = await tx.$queryRaw<Array<{ id: string; submittedAt: Date }>>`
    SELECT id, statement_timestamp() AS "submittedAt"
    FROM attempts
    WHERE status = 'in_progress' AND deadline_at <= statement_timestamp()
    ORDER BY deadline_at, id
    LIMIT ${limit}
    FOR UPDATE SKIP LOCKED
  `
  return { rows, submittedAt: rows[0]?.submittedAt ?? new Date() }
}
