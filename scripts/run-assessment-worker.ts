import { setTimeout as sleep } from "node:timers/promises"
import { z } from "zod"
import { prisma } from "../lib/prisma"
import { processNextGradingJob } from "../lib/tools/mock-tests/grading-jobs"
import { finalizeExpiredAttempts } from "../lib/tools/mock-tests/submission"

async function run() {
  const [mode, jobId, ...extra] = process.argv.slice(2)
  if (
    extra.length ||
    (mode && mode !== "--retry-job") ||
    (mode && !z.uuid().safeParse(jobId).success)
  ) {
    throw new Error(
      "Usage: npm run assessment:worker [-- --retry-job <attempt-id>]"
    )
  }
  if (mode === "--retry-job") {
    const jobs = await prisma.assessmentGradingJob.updateMany({
      where: { attemptId: jobId, status: "FAILED" },
      data: {
        status: "PENDING",
        failures: 0,
        availableAt: new Date(),
        lastError: null,
      },
    })
    console.log(JSON.stringify({ requeuedJobs: jobs.count }))
    return
  }

  const concurrency = z.coerce
    .number()
    .int()
    .min(1)
    .max(8)
    .parse(process.env.ASSESSMENT_GRADING_CONCURRENCY ?? "2")
  const stop = new AbortController()
  process.once("SIGTERM", () => stop.abort())
  process.once("SIGINT", () => stop.abort())
  await prisma.$queryRaw`SELECT 1 FROM assessment_grading_jobs LIMIT 1`
  console.log(JSON.stringify({ worker: "assessment", concurrency }))

  async function poll(
    task: () => Promise<unknown>,
    interval: number,
    workName: string
  ) {
    while (!stop.signal.aborted) {
      try {
        if (await task()) continue
      } catch (error) {
        console.error(
          JSON.stringify({
            worker: "assessment",
            operation: workName,
            error: error instanceof Error ? error.name : "Error",
          })
        )
      }
      await sleep(interval, undefined, { signal: stop.signal }).catch(
        () => undefined
      )
    }
  }

  await Promise.all([
    poll(
      async () => (await finalizeExpiredAttempts()) === 100,
      1_000,
      "deadline sweep"
    ),
    ...Array.from({ length: concurrency }, () =>
      poll(processNextGradingJob, 300, "grading")
    ),
  ])
}

run()
  .catch((error: unknown) => {
    console.error(
      JSON.stringify({
        worker: "assessment",
        error: error instanceof Error ? error.name : "Error",
      })
    )
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
