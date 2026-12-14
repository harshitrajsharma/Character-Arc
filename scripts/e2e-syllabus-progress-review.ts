import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { chromium, type Page, type Request } from "playwright"
import type { PrismaClient } from "../generated/prisma/client"
import {
  getBrowserTestConfig,
  requireBrowserMutationOptIn,
} from "./lib/browser-test-config"

let phase = "fixture setup"

function isAction(request: Request) {
  return (
    request.method() === "POST" && Boolean(request.headers()["next-action"])
  )
}

async function createSyllabusFixture(
  prisma: PrismaClient,
  workspaceSlug: string
) {
  return prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.findUniqueOrThrow({
      where: { slug: workspaceSlug },
      select: { id: true, createdById: true },
    })
    const workspaceId = workspace.id
    const installation = await tx.toolInstallation.findFirstOrThrow({
      where: {
        workspaceId,
        status: "ACTIVE",
        toolDefinition: { key: "core.exam-prep" },
      },
      select: { id: true },
    })
    const idSuffix = randomUUID()
    const [exam, subject, chapter, topic] = await Promise.all(
      (["exam", "subject", "chapter", "topic"] as const).map(async (kind) => {
        const blockType = await tx.blockType.findUniqueOrThrow({
          where: { key: `exam-prep.${kind}` },
          select: { id: true },
        })
        return tx.block.create({
          data: {
            workspaceId,
            createdById: workspace.createdById,
            originToolInstallationId: installation.id,
            blockTypeId: blockType.id,
            title: `Checklist fixture ${kind}`,
            slug: `checklist-fixture-${kind}-${idSuffix}`,
            visibility: "WORKSPACE",
          },
          select: { id: true, title: true },
        })
      })
    )
    await tx.examBlock.create({ data: { workspaceId, blockId: exam.id } })
    await tx.subjectBlock.create({ data: { workspaceId, blockId: subject.id } })
    await tx.chapterBlock.create({ data: { workspaceId, blockId: chapter.id } })
    await tx.topicBlock.create({ data: { workspaceId, blockId: topic.id } })
    const edges = [
      {
        key: "exam-prep.exam-has-subject",
        fromBlockId: exam.id,
        toBlockId: subject.id,
      },
      {
        key: "exam-prep.subject-has-chapter",
        fromBlockId: subject.id,
        toBlockId: chapter.id,
      },
      {
        key: "exam-prep.chapter-has-topic",
        fromBlockId: chapter.id,
        toBlockId: topic.id,
      },
    ]
    for (const { key, fromBlockId, toBlockId } of edges) {
      const relationType = await tx.blockRelationType.findUniqueOrThrow({
        where: { key },
        select: { id: true },
      })
      const relation = await tx.blockRelation.create({
        data: {
          workspaceId,
          fromBlockId,
          toBlockId,
          relationTypeId: relationType.id,
        },
        select: { id: true },
      })
      if (key === "exam-prep.exam-has-subject") {
        await tx.examSubjectConfig.create({
          data: { workspaceId, relationId: relation.id },
        })
      }
    }
    return { workspaceId, exam, subject, chapter, topic }
  })
}

