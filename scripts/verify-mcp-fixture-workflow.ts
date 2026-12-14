import assert from "node:assert/strict"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import type { McpTool, McpToolCallResult } from "../lib/mcp/contracts"

const protocolVersion = "2025-11-25"
const appOrigin = process.env.E2E_BASE_URL ?? ""
const authOrigin = "http://127.0.0.1:55421"

function isFixtureDatabase(value?: string) {
  try {
    const url = new URL(value ?? "")
    return (
      url.protocol === "postgresql:" &&
      url.host === "127.0.0.1:55432" &&
      url.pathname === "/character_arc_fixture"
    )
  } catch {
    return false
  }
}

async function run() {
  assert.ok(
    /^http:\/\/127\.0\.0\.1:(?:3000|32[0-9]{2})$/.test(appOrigin) &&
      process.env.E2E_ALLOW_MUTATIONS === "1" &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === authOrigin &&
      isFixtureDatabase(process.env.DATABASE_URL) &&
      isFixtureDatabase(process.env.DIRECT_URL),
    "Run this workflow through scripts/cloud-fixture/run.sh. It creates synthetic fixture records."
  )
  const { prisma } = await import("../lib/prisma")
  try {
    const auth = await fetch(
      `${authOrigin}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: process.env.E2E_USER_EMAIL,
          password: process.env.E2E_USER_PASSWORD,
        }),
        signal: AbortSignal.timeout(15_000),
      }
    )
    assert.equal(auth.status, 200, "Fixture Supabase sign-in failed")
    const session = await auth.json()
    assert.ok(typeof session.access_token === "string", "Fixture token missing")
    const workspace = await prisma.workspace.findUnique({
      where: { slug: process.env.E2E_WORKSPACE_SLUG },
      select: { id: true },
    })
    assert.ok(workspace, "Open the fixture workspace in the browser once")

    const headers = {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "x-workspace-id": workspace.id,
      "MCP-Protocol-Version": protocolVersion,
    }
    let id = 0
    const post = (request: object) =>
      fetch(`${appOrigin}/api/mcp`, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", ...request }),
        signal: AbortSignal.timeout(60_000),
      })
    async function rpc<Result>(method: string, params = {}) {
      const requestId = ++id
      const response = await post({ id: requestId, method, params })
      assert.equal(response.status, 200, `MCP ${method} HTTP status`)
      const body = await response.json()
      assert.ok(
        body.id === requestId && body.result && !body.error,
        `MCP ${method} JSON-RPC reply`
      )
      return body.result as Result
    }
    const negotiated = await rpc<{ protocolVersion: string }>("initialize", {
      protocolVersion,
      capabilities: {},
      clientInfo: { name: "character-arc-fixture-verifier", version: "1.0.0" },
    })
    assert.equal(negotiated.protocolVersion, protocolVersion)
    const notified = await post({ method: "notifications/initialized" })
    assert.equal(notified.status, 202)
    assert.equal(await notified.text(), "")

    const names = new Map<string, McpTool>()
    let cursor: string | undefined
    let pages = 0
    do {
      const page = await rpc<{ tools: McpTool[]; nextCursor?: string }>(
        "tools/list",
        cursor ? { cursor } : {}
      )
      assert.ok(Array.isArray(page.tools) && page.tools.length <= 40)
      for (const tool of page.tools) {
        assert.ok(!names.has(tool.name), "Duplicate tool discovery entry")
        names.set(tool.name, tool)
      }
      cursor = page.nextCursor
      assert.ok(++pages < 20, "Tool discovery must terminate")
    } while (cursor)

    assert.ok(
      [...names.keys()].every((name) => !name.startsWith("core_goals_paths__")),
      "Paused tool was advertised"
    )
    const paused = await post({
      id: ++id,
      method: "tools/call",
      params: { name: "core_goals_paths__arc_create", arguments: {} },
    })
    const pausedReply = await paused.json()
    assert.equal(pausedReply.error?.code, -32602)
    assert.equal(pausedReply.error?.message, "Unknown tool name.")
    const developerKey = `mcp_sec_${randomBytes(32).toString("hex")}`
    const storedDeveloperKey = await prisma.mcpToken.create({
      data: {
        workspaceId: workspace.id,
        createdById: session.user.id,
        name: "Isolated developer-key verifier",
        keyPrefix: developerKey.slice(0, 12),
        keyHash: createHash("sha256").update(developerKey).digest("hex"),
      },
      select: { id: true },
    })
    const developerRequest = (scopedWorkspace = workspace.id) =>
      fetch(`${appOrigin}/api/mcp`, {
        method: "POST",
        headers: {
          ...headers,
          Authorization: `Bearer ${developerKey}`,
          "x-workspace-id": scopedWorkspace,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {},
        }),
        signal: AbortSignal.timeout(15_000),
      })
    try {
      const tools = await developerRequest()
      assert.equal(tools.status, 200)
      assert.ok((await tools.json()).result?.tools?.length > 0)
      assert.equal((await developerRequest(randomUUID())).status, 403)
    } finally {
      await prisma.mcpToken.update({
        where: { id: storedDeveloperKey.id },
        data: { revokedAt: new Date() },
      })
    }
    assert.equal((await developerRequest()).status, 401)
    console.log(
      "PASS existing hashed developer keys, workspace binding, and revocation over HTTP"
    )

    console.log("PASS paused Goals & Paths discovery and invocation")

    const examList = "core_exam_prep__exam_list"
    const examCreate = "core_exam_prep__exam_create"
    const subjectList = "core_exam_prep__subject_list"
    const subjectCreate = "core_exam_prep__subject_create"
    const subjectContext = "core_exam_prep__subject_get_context"
    for (const name of [
      examList,
      examCreate,
      subjectList,
      subjectCreate,
      subjectContext,
    ])
      assert.ok(names.has(name), `Fixture tool is missing: ${name}`)
    assert.ok(
      names.get(examList)?.outputSchema,
      "Exam inventory schema is missing"
    )
    console.log(
      `PASS authenticated discovery: ${names.size} tools across ${pages} pages`
    )

    const call = (name: string, args: object) =>
      rpc<McpToolCallResult>("tools/call", { name, arguments: args })
    async function success(name: string, args: object) {
      const result = await call(name, args)
      const detail =
        result.structuredContent?.code ?? result.structuredContent?.status
      const code =
        typeof detail === "string" && /^[a-z_]+$/i.test(detail)
          ? detail
          : "unknown"
      assert.ok(
        !result.isError && result.structuredContent?.status === "succeeded",
        `${name} failed (${code})`
      )
      return result.structuredContent
    }
    const key = randomUUID()
    const title = `Mission navigation - Long exam title for breadcrumbs, subject discovery and local route continuity ${key.slice(0, 8)}`
    const params = { title, _idempotencyKey: key }
    const concurrent = await Promise.all([
      call(examCreate, params),
      call(examCreate, params),
    ])
    assert.ok(
      concurrent.some(
        (reply) =>
          !reply.isError && reply.structuredContent?.status === "succeeded"
      ),
      "Neither concurrent request succeeded"
    )
    const created = await success(examCreate, params)
    const examId = created.rootBlockId
    assert.ok(typeof examId === "string")
    for (const reply of concurrent) {
      if (reply.isError) {
        assert.equal(reply.structuredContent?.code, "RUN_IN_PROGRESS")
      } else {
        assert.equal(reply.structuredContent?.runId, created.runId)
        assert.equal(reply.structuredContent?.rootBlockId, examId)
      }
    }
    const changed = await call(examCreate, { ...params, title: `${title} X` })
    assert.equal(
      changed.isError,
      true,
      "An existing operation key accepted changed arguments"
    )
    assert.equal(changed.structuredContent?.code, "INVALID_INPUT")
    const matchingBlocks = await prisma.block.count({
      where: { workspaceId: workspace.id, title: { startsWith: title } },
    })
    assert.equal(matchingBlocks, 1)
    console.log(
      "PASS concurrent exam create replay and changed-argument rejection"
    )

    function assertListed(output: Record<string, unknown>, entityId: string) {
      const data = output.data as {
        items?: { id: string }[]
        nextCursor?: string | null
      }
      assert.ok(
        Array.isArray(data.items) &&
          data.items.some((item) => item.id === entityId)
      )
      assert.ok(data.nextCursor === null || typeof data.nextCursor === "string")
    }
    assertListed(
      await success(examList, { search: key.slice(0, 8), limit: 2 }),
      examId
    )

    const subjectTitle = `Mechanics navigation fixture ${key.slice(0, 8)}`
    const subject = await success(subjectCreate, {
      examId,
      title: subjectTitle,
      weightage: 10,
      _idempotencyKey: randomUUID(),
    })
    const subjectId = subject.rootBlockId
    assert.ok(typeof subjectId === "string")
    assertListed(await success(subjectList, { examId, limit: 2 }), subjectId)
    const context = await success(subjectContext, { subjectId })
    assert.equal(
      (context.data as { subject?: { id: string } }).subject?.id,
      subjectId
    )
    const missing = await call(subjectContext, { subjectId: randomUUID() })
    assert.equal(
      missing.isError,
      true,
      "A missing entity returned successful context"
    )
    console.log(
      "PASS exam discovery, subject creation, typed subject discovery and context"
    )
    console.log(`Fixture navigation IDs: exam=${examId} subject=${subjectId}`)

    const assessment = await success("core_mock_tests__assessment_create", {
      title: `MCP grading fixture ${key.slice(0, 8)}`,
      durationMinutes: 10,
      _idempotencyKey: randomUUID(),
    })
    const assessmentId = assessment.rootBlockId
    assert.ok(typeof assessmentId === "string")
    const workedSolution = "Fixture explanation for the answer key."
    const added = await success("core_mock_tests__assessment_create_question", {
      assessmentId,
      expectedRevision: 1,
      stem: "Enter 42.",
      kind: "NUMERIC",
      numericAnswer: 42,
      explanation: workedSolution,
      targets: [{ blockId: subjectId, weight: 100 }],
      marks: 1,
      negativeMarks: 0,
      _idempotencyKey: randomUUID(),
    })
    const allocation = added.data as {
      question: { id: string }
      assessment: { revision: number }
    }
    const publication = await success("core_mock_tests__assessment_publish", {
      assessmentId,
      expectedRevision: allocation.assessment.revision,
      _idempotencyKey: randomUUID(),
    })
    const begun = await success("core_mock_tests__attempt_create", {
      assessmentId,
      _idempotencyKey: randomUUID(),
    })
    const attemptId = (begun.data as { attempt: { id: string } }).attempt.id
    await success("core_mock_tests__attempt_record_answers", {
      attemptId,
      expectedRevision: 0,
      answers: [{ questionId: allocation.question.id, answerText: "42" }],
      _idempotencyKey: randomUUID(),
    })
    const published = (
      publication.data as {
        assessment: { versionId: string; revision: number }
      }
    ).assessment
    const edited = await success("core_mock_tests__assessment_add_questions", {
      assessmentId,
      expectedRevision: published.revision,
      questions: [
        {
          questionId: allocation.question.id,
          position: 0,
          marks: 5,
          negativeMarks: 0,
        },
      ],
      _idempotencyKey: randomUUID(),
    })
    const releaseAt = new Date(Date.now() + 24_000)
    const republication = await success("core_mock_tests__assessment_publish", {
      assessmentId,
      expectedRevision: (edited.data as { assessment: { revision: number } })
        .assessment.revision,
      resultReleaseAt: releaseAt.toISOString(),
      revealSolutions: false,
      _idempotencyKey: randomUUID(),
    })
    const { versionId: secondVersion, revision: secondRevision } = (
      republication.data as {
        assessment: { versionId: string; revision: number }
      }
    ).assessment
    assert.notEqual(secondVersion, published.versionId)
    const unchanged = await call("core_mock_tests__assessment_publish", {
      assessmentId,
      expectedRevision: secondRevision,
      _idempotencyKey: randomUUID(),
    })
    assert.equal(
      unchanged.isError,
      true,
      "An omitted policy must preserve the latest release and solution settings"
    )
    const later = await success("core_mock_tests__attempt_create", {
      assessmentId,
      _idempotencyKey: randomUUID(),
    })
    const nextAttemptId = (later.data as { attempt: { id: string } }).attempt.id
    assert.equal(
      (await prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } }))
        .versionId,
      published.versionId
    )
    assert.equal(
      (await prisma.attempt.findUniqueOrThrow({ where: { id: nextAttemptId } }))
        .versionId,
      secondVersion
    )
    await success("core_mock_tests__attempt_record_answers", {
      attemptId: nextAttemptId,
      expectedRevision: 0,
      answers: [{ questionId: allocation.question.id, answerText: "42" }],
      _idempotencyKey: randomUUID(),
    })
    await success("core_mock_tests__attempt_submit", {
      attemptId: nextAttemptId,
      expectedAnswerRevision: 1,
      _idempotencyKey: randomUUID(),
    })
    const request = {
      attemptId,
      expectedAnswerRevision: 1,
      _idempotencyKey: randomUUID(),
    }
    const receipt = await success("core_mock_tests__attempt_submit", request)
    const replay = await success("core_mock_tests__attempt_submit", request)
    assert.equal(receipt.runId, replay.runId)
    assert.deepEqual(receipt.data, replay.data)
    const result = (receipt.data as { attempt: Record<string, unknown> })
      .attempt
    assert.equal(result.status, "submitted")
    assert.equal(typeof result.submittedAt, "string")
    assert.ok(
      !("score" in result),
      "Submission must return a receipt before evaluation"
    )
    const stop = Date.now() + 15_000
    while (Date.now() < stop) {
      const job = await prisma.assessmentGradingJob.findUnique({
        where: { attemptId },
        select: { status: true },
      })
      if (job?.status === "COMPLETE") break
      assert.ok(
        job && job.status !== "FAILED",
        "Durable assessment job did not complete"
      )
      await sleep(150)
    }
    const analysis = await success("core_mock_tests__attempt_get_analysis", {
      attemptId,
    })
    const graded = (
      analysis.data as {
        analysis: {
          status: string
          questions: { awardedMarks: number; explanation: string | null }[]
        }
      }
    ).analysis
    assert.equal(graded.status, "EVALUATED")
    assert.equal(graded.questions[0]?.awardedMarks, 1)
    assert.equal(graded.questions[0]?.explanation, workedSolution)
    while (Date.now() < releaseAt.getTime() - 1_000) {
      const job = await prisma.assessmentGradingJob.findUniqueOrThrow({
        where: { attemptId: nextAttemptId },
      })
      if (job.phase === "RELEASE") break
      assert.notEqual(job.status, "FAILED")
      await sleep(100)
    }
    const held = await prisma.attempt.findUniqueOrThrow({
      where: { id: nextAttemptId },
      include: { gradingJob: true, responses: true },
    })
    assert.equal(
      held.gradingJob?.phase,
      "RELEASE",
      "The grade must be ready before release"
    )
    assert.equal(held.status, "SUBMITTED")
    assert.equal(held.score, null)
    assert.equal(held.responses[0]?.awardedMarks?.toNumber(), 5)
    assert.equal(
      await prisma.progressEvidence.count({
        where: { attemptId: nextAttemptId },
      }),
      0
    )
    assert.equal(
      (
        await call("core_mock_tests__attempt_get_analysis", {
          attemptId: nextAttemptId,
        })
      ).isError,
      true
    )
    const summary = await success("core_mock_tests__attempt_list", {
      assessmentId,
      limit: 3,
    })
    const heldSummary = (
      summary.data as {
        items: { id: string; score: number | null; gradingStatus: string }[]
      }
    ).items.find((row) => row.id === nextAttemptId)
    assert.equal(heldSummary?.gradingStatus, "scheduled")
    assert.equal(heldSummary?.score, null)
    const wait = releaseAt.getTime() + 10_000
    while (Date.now() < wait) {
      const publishedResult = await prisma.attempt.findUniqueOrThrow({
        where: { id: nextAttemptId },
        include: { gradingJob: { select: { status: true } } },
      })
      assert.notEqual(publishedResult.gradingJob?.status, "FAILED")
      if (publishedResult.gradingJob?.status === "COMPLETE") {
        assert.equal(publishedResult.status, "EVALUATED")
        assert.equal(publishedResult.score?.toNumber(), 5)
        assert.ok(publishedResult.evaluatedAt! >= releaseAt)
        break
      }
      await sleep(400)
    }
    const released = await success("core_mock_tests__attempt_get_analysis", {
      attemptId: nextAttemptId,
    })
    const revisedQuestions = (
      released.data as {
        analysis: {
          questions: {
            awardedMarks: number
            correctKeys: string[]
            explanation: string | null
          }[]
        }
      }
    ).analysis.questions
    assert.equal(revisedQuestions[0]?.awardedMarks, 5)
    assert.deepEqual(revisedQuestions[0]?.correctKeys, [])
    assert.equal(revisedQuestions[0]?.explanation, null)
    assert.equal(
      await prisma.progressEvidence.count({
        where: { attemptId: nextAttemptId },
      }),
      1
    )
    console.log(
      "PASS guarded result release retained the committed grade and kept scores private until the configured time"
    )
    console.log(
      "PASS authenticated draft, republished paper with different marks, preserved original version and grade, and durable receipt replay"
    )
  } finally {
    await prisma.$disconnect()
  }
}

try {
  await run()
} catch (error) {
  // Request or database diagnostics can contain authorization material.
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : "MCP fixture workflow failed."
  )
  process.exitCode = 1
}
