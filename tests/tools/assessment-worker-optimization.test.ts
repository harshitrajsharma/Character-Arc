// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { Prisma } from "@/generated/prisma/client"
import {
  ASSESSMENT_WORKER_CONDITIONAL_DISPATCH_SQL,
  ASSESSMENT_WORKER_CRON_JOB_NAME,
  ASSESSMENT_WORKER_CUTOVER_SQL,
  ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL,
  ASSESSMENT_WORKER_RETENTION_DELETE_SQL,
  ASSESSMENT_WORKER_RETENTION_JOB_NAME,
  ASSESSMENT_WORKER_RETENTION_SCHEDULE_SQL,
  ASSESSMENT_WORKER_ROLLBACK_SQL,
} from "@/lib/tools/mock-tests/worker-scheduler"
import {
  WAKEUP_TIMEOUT_MS,
  createWorkerWakeUpController,
  resolveAssessmentWorkerWakeUpTarget,
  scheduleAssessmentWorkerWakeUp,
} from "@/lib/tools/mock-tests/worker-wakeup"

mock.module("server-only", () => ({}))
mock.module("@/lib/prisma", () => ({ prisma: {} }))

let reserveImpl: () => Promise<{
  runId: string
  replay?: {
    runId: string
    status: "succeeded"
    createdBlockIds: string[]
    evidenceIds: string[]
    data: Record<string, unknown>
  }
}>
let executeCount = 0
let freezeCount = 1
let lockAttemptOverride: {
  id: string
  assessmentId: string
  status: "IN_PROGRESS" | "SUBMITTED" | "EVALUATED" | "ABANDONED"
  deadlineAt: Date | null
  submittedAt: Date | null
  answerRevision: number
  versionId: string | null
} | null = null
let txImplementation: (
  operation: (tx: Prisma.TransactionClient) => Promise<unknown>
) => Promise<unknown>

const attemptId = "00000000-0000-4000-8000-000000000001"
const assessmentId = "00000000-0000-4000-8000-000000000002"
const workspaceId = "00000000-0000-4000-8000-000000000003"
const installationId = "00000000-0000-4000-8000-000000000004"
const actorId = "00000000-0000-4000-8000-000000000005"

function buildMockTx() {
  return {
    $queryRaw: async () => {
      if (lockAttemptOverride && lockAttemptOverride.status !== "IN_PROGRESS") {
        return []
      }
      return [
        lockAttemptOverride ?? {
          id: attemptId,
          assessmentId,
          submittedAt: null,
          deadlineAt: new Date("2099-01-01T00:00:00.000Z"),
          answerRevision: 2,
          versionId: null,
          paperWorkspaceId: workspaceId,
        },
      ]
    },
    attempt: {
      findFirst: async () =>
        lockAttemptOverride ?? {
          id: attemptId,
          assessmentId,
          status: "SUBMITTED",
          deadlineAt: new Date("2099-01-01T00:00:00.000Z"),
          submittedAt: new Date("2026-12-15T12:00:00.000Z"),
          answerRevision: 2,
          versionId: null,
        },
      updateManyAndReturn: async () =>
        freezeCount > 0 ? [{ id: attemptId }] : [],
    },
    assessmentGradingJob: {
      createMany: async () => ({ count: freezeCount }),
    },
  } as unknown as Prisma.TransactionClient
}

mock.module("@/lib/tools/mock-tests-runtime", () => ({
  reserveMockTestsRun: async () => reserveImpl(),
  withMockTestsSerializableTransaction: async (
    _input: unknown,
    operation: (tx: Prisma.TransactionClient) => Promise<unknown>
  ) => txImplementation(operation),
  completeMockTestsRun: async () => undefined,
  failMockTestsRunAndThrow: async (_id: unknown, error: unknown) => {
    throw error
  },
  hashInput: () => "hash",
}))

const { createAttemptSubmitExecutor } =
  await import("@/lib/tools/mock-tests-handlers")

const validSecret = "A".repeat(32)