async function review() {
  const { baseUrl, email, password, workspaceSlug } = getBrowserTestConfig()
  requireBrowserMutationOptIn()
  assert.match(
    new URL(baseUrl).origin,
    /^http:\/\/127\.0\.0\.1:(?:3000|32[0-9]{2})$/,
    "Use the loopback fixture app"
  )
  const authOrigin = "http://127.0.0.1:55421"
  assert.equal(
    process.env.NEXT_PUBLIC_SUPABASE_URL === authOrigin,
    true,
    "Use the loopback fixture auth service"
  )
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const database = new URL(process.env[key] ?? "postgresql://invalid")
    assert.equal(
      database.protocol === "postgresql:" &&
        database.host === "127.0.0.1:55432" &&
        database.pathname === "/character_arc_fixture",
      true,
      `Use the loopback fixture for ${key}`
    )
  }
  const { prisma } = await import("../lib/prisma")
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  })
  let fixture: Awaited<ReturnType<typeof createSyllabusFixture>> | undefined
  try {
    fixture = await createSyllabusFixture(prisma, workspaceSlug)
    const { exam, subject, chapter, topic } = fixture
    const path = `/workspace/${workspaceSlug}/exam-prep/${exam.id}/subjects/${subject.id}`
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    })
    const allowed = new Set([new URL(baseUrl).origin, authOrigin])
    await context.route("**/*", (route) =>
      allowed.has(new URL(route.request().url()).origin)
        ? route.continue()
        : route.abort()
    )
    const page = await context.newPage()
    // Set the fixture's chapter preference before each document hydrates.
    // Clicking the server-rendered collapsed state on reload can close an
    // already-restored chapter before its checkbox becomes visible.
    await page.addInitScript((chapterId) => {
      localStorage.setItem(`exam-prep:chapter:${chapterId}:collapsed`, "false")
    }, chapter.id)
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.name))
    await page.goto(`${baseUrl}/login`)
    await page.getByLabel("Email", { exact: true }).fill(email)
    await page.getByLabel("Password", { exact: true }).fill(password)
    await page.getByRole("button", { name: "Sign in" }).click()
    await page.waitForURL((url) => url.pathname !== "/login")
    await page.goto(`${baseUrl}${path}`)

    const checkbox = page
      .getByRole("checkbox", {
        name: `Mark ${topic.title} as learned`,
        exact: true,
      })
      .first()
    const waitForTopic = () => checkbox.waitFor()
    const checked = (expected: boolean) =>
      waitForCheck(page, checkbox, expected)
    const subjectRoute = (url: URL) => url.pathname === path
    const requestForPage = (request: Request) =>
      subjectRoute(new URL(request.url())) && isAction(request)
    const bytes: number[] = []
    const feedback: number[] = []
    const acknowledged: number[] = []
    let invalidated = 0
    phase = "desktop checklist save"
    await waitForTopic()
    assert.equal(await checkbox.getAttribute("aria-checked"), "false")

    // A warm-up pair followed by three measured learn/unlearn pairs restores the selected topic.
    for (let i = 0; i < 8; i++) {
      const response = page.waitForResponse((result) =>
        requestForPage(result.request())
      )
      const start = performance.now()
      await checkbox.click()
      await checked(i % 2 === 0)
      const visible = performance.now() - start
      const confirmed = await response
      assert.ok(confirmed.ok())
      const { responseBodySize } = await confirmed.request().sizes()
      if (i < 2) continue
      feedback.push(visible)
      acknowledged.push(performance.now() - start)
      bytes.push(responseBodySize)
      if (confirmed.headers()["x-action-revalidated"]) invalidated++
    }
    const baseline = process.env.SYLLABUS_REVIEW_BASELINE === "1"
    if (!baseline) {
      assert.equal(
        invalidated,
        0,
        "Checklist writes should not invalidate a route"
      )
      phase = "mobile rapid checklist changes"
      await page.setViewportSize({ width: 390, height: 844 })
      await waitForTopic()
      const firstRequest = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      let delayedWrites = 0
      await page.route(subjectRoute, async (route) => {
        if (requestForPage(route.request())) {
          delayedWrites++
          firstRequest.resolve()
          await release.promise
        }
        await route.continue()
      })
      const delayedResponse = page.waitForResponse((result) =>
        requestForPage(result.request())
      )
      try {
        await checkbox.click()
        await firstRequest.promise
        await checked(true)
        await checkbox.click()
        await checked(false)
        await checkbox.click()
        await checked(true)
      } finally {
        release.resolve()
      }
      assert.ok((await delayedResponse).ok())
      await page
        .locator(`[id="topic-saving-${topic.id}"]`)
        .filter({ hasText: "Saving…" })
        .waitFor({ state: "hidden" })
      assert.equal(delayedWrites, 1)
      await page.unroute(subjectRoute)

      phase = "mobile failed save and reload"
      await page.route(subjectRoute, async (route) => {
        if (requestForPage(route.request())) await route.abort("failed")
        else await route.continue()
      })
      await checkbox.click()
      await page
        .getByText(
          "Reload to confirm the saved value if your connection was interrupted."
        )
        .waitFor()
      await checked(true)
      await page.unroute(subjectRoute)
      await page.reload()
      await waitForTopic()
      await checked(true)

      const restoreResponse = page.waitForResponse((result) =>
        requestForPage(result.request())
      )
      await checkbox.click()
      assert.ok((await restoreResponse).ok())
      await checked(false)
      await page.reload()
      await waitForTopic()
      await checked(false)
    }
    assert.deepEqual(errors, [])
    console.log(
      JSON.stringify({
        baseline,
        samples: bytes.length,
        feedbackMs: median(feedback),
        responseMs: median(acknowledged),
        bodyBytes: median(bytes),
        invalidated,
      })
    )
  } finally {
    try {
      await browser.close()
      if (fixture) {
        const { workspaceId, exam, subject, chapter, topic } = fixture
        await prisma.block.deleteMany({
          where: {
            workspaceId,
            id: { in: [exam.id, subject.id, chapter.id, topic.id] },
          },
        })
      }
    } finally {
      await prisma.$disconnect()
    }
  }
}

async function waitForCheck(
  page: Page,
  checkbox: ReturnType<Page["getByRole"]>,
  expected: boolean
) {
  const handle = await checkbox.elementHandle()
  assert.ok(handle)
  await page.waitForFunction(
    ([element, checked]) => element?.getAttribute("aria-checked") === checked,
    [handle, String(expected)] as const
  )
  await handle.dispose()
}

function median(samples: number[]) {
  const order = [...samples].sort((left, right) => left - right)
  const center = Math.floor(order.length / 2)
  return Math.round((order[center - 1] + order[center]) / 2)
}

review().catch((error: unknown) => {
  console.error(`Checklist review failed during ${phase}.`)
  console.error(
    error instanceof Error ? error.message : "Syllabus review failed"
  )
  process.exitCode = 1
})
