import assert from "node:assert/strict"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import type { Prisma } from "@/generated/prisma/client"
import type { McpToolCallResult } from "@/lib/mcp/contracts"

const database = new URL(process.env.DATABASE_URL ?? "")
const origin = new URL(process.env.E2E_BASE_URL ?? "")
assert.equal(database.protocol, "postgresql:")
assert.equal(database.host, "127.0.0.1:55432")
assert.equal(database.pathname, "/character_arc_fixture")
assert.ok(!database.search && !database.hash)
assert.match(origin.origin, /^http:\/\/127\.0\.0\.1:(?:3000|32[0-9]{2})$/)
assert.equal(
  process.env.E2E_ALLOW_MUTATIONS,
  "1",
  "Run only against an authorized disposable fixture."
)

const { prisma } = await import("@/lib/prisma")
const { provisionDefaultCoreTools } =
  await import("@/lib/auth/provision-default-tools")
const { publishTrustedReleases } = await import("@/lib/tools/sync-registry")
const { changeInstalledRelease } =
  await import("@/lib/tools/release-activation")
const { getTrustedToolRelease } = await import("@/lib/tools/registry")
const { processNextGradingJob } =
  await import("@/lib/tools/mock-tests/grading-jobs")

const initial = getTrustedToolRelease("core.mock-tests", "1.4.0")!.manifest
const staged = getTrustedToolRelease("core.mock-tests", "1.4.1")!.manifest
const transaction = <T>(
  callback: (tx: Prisma.TransactionClient) => Promise<T>
) =>
  prisma.$transaction(callback, {
    isolationLevel: "Serializable",
    timeout: 20_000,
  })
const credential = `mcp_sec_${randomBytes(32).toString("hex")}`
const userId = randomUUID()
const workspaceId = randomUUID()

async function rpc(method: string, params: object) {
  const response = await fetch(new URL("/api/mcp", origin), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${credential}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "release-fixture",
      method,
      params,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  })
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.ok(body.result, `Fixture protocol failure: ${method}`)
  return body.result
}

async function list() {
  let cursor: string | undefined
  const names: string[] = []
  do {
    const result = await rpc("tools/list", cursor ? { cursor } : {})
    assert.ok(result.tools.length && result.tools.length <= 40)
    names.push(...result.tools.map(({ name }: { name: string }) => name))
    cursor = result.nextCursor
    assert.ok(names.length <= 63)
  } while (cursor)
  assert.equal(new Set(names).size, names.length)
  return names
}

async function call(name: string, args: object, key: string = randomUUID()) {
  const result: McpToolCallResult = await rpc("tools/call", {
    name: `core_mock_tests__${name}`,
    arguments: { ...args, _idempotencyKey: key },
  })
  assert.ok(
    !result.isError,
    `Fixture action failed: ${name} (${result.structuredContent?.code ?? "unknown"})`
  )
  return result.structuredContent as {
    runId: string
    rootBlockId: string
    data: Record<string, unknown>
  }
}