describe("resolveAssessmentWorkerWakeUpTarget cross-environment isolation", () => {
  test("fails closed when secret is absent or shorter than 32 characters", () => {
    const base = {
      VERCEL: "1",
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
    }
    expect(resolveAssessmentWorkerWakeUpTarget(base)).toBeNull()
    expect(
      resolveAssessmentWorkerWakeUpTarget({
        ...base,
        ASSESSMENT_WORKER_SECRET: "too-short",
      })
    ).toBeNull()
  })

  test("resolves canonical production HTTPS origin when running on Vercel production", () => {
    const resolved = resolveAssessmentWorkerWakeUpTarget({
      VERCEL: "1",
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
      ASSESSMENT_WORKER_SECRET: validSecret,
    })
    expect(resolved).toEqual({
      url: "https://www.characterarc.xyz/api/internal/assessment-worker",
      secret: validSecret,
      environment: "production",
    })
  })

  test("isolates preview environments to VERCEL_URL and rejects production host collisions", () => {
    const preview = resolveAssessmentWorkerWakeUpTarget({
      VERCEL: "1",
      VERCEL_ENV: "preview",
      VERCEL_URL: "character-arc-git-worker.vercel.app",
      VERCEL_PROJECT_PRODUCTION_URL: "www.characterarc.xyz",
      NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
      ASSESSMENT_WORKER_SECRET: validSecret,
    })
    expect(preview).toEqual({
      url: "https://character-arc-git-worker.vercel.app/api/internal/assessment-worker",
      secret: validSecret,
      environment: "preview",
    })

    expect(
      resolveAssessmentWorkerWakeUpTarget({
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_URL: "www.characterarc.xyz",
        VERCEL_PROJECT_PRODUCTION_URL: "www.characterarc.xyz",
        NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
        ASSESSMENT_WORKER_SECRET: validSecret,
      })
    ).toBeNull()

    expect(
      resolveAssessmentWorkerWakeUpTarget({
        VERCEL: "1",
        VERCEL_ENV: "preview",
        NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
        ASSESSMENT_WORKER_SECRET: validSecret,
      })
    ).toBeNull()
  })

  test("blocks local development and non-Vercel processes from targeting remote or production hosts", () => {
    expect(
      resolveAssessmentWorkerWakeUpTarget({
        NODE_ENV: "development",
        NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
        ASSESSMENT_WORKER_SECRET: validSecret,
      })
    ).toBeNull()

    expect(
      resolveAssessmentWorkerWakeUpTarget({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
        ASSESSMENT_WORKER_SECRET: validSecret,
      })
    ).toBeNull()

    expect(
      resolveAssessmentWorkerWakeUpTarget({
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000",
        ASSESSMENT_WORKER_SECRET: validSecret,
      })
    ).toEqual({
      url: "http://127.0.0.1:3000/api/internal/assessment-worker",
      secret: validSecret,
      environment: "local",
    })
  })
})

