import { registerServerOnlyMarker } from "./lib/register-server-only-marker"
import assert from "node:assert/strict"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import type { Prisma } from "@/generated/prisma/client"
import { canonicalJson } from "@/lib/tools/manifest-identity"
import type { ToolExecutionPrincipal } from "@/lib/tools/contracts"
import type { McpToolCallResult, McpToolSurface } from "@/lib/mcp/contracts"

const database = new URL(process.env.DATABASE_URL ?? "")
const origin = new URL(process.env.E2E_BASE_URL ?? "")
assert.equal(database.protocol, "postgresql:")
assert.match(database.host, /^127\.0\.0\.1:(55432|55433)$/)
assert.equal(database.pathname, "/character_arc_fixture")
assert.ok(!database.search && !database.hash)
assert.match(origin.origin, /^http:\/\/127\.0\.0\.1:(?:3000|32[0-9]{2})$/)
assert.equal(
  process.env.E2E_ALLOW_MUTATIONS,
  "1",
  "Run only against an authorized disposable fixture."
)

registerServerOnlyMarker()

const { prisma } = await import("@/lib/prisma")
const { provisionDefaultCoreTools } =
  await import("@/lib/auth/provision-default-tools")
const { publishTrustedReleases } = await import("@/lib/tools/sync-registry")
const { changeInstalledRelease } =
  await import("@/lib/tools/release-activation")
const { getTrustedToolRelease } = await import("@/lib/tools/registry")
const { executeToolActionForPrincipal } =
  await import("@/lib/tools/execute-tool-action")
const { processNextGradingJob } =
  await import("@/lib/tools/mock-tests/grading-jobs")
const { Prisma: PrismaRuntime } = await import("@/generated/prisma/client")
const { backfillLegacyCapabilityGrants } =
  await import("@/lib/mcp/capability-backfill")
const {
  SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  buildActiveCapabilityCatalog,
  countToolsForCapabilityGrants,
  getLegacyDeveloperKeyGrants,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
} = await import("@/lib/tools/capability-catalog")
const { listMcpToolsForWorkspace } = await import("@/lib/mcp/server")
const { saveNativeExamSettings } =
  await import("@/lib/tools/exam-prep/native-exam-settings")

const initial = getTrustedToolRelease("core.mock-tests", "1.4.0")!.manifest
const staged = getTrustedToolRelease("core.mock-tests", "1.4.1")!.manifest
const examPrepInitial = getTrustedToolRelease("core.exam-prep", "1.12.0")!.manifest
const examPrepLatest = getTrustedToolRelease("core.exam-prep", "1.17.0")!.manifest
const mockTestsLatest = getTrustedToolRelease("core.mock-tests", "1.12.0")!.manifest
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

