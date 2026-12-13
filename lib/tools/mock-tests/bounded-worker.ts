import { performance } from "node:perf_hooks"
import { prisma } from "@/lib/prisma"
import { processNextGradingJob } from "./grading-jobs"
import { finalizeExpiredAttempts } from "./submission"

const SWEEP_BATCH = 100
const MAX_SWEEPS = 5
const MAX_JOBS_PER_LANE = 40
const WORK_START_WINDOW_MS = 20_000

/** A scheduler can repeat this safely. Claim fencing and answer freezes live in PostgreSQL. */
export async function runBoundedAssessmentWorker(concurrency: number) {
  const started = performance.now()
  const canStart = () => performance.now() - started < WORK_START_WINDOW_MS
  const sweeps = async () => {
    let total = 0
    for (let index = 0; index < MAX_SWEEPS && canStart(); index++) {
      const frozen = await finalizeExpiredAttempts(SWEEP_BATCH)
      total += frozen
      if (frozen < SWEEP_BATCH) break
    }
    return total
  }
  const drain = async () => {
    let total = 0
    while (total < MAX_JOBS_PER_LANE && canStart()) {
      if (!(await processNextGradingJob())) break
      total++
    }
    return total
  }

  // Finish the sweep first so each tick can pick up jobs it just created.
  const expiredAttempts = await sweeps()
  const lanes = await Promise.allSettled(Array.from({ length: concurrency }, drain))
  const jobClaims = lanes.reduce((total, lane) => total + (lane.status === "fulfilled" ? lane.value : 0), 0)
  return {
    expiredAttempts,
    jobClaims,
    failedLanes: lanes.filter((lane) => lane.status === "rejected").length,
    elapsedMs: Math.round(performance.now() - started),
  }
}

export async function getAssessmentWorkerMetrics() {
  const now = new Date()
  const [jobs, staleLeases, expiredAttempts] = await Promise.all([
    prisma.assessmentGradingJob.groupBy({
      by: ["phase", "status"],
      _count: { _all: true },
      _min: { availableAt: true },
    }),
    prisma.assessmentGradingJob.count({
      where: { status: "RUNNING", leaseUntil: { lte: now } },
    }),
    prisma.attempt.count({
      where: { status: "IN_PROGRESS", deadlineAt: { lte: now } },
    }),
  ])
  return {
    jobs: jobs.map(({ phase, status, _count, _min }) => ({
      phase,
      status,
      count: _count._all,
      oldestPendingMs: status === "PENDING" && _min.availableAt
        ? Math.max(0, now.getTime() - _min.availableAt.getTime())
        : null,
    })),
    staleLeases,
    expiredAttempts,
  }
}