try {
  await transaction(async (tx) => {
    await tx.profile.create({
      data: { id: userId, displayName: "Release fixture" },
    })
    await tx.workspace.create({
      data: {
        id: workspaceId,
        slug: `release-${workspaceId}`,
        name: "Release fixture",
        kind: "PERSONAL",
        createdById: userId,
        members: { create: { userId, role: "OWNER" } },
      },
    })
    assert.equal(await provisionDefaultCoreTools(tx, workspaceId, userId), true)
    await tx.mcpToken.create({
      data: {
        workspaceId,
        createdById: userId,
        name: "Fixture integration",
        keyHash: createHash("sha256").update(credential).digest("hex"),
        keyPrefix: "fixture-masked",
      },
    })
  })
  const installed = await prisma.toolInstallation.findFirstOrThrow({
    where: { workspaceId, toolDefinition: { key: staged.tool.key } },
    include: { toolRelease: true, grants: true },
  })
  assert.equal(installed.toolRelease.version, "1.4.0")
  const request = {
    workspaceId,
    installationId: installed.id,
    expectedVersion: "1.4.0",
    version: "1.4.1",
  }
  await assert.rejects(
    transaction((tx) =>
      changeInstalledRelease(tx, { ...request, expectedVersion: "1.3.0" })
    )
  )
  await assert.rejects(
    transaction(async (tx) => {
      const drift = structuredClone(initial)
      drift.actions.find(
        (action) => action.key === "assessment.publish"
      )!.description = "Historical publication variant"
      await tx.toolRelease.update({
        where: { id: installed.toolReleaseId },
        data: { manifest: drift as Prisma.InputJsonValue },
      })
      await publishTrustedReleases(tx, [initial])
    }),
    /Published release conflict/
  )
  assert.deepEqual(
    await prisma.toolRelease
      .findUniqueOrThrow({
        where: { id: installed.toolReleaseId },
        select: { manifest: true },
      })
      .then((r) => r.manifest),
    initial
  )
  const tools = await list()
  assert.equal(tools.length, 63)
  await transaction((tx) => publishTrustedReleases(tx, [staged]))
  assert.equal(
    (
      await prisma.toolInstallation.findUniqueOrThrow({
        where: { id: installed.id },
      })
    ).toolReleaseId,
    installed.toolReleaseId
  )
  await assert.rejects(
    transaction(async (tx) => {
      await tx.toolInstallation.update({
        where: { id: installed.id },
        data: { status: "DISABLED" },
      })
      await changeInstalledRelease(tx, request)
    }),
    /active installation/
  )
  assert.equal(
    (
      await prisma.toolInstallation.findUniqueOrThrow({
        where: { id: installed.id },
      })
    ).status,
    "ACTIVE"
  )

  const assessment = await call("assessment_create", {
    title: "Release safety practice",
    durationMinutes: 45,
  })
  const assessmentId = assessment.rootBlockId
  const question = await call("question_create", {
    stem: "Enter the number 3.",
    kind: "NUMERIC",
    numericAnswer: 3,
  })
  const questionId = (question.data.question as { id: string }).id
  const revision = async () =>
    Number(
      (await prisma.block.findUniqueOrThrow({ where: { id: assessmentId } }))
        .revision
    )
  await call("assessment_add_questions", {
    assessmentId,
    expectedRevision: await revision(),
    questions: [{ questionId, position: 0, marks: 1, negativeMarks: 0 }],
  })
  await call("assessment_publish", {
    assessmentId,
    expectedRevision: await revision(),
  })
  const newAttempt = async (key: string) => {
    const result = await call("attempt_create", { assessmentId }, key)
    return {
      runId: result.runId,
      attemptId: (result.data.attempt as { id: string }).id,
    }
  }
  const first = await newAttempt("first-attempt")
  await call("attempt_record_answer", {
    attemptId: first.attemptId,
    questionId,
    expectedRevision: 0,
    answerText: "3",
  })
  const submit = { attemptId: first.attemptId, expectedAnswerRevision: 1 }
  const queued = await call("attempt_submit", submit, "first-submit")
  const second = await newAttempt("second-attempt")
  const before = await prisma.attempt.findUniqueOrThrow({
    where: { id: second.attemptId },
  })
  assert.ok(
    before.versionId && before.deadlineAt && before.status === "IN_PROGRESS"
  )

  const receipt = await transaction((tx) => changeInstalledRelease(tx, request))
  assert.deepEqual(await list(), tools)
  assert.deepEqual(await newAttempt("second-attempt"), second)
  assert.equal(
    (await call("attempt_submit", submit, "first-submit")).runId,
    queued.runId
  )
  assert.equal(await prisma.attempt.count({ where: { assessmentId } }), 2)
  for (let i = 0; i < 10 && (await processNextGradingJob()); i++) {
    const job = await prisma.assessmentGradingJob.findUnique({
      where: { attemptId: first.attemptId },
    })
    if (job?.status === "COMPLETE") break
  }
  const graded = await prisma.attempt.findUniqueOrThrow({
    where: { id: first.attemptId },
  })
  assert.equal(graded.status, "EVALUATED")
  assert.equal(Number(graded.score), 1)
  assert.deepEqual(
    await prisma.toolGrant.findMany({
      where: { installationId: installed.id },
      orderBy: { id: "asc" },
    }),
    installed.grants.sort((a, b) => a.id.localeCompare(b.id))
  )

  const rollback = {
    workspaceId,
    installationId: installed.id,
    receiptId: receipt.receiptId,
  }
  await transaction((tx) => changeInstalledRelease(tx, rollback))
  await assert.rejects(
    transaction((tx) => changeInstalledRelease(tx, rollback)),
    /receipt does not match/
  )
  assert.deepEqual(await list(), tools)
  const after = await prisma.attempt.findUniqueOrThrow({
    where: { id: second.attemptId },
  })
  assert.equal(after.versionId, before.versionId)
  assert.deepEqual(after.deadlineAt, before.deadlineAt)
  await call("attempt_record_answer", {
    attemptId: second.attemptId,
    questionId,
    expectedRevision: 0,
    answerText: "3",
  })
  console.log(
    "PASS exact release staging, grant preservation, live MCP, same-version rejection, activation, pinned timed attempts, queued grading, cross-release retries and receipt rollback."
  )
} finally {
  await prisma.$disconnect()
}
