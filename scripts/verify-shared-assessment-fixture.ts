import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { chromium } from "playwright"
import { z } from "zod"
import {
  getBrowserTestConfig,
  requireBrowserMutationOptIn,
} from "./lib/browser-test-config"
import type { McpToolCallResult } from "../lib/mcp/contracts"

async function main() {
  const { baseUrl, email, password, workspaceSlug } = getBrowserTestConfig()
  requireBrowserMutationOptIn()
  assert.match(baseUrl, /^http:\/\/127\.0\.0\.1:32\d{2}$/)
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:55421")
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const database = new URL(process.env[key] ?? "postgresql://invalid")
    assert.equal(database.host, "127.0.0.1:55432")
    assert.equal(database.pathname, "/character_arc_fixture")
  }
  const secret = process.env.ASSESSMENT_WORKER_SECRET
  assert.ok(
    secret && secret.length >= 32,
    "Pass the loopback worker secret in the environment"
  )
  const { prisma } = await import("../lib/prisma")
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 900 },
    })
    await page.goto(`${baseUrl}/login`)
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    await page.waitForURL(/\/workspace/)
    await page.goto(`${baseUrl}/workspace/${workspaceSlug}`)
    const navigation = page.getByRole("navigation", {
      name: "Workspace navigation",
    })
    for (const label of ["Exam Prep", "Assessments"])
      await navigation
        .getByText(label, { exact: true })
        .waitFor({ state: "attached" })
    assert.equal(
      await navigation.getByText("Tool catalog", { exact: true }).count(),
      0
    )
    const workspace = await prisma.workspace.findUniqueOrThrow({
      where: { slug: workspaceSlug },
    })
    const candidateId = workspace.createdById!
    const stamp = randomUUID()
    const title = `Shared practice ${stamp.slice(0, 8)}`
    const privateExplanation = `Author-only synthetic solution ${stamp}`
    const source = await prisma.$transaction(async (tx) => {
      const owner = await tx.profile.create({
        data: { id: randomUUID(), displayName: "Fixture author" },
      })
      const author = await tx.workspace.create({
        data: {
          name: "Fixture organizer",
          kind: "SHARED",
          slug: `organizer-${stamp}`,
          createdById: owner.id,
        },
      })
      const installation = await tx.toolInstallation.findFirstOrThrow({
        where: {
          workspaceId: workspace.id,
          toolDefinition: { key: "core.mock-tests" },
        },
      })
      const authorInstall = await tx.toolInstallation.create({
        data: {
          workspaceId: author.id,
          toolDefinitionId: installation.toolDefinitionId,
          toolReleaseId: installation.toolReleaseId,
        },
      })
      const type = await tx.blockType.findFirstOrThrow({
        where: { key: "mock-tests.assessment" },
      })
      const paper = await tx.block.create({
        data: {
          workspaceId: author.id,
          originToolInstallationId: authorInstall.id,
          blockTypeId: type.id,
          createdById: owner.id,
          title,
          slug: "shared-fixture",
          allowAgentAccess: true,
        },
      })
      const question = await tx.question.create({
        data: {
          workspaceId: author.id,
          authoredById: owner.id,
          status: "PUBLISHED",
          kind: "NUMERIC",
          stem: "<p>How many days are in a week?</p>",
          solution: {
            create: {
              workspaceId: author.id,
              numericAnswer: 7,
              explanation: privateExplanation,
            },
          },
        },
      })
      await tx.assessment.create({
        data: {
          workspaceId: author.id,
          blockId: paper.id,
          durationMinutes: 10,
          status: "PUBLISHED",
          publishedAt: new Date(),
          blueprint: { visibility: "unlisted", allowCloning: false },
        },
      })
      await tx.assessmentQuestion.create({
        data: {
          workspaceId: author.id,
          assessmentId: paper.id,
          questionId: question.id,
          position: 0,
        },
      })
      return { paper: paper.id, question: question.id, author }
    })
    const share = `${baseUrl}/assessments/share/${source.paper}`
    await page.goto(share)
    await page.getByRole("button", { name: "Take Mock Test" }).click()
    await page.waitForURL(/\/assessments\/[0-9a-f-]{36}$/)
    const attemptId = new URL(page.url()).pathname.split("/").at(-1)!
    await page
      .getByText("How many days are in a week?", { exact: true })
      .waitFor()
    assert.ok(!(await page.content()).includes(privateExplanation))
    const attempt = await prisma.attempt.findUniqueOrThrow({
      where: { id: attemptId },
    })
    assert.equal(attempt.workspaceId, workspace.id)
    assert.equal(attempt.userId, candidateId)
    assert.equal(attempt.showOnLeaderboard, false)
    assert.equal(
      await prisma.workspaceMember.count({
        where: { workspaceId: source.author.id, userId: candidateId },
      }),
      0
    )

    const auth = await fetch(
      "http://127.0.0.1:55421/auth/v1/token?grant_type=password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      }
    )
    assert.equal(auth.status, 200)
    const { access_token: token } = z
      .object({ access_token: z.string() })
      .parse(await auth.json())
    const called = async (action: string, args: Record<string, unknown>) => {
      const reply = await fetch(`${baseUrl}/api/mcp`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "x-workspace-id": workspace.id,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: `core_mock_tests__${action}`, arguments: args },
        }),
      })
      assert.equal(reply.status, 200)
      return ((await reply.json()) as { result: McpToolCallResult }).result
    }
    const resumed = await called("attempt_create", {
      assessmentId: source.paper,
      community: true,
      _idempotencyKey: randomUUID(),
    })
    assert.equal(resumed.structuredContent?.status, "succeeded")
    assert.equal(
      z
        .object({ attempt: z.object({ id: z.string() }) })
        .parse(resumed.structuredContent?.data).attempt.id,
      attemptId
    )
    assert.equal(
      (
        await called("attempt_record_answer", {
          attemptId,
          questionId: source.question,
          answerText: "7",
          _idempotencyKey: randomUUID(),
        })
      ).isError,
      true
    )
    assert.equal(
      (
        await called("attempt_record_answer", {
          attemptId,
          questionId: source.question,
          answerText: "7",
          expectedRevision: 0,
          _idempotencyKey: randomUUID(),
        })
      ).isError,
      false
    )
    assert.equal(
      (
        await called("attempt_record_answer", {
          attemptId,
          questionId: source.question,
          answerText: "8",
          expectedRevision: 0,
          _idempotencyKey: randomUUID(),
        })
      ).isError,
      true
    )
    assert.equal(
      (
        await called("attempt_submit", {
          attemptId,
          _idempotencyKey: randomUUID(),
        })
      ).isError,
      true
    )

    await prisma.workspaceMember.create({
      data: {
        workspaceId: source.author.id,
        userId: candidateId,
        role: "VIEWER",
      },
    })
    for (const path of [
      "questions",
      `questions/${source.question}/edit`,
      `${source.paper}/edit`,
    ]) {
      const denied = await page.goto(
        `${baseUrl}/workspace/${source.author.slug}/assessments/${path}`
      )
      assert.ok(
        denied &&
          ((await page.content()).includes("404") || denied.status() === 404)
      )
      assert.ok(!(await page.content()).includes(privateExplanation))
    }
    const receipt = await called("attempt_submit", {
      attemptId,
      expectedAnswerRevision: 1,
      _idempotencyKey: randomUUID(),
    })
    assert.equal(receipt.structuredContent?.status, "succeeded")

    const workerUrl = `${baseUrl}/api/internal/assessment-worker`
    assert.equal(
      (
        await fetch(workerUrl, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        })
      ).status,
      404
    )
    assert.equal((await fetch(workerUrl)).status, 404)
    const headers = { Authorization: `Bearer ${secret}` }
    const work = await Promise.all([
      fetch(workerUrl, { method: "POST", headers }),
      fetch(workerUrl, { method: "POST", headers }),
    ])
    for (const response of work) assert.equal(response.status, 200)
    assert.equal((await fetch(workerUrl, { headers })).status, 200)
    const grade = await prisma.attempt.findUniqueOrThrow({
      where: { id: attemptId },
      include: {
        gradingJob: true,
        _count: { select: { progressEvidence: true } },
      },
    })
    assert.equal(grade.status, "EVALUATED")
    assert.equal(grade.score?.toNumber(), 1)
    assert.equal(grade.gradingJob?.status, "COMPLETE")
    assert.equal(grade._count.progressEvidence, 0)
    const mcpAnalysis = await called("attempt_get_analysis", { attemptId })
    assert.equal(mcpAnalysis.structuredContent?.status, "succeeded")
    assert.ok(!JSON.stringify(mcpAnalysis).includes(privateExplanation))
    await page.goto(
      `${baseUrl}/workspace/${workspaceSlug}/assessments/attempts/${attemptId}/analysis`
    )
    await page.getByRole("heading", { name: title, exact: true }).waitFor()
    assert.ok(!(await page.content()).includes(privateExplanation))
    const started = await called("attempt_create", {
      assessmentId: source.paper,
      community: true,
      _idempotencyKey: randomUUID(),
    })
    const expiredId = z
      .object({ attempt: z.object({ id: z.string() }) })
      .parse(started.structuredContent?.data).attempt.id
    await prisma.attempt.update({
      where: { id: expiredId },
      data: { deadlineAt: new Date(Date.now() - 1_000) },
    })
    const sweep = await fetch(workerUrl, { method: "POST", headers })
    assert.equal(sweep.status, 200)
    assert.ok(
      z.object({ expiredAttempts: z.number() }).parse(await sweep.json())
        .expiredAttempts >= 1
    )
    const expired = await prisma.assessmentGradingJob.findUniqueOrThrow({
      where: { attemptId: expiredId },
    })
    assert.ok(expired.autoSubmitted && expired.status === "COMPLETE")
    console.log(
      "PASS native learning navigation, candidate-owned shared start and resume, revision fences, authoring denial, protected worker, scoped grade and solution redaction"
    )
  } finally {
    await browser.close()
    await prisma.$disconnect()
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.stack : "Fixture verification failed"
  )
  process.exitCode = 1
})