describe("worker wake-up controller and after() registration", () => {
  test("sends authenticated POST with redirect=error and timeout without logging secrets", async () => {
    const controller = createWorkerWakeUpController()
    const calls: Array<{ url: string; init: RequestInit | undefined }> = []
    const warnings: string[] = []

    const env = {
      VERCEL: "1",
      VERCEL_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
      ASSESSMENT_WORKER_SECRET: validSecret,
    }

    const okResult = await controller.dispatch({
      env,
      logWarning: (line) => warnings.push(line),
      fetchImpl: (async (url, init) => {
        calls.push({ url: String(url), init })
        return Response.json({ expiredAttempts: 0, jobClaims: 1 })
      }) as typeof fetch,
    })

    expect(okResult).toEqual({ dispatched: true, status: 200, followUpCount: 0 })
    expect(warnings).toEqual([])
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(
      "https://www.characterarc.xyz/api/internal/assessment-worker"
    )
    expect(calls[0]?.init?.method).toBe("POST")
    expect(calls[0]?.init?.redirect).toBe("error")
    expect(calls[0]?.init?.signal).toBeInstanceOf(AbortSignal)
    expect(
      (calls[0]?.init?.headers as Record<string, string>).Authorization
    ).toBe(`Bearer ${validSecret}`)

    const failResult = await controller.dispatch({
      env,
      logWarning: (line) => warnings.push(line),
      fetchImpl: (async () =>
        new Response(null, { status: 503 })) as typeof fetch,
    })
    expect(failResult).toEqual({
      dispatched: false,
      reason: "http_error",
      status: 503,
    })
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).not.toContain(validSecret)
    expect(warnings[0]).not.toContain("Bearer")
    expect(warnings[0]).toContain("503")
  })

  test("coalesces concurrent burst wake-ups into one initial and at most one follow-up dispatch", async () => {
    const controller = createWorkerWakeUpController()
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    let fetchCount = 0

    const deps = {
      env: {
        VERCEL: "1",
        VERCEL_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
        ASSESSMENT_WORKER_SECRET: validSecret,
      },
      fetchImpl: (async () => {
        fetchCount++
        if (fetchCount === 1) await firstGate
        return Response.json({ expiredAttempts: 0, jobClaims: 1 })
      }) as typeof fetch,
    }

    const firstPromise = controller.dispatch(deps)
    const burst = Promise.all([
      controller.dispatch(deps),
      controller.dispatch(deps),
      controller.dispatch(deps),
      controller.dispatch(deps),
    ])
    await Promise.resolve()
    expect(fetchCount).toBe(1)

    releaseFirst()
    const [firstOutcome, burstOutcomes] = await Promise.all([
      firstPromise,
      burst,
    ])
    expect(fetchCount).toBe(2)
    expect(firstOutcome).toEqual({
      dispatched: true,
      status: 200,
      followUpCount: 1,
    })
    expect(
      burstOutcomes.every(
        (item) => !item.dispatched && item.reason === "coalesced"
      )
    ).toBe(true)

    // Subsequent sequential submission still triggers promptly once burst clears.
    const sequential = await controller.dispatch(deps)
    expect(fetchCount).toBe(3)
    expect(sequential).toEqual({
      dispatched: true,
      status: 200,
      followUpCount: 0,
    })
  })

  test("handles missing config, outside-request-scope after(), aborted 8s timeouts, and submission receipt preservation", async () => {
    expect(WAKEUP_TIMEOUT_MS).toBe(8_000)
    expect(
      scheduleAssessmentWorkerWakeUp({
        env: { NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000" },
      })
    ).toEqual({ scheduled: false, reason: "unconfigured" })

    const warnings: string[] = []
    expect(
      scheduleAssessmentWorkerWakeUp({
        env: {
          NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000",
          ASSESSMENT_WORKER_SECRET: validSecret,
        },
        logWarning: (line) => warnings.push(line),
        registerAfter: () => {
          throw new Error(
            "`after` was called outside a request scope. Read more: https://nextjs.org/docs/messages/next-dynamic-api-wrong-context"
          )
        },
      })
    ).toEqual({ scheduled: false, reason: "outside_request_scope" })
    expect(warnings).toEqual([])

    const timeoutWarnings: string[] = []
    const controller = createWorkerWakeUpController()
    const abortOutcome = await controller.dispatch({
      env: {
        VERCEL: "1",
        VERCEL_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://www.characterarc.xyz",
        ASSESSMENT_WORKER_SECRET: validSecret,
      },
      logWarning: (line) => timeoutWarnings.push(line),
      fetchImpl: (async (_url, init) => {
        expect(init?.signal).toBeInstanceOf(AbortSignal)
        throw new DOMException(
          "The operation was aborted due to timeout",
          "TimeoutError"
        )
      }) as typeof fetch,
    })
    expect(abortOutcome).toEqual({
      dispatched: false,
      reason: "network_error",
    })
    expect(timeoutWarnings).toHaveLength(1)
    expect(timeoutWarnings[0]).toContain("TimeoutError")
    expect(timeoutWarnings[0]).not.toContain(validSecret)
    expect(timeoutWarnings[0]).not.toContain("Bearer")
  })
})

