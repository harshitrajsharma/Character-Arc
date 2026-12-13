import { randomUUID } from "node:crypto"
import { z } from "zod"
import { Prisma, type AssessmentJobPhase } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import {
  writeAttemptEvidence,
  type QuestionEvidenceInput,
} from "@/lib/tools/definitions/mock-tests/calculations/evidence"
import { gradeFrozenAttempt } from "./grading"

const MAX_TRIES = 5
const LEASE_SECONDS = 30

export async function claimGradingJob() {
  const token = randomUUID()
  const [job] = await prisma.$queryRaw<
    Array<{
      attemptId: string
      phase: AssessmentJobPhase
      failures: number
      terminal: boolean
    }>
  >`
    WITH candidate AS (
      SELECT attempt_id FROM assessment_grading_jobs
      WHERE (status = 'PENDING' AND available_at <= statement_timestamp())
         OR (status = 'RUNNING' AND lease_until <= statement_timestamp())
      ORDER BY available_at, attempt_id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE assessment_grading_jobs AS job
    SET status = CASE WHEN failures >= ${MAX_TRIES} THEN 'FAILED'::assessment_job_status
                      ELSE 'RUNNING'::assessment_job_status END,
        last_error = CASE WHEN failures >= ${MAX_TRIES} THEN 'LEASE_EXHAUSTED' ELSE last_error END,
        failures = CASE WHEN failures >= ${MAX_TRIES} THEN failures ELSE failures + 1 END,
        claim_token = CASE WHEN failures >= ${MAX_TRIES} THEN NULL ELSE ${token}::uuid END,
        lease_until = CASE WHEN failures >= ${MAX_TRIES} THEN NULL
                          ELSE statement_timestamp() + make_interval(secs => ${LEASE_SECONDS}) END
    FROM candidate
    WHERE job.attempt_id = candidate.attempt_id
    RETURNING job.attempt_id AS "attemptId", job.phase, job.failures, job.status = 'FAILED' AS terminal
  `
  return job ? { ...job, token } : null
}

type Job = NonNullable<Awaited<ReturnType<typeof claimGradingJob>>>

const releasePayload = z.object({
  totals: z.object({
    score: z.number(),
    maxScore: z.number(),
    correctCount: z.number().int().nonnegative(),
    incorrectCount: z.number().int().nonnegative(),
    unansweredCount: z.number().int().nonnegative(),
    timeSpentSeconds: z.number().int().positive(),
  }),
  evidence: z.array(
    z.object({
      questionId: z.uuid(),
      awardedMarks: z.number(),
      marks: z.number(),
      isCorrect: z.boolean().nullable(),
      targets: z.array(z.object({ blockId: z.uuid(), weight: z.number() })),
    })
  ),
})

export function runClaimedGradingJob(job: Job) {
  return prisma.$transaction(
    async (tx) => {
      const [locked] = await tx.assessmentGradingJob.updateManyAndReturn({
        where: {
          attemptId: job.attemptId,
          claimToken: job.token,
          status: "RUNNING",
        },
        data: { status: "RUNNING" },
        select: { phase: true, evidencePayload: true },
      })
      if (!locked) return { processed: false }

      const attempt = await tx.attempt.findUniqueOrThrow({
        where: { id: job.attemptId },
        select: {
          id: true,
          status: true,
          userId: true,
          workspaceId: true,
          assessmentId: true,
          versionId: true,
          version: { select: { gradingRules: true, resultReleaseAt: true } },
          assessment: { select: { workspaceId: true } },
          startedAt: true,
          deadlineAt: true,
          submittedAt: true,
        },
      })
      if (!attempt.submittedAt)
        throw new Error("Missing durable submission receipt")

      const released = {
        claimToken: null,
        leaseUntil: null,
        lastError: null,
        failures: 0,
      }
      let now = new Date()
      const releaseAt = attempt.version?.resultReleaseAt
      if (locked.phase !== "EVIDENCE") {
        if (attempt.status !== "SUBMITTED")
          throw new Error("Attempt is not awaiting a result")
        const grade =
          locked.phase === "GRADE"
            ? await gradeFrozenAttempt(tx, {
                ...attempt,
                submittedAt: attempt.submittedAt,
                paperWorkspaceId: attempt.assessment.workspaceId,
                gradingRules: attempt.version?.gradingRules,
              })
            : releasePayload.parse(locked.evidencePayload)
        if (releaseAt) {
          const [clock] = await tx.$queryRaw<Array<{ observedAt: Date }>>`
            SELECT statement_timestamp() AS "observedAt"
          `
          if (!clock) throw new Error("The evaluation clock is unavailable")
          now = clock.observedAt
          if (now < releaseAt) {
            await tx.assessmentGradingJob.update({
              where: { attemptId: attempt.id },
              data: {
                ...released,
                status: "PENDING",
                phase: "RELEASE",
                availableAt: releaseAt,
                evidencePayload: grade,
              },
            })
            return { processed: true }
          }
        }
        await tx.attempt.update({
          where: { id: attempt.id, status: "SUBMITTED" },
          data: { ...grade.totals, status: "EVALUATED", evaluatedAt: now },
        })
        await tx.assessmentGradingJob.update({
          where: { attemptId: attempt.id },
          data: grade.evidence.some(({ targets }) => targets.length > 0)
            ? {
                ...released,
                phase: "EVIDENCE",
                status: "PENDING",
                availableAt: now,
                evidencePayload: grade.evidence,
              }
            : {
                ...released,
                status: "COMPLETE",
                completedAt: now,
                evidencePayload: Prisma.DbNull,
              },
        })
      } else {
        if (
          attempt.status !== "EVALUATED" ||
          !Array.isArray(locked.evidencePayload)
        )
          throw new Error("The grade did not create an evidence payload")
        // Concurrent evidence jobs for one candidate must aggregate after seeing
        // each other's committed rows. Different candidates remain independent.
        const scope = `assessment-evidence:${attempt.workspaceId}:${attempt.userId}`
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scope}, 0))`
        await writeAttemptEvidence(tx, {
          workspaceId: attempt.workspaceId,
          userId: attempt.userId,
          attemptId: attempt.id,
          occurredAt: attempt.submittedAt,
          questions: locked.evidencePayload as QuestionEvidenceInput[],
        })
        await tx.assessmentGradingJob.update({
          where: { attemptId: attempt.id },
          data: {
            ...released,
            status: "COMPLETE",
            completedAt: new Date(),
            evidencePayload: Prisma.DbNull,
          },
        })
      }
      return { processed: true }
    },
    { timeout: 20_000 }
  )
}

export async function processNextGradingJob() {
  const job = await claimGradingJob()
  if (!job) return false
  if (job.terminal) {
    console.error(
      JSON.stringify({
        job: job.attemptId,
        phase: job.phase,
        error: "LEASE_EXHAUSTED",
      })
    )
    return true
  }
  try {
    await runClaimedGradingJob(job)
  } catch (error) {
    const code =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? error.code
        : "PROCESSING_ERROR"
    const exhausted = job.failures >= MAX_TRIES
    await prisma.assessmentGradingJob.updateMany({
      where: {
        attemptId: job.attemptId,
        claimToken: job.token,
        status: "RUNNING",
      },
      data: {
        status: exhausted ? "FAILED" : "PENDING",
        availableAt: new Date(Date.now() + 1000 * 2 ** job.failures),
        claimToken: null,
        leaseUntil: null,
        lastError: code,
      },
    })
    console.error(
      JSON.stringify({
        job: job.attemptId,
        phase: job.phase,
        error: code,
        exhausted,
      })
    )
  }
  return true
}