async function rpc(
  method: string,
  params: object,
  token = credential,
  surface?: McpToolSurface
) {
  const endpoint = new URL("/api/mcp", origin)
  if (surface === "full") endpoint.searchParams.set("surface", "full")
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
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

async function list(surface?: McpToolSurface, token = credential) {
  let cursor: string | undefined
  const names: string[] = []
  do {
    const result = await rpc(
      "tools/list",
      cursor ? { cursor } : {},
      token,
      surface
    )
    assert.ok(result.tools.length && result.tools.length <= 40)
    names.push(...result.tools.map(({ name }: { name: string }) => name))
    cursor = result.nextCursor
    assert.ok(names.length <= (surface === "full" ? 100 : 64))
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
  const defaultWorkspaceId = randomUUID()
  await transaction(async (tx) => {
    await publishTrustedReleases(tx, [initial, examPrepInitial])
    await tx.profile.create({
      data: { id: userId, displayName: "Release fixture" },
    })
    await tx.workspace.create({
      data: {
        id: defaultWorkspaceId,
        slug: `defaults-${defaultWorkspaceId}`,
        name: "Default 1.17.0 / 1.12.0 fixture",
        kind: "PERSONAL",
        createdById: userId,
        members: { create: { userId, role: "OWNER" } },
      },
    })
    assert.equal(
      await provisionDefaultCoreTools(tx, defaultWorkspaceId, userId),
      true
    )
    const defaultInstalls = await tx.toolInstallation.findMany({
      where: { workspaceId: defaultWorkspaceId },
      include: { toolDefinition: true, toolRelease: true },
    })
    const defaultVersions = Object.fromEntries(
      defaultInstalls.map((item) => [
        item.toolDefinition.key,
        item.toolRelease.version,
      ])
    )
    assert.equal(defaultVersions["core.exam-prep"], "1.17.0")
    assert.equal(defaultVersions["core.mock-tests"], "1.12.0")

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
    // Pin the historical regression workspace back to 1.4.0 / 1.12.0 so all
    // Phase 1/1.4.1/2A/2B/2C baseline checks keep exercising prior release contracts.
    const [mock140Row, exam112Row] = await Promise.all([
      tx.toolRelease.findFirstOrThrow({
        where: { toolDefinition: { key: "core.mock-tests" }, version: "1.4.0" },
        select: { id: true, toolDefinitionId: true },
      }),
      tx.toolRelease.findFirstOrThrow({
        where: { toolDefinition: { key: "core.exam-prep" }, version: "1.12.0" },
        select: { id: true, toolDefinitionId: true },
      }),
    ])
    await Promise.all([
      tx.toolInstallation.update({
        where: {
          workspaceId_toolDefinitionId: {
            workspaceId,
            toolDefinitionId: mock140Row.toolDefinitionId,
          },
        },
        data: { toolReleaseId: mock140Row.id },
      }),
      tx.toolInstallation.update({
        where: {
          workspaceId_toolDefinitionId: {
            workspaceId,
            toolDefinitionId: exam112Row.toolDefinitionId,
          },
        },
        data: { toolReleaseId: exam112Row.id },
      }),
    ])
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
  assert.equal(examPrepLatest.release.version, "1.17.0")
  assert.equal(mockTestsLatest.release.version, "1.12.0")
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
  assert.equal(tools.length, 62)
  assert.ok(!tools.includes("core_mock_tests__attempt_record_answer"))
  assert.equal((await list("full")).length, 63)
  await assert.rejects(
    transaction(async (tx) => {
      const block = staged.blockTypes[0]
      await tx.blockType.update({
        where: { key: block.key },
        data: { schemaVersion: block.schemaVersion + 1 },
      })
      await publishTrustedReleases(tx, [staged])
    }),
    /Shared registry metadata/
  )
  const stage = await Promise.allSettled([
    transaction((tx) => publishTrustedReleases(tx, [staged])),
    transaction((tx) => publishTrustedReleases(tx, [staged])),
  ])
  assert.ok(stage.some((result) => result.status === "fulfilled"))
  assert.equal(
    await prisma.toolRelease.count({
      where: { toolDefinitionId: installed.toolDefinitionId, version: "1.4.1" },
    }),
    1
  )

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
    /installation is unavailable/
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
  const paper = await call("assessment_get_questions", { assessmentId })
  assert.ok(paper.runId)
  assert.equal((paper.data.questions as unknown[]).length, 1)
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

  const activations = await Promise.allSettled([
    transaction((tx) => changeInstalledRelease(tx, request)),
    transaction((tx) => changeInstalledRelease(tx, request)),
  ])
  assert.equal(
    activations.filter(({ status }) => status === "fulfilled").length,
    1
  )
  const winner = activations.find((result) => result.status === "fulfilled")!
  const receipt = winner.value
  const secondCredential = `mcp_sec_${randomBytes(32).toString("hex")}`
  await prisma.mcpToken.create({
    data: {
      workspaceId,
      createdById: userId,
      name: "Second fixture integration",
      keyHash: createHash("sha256").update(secondCredential).digest("hex"),
      keyPrefix: "fixture-masked",
    },
  })
  const crossCredential = await rpc(
    "tools/call",
    {
      name: "core_mock_tests__attempt_create",
      arguments: { assessmentId, _idempotencyKey: "second-attempt" },
    },
    secondCredential
  )
  assert.equal(crossCredential.structuredContent?.code, "INVALID_INPUT")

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
  const analysis = await call("attempt_get_analysis", {
    attemptId: first.attemptId,
  })
  assert.ok(analysis.data.analysis)
  const weakTopics = await call("assessment_get_weak_topics", {})
  assert.ok(Array.isArray(weakTopics.data.weakTopics))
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
  // Confirm a legacy inactive pointer can be moved without reactivation or grant edits.
  // Roll the fixture setup back after exercising the real database constraints.
  const recoveryChecked = new Error("fixture recovery checked")
  await assert.rejects(
    transaction(async (tx) => {
      const historical = {
        ...initial,
        release: { ...initial.release, version: "1.2.0" },
      }
      const old = await tx.toolRelease.upsert({
        where: {
          toolDefinitionId_version: {
            toolDefinitionId: installed.toolDefinitionId,
            version: "1.2.0",
          },
        },
        update: {},
        create: {
          toolDefinitionId: installed.toolDefinitionId,
          version: "1.2.0",
          status: "PUBLISHED",
          manifest: JSON.parse(canonicalJson(historical)),
        },
      })
      const fingerprint = createHash("sha256")
        .update(canonicalJson(old.manifest))
        .digest("hex")
      for (const status of ["DISABLED", "REMOVED"] as const) {
        await tx.toolInstallation.update({
          where: { id: installed.id },
          data: { status, toolReleaseId: old.id },
        })
        const recovery = await changeInstalledRelease(tx, {
          ...request,
          expectedVersion: "1.2.0",
          version: "1.4.0",
          recover: { status, releaseId: old.id, fingerprint },
        })
        assert.equal(recovery.status, status)
        assert.equal(recovery.releaseId, installed.toolReleaseId)
        assert.deepEqual(
          await tx.toolGrant.findMany({
            where: { installationId: installed.id },
            orderBy: { id: "asc" },
          }),
          installed.grants
        )
      }
      throw recoveryChecked
    }),
    (error: unknown) => error === recoveryChecked
  )

  await prisma.assessment.update({
    where: { blockId: assessmentId },
    data: { blueprint: { visibility: "unlisted" } },
  })
  const startShared = { assessmentId, community: true }
  const shared = await call("attempt_create", startShared, "community-replay")
  assert.ok(shared.runId)
  for (const mode of ["agent access", "unlisting", "archival"] as const) {
    if (mode === "agent access")
      await prisma.block.update({
        where: { id: assessmentId },
        data: { allowAgentAccess: false },
      })
    else if (mode === "unlisting")
      await prisma.assessment.update({
        where: { blockId: assessmentId },
        data: { blueprint: { visibility: "private" } },
      })
    else
      await prisma.block.update({
        where: { id: assessmentId },
        data: { archivedAt: new Date() },
      })
    const denied = await rpc("tools/call", {
      name: "core_mock_tests__attempt_create",
      arguments: { ...startShared, _idempotencyKey: "community-replay" },
    })
    assert.equal(denied.structuredContent?.code, "FORBIDDEN", mode)
    await prisma.block.update({
      where: { id: assessmentId },
      data: { allowAgentAccess: true, archivedAt: null },
    })
    await prisma.assessment.update({
      where: { blockId: assessmentId },
      data: { blueprint: { visibility: "unlisted" } },
    })
  }
  assert.equal(
    (await call("attempt_create", startShared, "community-replay")).runId,
    shared.runId
  )

  const examPrep = await prisma.toolInstallation.findFirstOrThrow({
    where: { workspaceId, toolDefinition: { key: "core.exam-prep" } },
    include: { grants: true },
  })
  const epoch = randomUUID()
  const connection = await prisma.mcpConnection.create({
    data: {
      userId,
      workspaceId,
      clientId: randomUUID(),
      clientName: "Fixture OAuth",
      redirectOrigin: "https://fixture.invalid",
      grantVersion: epoch,
      canWrite: true,
      approvedAt: new Date(),
    },
  })
  const oauth: ToolExecutionPrincipal = {
    actorId: userId,
    workspaceId,
    invocationSource: "mcp",
    credential: { id: connection.id, source: "oauth" },
    oauthGrantVersion: epoch,
  }
  const requestExam = {
    workspaceId,
    installationId: examPrep.id,
    toolKey: "core.exam-prep",
    actionKey: "exam.create",
    input: { title: "Atomic authorization" },
  }
  const member = { workspaceId_userId: { workspaceId, userId } }
  const changeGrant = examPrep.grants.find(
    (grant) => grant.permissionKey === "blocks.write.owned"
  )!
  assert.ok(changeGrant)
  const developerToken = await prisma.mcpToken.findFirstOrThrow({
    where: {
      workspaceId,
      keyHash: createHash("sha256").update(credential).digest("hex"),
    },
  })
  const developer: ToolExecutionPrincipal = {
    actorId: userId,
    workspaceId,
    invocationSource: "mcp",
    credential: { id: developerToken.id, source: "developer-key" },
  }
  const changes = [
    {
      name: "membership downgrade",
      change: (tx: Prisma.TransactionClient) =>
        tx.workspaceMember.update({ where: member, data: { role: "VIEWER" } }),
      restore: () =>
        prisma.workspaceMember.update({
          where: member,
          data: { role: "OWNER" },
        }),
    },
    {
      name: "installation grant denial",
      change: (tx: Prisma.TransactionClient) =>
        tx.toolGrant.update({
          where: { id: changeGrant.id },
          data: { effect: "DENY" },
        }),
      restore: () =>
        prisma.toolGrant.update({
          where: { id: changeGrant.id },
          data: { effect: "ALLOW" },
        }),
    },
    {
      name: "archived workspace",
      change: (tx: Prisma.TransactionClient) =>
        tx.workspace.update({
          where: { id: workspaceId },
          data: { archivedAt: new Date() },
        }),
      restore: () =>
        prisma.workspace.update({
          where: { id: workspaceId },
          data: { archivedAt: null },
        }),
    },
    {
      name: "disabled installation",
      expected: "NOT_AVAILABLE",
      change: (tx: Prisma.TransactionClient) =>
        tx.toolInstallation.update({
          where: { id: examPrep.id },
          data: { status: "DISABLED" },
        }),
      restore: () =>
        prisma.toolInstallation.update({
          where: { id: examPrep.id },
          data: { status: "ACTIVE" },
        }),
    },
    {
      name: "disabled definition",
      expected: "NOT_AVAILABLE",
      change: (tx: Prisma.TransactionClient) =>
        tx.toolDefinition.update({
          where: { id: examPrep.toolDefinitionId },
          data: { enabled: false },
        }),
      restore: () =>
        prisma.toolDefinition.update({
          where: { id: examPrep.toolDefinitionId },
          data: { enabled: true },
        }),
    },
    {
      name: "unpublished release",
      expected: "NOT_AVAILABLE",
      change: (tx: Prisma.TransactionClient) =>
        tx.toolRelease.update({
          where: { id: examPrep.toolReleaseId },
          data: { status: "DEPRECATED" },
        }),
      restore: () =>
        prisma.toolRelease.update({
          where: { id: examPrep.toolReleaseId },
          data: { status: "PUBLISHED" },
        }),
    },
    {
      name: "developer key revocation",
      principal: developer,
      change: (tx: Prisma.TransactionClient) =>
        tx.mcpToken.update({
          where: { id: developerToken.id },
          data: { revokedAt: new Date() },
        }),
      restore: () =>
        prisma.mcpToken.update({
          where: { id: developerToken.id },
          data: { revokedAt: null },
        }),
    },
    {
      name: "credential revocation",
      change: (tx: Prisma.TransactionClient) =>
        tx.mcpConnection.update({
          where: { id: connection.id },
          data: { revokedAt: new Date() },
        }),
      restore: () =>
        prisma.mcpConnection.update({
          where: { id: connection.id },
          data: { revokedAt: null },
        }),
    },
    {
      name: "provider revocation",
      change: (tx: Prisma.TransactionClient) =>
        tx.mcpConnection.update({
          where: { id: connection.id },
          data: { providerRevokedAt: new Date() },
        }),
      restore: () =>
        prisma.mcpConnection.update({
          where: { id: connection.id },
          data: { providerRevokedAt: null },
        }),
    },
    {
      name: "grant epoch rotation",
      change: (tx: Prisma.TransactionClient) =>
        tx.mcpConnection.update({
          where: { id: connection.id },
          data: { grantVersion: randomUUID() },
        }),
      restore: () =>
        prisma.mcpConnection.update({
          where: { id: connection.id },
          data: { grantVersion: epoch },
        }),
    },
    {
      name: "OAuth capability reduction mid-flight",
      change: (tx: Prisma.TransactionClient) =>
        tx.mcpConnection.update({
          where: { id: connection.id },
          data: {
            grantModel: "CAPABILITY_GRANTS",
            minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
            capabilityGrants: getLegacyOAuthReadGrants().map(({ id, major }) => ({
              id,
              major,
            })) as Prisma.InputJsonValue,
          },
        }),
      restore: () =>
        prisma.mcpConnection.update({
          where: { id: connection.id },
          data: {
            grantModel: "LEGACY_COMPAT",
            minRuntimeFloor: 1,
            capabilityGrants: PrismaRuntime.DbNull,
          },
        }),
    },
    {
      name: "OAuth credential expiration mid-flight",
      change: (tx: Prisma.TransactionClient) =>
        tx.mcpConnection.update({
          where: { id: connection.id },
          data: { expiresAt: new Date(Date.now() - 60_000) },
        }),
      restore: () =>
        prisma.mcpConnection.update({
          where: { id: connection.id },
          data: { expiresAt: null },
        }),
    },
    {
      name: "unsupported runtime floor mid-flight",
      change: (tx: Prisma.TransactionClient) =>
        tx.mcpConnection.update({
          where: { id: connection.id },
          data: {
            minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR + 1,
          },
        }),
      restore: () =>
        prisma.mcpConnection.update({
          where: { id: connection.id },
          data: { minRuntimeFloor: 1 },
        }),
    },
    {
      name: "developer key expiration mid-flight",
      principal: developer,
      change: (tx: Prisma.TransactionClient) =>
        tx.mcpToken.update({
          where: { id: developerToken.id },
          data: { expiresAt: new Date(Date.now() - 60_000) },
        }),
      restore: () =>
        prisma.mcpToken.update({
          where: { id: developerToken.id },
          data: { expiresAt: null },
        }),
    },
  ]
  for (const scenario of changes) {
    // The uncommitted change is invisible to dispatcher preflight. The actual
    // action must wait for that policy row and deny once the change commits.
    const ready = Promise.withResolvers<number>()
    const finish = Promise.withResolvers<void>()
    const change = transaction(async (tx) => {
      await scenario.change(tx)
      const [backend] = await tx.$queryRaw<
        { pid: number }[]
      >`SELECT pg_backend_pid() AS pid`
      ready.resolve(backend.pid)
      await finish.promise
    })
    const blocker = await Promise.race([
      ready.promise,
      change.then(() => {
        throw new Error("Missing fixture blocker")
      }),
    ])
    const outcome = executeToolActionForPrincipal(
      { ...requestExam, idempotencyKey: randomUUID() },
      scenario.principal ?? oauth
    ).then(
      () => "COMMITTED",
      (error: { code?: string }) => error.code
    )
    try {
      let waited = false
      for (let poll = 0; poll < 100 && !waited; poll++) {
        const [result] = await prisma.$queryRaw<{ waiting: boolean }[]>`
          SELECT EXISTS (SELECT FROM pg_stat_activity WHERE ${blocker} = ANY(pg_blocking_pids(pid))) AS waiting
        `
        waited = result.waiting
        if (!waited) await new Promise((resolve) => setTimeout(resolve, 30))
      }
      assert.ok(waited, `No transaction blocked at ${scenario.name}`)
    } finally {
      finish.resolve()
      await change
    }
    try {
      assert.equal(
        await outcome,
        scenario.expected ?? "FORBIDDEN",
        scenario.name
      )
    } finally {
      await scenario.restore()
    }
  }
  const sameKey = { ...requestExam, idempotencyKey: "contended-exam-create" }
  const contenders = await Promise.allSettled([
    executeToolActionForPrincipal(sameKey, oauth),
    executeToolActionForPrincipal(sameKey, oauth),
  ])
  assert.ok(contenders.some(({ status }) => status === "fulfilled"))
  const resumed = await executeToolActionForPrincipal(sameKey, oauth)
  const completed = contenders.filter((result) => result.status === "fulfilled")
  assert.ok(completed.every((result) => result.value.runId === resumed.runId))
  assert.equal(
    await prisma.block.count({
      where: { workspaceId, title: "Atomic authorization" },
    }),
    1
  )

  // Phase 2A: idempotent legacy backfill must preserve grantVersion without invalidating credentials.
  const firstBackfill = await backfillLegacyCapabilityGrants(prisma, {
    batchSize: 10,
  })
  assert.ok(firstBackfill.connectionsUpdated >= 1)
  assert.ok(firstBackfill.tokensUpdated >= 1)
  const secondBackfill = await backfillLegacyCapabilityGrants(prisma, {
    batchSize: 10,
  })
  assert.equal(secondBackfill.connectionsUpdated, 0)
  assert.equal(secondBackfill.tokensUpdated, 0)
  const afterBackfillConnection = await prisma.mcpConnection.findUniqueOrThrow({
    where: { id: connection.id },
    select: { grantVersion: true, grantModel: true },
  })
  assert.equal(afterBackfillConnection.grantModel, "LEGACY_COMPAT")
  assert.equal(afterBackfillConnection.grantVersion, epoch)

  // Phase 2A: scoped CAPABILITY_GRANTS developer key discovery, execution, rotation & fail-closed behavior.
  const scopedSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  const scopedGrants = [
    { id: "study.context.read", major: 1 },
    { id: "assessment.inventory.read", major: 1 },
  ] as const
  await prisma.mcpToken.create({
    data: {
      workspaceId,
      createdById: userId,
      name: "Scoped fixture key",
      purpose: "CI scoped verification",
      profileKey: "read_only",
      grantModel: "CAPABILITY_GRANTS",
      capabilityGrants: scopedGrants.map(({ id, major }) => ({
        id,
        major,
      })) as Prisma.InputJsonValue,
      grantVersion: randomUUID(),
      minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      expiresAt: new Date(Date.now() + 86_400_000),
      keyHash: createHash("sha256").update(scopedSecret).digest("hex"),
      keyPrefix: "fixture-scoped",
    },
  })
  const installedFixtureCatalog = buildActiveCapabilityCatalog([
    getTrustedToolRelease("core.exam-prep", "1.12.0")!,
    getTrustedToolRelease("core.mock-tests", "1.4.0")!,
  ])
  const expectedScopedTools = countToolsForCapabilityGrants(scopedGrants, {
    surface: "developer-key",
    role: "OWNER",
    catalog: installedFixtureCatalog,
  })
  const scopedListedNames = await (async () => {
    let cursor: string | undefined
    const names: string[] = []
    do {
      const result = await rpc(
        "tools/list",
        cursor ? { cursor } : {},
        scopedSecret
      )
      names.push(...result.tools.map(({ name }: { name: string }) => name))
      cursor = result.nextCursor
    } while (cursor)
    return names
  })()
  assert.equal(scopedListedNames.length, expectedScopedTools)
  assert.ok(scopedListedNames.includes("core_exam_prep__exam_list"))
  assert.ok(scopedListedNames.includes("core_mock_tests__assessment_list"))
  assert.ok(!scopedListedNames.includes("core_exam_prep__exam_create"))

  const deniedCreate = await rpc(
    "tools/call",
    {
      name: "core_exam_prep__exam_create",
      arguments: { title: "Should be denied", _idempotencyKey: "scoped-deny" },
    },
    scopedSecret
  )
  assert.equal(deniedCreate.isError, true)
  assert.equal(deniedCreate.structuredContent?.code, "FORBIDDEN")

  const allowedRead = await rpc(
    "tools/call",
    {
      name: "core_exam_prep__exam_list",
      arguments: { _idempotencyKey: "scoped-read-check" },
    },
    scopedSecret
  )
  assert.ok(!allowedRead.isError)

  // Atomic rotation + cross-credential replay protection on a scoped write key.
  const scopedWriteSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  const scopedWriteGrants = [
    { id: "study.context.read", major: 1 },
    { id: "study.create", major: 1 },
  ] as const
  const scopedWriteToken = await prisma.mcpToken.create({
    data: {
      workspaceId,
      createdById: userId,
      name: "Scoped write fixture key",
      purpose: "CI scoped rotation verification",
      profileKey: "custom",
      grantModel: "CAPABILITY_GRANTS",
      capabilityGrants: scopedWriteGrants.map(({ id, major }) => ({
        id,
        major,
      })) as Prisma.InputJsonValue,
      grantVersion: randomUUID(),
      minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      expiresAt: new Date(Date.now() + 86_400_000),
      keyHash: createHash("sha256").update(scopedWriteSecret).digest("hex"),
      keyPrefix: "fixture-write",
    },
  })
  const writeKey = "scoped-write-check"
  const createdScopedExam = await rpc(
    "tools/call",
    {
      name: "core_exam_prep__exam_create",
      arguments: { title: "Scoped rotation exam", _idempotencyKey: writeKey },
    },
    scopedWriteSecret
  )
  assert.ok(!createdScopedExam.isError)

  const rotatedSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  await transaction(async (tx) => {
    const rev = await tx.mcpToken.updateMany({
      where: { id: scopedWriteToken.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    assert.equal(rev.count, 1)
    await tx.mcpToken.create({
      data: {
        workspaceId,
        createdById: userId,
        name: "Scoped write fixture key",
        purpose: "CI scoped rotation verification",
        profileKey: "custom",
        grantModel: "CAPABILITY_GRANTS",
        capabilityGrants: scopedWriteGrants.map(({ id, major }) => ({
          id,
          major,
        })) as Prisma.InputJsonValue,
        grantVersion: randomUUID(),
        minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
        rotatedFromId: scopedWriteToken.id,
        keyHash: createHash("sha256").update(rotatedSecret).digest("hex"),
        keyPrefix: "fixture-rotated",
      },
    })
  })
  const revokedStatus = await fetch(new URL("/api/mcp", origin), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${scopedWriteSecret}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: "rev", method: "tools/list", params: {} }),
    signal: AbortSignal.timeout(15_000),
  })
  assert.equal(revokedStatus.status, 401)
  const crossRotatedReplay = await rpc(
    "tools/call",
    {
      name: "core_exam_prep__exam_create",
      arguments: { title: "Scoped rotation exam", _idempotencyKey: writeKey },
    },
    rotatedSecret
  )
  assert.equal(crossRotatedReplay.isError, true)
  assert.equal(crossRotatedReplay.structuredContent?.code, "INVALID_INPUT")

  // Fail closed when stored capabilityGrants contain unsupported/corrupt capability data.
  await prisma.mcpToken.updateMany({
    where: { keyHash: createHash("sha256").update(rotatedSecret).digest("hex") },
    data: {
      capabilityGrants: [{ id: "study.context.read", major: 99 }] as Prisma.InputJsonValue,
    },
  })
  const corruptStatus = await fetch(new URL("/api/mcp", origin), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${rotatedSecret}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: "bad", method: "tools/list", params: {} }),
    signal: AbortSignal.timeout(15_000),
  })
  assert.equal(corruptStatus.status, 401)

  // Phase 2A native exam.update-settings parity + agent escalation rejection.
  const atomicExamId = resumed.rootBlockId
  assert.ok(atomicExamId)
  // OAuth principal cannot invoke exam.update-settings (`study.syllabus.edit`, dev-key only).
  await assert.rejects(
    executeToolActionForPrincipal(
      {
        ...requestExam,
        actionKey: "exam.update-settings",
        idempotencyKey: randomUUID(),
        input: {
          examId: atomicExamId,
          expectedEndDate: "2027-02-14",
        },
      },
      oauth
    ),
    (err: { code?: string }) => err.code === "FORBIDDEN"
  )
  // Developer key holding `study.syllabus.edit` still cannot inject governance fields (`INVALID_INPUT`).
  await assert.rejects(
    executeToolActionForPrincipal(
      {
        ...requestExam,
        actionKey: "exam.update-settings",
        idempotencyKey: randomUUID(),
        input: {
          examId: atomicExamId,
          expectedEndDate: "2027-02-14",
          allowAgentAccess: false,
        },
      },
      developer
    ),
    (err: { code?: string }) => err.code === "INVALID_INPUT"
  )
  await saveNativeExamSettings({
    workspaceId,
    installationId: examPrep.id,
    actorId: userId,
    idempotencyKey: randomUUID(),
    settings: {
      examId: atomicExamId,
      examCode: "GATE-27",
      conductingBody: null,
      targetMarks: null,
      targetRank: null,
      scheduleStatus: "EXPECTED",
      expectedStartDate: null,
      expectedEndDate: "2027-02-14",
      patternVersion: 1,
      durationMinutes: 180,
      totalMarks: 100,
      officialUrl: null,
      scoringRules: { correctMarks: 1, incorrectMarks: -0.33, unansweredMarks: 0 },
    },
    governance: {
      title: "Atomic authorization updated",
      summary: "Native parity summary",
      allowAgentAccess: false,
      visibility: "PRIVATE",
    },
  })
  const updatedExamBlock = await prisma.block.findUniqueOrThrow({
    where: { id: atomicExamId },
    select: { title: true, summary: true, allowAgentAccess: true, visibility: true },
  })
  assert.equal(updatedExamBlock.title, "Atomic authorization updated")
  assert.equal(updatedExamBlock.allowAgentAccess, false)
  assert.equal(updatedExamBlock.visibility, "PRIVATE")

  // Phase 2B Mock Tests 1.5.0 staging, capability-major isolation, live MCP authoring, and governance guards.
  const manifest150 = getTrustedToolRelease("core.mock-tests", "1.5.0")!.manifest
  const workspace2bId = randomUUID()
  const scoped2bDevSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  const phase2bGrants = [
    { id: "assessment.inventory.read", major: 1 },
    { id: "assessment.readiness.read", major: 1 },
    { id: "assessment.bank.author", major: 1 },
    { id: "assessment.bank.batch", major: 1 },
    { id: "assessment.draft.create", major: 1 },
    { id: "assessment.draft.author", major: 1 },
    { id: "assessment.draft.compose", major: 1 },
  ]
  const legacyOAuth2bId = randomUUID()
  const scopedOAuth2bId = randomUUID()
  const legacyEpoch2b = randomUUID()
  const scopedEpoch2b = randomUUID()

  await transaction(async (tx) => {
    await publishTrustedReleases(tx, [manifest150])
    await tx.workspace.create({
      data: {
        id: workspace2bId,
        slug: `phase2b-${workspace2bId}`,
        name: "Phase 2B fixture",
        kind: "PERSONAL",
        createdById: userId,
        members: { create: { userId, role: "OWNER" } },
      },
    })
    assert.equal(await provisionDefaultCoreTools(tx, workspace2bId, userId), true)
    const defaultMockInstall = await tx.toolInstallation.findFirstOrThrow({
      where: { workspaceId: workspace2bId, toolDefinition: { key: "core.mock-tests" } },
      include: { toolRelease: true },
    })
    assert.equal(defaultMockInstall.toolRelease.version, "1.12.0")

    const release150 = await tx.toolRelease.findFirstOrThrow({
      where: {
        toolDefinitionId: defaultMockInstall.toolDefinitionId,
        version: "1.5.0",
        status: "PUBLISHED",
      },
      select: { id: true },
    })
    await tx.toolInstallation.update({
      where: { id: defaultMockInstall.id },
      data: { toolReleaseId: release150.id },
    })

    await tx.mcpToken.create({
      data: {
        workspaceId: workspace2bId,
        createdById: userId,
        name: "Phase 2B Scoped Dev Key",
        purpose: "CI Phase 2B verification",
        profileKey: "custom",
        grantModel: "CAPABILITY_GRANTS",
        capabilityGrants: phase2bGrants as Prisma.InputJsonValue,
        grantVersion: randomUUID(),
        minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
        keyHash: createHash("sha256").update(scoped2bDevSecret).digest("hex"),
        keyPrefix: "fixture-2b-dev",
      },
    })
    await tx.mcpConnection.createMany({
      data: [
        {
          id: legacyOAuth2bId,
          userId,
          workspaceId: workspace2bId,
          clientId: randomUUID(),
          clientName: "Legacy 2B OAuth",
          redirectOrigin: "https://fixture.invalid",
          grantVersion: legacyEpoch2b,
          canWrite: true,
          grantModel: "LEGACY_COMPAT",
          approvedAt: new Date(),
        },
        {
          id: scopedOAuth2bId,
          userId,
          workspaceId: workspace2bId,
          clientId: randomUUID(),
          clientName: "Scoped 2B OAuth",
          redirectOrigin: "https://fixture.invalid",
          grantVersion: scopedEpoch2b,
          canWrite: true,
          grantModel: "CAPABILITY_GRANTS",
          capabilityGrants: phase2bGrants as Prisma.InputJsonValue,
          minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          approvedAt: new Date(),
        },
      ],
    })
  })

  const mockInstall150 = await prisma.toolInstallation.findFirstOrThrow({
    where: { workspaceId: workspace2bId, toolDefinition: { key: "core.mock-tests" } },
  })
  const listed2b = await (async () => {
    let cursor: string | undefined
    const names: string[] = []
    do {
      const result = await rpc(
        "tools/list",
        cursor ? { cursor } : {},
        scoped2bDevSecret
      )
      names.push(...result.tools.map(({ name }: { name: string }) => name))
      cursor = result.nextCursor
    } while (cursor)
    return names
  })()
  for (const expectedTool of [
    "core_mock_tests__question_update",
    "core_mock_tests__question_create_batch",
    "core_mock_tests__assessment_update",
    "core_mock_tests__assessment_create_with_questions",
    "core_mock_tests__assessment_apply_paper_changes",
    "core_mock_tests__assessment_validate",
  ]) {
    assert.ok(listed2b.includes(expectedTool), `Missing ${expectedTool}`)
  }
  for (const excludedTool of [
    "core_mock_tests__question_create",
    "core_mock_tests__assessment_add_questions",
    "core_mock_tests__assessment_reorder_questions",
    "core_mock_tests__assessment_publish",
    "core_mock_tests__assessment_delete",
    "core_mock_tests__question_delete",
    "core_mock_tests__assessment_remove_question",
  ]) {
    assert.ok(!listed2b.includes(excludedTool), `Unexpected ${excludedTool}`)
  }

  // LEGACY_COMPAT OAuth Write remains denied on new 1.5.0 authoring capabilities.
  const legacyOAuth2b: ToolExecutionPrincipal = {
    actorId: userId,
    workspaceId: workspace2bId,
    invocationSource: "mcp",
    credential: { id: legacyOAuth2bId, source: "oauth" },
    oauthGrantVersion: legacyEpoch2b,
  }
  await assert.rejects(
    executeToolActionForPrincipal(
      {
        workspaceId: workspace2bId,
        installationId: mockInstall150.id,
        toolKey: "core.mock-tests",
        actionKey: "assessment.validate",
        idempotencyKey: randomUUID(),
        input: { assessmentId: randomUUID() },
      },
      legacyOAuth2b
    ),
    (err: { code?: string }) => err.code === "FORBIDDEN"
  )

  const batchRpcKey = `p2b-batch-${randomUUID()}`
  const batchCall: McpToolCallResult = await rpc(
    "tools/call",
    {
      name: "core_mock_tests__question_create_batch",
      arguments: {
        items: [
          {
            clientItemKey: "k1",
            stem: "Fixture Q1",
            kind: "SINGLE_CHOICE",
            options: [
              { key: "A", content: "One", position: 0 },
              { key: "B", content: "Two", position: 1 },
            ],
            answerKeys: ["A"],
            explanation: "Live fixture explanation",
          },
          {
            clientItemKey: "k2",
            stem: "Fixture Q2",
            kind: "NUMERIC",
            numericAnswer: 7,
          },
        ],
        _idempotencyKey: batchRpcKey,
      },
    },
    scoped2bDevSecret
  )
  assert.ok(!batchCall.isError)
  const batchData = (
    batchCall.structuredContent as { data: { idMap: Record<string, string> } }
  ).data
  assert.ok(batchData.idMap.k1 && batchData.idMap.k2)

  // Cross-credential replay on same idempotencyKey fails cleanly.
  const secondOAuth2bId = randomUUID()
  const secondEpoch2b = randomUUID()
  await prisma.mcpConnection.create({
    data: {
      id: secondOAuth2bId,
      userId,
      workspaceId: workspace2bId,
      clientId: randomUUID(),
      clientName: "Second Scoped 2B OAuth",
      redirectOrigin: "https://fixture.invalid",
      grantVersion: secondEpoch2b,
      canWrite: true,
      grantModel: "CAPABILITY_GRANTS",
      capabilityGrants: phase2bGrants as Prisma.InputJsonValue,
      minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      approvedAt: new Date(),
    },
  })
  const scopedOAuth2b: ToolExecutionPrincipal = {
    actorId: userId,
    workspaceId: workspace2bId,
    invocationSource: "mcp",
    credential: { id: scopedOAuth2bId, source: "oauth" },
    oauthGrantVersion: scopedEpoch2b,
  }
  const secondScopedOAuth2b: ToolExecutionPrincipal = {
    actorId: userId,
    workspaceId: workspace2bId,
    invocationSource: "mcp",
    credential: { id: secondOAuth2bId, source: "oauth" },
    oauthGrantVersion: secondEpoch2b,
  }
  const replayBatchKey = randomUUID()
  const replayBatchInput = {
    items: [
      {
        clientItemKey: "rk1",
        stem: "Replay Guard Q1",
        kind: "NUMERIC",
        numericAnswer: 3,
      },
    ],
  }
  await executeToolActionForPrincipal(
    {
      workspaceId: workspace2bId,
      installationId: mockInstall150.id,
      toolKey: "core.mock-tests",
      actionKey: "question.create-batch",
      idempotencyKey: replayBatchKey,
      input: replayBatchInput,
    },
    scopedOAuth2b
  )
  await assert.rejects(
    executeToolActionForPrincipal(
      {
        workspaceId: workspace2bId,
        installationId: mockInstall150.id,
        toolKey: "core.mock-tests",
        actionKey: "question.create-batch",
        idempotencyKey: replayBatchKey,
        input: replayBatchInput,
      },
      secondScopedOAuth2b
    ),
    (err: { code?: string }) => err.code === "INVALID_INPUT"
  )

  const createdComposite = await executeToolActionForPrincipal(
    {
      workspaceId: workspace2bId,
      installationId: mockInstall150.id,
      toolKey: "core.mock-tests",
      actionKey: "assessment.create-with-questions",
      idempotencyKey: randomUUID(),
      input: {
        title: "Postgres Fixture 2B Paper",
        durationMinutes: 45,
        totalMarks: 8,
        blueprint: { sections: [{ key: "core", title: "Core" }] },
        items: [
          {
            questionId: batchData.idMap.k1,
            section: "core",
            position: 0,
            marks: 4,
            negativeMarks: -1,
          },
          {
            newQuestion: {
              clientItemKey: "inline1",
              stem: "Inline Numeric",
              kind: "NUMERIC",
              numericAnswer: 12,
            },
            section: "core",
            position: 1,
            marks: 4,
            negativeMarks: 0,
          },
        ],
      },
    },
    scopedOAuth2b
  )
  assert.equal(createdComposite.status, "succeeded")
  const paper2bId = createdComposite.rootBlockId!

  // Governance change attempt on assessment.update fails cleanly.
  await assert.rejects(
    executeToolActionForPrincipal(
      {
        workspaceId: workspace2bId,
        installationId: mockInstall150.id,
        toolKey: "core.mock-tests",
        actionKey: "assessment.update",
        idempotencyKey: randomUUID(),
        input: {
          assessmentId: paper2bId,
          expectedRevision: 1,
          title: "Postgres Fixture 2B Paper",
          blueprint: { visibility: "public" },
        },
      },
      scopedOAuth2b
    ),
    (err: { code?: string }) => err.code === "INVALID_INPUT"
  )

  const applied2b = await executeToolActionForPrincipal(
    {
      workspaceId: workspace2bId,
      installationId: mockInstall150.id,
      toolKey: "core.mock-tests",
      actionKey: "assessment.apply-paper-changes",
      idempotencyKey: randomUUID(),
      input: {
        assessmentId: paper2bId,
        expectedRevision: 1,
        operations: [
          {
            op: "add_existing",
            questionId: batchData.idMap.k2,
            section: "core",
            marks: 2,
            negativeMarks: 0,
          },
        ],
      },
    },
    scopedOAuth2b
  )
  assert.equal(
    (applied2b.data as { assessment: { revision: number; questionCount: number } })
      .assessment.revision,
    2
  )

  const validated2b: McpToolCallResult = await rpc(
    "tools/call",
    {
      name: "core_mock_tests__assessment_validate",
      arguments: { assessmentId: paper2bId, expectedRevision: 2 },
    },
    scoped2bDevSecret
  )
  assert.ok(!validated2b.isError)
  const validatePayload = (
    validated2b.structuredContent as {
      data: { assessment: { valid: boolean } }
    }
  ).data
  assert.equal(validatePayload.assessment.valid, true)
  assert.ok(!JSON.stringify(validatePayload).includes("Live fixture explanation"))

  // allowAgentAccess = false blocks Phase 2B agent validation and editing.
  await prisma.block.update({
    where: { id: paper2bId },
    data: { allowAgentAccess: false },
  })
  await assert.rejects(
    executeToolActionForPrincipal(
      {
        workspaceId: workspace2bId,
        installationId: mockInstall150.id,
        toolKey: "core.mock-tests",
        actionKey: "assessment.validate",
        idempotencyKey: randomUUID(),
        input: { assessmentId: paper2bId },
      },
      scopedOAuth2b
    ),
    (err: { code?: string }) => err.code === "FORBIDDEN"
  )

  // ── Phase 2C: core.exam-prep@1.13.0 staging, cutover boundary, opt-in capabilities & concurrency ──
  const examPrep112 = getTrustedToolRelease("core.exam-prep", "1.12.0")!.manifest
  const examPrep113 = getTrustedToolRelease("core.exam-prep", "1.13.0")!.manifest

  // Stage 1.13.0 via publishTrustedReleases; verify 1.12.0 stays intact and unbridged cutover rejects.
  const stage113 = await Promise.allSettled([
    transaction((tx) => publishTrustedReleases(tx, [examPrep113])),
    transaction((tx) => publishTrustedReleases(tx, [examPrep113])),
  ])
  assert.ok(stage113.some((result) => result.status === "fulfilled"))

  const released113 = await prisma.toolRelease.findUniqueOrThrow({
    where: {
      toolDefinitionId_version: {
        toolDefinitionId: examPrep.toolDefinitionId,
        version: "1.13.0",
      },
    },
  })
  assert.equal(released113.status, "PUBLISHED")

  const intact112 = await prisma.toolInstallation.findUniqueOrThrow({
    where: { id: examPrep.id },
    include: { toolRelease: true },
  })
  assert.equal(intact112.toolRelease.version, "1.12.0")

  await assert.rejects(
    transaction((tx) =>
      changeInstalledRelease(tx, {
        workspaceId,
        installationId: examPrep.id,
        expectedVersion: "1.12.0",
        version: "1.13.0",
      })
    ),
    /reviewed controlled cutover/
  )

  // Verify 1.12.0 preserves compact LEGACY_COMPAT 12/19/62 (and full 12/20/63) and denies Phase 2C opt-in OAuth calls.
  const legacyPrincipals112: Parameters<typeof listMcpToolsForWorkspace>[0][] = [
    {
      userId,
      workspaceId,
      role: "OWNER",
      credential: { id: connection.id, source: "oauth" },
      oauthCanWrite: false,
      oauthGrantVersion: epoch,
      credentialGrantModel: "LEGACY_COMPAT",
      capabilityGrants: getLegacyOAuthReadGrants(),
    },
    {
      userId,
      workspaceId,
      role: "OWNER",
      credential: { id: connection.id, source: "oauth" },
      oauthCanWrite: true,
      oauthGrantVersion: epoch,
      credentialGrantModel: "LEGACY_COMPAT",
      capabilityGrants: getLegacyOAuthWriteGrants(),
    },
    {
      userId,
      workspaceId,
      role: "OWNER",
      credential: { id: developerToken.id, source: "developer-key" },
      credentialGrantModel: "LEGACY_COMPAT",
      capabilityGrants: getLegacyDeveloperKeyGrants(),
    },
  ]
  const [legacyOAuthReadCount112, legacyOAuthWriteCount112, legacyDevCount112] =
    await Promise.all(
      legacyPrincipals112.map(
        async (principal) => (await listMcpToolsForWorkspace(principal)).length
      )
    )
  const [legacyOAuthReadFull112, legacyOAuthWriteFull112, legacyDevFull112] =
    await Promise.all(
      legacyPrincipals112.map(
        async (principal) =>
          (
            await listMcpToolsForWorkspace(principal, undefined, {
              surface: "full",
            })
          ).length
      )
    )
  assert.equal(legacyOAuthReadCount112, 12)
  assert.equal(legacyOAuthWriteCount112, 19)
  assert.equal(legacyDevCount112, 62)
  assert.equal(legacyOAuthReadFull112, 12)
  assert.equal(legacyOAuthWriteFull112, 20)
  assert.equal(legacyDevFull112, 63)

  const phase2cOptInGrants = [
    ...getLegacyOAuthWriteGrants().map(({ id, major }) => ({ id, major })),
    { id: "study.syllabus.edit", major: 1 },
    { id: "study.syllabus.apply", major: 1 },
    { id: "study.progress.record", major: 1 },
    { id: "study.progress.apply", major: 1 },
    { id: "study.schedule.edit", major: 1 },
  ]
  const optIn112Epoch = randomUUID()
  const optIn112Conn = await prisma.mcpConnection.create({
    data: {
      userId,
      workspaceId,
      clientId: randomUUID(),
      clientName: "Phase 2C 1.12.0 Check",
      redirectOrigin: "https://fixture-112.invalid",
      grantVersion: optIn112Epoch,
      canWrite: true,
      grantModel: "CAPABILITY_GRANTS",
      minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      capabilityGrants: phase2cOptInGrants as Prisma.InputJsonValue,
      approvedAt: new Date(),
    },
  })
  const optIn112Principal: ToolExecutionPrincipal = {
    actorId: userId,
    workspaceId,
    invocationSource: "mcp",
    credential: { id: optIn112Conn.id, source: "oauth" },
    oauthGrantVersion: optIn112Epoch,
  }
  await assert.rejects(
    executeToolActionForPrincipal(
      {
        workspaceId,
        installationId: examPrep.id,
        toolKey: "core.exam-prep",
        actionKey: "syllabus.apply",
        idempotencyKey: randomUUID(),
        input: {
          examId: atomicExamId,
          operations: [{ op: "create-chapter", title: "Blocked on 1.12" }],
        },
      },
      optIn112Principal
    ),
    (err: { code?: string }) => err.code === "FORBIDDEN"
  )
  await assert.rejects(
    executeToolActionForPrincipal(
      {
        workspaceId,
        installationId: examPrep.id,
        toolKey: "core.exam-prep",
        actionKey: "chapter.create",
        idempotencyKey: randomUUID(),
        input: {
          subjectId: randomUUID(),
          title: "Blocked on 1.12",
          important: false,
        },
      },
      optIn112Principal
    ),
    (err: { code?: string }) => err.code === "FORBIDDEN"
  )
  assert.equal(examPrep112.release.version, "1.12.0")

  // Dedicated Phase 2C fixture workspace bound directly to published core.exam-prep@1.13.0.
  const ws2cId = randomUUID()
  const viewer2cId = randomUUID()
  const ws2cLegacyDevSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  const ws2cScopedDevSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  const ws2cOAuthEpoch = randomUUID()
  const ws2cOtherOAuthEpoch = randomUUID()
  const ws2cViewerOAuthEpoch = randomUUID()

  await transaction(async (tx) => {
    await tx.profile.create({
      data: { id: viewer2cId, displayName: "Phase 2C Viewer" },
    })
    await tx.workspace.create({
      data: {
        id: ws2cId,
        slug: `phase-2c-${ws2cId}`,
        name: "Phase 2C Fixture",
        kind: "PERSONAL",
        createdById: userId,
        members: {
          create: [
            { userId, role: "OWNER" },
            { userId: viewer2cId, role: "VIEWER" },
          ],
        },
      },
    })
    assert.equal(await provisionDefaultCoreTools(tx, ws2cId, userId), true)
    const [ws2cExamPrepInst, ws2cMockTestsInst, mock140For2c] =
      await Promise.all([
        tx.toolInstallation.findFirstOrThrow({
          where: {
            workspaceId: ws2cId,
            toolDefinition: { key: "core.exam-prep" },
          },
        }),
        tx.toolInstallation.findFirstOrThrow({
          where: {
            workspaceId: ws2cId,
            toolDefinition: { key: "core.mock-tests" },
          },
        }),
        tx.toolRelease.findFirstOrThrow({
          where: {
            toolDefinition: { key: "core.mock-tests" },
            version: "1.4.0",
          },
          select: { id: true },
        }),
      ])
    await Promise.all([
      tx.toolInstallation.update({
        where: { id: ws2cExamPrepInst.id },
        data: { toolReleaseId: released113.id },
      }),
      tx.toolInstallation.update({
        where: { id: ws2cMockTestsInst.id },
        data: { toolReleaseId: mock140For2c.id },
      }),
    ])
    await tx.mcpToken.create({
      data: {
        workspaceId: ws2cId,
        createdById: userId,
        name: "Phase 2C Legacy Key",
        keyHash: createHash("sha256").update(ws2cLegacyDevSecret).digest("hex"),
        keyPrefix: "fixture-2c-leg",
      },
    })
    await tx.mcpToken.create({
      data: {
        workspaceId: ws2cId,
        createdById: userId,
        name: "Phase 2C Scoped Authoring Key",
        purpose: "CI Phase 2C verification",
        profileKey: "custom",
        grantModel: "CAPABILITY_GRANTS",
        capabilityGrants: phase2cOptInGrants as Prisma.InputJsonValue,
        grantVersion: randomUUID(),
        minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
        expiresAt: new Date(Date.now() + 86_400_000),
        keyHash: createHash("sha256").update(ws2cScopedDevSecret).digest("hex"),
        keyPrefix: "fixture-2c-opt",
      },
    })
  })

  const ws2cExamPrepInst = await prisma.toolInstallation.findFirstOrThrow({
    where: { workspaceId: ws2cId, toolDefinition: { key: "core.exam-prep" } },
    include: { toolRelease: true },
  })
  assert.equal(ws2cExamPrepInst.toolRelease.version, "1.13.0")

  const ws2cOptInConn = await prisma.mcpConnection.create({
    data: {
      userId,
      workspaceId: ws2cId,
      clientId: randomUUID(),
      clientName: "Phase 2C Opt-in OAuth",
      redirectOrigin: "https://fixture-2c.invalid",
      grantVersion: ws2cOAuthEpoch,
      canWrite: true,
      grantModel: "CAPABILITY_GRANTS",
      minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      capabilityGrants: phase2cOptInGrants as Prisma.InputJsonValue,
      approvedAt: new Date(),
    },
  })
  const ws2cOtherOAuthConn = await prisma.mcpConnection.create({
    data: {
      userId,
      workspaceId: ws2cId,
      clientId: randomUUID(),
      clientName: "Phase 2C Secondary OAuth",
      redirectOrigin: "https://fixture-2c-other.invalid",
      grantVersion: ws2cOtherOAuthEpoch,
      canWrite: true,
      grantModel: "CAPABILITY_GRANTS",
      minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      capabilityGrants: phase2cOptInGrants as Prisma.InputJsonValue,
      approvedAt: new Date(),
    },
  })
  const ws2cViewerOAuthConn = await prisma.mcpConnection.create({
    data: {
      userId: viewer2cId,
      workspaceId: ws2cId,
      clientId: randomUUID(),
      clientName: "Phase 2C Viewer OAuth",
      redirectOrigin: "https://fixture-2c-viewer.invalid",
      grantVersion: ws2cViewerOAuthEpoch,
      canWrite: true,
      grantModel: "CAPABILITY_GRANTS",
      minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      capabilityGrants: phase2cOptInGrants as Prisma.InputJsonValue,
      approvedAt: new Date(),
    },
  })

  // Verify LEGACY_COMPAT exposes compact 12/19/62 (and full 12/20/63) even on 1.13.0.
  const ws2cLegacyDevTools = await list("compact", ws2cLegacyDevSecret)
  assert.equal(ws2cLegacyDevTools.length, 62)
  assert.ok(!ws2cLegacyDevTools.includes("core_exam_prep__syllabus_apply"))
  assert.ok(!ws2cLegacyDevTools.includes("core_exam_prep__progress_apply"))
  assert.equal((await list("full", ws2cLegacyDevSecret)).length, 63)

  const ws2cLegacyOAuthRead = await listMcpToolsForWorkspace({
    userId,
    workspaceId: ws2cId,
    role: "OWNER",
    credential: { id: ws2cOptInConn.id, source: "oauth" },
    oauthCanWrite: false,
    oauthGrantVersion: ws2cOAuthEpoch,
    credentialGrantModel: "LEGACY_COMPAT",
    capabilityGrants: getLegacyOAuthReadGrants(),
  })
  const ws2cLegacyOAuthWritePrincipal: Parameters<
    typeof listMcpToolsForWorkspace
  >[0] = {
    userId,
    workspaceId: ws2cId,
    role: "OWNER",
    credential: { id: ws2cOptInConn.id, source: "oauth" },
    oauthCanWrite: true,
    oauthGrantVersion: ws2cOAuthEpoch,
    credentialGrantModel: "LEGACY_COMPAT",
    capabilityGrants: getLegacyOAuthWriteGrants(),
  }
  const ws2cLegacyOAuthWrite = await listMcpToolsForWorkspace(
    ws2cLegacyOAuthWritePrincipal
  )
  const ws2cLegacyOAuthWriteFull = await listMcpToolsForWorkspace(
    ws2cLegacyOAuthWritePrincipal,
    undefined,
    { surface: "full" }
  )
  assert.equal(ws2cLegacyOAuthRead.length, 12)
  assert.equal(ws2cLegacyOAuthWrite.length, 19)
  assert.equal(ws2cLegacyOAuthWriteFull.length, 20)

  // Verify opt-in OAuth discovery on 1.13.0 exposes Phase 2C tools while hiding superseded legacy tools in compact mode and preserving them in full mode.
  const ws2cOptInPrincipal: Parameters<typeof listMcpToolsForWorkspace>[0] = {
    userId,
    workspaceId: ws2cId,
    role: "OWNER",
    credential: { id: ws2cOptInConn.id, source: "oauth" },
    oauthCanWrite: true,
    oauthGrantVersion: ws2cOAuthEpoch,
    credentialGrantModel: "CAPABILITY_GRANTS",
    credentialRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
    capabilityGrants: phase2cOptInGrants,
  }
  const ws2cOptInOAuthTools = (
    await listMcpToolsForWorkspace(ws2cOptInPrincipal)
  ).map((t) => t.name)
  const ws2cOptInOAuthToolsFull = (
    await listMcpToolsForWorkspace(ws2cOptInPrincipal, undefined, {
      surface: "full",
    })
  ).map((t) => t.name)
  for (const expectedTool of [
    "core_exam_prep__syllabus_apply",
    "core_exam_prep__progress_apply",
    "core_exam_prep__scheduled_test_create",
    "core_exam_prep__scheduled_test_update",
    "core_exam_prep__scheduled_test_cancel",
    "core_exam_prep__scheduled_test_restore",
    "core_exam_prep__scheduled_test_complete",
    "core_exam_prep__scheduled_test_reopen",
  ]) {
    assert.ok(ws2cOptInOAuthTools.includes(expectedTool), expectedTool)
  }
  for (const supersededTool of [
    "core_exam_prep__chapter_create",
    "core_exam_prep__topic_create",
  ]) {
    assert.ok(!ws2cOptInOAuthTools.includes(supersededTool), supersededTool)
    assert.ok(ws2cOptInOAuthToolsFull.includes(supersededTool), supersededTool)
  }
  assert.ok(!ws2cOptInOAuthTools.includes("core_exam_prep__scheduled_test_delete"))
  assert.ok(!ws2cOptInOAuthTools.includes("core_exam_prep__exam_delete"))

  const ws2cOAuthPrincipal: ToolExecutionPrincipal = {
    actorId: userId,
    workspaceId: ws2cId,
    invocationSource: "mcp",
    credential: { id: ws2cOptInConn.id, source: "oauth" },
    oauthGrantVersion: ws2cOAuthEpoch,
  }
  const ws2cOtherOAuthPrincipal: ToolExecutionPrincipal = {
    actorId: userId,
    workspaceId: ws2cId,
    invocationSource: "mcp",
    credential: { id: ws2cOtherOAuthConn.id, source: "oauth" },
    oauthGrantVersion: ws2cOtherOAuthEpoch,
  }
  const ws2cViewerPrincipal: ToolExecutionPrincipal = {
    actorId: viewer2cId,
    workspaceId: ws2cId,
    invocationSource: "mcp",
    credential: { id: ws2cViewerOAuthConn.id, source: "oauth" },
    oauthGrantVersion: ws2cViewerOAuthEpoch,
  }

  const call2cOAuth = (
    actionKey: string,
    input: unknown,
    idempotencyKey: string = randomUUID(),
    principal: ToolExecutionPrincipal = ws2cOAuthPrincipal
  ) =>
    executeToolActionForPrincipal(
      {
        workspaceId: ws2cId,
        installationId: ws2cExamPrepInst.id,
        toolKey: "core.exam-prep",
        actionKey,
        idempotencyKey,
        input,
      },
      principal
    )

  const call2cScopedRpc = async (
    toolName: string,
    args: object,
    key: string = randomUUID()
  ) => {
    const result: McpToolCallResult = await rpc(
      "tools/call",
      {
        name: `core_exam_prep__${toolName}`,
        arguments: { ...args, _idempotencyKey: key },
      },
      ws2cScopedDevSecret
    )
    assert.ok(
      !result.isError,
      `Phase 2C RPC failed: ${toolName} (${result.structuredContent?.code ?? "unknown"})`
    )
    return result.structuredContent as {
      runId: string
      rootBlockId: string
      createdBlockIds?: string[]
      data: Record<string, unknown>
    }
  }

  // Exercise exam.create, subject.create, detach, chapter.create, topic.create, syllabus.apply, progress.apply, scheduled-test.*
  const exam2c = await call2cOAuth("exam.create", { title: "Phase 2C Exam" })
  const exam2cId = exam2c.rootBlockId!
  const subj2c = await call2cOAuth("subject.create", {
    examId: exam2cId,
    title: "Algorithms",
    weightage: 50,
  })
  const subj2cId = subj2c.rootBlockId!
  const detachedSubj2c = await call2cOAuth("subject.create", {
    examId: exam2cId,
    title: "Databases",
    weightage: 25,
  })
  const detachedSubj2cId = detachedSubj2c.rootBlockId!
  await call2cOAuth("exam.detach-subject", {
    examId: exam2cId,
    subjectId: detachedSubj2cId,
  })

  // chapter.create via opt-in OAuth + topic.create via scoped Developer-key RPC
  const createdChap = await call2cOAuth("chapter.create", {
    subjectId: subj2cId,
    title: "  Graph Algorithms  ",
    summary: "Shortest paths",
    important: true,
  })
  const chap2cId = createdChap.rootBlockId!
  const createdTop = await call2cScopedRpc("topic_create", {
    chapterId: chap2cId,
    title: "  Dijkstra  ",
    summary: "  Non-negative weights  ",
    important: true,
  })
  const top2cId = createdTop.rootBlockId
  const persistedTop = await prisma.block.findUniqueOrThrow({
    where: { id: top2cId },
    select: { title: true, summary: true },
  })
  assert.equal(persistedTop.title, "Dijkstra")
  assert.equal(persistedTop.summary, "Non-negative weights")

  // syllabus.apply via opt-in OAuth (with stable idempotencyKey for replay/credential isolation tests)
  const syllabusKey = "phase-2c-syllabus-replay"
  const syllabusPayload = {
    examId: exam2cId,
    operations: [
      { op: "attach-subject", subjectId: detachedSubj2cId, weightage: 30 },
      {
        op: "create-chapter",
        clientKey: "db-chap-1",
        subjectId: detachedSubj2cId,
        title: "Indexing & B+ Trees",
        important: true,
      },
      {
        op: "create-topic",
        clientKey: "db-top-1",
        chapterKey: "db-chap-1",
        title: "B+ Tree Splits",
        summary: "Leaf node splitting",
        important: true,
      },
      {
        op: "reorder-subjects",
        subjectIds: [detachedSubj2cId, subj2cId],
      },
    ],
  }
  const syllabusRes = await call2cOAuth(
    "syllabus.apply",
    syllabusPayload,
    syllabusKey
  )
  assert.equal(syllabusRes.createdBlockIds.length, 2)
  const dbChapId = syllabusRes.createdBlockIds[0]!
  const dbTopId = syllabusRes.createdBlockIds[1]!

  // progress.apply via scoped Developer-key RPC (with stable idempotencyKey for replay test)
  const progressKey = "phase-2c-progress-replay"
  const progressPayload = {
    updates: [
      {
        itemKey: "step-1",
        topicId: top2cId,
        mode: "set-learning",
        learned: true,
        expectedRevision: 1,
      },
      {
        itemKey: "step-2",
        topicId: top2cId,
        mode: "set-progress",
        stage: "revision",
        count: 6,
        expectedRevision: 1,
      },
      {
        itemKey: "step-3",
        topicId: top2cId,
        mode: "record-revision",
        note: "Preserves count >= 5",
      },
      {
        itemKey: "step-4",
        topicId: top2cId,
        mode: "record-practice",
      },
      {
        itemKey: "step-5",
        topicId: top2cId,
        mode: "record-test",
      },
    ],
  }
  const progressRes = await call2cScopedRpc(
    "progress_apply",
    progressPayload,
    progressKey
  )
  assert.equal(progressRes.data.appliedCount, 5)
  const updatedTop2c = await prisma.block.findUniqueOrThrow({
    where: { id: top2cId },
    select: { revision: true, properties: true },
  })
  assert.equal(Number(updatedTop2c.revision), 2)
  assert.equal(
    (updatedTop2c.properties as Record<string, unknown>).revisionCount,
    6
  )

  // scheduled-test.create + full non-destructive lifecycle via opt-in OAuth
  const schedCreate = await call2cOAuth("scheduled-test.create", {
    examId: exam2cId,
    subjectId: subj2cId,
    title: "Algorithms Quiz 1",
    scope: "chapter",
    targetChapterIds: [chap2cId],
    scheduledFor: "2027-01-10",
    durationMinutes: 60,
    totalMarks: 50,
  })
  const schedData = schedCreate.data?.scheduledTest as {
    id: string
    revision: number
  }
  assert.ok(schedData.id)

  const schedUpdate = await call2cOAuth("scheduled-test.update", {
    scheduledTestId: schedData.id,
    expectedRevision: schedData.revision,
    title: "Algorithms Quiz 1 Updated",
    scope: "chapter",
    targetChapterIds: [chap2cId],
    scheduledFor: "2027-01-12",
    durationMinutes: 75,
    totalMarks: 60,
  })
  const schedUpdateRev = (schedUpdate.data?.scheduledTest as { revision: number })
    .revision

  const schedCancel = await call2cOAuth("scheduled-test.cancel", {
    scheduledTestId: schedData.id,
    expectedRevision: schedUpdateRev,
    reason: "Rescheduling",
  })
  const schedCancelRev = (schedCancel.data?.scheduledTest as { revision: number })
    .revision

  const schedRestore = await call2cOAuth("scheduled-test.restore", {
    scheduledTestId: schedData.id,
    expectedRevision: schedCancelRev,
  })
  const schedRestoreRev = (
    schedRestore.data?.scheduledTest as { revision: number }
  ).revision

  const schedComplete = await call2cOAuth("scheduled-test.complete", {
    scheduledTestId: schedData.id,
    expectedRevision: schedRestoreRev,
    marksObtained: 54.5,
    totalMarks: 60,
    summary: "Strong run",
  })
  const schedCompleteRev = (
    schedComplete.data?.scheduledTest as { revision: number }
  ).revision

  const schedReopen = await call2cOAuth("scheduled-test.reopen", {
    scheduledTestId: schedData.id,
    expectedRevision: schedCompleteRev,
  })
  const schedReopenRev = (schedReopen.data?.scheduledTest as { revision: number })
    .revision

  await assert.rejects(
    call2cOAuth("scheduled-test.delete", {
      scheduledTestId: schedData.id,
      expectedRevision: schedReopenRev,
    }),
    (err: { code?: string }) => err.code === "FORBIDDEN"
  )

  // Verify native-exam-settings works on 1.13.0
  await saveNativeExamSettings({
    workspaceId: ws2cId,
    installationId: ws2cExamPrepInst.id,
    actorId: userId,
    idempotencyKey: randomUUID(),
    settings: {
      examId: exam2cId,
      examCode: "GATE-27-2C",
      conductingBody: null,
      targetMarks: null,
      targetRank: null,
      scheduleStatus: "EXPECTED",
      expectedStartDate: null,
      expectedEndDate: "2027-02-14",
      patternVersion: 1,
      durationMinutes: 180,
      totalMarks: 100,
      officialUrl: null,
      scoringRules: { correctMarks: 1, incorrectMarks: -0.33, unansweredMarks: 0 },
    },
    governance: {
      title: "Phase 2C Exam Native",
      summary: "Native parity on 1.13.0",
      allowAgentAccess: true,
      visibility: "WORKSPACE",
    },
  })

  // VIEWER rejection on 1.13.0
  for (const [actionKey, payload] of [
    [
      "syllabus.apply",
      {
        subjectId: subj2cId,
        operations: [{ op: "create-chapter", title: "Viewer Denied" }],
      },
    ],
    [
      "progress.apply",
      {
        updates: [
          {
            itemKey: "v-1",
            topicId: top2cId,
            mode: "set-learning",
            learned: false,
          },
        ],
      },
    ],
  ] as const) {
    await assert.rejects(
      call2cOAuth(actionKey, payload, randomUUID(), ws2cViewerPrincipal),
      (err: { code?: string }) => err.code === "FORBIDDEN"
    )
  }

  // assertRunCredential cross-credential replay rejection
  await assert.rejects(
    call2cOAuth(
      "syllabus.apply",
      syllabusPayload,
      syllabusKey,
      ws2cOtherOAuthPrincipal
    ),
    (err: { code?: string }) => err.code === "INVALID_INPUT"
  )

  // allowAgentAccess: false rejection + assertAgentResultBlockAccess replay denial (syllabus.apply & progress.apply)
  await prisma.block.update({
    where: { id: dbTopId },
    data: { allowAgentAccess: false },
  })
  await assert.rejects(
    call2cOAuth(
      "progress.apply",
      {
        updates: [
          {
            itemKey: "hid-1",
            topicId: dbTopId,
            mode: "set-learning",
            learned: true,
          },
        ],
      },
      randomUUID()
    ),
    (err: { code?: string }) => err.code === "FORBIDDEN"
  )
  await assert.rejects(
    call2cOAuth("syllabus.apply", syllabusPayload, syllabusKey),
    (err: { code?: string }) => err.code === "FORBIDDEN"
  )
  await prisma.block.update({
    where: { id: dbTopId },
    data: { allowAgentAccess: true },
  })
  const replayedSyllabus = await call2cOAuth(
    "syllabus.apply",
    syllabusPayload,
    syllabusKey
  )
  assert.equal(replayedSyllabus.runId, syllabusRes.runId)
  assert.ok(dbChapId)

  await prisma.block.update({
    where: { id: top2cId },
    data: { allowAgentAccess: false },
  })
  const deniedProgressReplay = await rpc(
    "tools/call",
    {
      name: "core_exam_prep__progress_apply",
      arguments: { ...progressPayload, _idempotencyKey: progressKey },
    },
    ws2cScopedDevSecret
  )
  assert.equal(deniedProgressReplay.isError, true)
  assert.equal(deniedProgressReplay.structuredContent?.code, "FORBIDDEN")
  await prisma.block.update({
    where: { id: top2cId },
    data: { allowAgentAccess: true },
  })
  const replayedProgress = await call2cScopedRpc(
    "progress_apply",
    progressPayload,
    progressKey
  )
  assert.equal(replayedProgress.runId, progressRes.runId)

  // Serializable + FOR SHARE policy contention on 1.13.0 syllabus.apply
  {
    const ready = Promise.withResolvers<number>()
    const finish = Promise.withResolvers<void>()
    const blockerTx = transaction(async (tx) => {
      await tx.mcpConnection.update({
        where: { id: ws2cOptInConn.id },
        data: {
          capabilityGrants: getLegacyOAuthReadGrants().map(({ id, major }) => ({
            id,
            major,
          })) as Prisma.InputJsonValue,
        },
      })
      const [backend] = await tx.$queryRaw<
        { pid: number }[]
      >`SELECT pg_backend_pid() AS pid`
      ready.resolve(backend.pid)
      await finish.promise
    })
    const blockerPid = await Promise.race([
      ready.promise,
      blockerTx.then(() => {
        throw new Error("Missing Phase 2C fixture blocker")
      }),
    ])
    const contentionOutcome = call2cOAuth("syllabus.apply", {
      subjectId: subj2cId,
      operations: [{ op: "create-chapter", title: "Contention Denied" }],
    }).then(
      () => "COMMITTED",
      (err: { code?: string }) => err.code
    )
    try {
      let waited = false
      for (let poll = 0; poll < 100 && !waited; poll++) {
        const [result] = await prisma.$queryRaw<{ waiting: boolean }[]>`
          SELECT EXISTS (SELECT FROM pg_stat_activity WHERE ${blockerPid} = ANY(pg_blocking_pids(pid))) AS waiting
        `
        waited = result.waiting
        if (!waited) await new Promise((resolve) => setTimeout(resolve, 30))
      }
      assert.ok(waited, "No transaction blocked at Phase 2C policy contention")
    } finally {
      finish.resolve()
      await blockerTx
    }
    try {
      assert.equal(await contentionOutcome, "FORBIDDEN")
    } finally {
      await prisma.mcpConnection.update({
        where: { id: ws2cOptInConn.id },
        data: {
          capabilityGrants: phase2cOptInGrants as Prisma.InputJsonValue,
        },
      })
    }
  }

  // Verify live 1.17.0 / 1.12.0 consolidated MCP discovery (25 tools in 1 page) and live PostgreSQL dispatch.
  const { listDeveloperKeyCapabilities } =
    await import("@/lib/tools/capability-catalog")
  const defaultFullDevSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  await prisma.mcpToken.create({
    data: {
      workspaceId: defaultWorkspaceId,
      createdById: userId,
      name: "Consolidated 1.17.0 / 1.12.0 Key",
      purpose: "CI Phase 4 consolidation check",
      profileKey: "full_workbench",
      grantModel: "CAPABILITY_GRANTS",
      capabilityGrants: listDeveloperKeyCapabilities().map(({ id, major }) => ({
        id,
        major,
      })) as Prisma.InputJsonValue,
      grantVersion: randomUUID(),
      minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      expiresAt: new Date(Date.now() + 86_400_000),
      keyHash: createHash("sha256").update(defaultFullDevSecret).digest("hex"),
      keyPrefix: "fixture-115-170",
    },
  })
  const defaultCompactPage = await rpc(
    "tools/list",
    {},
    defaultFullDevSecret
  )
  assert.equal(defaultCompactPage.nextCursor, undefined)
  assert.equal(defaultCompactPage.tools.length, 25)
  assert.ok(
    defaultCompactPage.tools.every(({ name }: { name: string }) =>
      /^[a-zA-Z0-9_-]{1,24}$/.test(name)
    )
  )
  assert.ok(
    defaultCompactPage.tools.some(({ name }: { name: string }) => name === "exam_query")
  )
  assert.ok(
    defaultCompactPage.tools.some(({ name }: { name: string }) => name === "mock_query")
  )
  assert.equal((await list("full", defaultFullDevSecret)).length, 88)

  const createdViaStudyCreate = await rpc(
    "tools/call",
    {
      name: "exam_create",
      arguments: {
        entity: "exam",
        title: "Consolidated Live Exam",
        _idempotencyKey: "cons-exam-create-1",
      },
    },
    defaultFullDevSecret
  )
  assert.ok(!createdViaStudyCreate.isError)
  const consolidatedExamId = (
    createdViaStudyCreate.structuredContent as { rootBlockId: string }
  ).rootBlockId
  const queriedViaShortStudyQuery = await rpc(
    "tools/call",
    {
      name: "exam_query",
      arguments: { view: "exam_list" },
    },
    defaultFullDevSecret
  )
  assert.ok(!queriedViaShortStudyQuery.isError)
  const queriedViaCanonicalStudyQuery = await rpc(
    "tools/call",
    {
      name: "core_exam_prep__study_query",
      arguments: { view: "exam_list" },
    },
    defaultFullDevSecret
  )
  assert.ok(!queriedViaCanonicalStudyQuery.isError)
  const backwardCompatLegacyList = await rpc(
    "tools/call",
    {
      name: "core_exam_prep__exam_list",
      arguments: {},
    },
    defaultFullDevSecret
  )
  assert.ok(!backwardCompatLegacyList.isError)
  const deletedViaStudyDelete = await rpc(
    "tools/call",
    {
      name: "exam_delete",
      arguments: {
        entity: "exam",
        examId: consolidatedExamId,
        _idempotencyKey: "cons-exam-delete-1",
      },
    },
    defaultFullDevSecret
  )
  assert.ok(!deletedViaStudyDelete.isError)

  // ── Milestone 4B: real PostgreSQL cross-handler-version cutover & receipt rollback ──
  const m4bExamUpgrade = await transaction((tx) =>
    changeInstalledRelease(tx, {
      workspaceId,
      installationId: examPrep.id,
      expectedVersion: "1.12.0",
      version: "1.17.0",
    })
  )
  assert.equal(m4bExamUpgrade.previousVersion, "1.12.0")
  assert.equal(m4bExamUpgrade.version, "1.17.0")

  const m4bMockUpgrade = await transaction((tx) =>
    changeInstalledRelease(tx, {
      workspaceId,
      installationId: installed.id,
      expectedVersion: "1.4.0",
      version: "1.12.0",
    })
  )
  assert.equal(m4bMockUpgrade.previousVersion, "1.4.0")
  assert.equal(m4bMockUpgrade.version, "1.12.0")

  const m4bMockRollback = await transaction((tx) =>
    changeInstalledRelease(tx, {
      workspaceId,
      installationId: installed.id,
      receiptId: m4bMockUpgrade.receiptId,
    })
  )
  assert.equal(m4bMockRollback.version, "1.4.0")

  const m4bExamRollback = await transaction((tx) =>
    changeInstalledRelease(tx, {
      workspaceId,
      installationId: examPrep.id,
      receiptId: m4bExamUpgrade.receiptId,
    })
  )
  assert.equal(m4bExamRollback.version, "1.12.0")

  console.log(
    "PASS live MCP, immutable staging, metadata rejection, concurrent CAS activation, inactive recovery, community and cross-credential replay, transactional revocation, idempotency contention, timed attempts, grading, receipt rollback, Phase 2A capability/parity, Phase 2B mock-tests@1.5.0, Phase 2C exam-prep@1.13.0 authoring, and Milestone 4B 1.17.0/1.12.0 consolidated defaults + cross-handler-version cutover checks."
  )
} finally {
  await prisma.$disconnect()
}
