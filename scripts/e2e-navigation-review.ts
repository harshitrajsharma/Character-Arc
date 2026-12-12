import assert from "node:assert/strict"
import { mkdir } from "node:fs/promises"
import { chromium } from "playwright"
import { workspaceRoutes } from "../lib/routes/workspace-tools"
import { getBrowserTestConfig } from "./lib/browser-test-config"

const { baseUrl, workspaceSlug, email, password } = getBrowserTestConfig()
const home = workspaceRoutes.home(workspaceSlug)
const assessments = workspaceRoutes.mockTests.home(workspaceSlug)
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
})

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(60_000)
  const exceptions: string[] = []
  page.on("pageerror", (error) => exceptions.push(error.name))
  await page.goto(`${baseUrl}/login`)
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL((url) => url.pathname === home)
  await page.getByRole("heading", { name: "Workspace", exact: true }).waitFor()
  const dayProgress = page.locator(
    '[role="progressbar"][aria-label="Current day progress"]'
  )
  const sweep = dayProgress.locator(".day-progress-sweep")
  await sweep.waitFor()
  assert.equal(
    await sweep.evaluate((element) => getComputedStyle(element).animationName),
    "day-progress-sweep"
  )
  const label = dayProgress.getByText("Current day progress", { exact: true })
  assert.equal(
    await label.evaluate((element) => getComputedStyle(element).opacity),
    "0"
  )
  await dayProgress.hover()
  await page.waitForFunction(() =>
    Array.from(
      document.querySelectorAll('[aria-label="Current day progress"] span')
    ).some(
      (element) =>
        element.textContent === "Current day progress" &&
        getComputedStyle(element).opacity === "1"
    )
  )
  await page.mouse.move(0, 0)
  await mkdir("scratch", { recursive: true })

  const sidebar = page.locator('[data-slot="sidebar"][data-state]').first()
  if ((await sidebar.getAttribute("data-state")) === "collapsed") {
    await sidebar.locator('[data-slot="sidebar-trigger"]').click()
  }
  await page.reload()
  await page.getByRole("heading", { name: "Workspace", exact: true }).waitFor()
  assert.equal(await sidebar.getAttribute("data-state"), "expanded")
  await page.screenshot({ path: "scratch/mission-workspace-desktop.png" })

  const sidebarNavigation = page.getByRole("navigation", {
    name: "Workspace navigation",
  })
  await sidebar.locator('[data-slot="sidebar-trigger"]').click()
  assert.equal(await sidebar.getAttribute("data-state"), "collapsed")
  await sidebarNavigation
    .getByRole("link", { name: "Assessments", exact: true })
    .click()
  await page.waitForURL((url) => url.pathname === assessments)
  await sidebar.locator('[data-slot="sidebar-trigger"]').click()

  await page.goto(
    `${baseUrl}${workspaceRoutes.mockTests.questions(workspaceSlug)}`
  )
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" })
  const assessmentCrumb = breadcrumb.getByRole("link", {
    name: "Assessments",
    exact: true,
  })
  await assessmentCrumb.evaluate((element) => {
    element.closest("li")?.setAttribute("data-review-retained", "true")
  })
  await assessmentCrumb.click()
  await page.waitForURL((url) => url.pathname === assessments)
  const current = breadcrumb.locator('[aria-current="page"]')
  await current.filter({ hasText: "Assessments" }).waitFor()
  assert.equal(await current.count(), 1)
  assert.equal(
    await current.evaluate((element) =>
      element.closest("li")?.getAttribute("data-review-retained")
    ),
    "true"
  )

  await page.getByRole("tab", { name: "Community", exact: true }).click()
  await page.waitForURL((url) => url.searchParams.get("tab") === "community")
  const community = sidebarNavigation.getByRole("link", {
    name: "Community",
    exact: true,
  })
  await community.and(page.locator('[aria-current="page"]')).waitFor()
  await page.getByRole("tab", { name: "Attempts", exact: true }).click()
  await page.waitForURL((url) => url.searchParams.get("tab") === "attempts")
  await page
    .getByRole("heading", { name: "Attempt history", exact: true })
    .waitFor()
  await page.goBack()
  await community.and(page.locator('[aria-current="page"]')).waitFor()
  await page.goForward()
  await page
    .getByRole("heading", { name: "Attempt history", exact: true })
    .waitFor()

  const examId = process.env.E2E_NAVIGATION_EXAM_ID
  if (examId) {
    await page.goto(
      `${baseUrl}${workspaceRoutes.examPrep.exam(workspaceSlug, examId)}`
    )
    await current.filter({ hasText: "Mission navigation -" }).waitFor()
    const label = await current.getAttribute("title")
    assert.ok(label && label.length > 60)
    assert.equal(await current.count(), 1)
    assert.ok(
      await current
        .locator("span")
        .evaluate((element) => element.scrollWidth > element.clientWidth)
    )
    await page.screenshot({ path: "scratch/mission-breadcrumb-desktop.png" })

    const subjectId = process.env.E2E_NAVIGATION_SUBJECT_ID
    if (subjectId) {
      const subjectPath = workspaceRoutes.examPrep.subject(
        workspaceSlug,
        examId,
        subjectId
      )
      const subjectLink = page
        .locator(`a[href="${subjectPath}"]:visible`)
        .first()
      await subjectLink.click()
      await page.waitForURL((url) => url.pathname === subjectPath)
      await current
        .filter({ hasText: "Mechanics navigation fixture" })
        .waitFor()
      await page.goBack()
      await current.filter({ hasText: "Mission navigation -" }).waitFor()
    }
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(`${baseUrl}${home}`)
  await page.getByRole("heading", { name: "Workspace", exact: true }).waitFor()
  assert.equal(
    await sweep.evaluate((element) => getComputedStyle(element).display),
    "none"
  )
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  )
  await page.screenshot({ path: "scratch/mission-workspace-mobile.png" })
  await page.getByRole("button", { name: "Open more menu" }).click()
  await page.getByRole("navigation", { name: "Assessment library" }).waitFor()
  assert.deepEqual(exceptions, [])
  console.log(
    "PASS workspace, top-bar motion, sidebar persistence, retained breadcrumb, tab history and mobile navigation"
  )
} finally {
  await browser.close()
}
