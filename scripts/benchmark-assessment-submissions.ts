import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import * as nodeModule from "node:module"
import { setTimeout as sleep } from "node:timers/promises"
import { Pool } from "pg"
import { z } from "zod"

// Exercise the real authorized dispatcher after authentication. The browser
// fixture covers Auth, redirects and receipt rendering separately. A dedicated
// loopback database keeps the worker's global lease and deadline scans scoped
// to synthetic benchmark data.
const databaseSuffix = process.env.ASSESSMENT_BENCHMARK_DB_SUFFIX ?? ""
const databaseName = `character_arc_submission_benchmark${databaseSuffix ? `_${databaseSuffix}` : ""}`
const questionCount = z.coerce
  .number()
  .int()
  .min(1)
  .max(200)
  .parse(process.env.ASSESSMENT_BENCHMARK_QUESTIONS ?? "20")
const fullPaper = process.env.ASSESSMENT_BENCHMARK_QUESTIONS !== undefined
const versioned = process.env.ASSESSMENT_BENCHMARK_VERSIONED === "1"
const waveSizes = [50, 100, 250, 500, 1_000]
const workSlots = 4
const allManual = process.env.ASSESSMENT_BENCHMARK_ALL_MANUAL === "1"

function useDedicatedLoopbackDatabase() {
  assert.match(
    databaseSuffix,
    /^[a-z0-9_]{0,20}$/,
    "Use a short database suffix"
  )
  assert.equal(
    process.env.E2E_ALLOW_MUTATIONS,
    "1",
    "Set explicit mutation opt-in"
  )
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:55421")
  assert.match(
    process.env.E2E_BASE_URL ?? "",
    /^http:\/\/127\.0\.0\.1:32\d{2}$/
  )
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const parsed = new URL(process.env[key] ?? "postgresql://invalid")
    assert.equal(parsed.protocol, "postgresql:")
    assert.equal(parsed.host, "127.0.0.1:55432")
    assert.ok(
      ["/character_arc_fixture", `/${databaseName}`].includes(parsed.pathname)
    )
    assert.equal(parsed.search, "", "Use unmodified fixture URLs")
    parsed.pathname = `/${databaseName}`
    process.env[key] = parsed.toString()
  }
}

function command(phase: string, executable: string, args: string[]) {
  const result = spawnSync(executable, args, { stdio: "pipe", timeout: 90_000 })
  if (result.status !== 0) throw new Error(phase)
}

async function prepareDatabase() {
  const administrativeUrl = new URL(process.env.DIRECT_URL!)
  administrativeUrl.pathname = "/postgres"
  const pool = new Pool({
    connectionString: administrativeUrl.toString(),
    max: 1,
  })
  try {
    const result = await pool.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [databaseName]
    )
    if (!result.rowCount)
      await pool.query(
        `CREATE DATABASE ${databaseName} OWNER postgres TEMPLATE template0`
      )
  } finally {
    await pool.end()
  }
  command("Apply benchmark migrations", "./node_modules/.bin/prisma", [
    "migrate",
    "deploy",
  ])
  command("Sync benchmark tool registry", "bun", ["run", "db:sync-registry"])
}

function summary(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const at = (percentile: number) => {
    const sample = sorted[Math.ceil(sorted.length * percentile) - 1]
    return sample === undefined ? null : Math.round(sample * 10) / 10
  }
  return {
    count: sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    p99: at(0.99),
    max: at(1),
  }
}

function code(error: unknown) {
  if (
    typeof error === "object" &&
    error &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z_0-9]{1,40}$/.test(error.code)
  )
    return error.code
  return error instanceof Error ? error.name : "UnknownError"
}

