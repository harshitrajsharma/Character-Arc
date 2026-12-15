import { registerServerOnlyMarker } from "./lib/register-server-only-marker"
import assert from "node:assert/strict"
import { performance } from "node:perf_hooks"
import { createHash, randomBytes, randomUUID } from "node:crypto"

const database = new URL(process.env.DATABASE_URL ?? "")
assert.equal(database.protocol, "postgresql:")
assert.equal(database.hostname, "127.0.0.1")
assert.ok(
  [
    "/character_arc_fixture",
    "/character_arc_worker_fixture",
    "/postgres",
  ].includes(database.pathname),
  `Refusing to mutate non-fixture database: ${database.pathname}`
)
assert.equal(
  process.env.E2E_ALLOW_MUTATIONS,
  "1",
  "Set E2E_ALLOW_MUTATIONS=1 against a disposable loopback database."
)

const secret = process.env.ASSESSMENT_WORKER_SECRET
assert.ok(
  secret && secret.length >= 32,
  "ASSESSMENT_WORKER_SECRET (>=32 chars) is required for loopback HTTP wake-up verification."
)
const baseUrl = process.env.E2E_BASE_URL
  ? new URL(process.env.E2E_BASE_URL)
  : null
if (baseUrl) {
  assert.equal(baseUrl.hostname, "127.0.0.1")
}

registerServerOnlyMarker()

const { prisma } = await import("@/lib/prisma")
const { provisionDefaultCoreTools } =
  await import("@/lib/auth/provision-default-tools")
const { executeToolActionForPrincipal } =
  await import("@/lib/tools/execute-tool-action")
const {
  ASSESSMENT_WORKER_ELIGIBILITY_QUERY_SQL,
  checkAssessmentWorkerEligibility,
  inspectAssessmentWorkerEligibility,
} = await import("@/lib/tools/mock-tests/worker-scheduler")
const { runBoundedAssessmentWorker } =
  await import("@/lib/tools/mock-tests/bounded-worker")
const { createWorkerWakeUpController } =
  await import("@/lib/tools/mock-tests/worker-wakeup")

async function seedFixtureAssessment() {
  const userId = randomUUID()
  await prisma.profile.create({
    data: { id: userId, displayName: "Worker Fixture" },
  })
  const workspace = await prisma.workspace.create({
    data: {
      name: "Worker Optimization Fixture",
      slug: `worker-fix-${userId.slice(0, 8)}`,
      kind: "PERSONAL",
      members: { create: { userId, role: "OWNER" } },
    },
  })
  await provisionDefaultCoreTools(prisma, workspace.id, userId)
  const installation = await prisma.toolInstallation.findFirstOrThrow({
    where: {
      workspaceId: workspace.id,
      toolDefinition: { key: "core.mock-tests" },
    },
  })
  const principal = {
    actorId: userId,
    workspaceId: workspace.id,
    invocationSource: "mcp" as const,
  }
  const qRes = await executeToolActionForPrincipal(
    {
      workspaceId: workspace.id,
      installationId: installation.id,
      toolKey: "core.mock-tests",
      actionKey: "question.create",
      idempotencyKey: randomUUID(),
      input: {
        stem: "Fixture question",
        kind: "SINGLE_CHOICE",
        options: [
          { key: "A", content: "One", position: 0 },
          { key: "B", content: "Two", position: 1 },
        ],
        answerKeys: ["A"],
      },
    },
    principal
  )
  const questionId = (qRes.data as { question: { id: string } }).question.id
  const aRes = await executeToolActionForPrincipal(
    {
      workspaceId: workspace.id,
      installationId: installation.id,
      toolKey: "core.mock-tests",
      actionKey: "assessment.create",
      idempotencyKey: randomUUID(),
      input: { title: "Worker Fixture Paper", durationMinutes: 30 },
    },
    principal
  )
  const assessmentId = (aRes.data as { assessment: { id: string } }).assessment
    .id
  await executeToolActionForPrincipal(
    {
      workspaceId: workspace.id,
      installationId: installation.id,
      toolKey: "core.mock-tests",
      actionKey: "assessment.add-questions",
      idempotencyKey: randomUUID(),
      input: {
        assessmentId,
        expectedRevision: 1,
        questions: [
          { questionId, position: 0, marks: 1, negativeMarks: 0 },
        ],
      },
    },
    principal
  )
  await executeToolActionForPrincipal(
    {
      workspaceId: workspace.id,
      installationId: installation.id,
      toolKey: "core.mock-tests",
      actionKey: "assessment.publish",
      idempotencyKey: randomUUID(),
      input: { assessmentId, expectedRevision: 2 },
    },
    principal
  )
  return { userId, workspaceId: workspace.id, installationId: installation.id, assessmentId, questionId }
}

