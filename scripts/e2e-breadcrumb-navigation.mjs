import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { chromium } from "playwright"
import { getBrowserTestConfig } from "./lib/browser-test-config.ts"
import { workspaceRoutes } from "../lib/routes/workspace-tools.ts"

const { baseUrl, email, password, workspaceSlug } = getBrowserTestConfig()
const [paperId, attemptId, examId, subjectId, otherWorkspace] =
  process.argv.slice(2)
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
assert.ok(
  [paperId, attemptId, examId, subjectId].every((id) => uuid.test(id ?? "")),
  "Supply a published paper, an evaluated attempt, an exam and a linked subject UUID."
)
const output =
  process.env.E2E_BREADCRUMB_OUTPUT ?? "scratch/breadcrumb-regression"
await mkdir(output, { recursive: true })
const home = workspaceRoutes.home(workspaceSlug)
const paper = workspaceRoutes.mockTests.detail(workspaceSlug, paperId)
const analysis = workspaceRoutes.mockTests.analysis(workspaceSlug, attemptId)
const builder = workspaceRoutes.mockTests.edit(workspaceSlug, paperId)
const library = workspaceRoutes.mockTests.home(workspaceSlug)
const bank = workspaceRoutes.mockTests.questions(workspaceSlug)
const exam = workspaceRoutes.examPrep.exam(workspaceSlug, examId)
const subject = workspaceRoutes.examPrep.subject(
  workspaceSlug,
  examId,
  subjectId
)
const examPrep = workspaceRoutes.examPrep.home(workspaceSlug)
const missing = workspaceRoutes.mockTests.detail(
  workspaceSlug,
  "7ea7a7b0-b5a7-4001-b000-555555555555"
)
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
})
const evidence = []
const errors = []

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(20_000)
  page.on("pageerror", (error) => errors.push(error.name))
  await page.addInitScript(() => {
    let active = false
    let frames = []
    let sequence = 0
    const identities = new WeakMap()
    const idOf = (node) => {
      if (!identities.has(node)) identities.set(node, ++sequence)
      return identities.get(node)
    }
    function capture() {
      const nav = document.querySelector('nav[aria-label="Breadcrumb"]')
      return {
        t: Math.round(performance.now()),
        path: location.pathname,
        phase: nav?.dataset.breadcrumbPhase,
        width: nav?.getBoundingClientRect().width ?? 0,
        segments: Array.from(nav?.querySelectorAll("ol > li") ?? []).map(
          (item) => {
            const label = item.querySelector("[title]")
            const rect = label?.getBoundingClientRect()
            return {
              title: label?.getAttribute("title"),
              identity: idOf(item),
              labelIdentity: label && idOf(label),
              left: rect?.left,
              right: rect?.right,
              current: label?.getAttribute("aria-current") === "page",
            }
          }
        ),
      }
    }
    function sample() {
      if (active) frames.push(capture())
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    window.breadcrumbProbe = {
      start() {
        frames = [capture()]
        active = true
      },
      end() {
        active = false
        return [...frames, capture()]
      },
    }
  })
  await page.goto(baseUrl + "/login")
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL((url) => url.pathname === home)
  const nav = page.getByRole("navigation", { name: "Breadcrumb" })
  const current = nav.locator('[aria-current="page"]')
  const open = async (path) => {
    await page.goto(baseUrl + path, { waitUntil: "domcontentloaded" })
    await current.waitFor()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await page.waitForTimeout(230)
    return current.innerText()
  }
  const visibleLink = (path) =>
    page.locator(`a[href="${path}"]:visible`).first()
  const waitForCommitted = async (path, label) => {
    await page.waitForURL((url) => url.pathname === path)
    await current.getByText(label, { exact: true }).waitFor()
  }

  async function capture(scenario, action, check) {
    await page.evaluate(() => window.breadcrumbProbe.start())
    try {
      await action()
      await check()
      await page.waitForTimeout(230)
    } finally {
      const frames = await page.evaluate(() => window.breadcrumbProbe.end())
      evidence.push({ scenario, frames })
    }
    return evidence.at(-1).frames
  }

  async function transition(scenario, action, path, label, common) {
    const frames = await capture(scenario, action, () =>
      waitForCommitted(path, label)
    )
    const start = frames[0]
    const end = frames.at(-1)
    const signatures = new Set(
      [start, end].map((frame) =>
        frame.segments.map((segment) => segment.title).join(" › ")
      )
    )
    for (const frame of frames) {
      assert.ok(
        signatures.has(
          frame.segments.map((segment) => segment.title).join(" › ")
        ),
        scenario + " rendered an intermediate trail"
      )
      assert.ok(
        frame.width + 2 >= Math.min(start.width, end.width),
        scenario + " collapsed below both valid widths"
      )
      assert.ok(
        frame.width <= Math.max(start.width, end.width) + 2,
        scenario + " grew beyond both valid widths"
      )
      assert.deepEqual(
        frame.segments
          .slice(0, common)
          .map(({ identity, labelIdentity }) => [identity, labelIdentity]),
        start.segments
          .slice(0, common)
          .map(({ identity, labelIdentity }) => [identity, labelIdentity]),
        scenario + " remounted a shared ancestor"
      )
      frame.segments.slice(1).forEach((segment, index) => {
        assert.ok(
          segment.left + 1 >= frame.segments[index].right,
          scenario + " overlapped adjacent labels"
        )
      })
    }
    if (scenario === "slow analysis") {
      assert.ok(
        frames.some(
          (frame) =>
            frame.path === start.path &&
            frame.phase === "anticipated" &&
            frame.segments.at(-1)?.title === label
        ),
        "A known result did not present its destination before the URL committed"
      )
    }
    console.log(`PASS ${scenario} (${frames.length} frames)`)
  }

  const paperTitle = await open(paper)
  const review = page.getByRole("link", {
    name: "Review latest result",
    exact: true,
  })
  const paperCrumb = nav.getByRole("link", { name: paperTitle, exact: true })
  await transition(
    "paper to analysis",
    () => review.click(),
    analysis,
    "Analysis",
    3
  )
  await transition(
    "analysis to paper",
    () => paperCrumb.click(),
    paper,
    paperTitle,
    3
  )
  await transition("history back", () => page.goBack(), analysis, "Analysis", 3)
  await transition(
    "history forward",
    () => page.goForward(),
    paper,
    paperTitle,
    3
  )

  await page.route("**/*", async (route) => {
    const request = route.request()
    if (request.headers().rsc && !request.headers()["next-router-prefetch"]) {
      const pathname = new URL(request.url()).pathname
      await new Promise((resolve) =>
        setTimeout(resolve, pathname === analysis ? 1_150 : 650)
      )
    }
    await route.continue()
  })
  await open(paper)
  await transition(
    "slow analysis",
    () => review.click(),
    analysis,
    "Analysis",
    3
  )
  await transition(
    "slow paper return",
    () => paperCrumb.click(),
    paper,
    paperTitle,
    3
  )
  await transition(
    "slow authoring",
    () => visibleLink(builder).click(),
    builder,
    paperTitle,
    3
  )
  await transition(
    "authoring return",
    () =>
      nav
        .getByRole("link", { name: "Back to Assessment", exact: true })
        .click(),
    paper,
    paperTitle,
    3
  )

  const examTitle = await open(exam)
  const subjectTitle = await open(subject)
  await open(exam)
  await transition(
    "exam to subject",
    () => visibleLink(subject).click(),
    subject,
    subjectTitle,
    3
  )
  await transition(
    "subject to exam",
    () => nav.getByRole("link", { name: examTitle, exact: true }).click(),
    exam,
    examTitle,
    3
  )
  await transition(
    "exam to overview",
    () => nav.getByRole("link", { name: "Exam Prep", exact: true }).click(),
    examPrep,
    "Exam Prep",
    2
  )
  await transition(
    "overview to exam",
    () => visibleLink(exam).click(),
    exam,
    examTitle,
    2
  )

  await open(bank)
  await transition(
    "question bank to assessments",
    () => nav.getByRole("link", { name: "Assessments", exact: true }).click(),
    library,
    "Assessments",
    2
  )

  await page.emulateMedia({ reducedMotion: "reduce" })
  await open(paper)
  await transition(
    "reduced-motion analysis",
    () => review.click(),
    analysis,
    "Analysis",
    3
  )
  await transition(
    "reduced-motion return",
    () => paperCrumb.click(),
    paper,
    paperTitle,
    3
  )
  await page.emulateMedia({ reducedMotion: "no-preference" })

  await open(paper)
  const rapid = await capture(
    "out-of-order Review and Edit",
    () =>
      page.evaluate(
        ({ target }) => {
          const review = document.querySelector(
            'a[aria-label="Review latest result"]'
          )
          const edit = [...document.querySelectorAll("main a[href]")].find(
            (link) => link.pathname === target
          )
          if (!review || !edit) throw new Error("Missing fixture links")
          review.click()
          setTimeout(() => edit.click(), 50)
        },
        { target: builder }
      ),
    () => waitForCommitted(builder, paperTitle)
  )
  assert.ok(
    !rapid.some(
      (frame) => frame.path === analysis && frame.phase === "resolved"
    )
  )
  await page.waitForTimeout(1200)
  await waitForCommitted(builder, paperTitle)
  console.log(
    "PASS latest rapid navigation survives a delayed earlier response"
  )

  await open(analysis)
  await page.reload()
  await waitForCommitted(analysis, "Analysis")

  await page.evaluate((path) => window.next.router.push(path), missing)
  await page.waitForURL((url) => url.pathname === missing)
  await nav
    .locator('[role="status"]')
    .or(page.getByText("Unavailable", { exact: true }))
    .first()
    .waitFor()
  await page
    .getByRole("heading", { name: "Page not found", exact: true })
    .waitFor()
  await nav
    .locator('[data-breadcrumb-phase="unavailable"]')
    .or(nav.filter({ hasText: "Unavailable" }))
    .waitFor()
  assert.equal(await current.count(), 0)
  assert.equal(await nav.getByText(paperTitle, { exact: true }).count(), 0)
  await page.goBack()
  await waitForCommitted(analysis, "Analysis")
  console.log(
    "PASS direct load, refresh, missing destination and Back recovery"
  )

  if (otherWorkspace) {
    const target = workspaceRoutes.home(otherWorkspace)
    const switched = await capture(
      "workspace switch",
      () => page.evaluate((path) => window.next.router.push(path), target),
      () => page.waitForURL((url) => url.pathname === target)
    )
    assert.ok(switched.some((frame) => frame.path === target))
    assert.ok(
      switched
        .filter((frame) => frame.path === target)
        .every((frame) =>
          frame.segments.every(
            ({ title }) => title !== paperTitle && title !== "Analysis"
          )
        )
    )
    await page.goBack()
    await waitForCommitted(analysis, "Analysis")
    console.log(
      "PASS workspace switch clears previous workspace breadcrumb labels"
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await writeFile(
    output + "/trace.json",
    JSON.stringify({ evidence, errors }, null, 2)
  )
  await browser.close()
}