async function observe<T>(monitor: Pool, operation: () => Promise<T>) {
  let databaseStatementCount: number | null = null
  const count = async () => {
    try {
      const { rows } = await monitor.query<{ total: number }>(`
        SELECT COALESCE(SUM(calls), 0)::float8 AS total FROM pg_stat_statements
        WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
        AND query NOT LIKE '%pg_stat_statements%'
        AND query NOT LIKE '%pg_stat_activity%'`)
      return rows[0].total
    } catch {
      return null
    }
  }
  const startingCount = await count()
  let finished = false
  let connections = 0
  let transactions = 0
  let maxSampledOpenTransactionMs = 0
  const sampling = (async () => {
    while (!finished) {
      const {
        rows: [sample],
      } = await monitor.query<{
        connections: number
        transactions: number
        openMs: number
      }>(`
        SELECT count(*)::int AS connections, count(xact_start)::int AS transactions,
               COALESCE(max(extract(epoch FROM clock_timestamp() - xact_start) * 1000), 0)::float8 AS "openMs"
        FROM pg_stat_activity
        WHERE datname = current_database() AND backend_type = 'client backend' AND pid <> pg_backend_pid()`)
      connections = Math.max(connections, sample.connections)
      transactions = Math.max(transactions, sample.transactions)
      maxSampledOpenTransactionMs = Math.max(
        maxSampledOpenTransactionMs,
        sample.openMs
      )
      if (!finished) await sleep(25)
    }
  })()
  const start = performance.now()
  try {
    const result = await operation()
    const elapsedMs = Math.round(performance.now() - start)
    const endCount = await count()
    if (startingCount !== null && endCount !== null)
      databaseStatementCount = endCount - startingCount
    return {
      result,
      elapsedMs,
      databaseStatementCount,
      sampledPeakConnections: connections,
      sampledPeakOpenTransactions: transactions,
      maxSampledOpenTransactionMs: Math.round(maxSampledOpenTransactionMs),
    }
  } finally {
    finished = true
    await sampling
  }
}

const retryable = new Set([
  "RUN_FAILED",
  "RUN_IN_PROGRESS",
  "P2024",
  "P2028",
  "P2034",
])

async function wave<T, R>(
  candidates: T[],
  invoke: (candidate: T, index: number) => Promise<R>
) {
  const failures: Record<string, number> = {}
  const firstPass: number[] = []
  const endToEnd: number[] = []
  const firstErrors: Array<{ candidate: T; index: number; started: number }> =
    []
  const results = new Map<number, R>()
  async function all(rows: typeof firstErrors, first: boolean) {
    const pending: typeof firstErrors = []
    await Promise.all(
      rows.map(async (row) => {
        try {
          results.set(row.index, await invoke(row.candidate, row.index))
          if (first) firstPass.push(performance.now() - row.started)
          endToEnd.push(performance.now() - row.started)
        } catch (error) {
          const reason = code(error)
          failures[reason] = (failures[reason] ?? 0) + 1
          if (retryable.has(reason)) pending.push(row)
        }
      })
    )
    return pending
  }
  const initial = candidates.map((candidate, index) => ({
    candidate,
    index,
    started: performance.now(),
  }))
  firstErrors.push(...(await all(initial, true)))
  // Every first request is dispatched in the same wave. Limit retries to
  // short groups so fixture pool saturation cannot cause a retry storm.
  for (let offset = 0; offset < firstErrors.length; offset += 20)
    await all(firstErrors.slice(offset, offset + 20), false)
  return {
    results: candidates.map((_, index) => results.get(index)),
    successCount: results.size,
    firstPassMs: summary(firstPass),
    endToEndMs: summary(endToEnd),
    failures,
  }
}