describe("attempt.submit wake-up registration guarantees", () => {
  function submitArgs(source: "web" | "mcp", key = "op-1") {
    return [
      {
        workspaceId,
        installationId,
        toolKey: "core.mock-tests",
        actionKey: "attempt.submit",
        idempotencyKey: key,
        input: { attemptId, expectedAnswerRevision: 2 },
      },
      { actorId, workspaceId, invocationSource: source } as const,
      "mock-tests.attempt.submit.v1",
    ] as const
  }

  test("wakes on fresh committed submission for both native web and MCP callers", async () => {
    for (const source of ["web", "mcp"] as const) {
      let wakeUps = 0
      freezeCount = 1
      lockAttemptOverride = null
      executeCount = 0
      reserveImpl = async () => ({ runId: `run-${source}` })
      txImplementation = async (op) => {
        executeCount++
        return op(buildMockTx())
      }

      const submit = createAttemptSubmitExecutor(() => {
        wakeUps++
      })
      const result = await submit(...submitArgs(source))
      expect(result.status).toBe("succeeded")
      expect(executeCount).toBe(1)
      expect(wakeUps).toBe(1)
    }
  })

  test("does not wake on idempotent replays, rolled-back transactions, P2034 retry-to-replay, or already submitted attempts", async () => {
    let wakeUps = 0
    const submit = createAttemptSubmitExecutor(() => {
      wakeUps++
    })

    // 1. Idempotent replay
    reserveImpl = async () => ({
      runId: "run-existing",
      replay: {
        runId: "run-existing",
        status: "succeeded",
        createdBlockIds: [],
        evidenceIds: [],
        data: { attempt: { id: attemptId, status: "submitted" } },
      },
    })
    txImplementation = async (op) => op(buildMockTx())
    await submit(...submitArgs("mcp", "replay-key"))
    expect(wakeUps).toBe(0)

    // 2. Rolled-back transaction
    freezeCount = 1
    reserveImpl = async () => ({ runId: "run-fail" })
    txImplementation = async () => {
      throw new Error("Simulated commit rollback")
    }
    await expect(submit(...submitArgs("web", "fail-key"))).rejects.toThrow(
      "Simulated commit rollback"
    )
    expect(wakeUps).toBe(0)

    // 3. First serializable attempt froze in-tx before failing P2034, retry hits replay
    let attemptNum = 0
    freezeCount = 1
    lockAttemptOverride = null
    reserveImpl = async () =>
      attemptNum === 1
        ? { runId: "run-retry-1" }
        : {
            runId: "run-retry-1",
            replay: {
              runId: "run-retry-1",
              status: "succeeded",
              createdBlockIds: [],
              evidenceIds: [],
              data: { attempt: { id: attemptId, status: "submitted" } },
            },
          }
    txImplementation = async (op) => {
      attemptNum++
      if (attemptNum === 1) {
        await op(buildMockTx())
        attemptNum++
        return op(buildMockTx())
      }
      return op(buildMockTx())
    }
    const retriedToReplay = await submit(...submitArgs("mcp", "retry-replay"))
    expect(retriedToReplay.status).toBe("succeeded")
    expect(wakeUps).toBe(0)

    // 4. Already-submitted attempt called under a new idempotency key
    txImplementation = async (op) => op(buildMockTx())
    reserveImpl = async () => ({ runId: "run-already-submitted" })
    lockAttemptOverride = {
      id: attemptId,
      assessmentId,
      status: "SUBMITTED",
      deadlineAt: null,
      submittedAt: new Date("2026-12-15T12:00:00.000Z"),
      answerRevision: 2,
      versionId: null,
    }
    const alreadySubmitted = await submit(...submitArgs("web", "new-key"))
    expect(alreadySubmitted.status).toBe("succeeded")
    expect(wakeUps).toBe(0)

    // 5. Throwing wake-up still preserves the durable submission response contract
    freezeCount = 1
    lockAttemptOverride = null
    reserveImpl = async () => ({ runId: "run-wakeup-throws" })
    txImplementation = async (op) => op(buildMockTx())
    const throwingSubmit = createAttemptSubmitExecutor(() =>
      scheduleAssessmentWorkerWakeUp({
        env: {
          NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000",
          ASSESSMENT_WORKER_SECRET: validSecret,
        },
        logWarning: () => undefined,
        registerAfter: () => {
          throw new Error("Unexpected scheduler error")
        },
      })
    )
    const preserved = await throwingSubmit(...submitArgs("web", "preserve-key"))
    expect(preserved).toEqual({
      status: "succeeded",
      runId: "run-wakeup-throws",
      createdBlockIds: [],
      evidenceIds: [],
      data: {
        attempt: {
          id: attemptId,
          assessmentId,
          status: "submitted",
          submittedAt: expect.any(String),
          answerRevision: 2,
        },
      },
    })
  })
})