async function createPublishedAssessmentForQuestion(
  ctx: Pick<
    Awaited<ReturnType<typeof seedFixtureAssessment>>,
    "userId" | "workspaceId" | "installationId" | "questionId"
  >,
  title: string
) {
  const principal = {
    actorId: ctx.userId,
    workspaceId: ctx.workspaceId,
    invocationSource: "mcp" as const,
  }
  const aRes = await executeToolActionForPrincipal(
    {
      workspaceId: ctx.workspaceId,
      installationId: ctx.installationId,
      toolKey: "core.mock-tests",
      actionKey: "assessment.create",
      idempotencyKey: randomUUID(),
      input: { title, durationMinutes: 30 },
    },
    principal
  )
  const assessmentId = (aRes.data as { assessment: { id: string } }).assessment
    .id
  await executeToolActionForPrincipal(
    {
      workspaceId: ctx.workspaceId,
      installationId: ctx.installationId,
      toolKey: "core.mock-tests",
      actionKey: "assessment.add-questions",
      idempotencyKey: randomUUID(),
      input: {
        assessmentId,
        expectedRevision: 1,
        questions: [
          { questionId: ctx.questionId, position: 0, marks: 1, negativeMarks: 0 },
        ],
      },
    },
    principal
  )
  await executeToolActionForPrincipal(
    {
      workspaceId: ctx.workspaceId,
      installationId: ctx.installationId,
      toolKey: "core.mock-tests",
      actionKey: "assessment.publish",
      idempotencyKey: randomUUID(),
      input: { assessmentId, expectedRevision: 2 },
    },
    principal
  )
  return assessmentId
}

async function createInProgressAttempt(
  ctx: Awaited<ReturnType<typeof seedFixtureAssessment>>,
  deadlineAt: Date | null,
  assessmentId = ctx.assessmentId
) {
  const res = await executeToolActionForPrincipal(
    {
      workspaceId: ctx.workspaceId,
      installationId: ctx.installationId,
      toolKey: "core.mock-tests",
      actionKey: "attempt.create",
      idempotencyKey: randomUUID(),
      input: { assessmentId },
    },
    { actorId: ctx.userId, workspaceId: ctx.workspaceId, invocationSource: "web" }
  )
  const attemptId = (res.data as { attempt: { id: string } }).attempt.id
  await prisma.attempt.update({
    where: { id: attemptId },
    data: { deadlineAt },
  })
  return attemptId
}