async function run() {
  useDedicatedLoopbackDatabase()
  const sizes =
    process.argv.length > 2 ? process.argv.slice(2).map(Number) : waveSizes
  assert.ok(
    sizes.every((size) => waveSizes.includes(size)),
    "Use 50, 100, 250, 500 or 1000"
  )
  await prepareDatabase()
  // Next provides this import marker in its server bundle. The benchmark runs
  // the same post-authentication dispatcher directly in a private Node process.
  // The fixture uses Node 22.24 while the application's declarations target 20.
  const { registerHooks } = nodeModule as typeof nodeModule & {
    registerHooks(hooks: { resolve: nodeModule.ResolveHook }): void
  }
  assert.equal(
    typeof registerHooks,
    "function",
    "Use the cloud fixture's Node runtime"
  )
  registerHooks({
    resolve(specifier, context, next) {
      return specifier === "server-only"
        ? { url: "data:text/javascript,export%20{}", shortCircuit: true }
        : next(specifier, context)
    },
  })
  const [
    { prisma },
    { executeToolActionForPrincipal },
    { ensureToolDefaultGrants },
    { parseToolManifest },
    { claimGradingJob, processNextGradingJob, runClaimedGradingJob },
    { finalizeExpiredAttempts },
    { publishAssessmentVersion },
  ] = await Promise.all([
    import("../lib/prisma"),
    import("../lib/tools/execute-tool-action"),
    import("../lib/tools/installation-grants"),
    import("../lib/tools/contracts"),
    import("../lib/tools/mock-tests/grading-jobs"),
    import("../lib/tools/mock-tests/submission"),
    import("../lib/tools/mock-tests/publication"),
  ])
  const monitor = new Pool({ connectionString: process.env.DIRECT_URL, max: 1 })
  try {
    await monitor
      .query("CREATE EXTENSION IF NOT EXISTS pg_stat_statements")
      .catch(() => {})
    for (const size of sizes) {
      const userIds = Array.from({ length: size }, () => randomUUID())
      const ownerId = userIds[0]
      const questions = Array.from({ length: questionCount }, () =>
        randomUUID()
      )
      const assessmentId = randomUUID()
      const targetId = randomUUID()
      const workspaceId = randomUUID()
      const installationId = await prisma.$transaction(
        async (tx) => {
          await tx.profile.createMany({
            data: userIds.map((id) => ({
              id,
              displayName: "Synthetic benchmark candidate",
            })),
          })
          await tx.workspace.create({
            data: {
              id: workspaceId,
              slug: `submission-benchmark-${workspaceId}`,
              name: "Submission benchmark",
              kind: "SHARED",
              createdById: ownerId,
            },
          })
          await tx.workspaceMember.createMany({
            data: userIds.map((userId) => ({
              workspaceId,
              userId,
              role: userId === ownerId ? "OWNER" : "EDITOR",
            })),
          })
          async function install(toolKey: string) {
            const release = await tx.toolRelease.findFirstOrThrow({
              where: {
                status: "PUBLISHED",
                toolDefinition: { key: toolKey, enabled: true },
              },
              orderBy: { publishedAt: "desc" },
            })
            const installed = await tx.toolInstallation.create({
              data: {
                workspaceId,
                installedById: ownerId,
                toolDefinitionId: release.toolDefinitionId,
                toolReleaseId: release.id,
              },
            })
            await ensureToolDefaultGrants(
              tx,
              workspaceId,
              installed.id,
              parseToolManifest(release.manifest).defaultGrants
            )
            return installed.id
          }
          const mockTests = await install("core.mock-tests")
          const examPrep = await install("core.exam-prep")
          const assessmentType = await tx.blockType.findUniqueOrThrow({
            where: { key: "mock-tests.assessment" },
          })
          const targetType = await tx.blockType.findUniqueOrThrow({
            where: { key: "exam-prep.topic" },
          })
          await tx.block.createMany({
            data: [
              {
                id: assessmentId,
                workspaceId,
                blockTypeId: assessmentType.id,
                originToolInstallationId: mockTests,
                title: "Load paper",
                slug: "load-paper",
                createdById: ownerId,
                visibility: "WORKSPACE",
              },
              {
                id: targetId,
                workspaceId,
                blockTypeId: targetType.id,
                originToolInstallationId: examPrep,
                title: "Load target",
                slug: "load-target",
                createdById: ownerId,
                visibility: "WORKSPACE",
              },
            ],
          })
          await tx.assessment.create({
            data: {
              blockId: assessmentId,
              workspaceId,
              status: "PUBLISHED",
              durationMinutes: fullPaper ? 180 : 20,
              totalMarks: questionCount,
              publishedAt: new Date(),
            },
          })
          await tx.question.createMany({
            data: questions.map((id) => ({
              id,
              workspaceId,
              authoredById: ownerId,
              status: "PUBLISHED",
              kind: "NUMERIC",
              stem: "<p>What is 6 × 7?</p>",
              publishedAt: new Date(),
            })),
          })
          await tx.questionSolution.createMany({
            data: questions.map((questionId) => ({
              workspaceId,
              questionId,
              numericAnswer: 42,
            })),
          })
          await tx.questionTarget.createMany({
            data: questions.map((questionId) => ({
              workspaceId,
              questionId,
              blockId: targetId,
            })),
          })
          await tx.assessmentQuestion.createMany({
            data: questions.map((questionId, position) => ({
              workspaceId,
              assessmentId,
              questionId,
              position,
            })),
          })
          if (versioned)
            await publishAssessmentVersion(tx, workspaceId, assessmentId, 1)
          return mockTests
        },
        { timeout: 20_000 }
      )

      function execute(
        actorId: string,
        actionKey: string,
        input: unknown,
        idempotencyKey: string
      ) {
        return executeToolActionForPrincipal(
          {
            toolKey: "core.mock-tests",
            workspaceId,
            installationId,
            actionKey,
            input,
            idempotencyKey,
          },
          { actorId, workspaceId, invocationSource: "web" }
        )
      }

      const startKeys = userIds.map(() => randomUUID())
      const start = await observe(monitor, () =>
        wave(userIds, async (userId, index) => {
          const result = await execute(
            userId,
            "attempt.create",
            { assessmentId },
            startKeys[index]
          )
          return z
            .object({ attempt: z.object({ id: z.uuid() }) })
            .parse(result.data).attempt.id
        })
      )
      const { results: attemptIds, ...startMetrics } = start.result
      const candidates = userIds.flatMap((userId, index) => {
        const attemptId = attemptIds[index]
        return attemptId
          ? [
              {
                userId,
                attemptId,
                answer: index % 2 ? "40" : "42",
                automatic: !allManual && index % 5 === 0,
                revision: 0,
                saveKey: randomUUID(),
                extraSaveKeys: fullPaper ? Array.from({ length: Math.ceil((questions.length - 1) / 50) }, () => randomUUID()) : [],
                submitKey: randomUUID(),
              },
            ]
          : []
      })

      const answers = await observe(monitor, () =>
        wave(candidates, async (entry, index) => {
          const input = {
            attemptId: entry.attemptId,
            expectedRevision: 0,
            answers: [{ questionId: questions[0], answerText: entry.answer }],
          }
          const save = (key: string) =>
            execute(entry.userId, "attempt.record-answers", input, key)
          let result
          if (allManual && index === 0) {
            const competing = await Promise.allSettled([
              save(entry.saveKey),
              save(randomUUID()),
            ])
            const accepted = competing.filter(
              (outcome) => outcome.status === "fulfilled"
            )
            const rejected = competing.filter(
              (outcome) => outcome.status === "rejected"
            )
            assert.equal(accepted.length, 1)
            assert.equal(rejected.length, 1)
            assert.equal(code(rejected[0].reason), "REVISION_CONFLICT")
            result = accepted[0].value
          } else {
            result = await save(entry.saveKey)
          }
          let revision = z
            .object({ answers: z.object({ answerRevision: z.literal(1) }) })
            .parse(result.data).answers.answerRevision as number
          if (fullPaper) {
            for (let start = 1; start < questions.length; start += 50) {
              const data = await execute(
                entry.userId,
                "attempt.record-answers",
                {
                  attemptId: entry.attemptId,
                  expectedRevision: revision,
                  answers: questions
                    .slice(start, start + 50)
                    .map((questionId) => ({
                      questionId,
                      answerText: entry.answer,
                    })),
                },
                entry.extraSaveKeys[(start - 1) / 50]
              )
              revision = z
                .object({
                  answers: z.object({ answerRevision: z.number().int() }),
                })
                .parse(data.data).answers.answerRevision
            }
          }
          return revision
        })
      )
      const { results: revisions, ...answerMetrics } = answers.result
      const ready = candidates.flatMap((candidate, index) => {
        const revision = revisions[index]
        return revision ? [{ ...candidate, revision }] : []
      })
      const manual = ready.filter((candidate) => !candidate.automatic)
      const automatic = ready.filter((candidate) => candidate.automatic)
      const submit = (entry: (typeof ready)[number]) =>
        execute(
          entry.userId,
          "attempt.submit",
          {
            attemptId: entry.attemptId,
            expectedAnswerRevision: entry.revision,
          },
          entry.submitKey
        )

      // Keep workers paused to prove acceptance does not depend on grading.
      const submission = await observe(monitor, () =>
        wave(manual, async (entry, index) => {
          const result =
            allManual && index === 0
              ? (
                  await Promise.all([
                    submit(entry),
                    assert.rejects(
                      execute(
                        entry.userId,
                        "attempt.record-answers",
                        {
                          attemptId: entry.attemptId,
                          expectedRevision: 0,
                          answers: [
                            { questionId: questions[0], answerText: "0" },
                          ],
                        },
                        randomUUID()
                      ),
                      (error: unknown) =>
                        ["REVISION_CONFLICT", "ATTEMPT_CLOSED"].includes(
                          code(error)
                        )
                    ),
                  ])
                )[0]
              : await submit(entry)
          const receipt = z
            .object({
              attempt: z.object({
                id: z.uuid(),
                status: z.literal("submitted"),
                submittedAt: z.iso.datetime(),
              }),
            })
            .parse(result.data).attempt
          assert.equal(receipt.id, entry.attemptId)
          return { receipt, runId: result.runId }
        })
      )
      const { results: receipts, ...submissionMetrics } = submission.result
      const accepted = manual.filter((_, index) => !!receipts[index])
      await Promise.all(
        manual.slice(0, 3).map(async (candidate, index) => {
          const initial = receipts[index]
          if (!initial) return
          const duplicates = await Promise.all([
            submit(candidate),
            submit(candidate),
          ])
          for (const duplicate of duplicates) {
            assert.equal(duplicate.runId, initial.runId)
            assert.deepEqual(duplicate.data, {
              attempt: {
                ...initial.receipt,
                assessmentId,
                answerRevision: candidate.revision,
              },
            })
          }
        })
      )

      // Only move the server deadline for synthetic cases designated for the
      // automatic sweep. This removes a 20-minute wait without using browser time.
      await prisma.attempt.updateMany({
        where: {
          workspaceId,
          id: { in: automatic.map(({ attemptId }) => attemptId) },
          status: "IN_PROGRESS",
        },
        data: { deadlineAt: new Date(Date.now() - 100) },
      })
      const deadlineSample = automatic[0]
      if (deadlineSample) {
        await assert.rejects(
          execute(
            deadlineSample.userId,
            "attempt.record-answers",
            {
              attemptId: deadlineSample.attemptId,
              expectedRevision: 1,
              answers: [{ questionId: questions[0], answerText: "0" }],
            },
            randomUUID()
          ),
          { code: "ATTEMPT_EXPIRED" }
        )
      }
      const deadline = await observe(monitor, async () => {
        let count = 0
        for (;;) {
          const pair = await Promise.all([
            finalizeExpiredAttempts(50),
            finalizeExpiredAttempts(50),
          ])
          count += pair[0] + pair[1]
          if (!pair[0] && !pair[1]) return count
        }
      })
      assert.equal(deadline.result, automatic.length)
      const submitted = [...accepted, ...automatic]
      assert.equal(
        await prisma.assessmentGradingJob.count({
          where: {
            attempt: { workspaceId },
            status: "PENDING",
            phase: "GRADE",
          },
        }),
        submitted.length
      )
      assert.equal(
        await prisma.attempt.count({
          where: { workspaceId, status: "SUBMITTED" },
        }),
        submitted.length
      )
      for (const entry of [accepted[0], automatic[0]]) {
        if (!entry) continue
        await assert.rejects(
          execute(
            entry.userId,
            "attempt.record-answers",
            {
              attemptId: entry.attemptId,
              expectedRevision: 1,
              answers: [{ questionId: questions[0], answerText: "0" }],
            },
            randomUUID()
          ),
          { code: "ATTEMPT_CLOSED" }
        )
      }

      // Simulate a worker dying between claim and processing, then exercise
      // the real lease reclaimer and verify the stale claimant is fenced out.
      const lostClaim = await claimGradingJob()
      assert.ok(lostClaim && !lostClaim.terminal)
      assert.ok(
        submitted.some(({ attemptId }) => attemptId === lostClaim.attemptId)
      )
      await prisma.assessmentGradingJob.update({
        where: { attemptId: lostClaim.attemptId },
        data: { leaseUntil: new Date(Date.now() - 100) },
      })
      const replacement = await claimGradingJob()
      assert.equal(replacement?.attemptId, lostClaim.attemptId)
      assert.notEqual(replacement?.token, lostClaim.token)
      assert.equal(replacement?.failures, lostClaim.failures + 1)
      assert.deepEqual(await runClaimedGradingJob(lostClaim), {
        processed: false,
      })
      assert.deepEqual(await runClaimedGradingJob(replacement!), {
        processed: true,
      })

      // Exhaust the worker retry on a controlled malformed evidence payload,
      // then restore the payload and use the operator command. The committed
      // grade and receipt remain available throughout.
      const verifyTerminalRetry = size === waveSizes[0]
      if (verifyTerminalRetry) {
        const where = { attemptId: lostClaim.attemptId }
        const { evidencePayload } =
          await prisma.assessmentGradingJob.findUniqueOrThrow({ where })
        assert.ok(Array.isArray(evidencePayload))
        await prisma.assessmentGradingJob.update({
          where,
          data: {
            availableAt: new Date(0),
            failures: 4,
            evidencePayload: { fixtureFailure: true },
          },
        })
        assert.ok(await processNextGradingJob())
        const failed = await prisma.assessmentGradingJob.findUniqueOrThrow({
          where,
        })
        assert.equal(failed.status, "FAILED")
        assert.equal(failed.failures, 5)
        assert.equal(failed.lastError, "PROCESSING_ERROR")
        assert.equal(
          await prisma.attempt.count({
            where: { id: where.attemptId, status: "EVALUATED" },
          }),
          1
        )
        await prisma.assessmentGradingJob.update({
          where,
          data: { evidencePayload },
        })
        command("Requeue exhausted fixture evidence job", "npm", [
          "run",
          "assessment:worker",
          "--",
          "--retry-job",
          where.attemptId,
        ])
        const requeued = await prisma.assessmentGradingJob.findUniqueOrThrow({
          where,
        })
        assert.equal(requeued.status, "PENDING")
        assert.equal(requeued.failures, 0)
      }

      const grading = await observe(monitor, async () => {
        await Promise.all(
          Array.from({ length: workSlots }, async () => {
            while (await processNextGradingJob()) {
              /* Claim until no work is ready. */
            }
          })
        )
        const jobs = await prisma.assessmentGradingJob.count({
          where: { attempt: { workspaceId }, status: "COMPLETE" },
        })
        return jobs
      })
      const result = await prisma.attempt.findMany({
        where: { workspaceId, status: "EVALUATED" },
        select: {
          id: true,
          status: true,
          score: true,
          startedAt: true,
          deadlineAt: true,
          timeSpentSeconds: true,
          submittedAt: true,
          evaluatedAt: true,
          gradingJob: {
            select: { status: true, autoSubmitted: true, completedAt: true },
          },
          responses: {
            select: { questionId: true, answerText: true, isCorrect: true },
          },
          _count: { select: { progressEvidence: true } },
        },
      })
      const attemptsById = new Map(result.map((row) => [row.id, row]))
      assert.equal(result.length, submitted.length)
      assert.equal(grading.result, submitted.length)
      for (const entry of submitted) {
        const row = attemptsById.get(entry.attemptId)
        assert.equal(
          row?.score?.toNumber(),
          entry.answer === "42" ? (fullPaper ? questionCount : 1) : 0
        )
        assert.equal(row.responses.length, questionCount)
        assert.equal(
          row.responses.find(({ questionId }) => questionId === questions[0])
            ?.answerText,
          entry.answer
        )
        if (fullPaper)
          assert.ok(
            row.responses.every(({ answerText }) => answerText === entry.answer)
          )
        assert.equal(row._count.progressEvidence, questionCount)
        assert.equal(row.gradingJob?.autoSubmitted, entry.automatic)
        if (entry.automatic) {
          assert.ok(
            row.deadlineAt &&
              row.submittedAt &&
              row.deadlineAt <= row.submittedAt
          )
          assert.equal(
            row.timeSpentSeconds,
            Math.max(
              1,
              Math.round(
                (row.deadlineAt.getTime() - row.startedAt.getTime()) / 1_000
              )
            )
          )
        }
      }
      const evidenceRows = await prisma.progressEvidence.count({
        where: { workspaceId, blockId: targetId },
      })
      assert.equal(evidenceRows, questionCount * submitted.length)
      const [evidenceAudit] = await prisma.$queryRaw<
        Array<{ uniqueRows: number }>
      >`
        SELECT count(DISTINCT (attempt_id, properties->>'questionId'))::int AS "uniqueRows"
        FROM progress_evidence WHERE workspace_id = ${workspaceId}::uuid AND block_id = ${targetId}::uuid
      `
      assert.equal(evidenceAudit.uniqueRows, evidenceRows)
      const submissions = await prisma.toolRun.findMany({
        where: {
          workspaceId,
          actionKey: "attempt.submit",
          status: "SUCCEEDED",
        },
        select: { startedAt: true, completedAt: true },
      })
      assert.equal(submissions.length, accepted.length)
      console.log(
        JSON.stringify({
          size,
          questionCount,
          versioned,
          candidatesWithReceipts: submitted.length,
          manual: accepted.length,
          automatic: automatic.length,
          evidenceRows,
          initialGradingBacklog: submitted.length,
          workerSlots: workSlots,
          start: { ...start, result: startMetrics },
          answers: { ...answers, result: answerMetrics },
          submission: { ...submission, result: submissionMetrics },
          auditedSubmitMs: summary(
            submissions.flatMap(({ startedAt, completedAt }) =>
              startedAt && completedAt
                ? [completedAt.getTime() - startedAt.getTime()]
                : []
            )
          ),
          deadline,
          grading,
          resultAvailableMs: summary(
            result.map(
              (row) => row.evaluatedAt!.getTime() - row.submittedAt!.getTime()
            )
          ),
          evidenceCompleteMs: summary(
            result.map(
              (row) =>
                row.gradingJob!.completedAt!.getTime() -
                row.submittedAt!.getTime()
            )
          ),
          attemptsPerGradingSecond:
            Math.round(
              (grading.result / Math.max(grading.elapsedMs / 1000, 0.001)) * 10
            ) / 10,
          simulatedCrashRecovered: true,
          terminalRetryAndRecoveryVerified: verifyTerminalRetry,
        })
      )
      if (submitted.length !== size) process.exitCode = 1
    }
  } finally {
    await monitor.end()
    await prisma.$disconnect()
  }
}

run().catch((error: unknown) => {
  console.error("Submission benchmark failed:", code(error))
  if (error instanceof assert.AssertionError)
    console.error(
      error.stack
        ?.split("\n")
        .find((line) => line.includes("benchmark-assessment-submissions.ts"))
    )
  process.exitCode = 1
})