describe("canonical scheduler SQL and documentation synchronization", () => {
  test("covers all five work lanes with indexed EXISTS branches and zero Vault decryption when idle", () => {
    expect(ASSESSMENT_WORKER_CUTOVER_SQL).toContain("cron.alter_job")
    expect(ASSESSMENT_WORKER_CUTOVER_SQL).toContain("<VERIFIED_WORKER_JOB_ID>")
    expect(ASSESSMENT_WORKER_CUTOVER_SQL).toContain("'30 seconds'")
    expect(ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL).toContain(
      "status = 'PENDING'::public.assessment_job_status"
    )
    expect(ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL).toContain(
      "available_at <= statement_timestamp()"
    )
    expect(ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL).toContain(
      "status = 'RUNNING'::public.assessment_job_status"
    )
    expect(ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL).toContain(
      "lease_until <= statement_timestamp()"
    )
    expect(ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL).toContain(
      "status = 'in_progress'::public.attempt_status"
    )
    expect(ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL).toContain(
      "deadline_at <= statement_timestamp()"
    )
    expect(ASSESSMENT_WORKER_CONDITIONAL_DISPATCH_SQL).toContain("DO $cron$")
    expect(ASSESSMENT_WORKER_CONDITIONAL_DISPATCH_SQL).not.toContain(
      "lease_until > statement_timestamp()"
    )
    expect(ASSESSMENT_WORKER_CONDITIONAL_DISPATCH_SQL).not.toContain(
      "clock_timestamp()"
    )
    expect(ASSESSMENT_WORKER_RETENTION_DELETE_SQL).toContain(
      `job_def.jobname IN`
    )
    expect(ASSESSMENT_WORKER_RETENTION_DELETE_SQL).toContain(
      ASSESSMENT_WORKER_CRON_JOB_NAME
    )
    expect(ASSESSMENT_WORKER_RETENTION_DELETE_SQL).toContain(
      ASSESSMENT_WORKER_RETENTION_JOB_NAME
    )
    expect(ASSESSMENT_WORKER_RETENTION_DELETE_SQL).toContain(
      "run_log.end_time IS NOT NULL"
    )
    expect(ASSESSMENT_WORKER_RETENTION_DELETE_SQL).toContain("interval '7 days'")
    expect(ASSESSMENT_WORKER_ROLLBACK_SQL).toContain("cron.alter_job")
    expect(ASSESSMENT_WORKER_ROLLBACK_SQL).toContain("'10 seconds'")
    expect(ASSESSMENT_WORKER_ROLLBACK_SQL).toContain(
      "<CAPTURED_PREVIOUS_COMMAND>"
    )

    // Verify canonical predicate equivalence directly against worker runtime SQL sources
    const submissionSource = readFileSync(
      resolve(process.cwd(), "lib/tools/mock-tests/submission.ts"),
      "utf8"
    )
    const gradingJobsSource = readFileSync(
      resolve(process.cwd(), "lib/tools/mock-tests/grading-jobs.ts"),
      "utf8"
    )
    expect(submissionSource).toContain(
      "WHERE status = 'in_progress' AND deadline_at <= statement_timestamp()"
    )
    expect(gradingJobsSource).toContain(
      "WHERE (status = 'PENDING' AND available_at <= statement_timestamp())"
    )
    expect(gradingJobsSource).toContain(
      "OR (status = 'RUNNING' AND lease_until <= statement_timestamp())"
    )

    const docPath = resolve(
      process.cwd(),
      ".AGENTS/project-context/assessment-worker-deployment.md"
    )
    const doc = readFileSync(docPath, "utf8").replace(/\r\n/g, "\n")
    expect(doc).toContain(ASSESSMENT_WORKER_CUTOVER_SQL)
    expect(doc).toContain(ASSESSMENT_WORKER_RETENTION_SCHEDULE_SQL)
    expect(doc).toContain(ASSESSMENT_WORKER_ROLLBACK_SQL)
  })
})