async function main() {
  const ctx = await seedFixtureAssessment()
  const workerSecret = secret!

  // 1. Seed realistic historical rows (10,000 completed attempts/jobs + 0.5% untimed in-progress rows)
  const historicalCount = 10_000
  const batchIds = Array.from({ length: historicalCount }, () => randomUUID())
  const batchTimestamp = new Date(Date.now() - 3600_000)
  await prisma.attempt.createMany({
    data: batchIds.map((id, idx) => ({
      id,
      workspaceId: ctx.workspaceId,
      assessmentId: ctx.assessmentId,
      userId: ctx.userId,
      status: idx % 200 === 0 ? "IN_PROGRESS" : "EVALUATED",
      startedAt: batchTimestamp,
      deadlineAt:
        idx % 200 === 0
          ? null
          : idx % 2 === 0
            ? new Date(Date.now() + 7200_000)
            : batchTimestamp,
      submittedAt: idx % 200 === 0 ? null : batchTimestamp,
      evaluatedAt: idx % 200 === 0 ? null : batchTimestamp,
    })),
  })
  await prisma.assessmentGradingJob.createMany({
    data: batchIds
      .filter((_, idx) => idx % 200 !== 0)
      .map((attemptId) => ({
        attemptId,
        status: "COMPLETE",
        phase: "GRADE",
        availableAt: batchTimestamp,
        completedAt: batchTimestamp,
      })),
  })
  await prisma.$executeRawUnsafe("ANALYZE public.attempts;")
  await prisma.$executeRawUnsafe("ANALYZE public.assessment_grading_jobs;")

  // 2. Idle eligibility must stay false across repeated checks -> zero HTTP wake-ups
  let cronHttpDispatches = 0
  for (let tick = 0; tick < 5; tick++) {
    const eligible = await checkAssessmentWorkerEligibility(prisma)
    if (eligible) cronHttpDispatches++
  }
  assert.equal(cronHttpDispatches, 0, "Idle ticks must enqueue zero HTTP dispatches")

  const explainStart = performance.now()
  const explainRows = await prisma.$queryRawUnsafe<
    Array<{ "QUERY PLAN": string }>
  >(`EXPLAIN (ANALYZE, BUFFERS) ${ASSESSMENT_WORKER_ELIGIBILITY_QUERY_SQL}`)
  const explainElapsedMs = Math.round((performance.now() - explainStart) * 10) / 10
  const planText = explainRows.map((row) => row["QUERY PLAN"]).join("\n")

  // 3. Valid active lease alongside independent eligible work (retries, stale lease, expired attempt, release)
  const activeAttemptId = await createInProgressAttempt(ctx, null)
  await prisma.attempt.update({
    where: { id: activeAttemptId },
    data: { status: "SUBMITTED", submittedAt: new Date() },
  })
  await prisma.assessmentGradingJob.create({
    data: {
      attemptId: activeAttemptId,
      status: "RUNNING",
      phase: "GRADE",
      leaseUntil: new Date(Date.now() + 25_000),
      claimToken: randomUUID(),
    },
  })
  assert.deepEqual(await inspectAssessmentWorkerEligibility(prisma), {
    eligible: false,
    pendingWork: false,
    staleLease: false,
    expiredAttempt: false,
  })

  // Retry backoff in future must stay ineligible while active lease runs
  const retryAttemptId = await createInProgressAttempt(ctx, null)
  await prisma.attempt.update({
    where: { id: retryAttemptId },
    data: { status: "SUBMITTED", submittedAt: new Date() },
  })
  await prisma.assessmentGradingJob.create({
    data: {
      attemptId: retryAttemptId,
      status: "PENDING",
      phase: "GRADE",
      failures: 2,
      availableAt: new Date(Date.now() + 60_000),
    },
  })
  assert.equal(await checkAssessmentWorkerEligibility(prisma), false)

  // Retry becomes eligible while valid activeAttemptId lease is STILL RUNNING -> must NOT be starved!
  await prisma.assessmentGradingJob.update({
    where: { attemptId: retryAttemptId },
    data: { availableAt: new Date(Date.now() - 1_000) },
  })
  assert.deepEqual(await inspectAssessmentWorkerEligibility(prisma), {
    eligible: true,
    pendingWork: true,
    staleLease: false,
    expiredAttempt: false,
  })
  await runBoundedAssessmentWorker(2)
  assert.equal(
    (
      await prisma.assessmentGradingJob.findUniqueOrThrow({
        where: { attemptId: retryAttemptId },
      })
    ).status,
    "COMPLETE"
  )

  // Expired attempt while valid activeAttemptId lease STILL runs -> must NOT be starved!
  const expiredAttemptId = await createInProgressAttempt(
    ctx,
    new Date(Date.now() - 1_000)
  )
  assert.deepEqual(await inspectAssessmentWorkerEligibility(prisma), {
    eligible: true,
    pendingWork: false,
    staleLease: false,
    expiredAttempt: true,
  })
  await runBoundedAssessmentWorker(2)
  assert.equal(
    (
      await prisma.attempt.findUniqueOrThrow({
        where: { id: expiredAttemptId },
      })
    ).status,
    "EVALUATED"
  )

  // Future scheduled RELEASE stays skipped until releaseAt arrives, then triggers & completes
  const releaseAttemptId = await createInProgressAttempt(ctx, null)
  await prisma.attempt.update({
    where: { id: releaseAttemptId },
    data: { status: "SUBMITTED", submittedAt: new Date() },
  })
  await prisma.assessmentGradingJob.create({
    data: {
      attemptId: releaseAttemptId,
      status: "PENDING",
      phase: "RELEASE",
      availableAt: new Date(Date.now() + 60_000),
      evidencePayload: {
        totals: {
          score: 1,
          maxScore: 1,
          correctCount: 1,
          incorrectCount: 0,
          unansweredCount: 0,
          timeSpentSeconds: 10,
        },
        evidence: [],
      },
    },
  })
  assert.equal(await checkAssessmentWorkerEligibility(prisma), false)
  await prisma.assessmentGradingJob.update({
    where: { attemptId: releaseAttemptId },
    data: { availableAt: new Date(Date.now() - 1_000) },
  })
  assert.equal(await checkAssessmentWorkerEligibility(prisma), true)
  await runBoundedAssessmentWorker(2)
  assert.equal(
    (
      await prisma.attempt.findUniqueOrThrow({
        where: { id: releaseAttemptId },
      })
    ).status,
    "EVALUATED"
  )

  // Stale lease recovery including 5th-failure LEASE_EXHAUSTED terminal transition
  await prisma.assessmentGradingJob.update({
    where: { attemptId: activeAttemptId },
    data: { failures: 5, leaseUntil: new Date(Date.now() - 1_000) },
  })
  assert.deepEqual(await inspectAssessmentWorkerEligibility(prisma), {
    eligible: true,
    pendingWork: false,
    staleLease: true,
    expiredAttempt: false,
  })
  await runBoundedAssessmentWorker(1)
  assert.equal(
    (
      await prisma.assessmentGradingJob.findUniqueOrThrow({
        where: { attemptId: activeAttemptId },
      })
    ).status,
    "FAILED"
  )
  assert.equal(await checkAssessmentWorkerEligibility(prisma), false)

  // 4. Optional live HTTP Next.js worker & concurrent MCP/Web submission wake-up verification
  let liveHttpVerified = false
  if (baseUrl) {
    const mcpRawToken = `mcp_sec_${randomBytes(32).toString("hex")}`
    await prisma.mcpToken.create({
      data: {
        workspaceId: ctx.workspaceId,
        createdById: ctx.userId,
        name: "Worker Optimization Fixture Token",
        keyPrefix: mcpRawToken.slice(0, 16),
        keyHash: createHash("sha256").update(mcpRawToken).digest("hex"),
      },
    })

    // Real Next.js /api/mcp HTTP submit must trigger real `after()` -> POST /api/internal/assessment-worker automatically.
    const liveAfterAttempt = await createInProgressAttempt(ctx, null)
    const liveKey = randomUUID()
    const sendLiveMcpSubmit = () =>
      fetch(new URL("/api/mcp", baseUrl), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mcpRawToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-11-25",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "live-after-submit",
          method: "tools/call",
          params: {
            name: "core_mock_tests__attempt_submit",
            arguments: {
              attemptId: liveAfterAttempt,
              expectedAnswerRevision: 0,
              _idempotencyKey: liveKey,
            },
          },
        }),
      })
    const mcpSubmitRes = await sendLiveMcpSubmit()
    assert.equal(mcpSubmitRes.status, 200)
    const mcpSubmitJson = await mcpSubmitRes.json()
    assert.ok(!mcpSubmitJson.result?.isError, "Live MCP submit failed")

    // Poll briefly for background Next.js after() worker dispatch (no manual worker POST).
    const deadlineWait = Date.now() + 10_000
    let autoEvaluated = false
    while (Date.now() < deadlineWait) {
      const row = await prisma.attempt.findUniqueOrThrow({
        where: { id: liveAfterAttempt },
        select: { status: true, gradingJob: { select: { status: true } } },
      })
      if (row.status === "EVALUATED" && row.gradingJob?.status === "COMPLETE") {
        autoEvaluated = true
        break
      }
      await new Promise((r) => setTimeout(r, 100))
    }
    assert.ok(autoEvaluated, "Next.js after() did not auto-grade committed submission")

    // Replay same idempotencyKey -> must return 200 without duplicating work or re-freezing
    const replayRes = await sendLiveMcpSubmit()
    assert.equal(replayRes.status, 200)
    const replayJson = await replayRes.json()
    assert.ok(!replayJson.result?.isError)

    // Authorized vs unauthorized GET /api/internal/assessment-worker checks
    const unauthWorker = await fetch(new URL("/api/internal/assessment-worker", baseUrl))
    assert.equal(unauthWorker.status, 404)
    const healthWorker = await fetch(new URL("/api/internal/assessment-worker", baseUrl), {
      headers: { Authorization: `Bearer ${workerSecret}` },
    })
    assert.equal(healthWorker.status, 200)
    const controller = createWorkerWakeUpController()
    const assessmentMcp = await createPublishedAssessmentForQuestion(
      ctx,
      "Concurrent MCP Paper"
    )
    const assessmentWeb = await createPublishedAssessmentForQuestion(
      ctx,
      "Concurrent Web Paper"
    )
    const assessmentMissed = await createPublishedAssessmentForQuestion(
      ctx,
      "Missed Wake Paper"
    )
    const mcpAttempt = await createInProgressAttempt(ctx, null, assessmentMcp)
    const webAttempt = await createInProgressAttempt(ctx, null, assessmentWeb)
    const missedWakeAttempt = await createInProgressAttempt(
      ctx,
      null,
      assessmentMissed
    )

    // Concurrent MCP HTTP submission (firing live after()) + web handler submission
    const [mcpConcurrentRes] = await Promise.all([
      fetch(new URL("/api/mcp", baseUrl), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mcpRawToken}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-11-25",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: "concurrent-mcp-submit",
          method: "tools/call",
          params: {
            name: "core_mock_tests__attempt_submit",
            arguments: {
              attemptId: mcpAttempt,
              expectedAnswerRevision: 0,
              _idempotencyKey: randomUUID(),
            },
          },
        }),
      }),
      executeToolActionForPrincipal(
        {
          workspaceId: ctx.workspaceId,
          installationId: ctx.installationId,
          toolKey: "core.mock-tests",
          actionKey: "attempt.submit",
          idempotencyKey: randomUUID(),
          input: { attemptId: webAttempt, expectedAnswerRevision: 0 },
        },
        {
          actorId: ctx.userId,
          workspaceId: ctx.workspaceId,
          invocationSource: "web",
        }
      ),
    ])
    assert.equal(mcpConcurrentRes.status, 200)

    // Wait briefly for in-flight after() worker from concurrent MCP submit to settle cleanly
    const concurrentDeadline = Date.now() + 10_000
    while (Date.now() < concurrentDeadline) {
      const done = await prisma.attempt.findUniqueOrThrow({
        where: { id: mcpAttempt },
        select: { status: true },
      })
      if (done.status === "EVALUATED") break
      await new Promise((r) => setTimeout(r, 100))
    }

    // Missed wake-up submission stays durable until recovery tick dispatches
    await executeToolActionForPrincipal(
      {
        workspaceId: ctx.workspaceId,
        installationId: ctx.installationId,
        toolKey: "core.mock-tests",
        actionKey: "attempt.submit",
        idempotencyKey: randomUUID(),
        input: { attemptId: missedWakeAttempt, expectedAnswerRevision: 0 },
      },
      {
        actorId: ctx.userId,
        workspaceId: ctx.workspaceId,
        invocationSource: "web",
      }
    )

    assert.equal(await checkAssessmentWorkerEligibility(prisma), true)
    const dispatchResult = await controller.dispatch({
      env: {
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: baseUrl.origin,
        ASSESSMENT_WORKER_SECRET: workerSecret,
      },
    })
    assert.equal(dispatchResult.dispatched, true)
    const completed = await prisma.attempt.findMany({
      where: { id: { in: [mcpAttempt, webAttempt, missedWakeAttempt] } },
      select: { id: true, status: true },
    })
    assert.ok(completed.every((row) => row.status === "EVALUATED"))
    // Aborted/timed-out HTTP wake-up preserves durable submission receipt & recovery completes it
    const abortedAttemptId = await createInProgressAttempt(
      ctx,
      null,
      assessmentMissed
    )
    await executeToolActionForPrincipal(
      {
        workspaceId: ctx.workspaceId,
        installationId: ctx.installationId,
        toolKey: "core.mock-tests",
        actionKey: "attempt.submit",
        idempotencyKey: randomUUID(),
        input: { attemptId: abortedAttemptId, expectedAnswerRevision: 0 },
      },
      {
        actorId: ctx.userId,
        workspaceId: ctx.workspaceId,
        invocationSource: "web",
      }
    )
    const abortedDispatch = await controller.dispatch({
      env: {
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: baseUrl.origin,
        ASSESSMENT_WORKER_SECRET: workerSecret,
      },
      logWarning: () => undefined,
      fetchImpl: (async () => {
        throw new DOMException(
          "The operation was aborted due to timeout",
          "TimeoutError"
        )
      }) as typeof fetch,
    })
    assert.equal(abortedDispatch.dispatched, false)
    assert.equal(await checkAssessmentWorkerEligibility(prisma), true)
    const recoveredAfterAbort = await controller.dispatch({
      env: {
        NODE_ENV: "production",
        NEXT_PUBLIC_SITE_URL: baseUrl.origin,
        ASSESSMENT_WORKER_SECRET: workerSecret,
      },
    })
    assert.equal(recoveredAfterAbort.dispatched, true)
    assert.equal(
      (
        await prisma.attempt.findUniqueOrThrow({
          where: { id: abortedAttemptId },
          select: { status: true },
        })
      ).status,
      "EVALUATED"
    )
    assert.equal(await checkAssessmentWorkerEligibility(prisma), false)
    liveHttpVerified = true
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        historicalRowsSeeded: historicalCount,
        idleHttpDispatches: cronHttpDispatches,
        explainElapsedMs,
        seqScanDetected: /\bSeq Scan\b/i.test(planText),
        liveHttpVerified,
        queryPlanPreview: explainRows.map((r) => r["QUERY PLAN"]).slice(0, 18),
      },
      null,
      2
    )
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
