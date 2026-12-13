import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { chromium } from "playwright"
import { getBrowserTestConfig } from "./lib/browser-test-config.ts"
import { workspaceRoutes } from "../lib/routes/workspace-tools.ts"

const { baseUrl, email, password, workspaceSlug } = getBrowserTestConfig()
const [examId, subjectId, attemptId, paperId] = process.argv.slice(2)
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
assert.ok(
  [examId, subjectId, attemptId, paperId].every((id) => uuid.test(id ?? "")),
  "Supply an exam, its linked subject, an evaluated attempt, and an editable paper."
)

const home = workspaceRoutes.home(workspaceSlug)
const exam = workspaceRoutes.examPrep.exam(workspaceSlug, examId)
const subject = workspaceRoutes.examPrep.subject(
  workspaceSlug,
  examId,
  subjectId
)
const analysis = workspaceRoutes.mockTests.analysis(workspaceSlug, attemptId)
const builder = workspaceRoutes.mockTests.edit(workspaceSlug, paperId)
const output = process.env.E2E_FOUNDATIONS_OUTPUT ?? "scratch/ui-foundations"
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
})
const evidence = { examWidths: [], heatmap: [], glass: [], pageErrors: [] }

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.on("pageerror", (error) => evidence.pageErrors.push(error.name))
  const cdp = await context.newCDPSession(page)
  const screenshot = (name) =>
    page.screenshot({ path: `${output}/${name}.png`, animations: "disabled" })
  const open = (path) =>
    page.goto(baseUrl + path, { waitUntil: "domcontentloaded" })

  await page.addInitScript(() => {
    window.documentWidths = []
    const end = performance.now() + 3000
    const check = () => {
      if (document.body) {
        window.documentWidths.push(document.documentElement.scrollWidth)
      }
      if (performance.now() < end) requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  })
  await open("/login")
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL((url) => url.pathname === home)

  const sidebar = page.locator('[data-slot="sidebar"][data-state]')
  const toggle = sidebar.locator('[data-slot="sidebar-trigger"]')
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.click()

  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await open(exam)
    const rail = page.locator("#exam-recommendations-rail:visible")
    await rail.waitFor()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const widest = await page.evaluate(() =>
      Math.max(document.documentElement.scrollWidth, ...window.documentWidths)
    )
    assert.ok(
      widest <= width + 1,
      `Exam page overflowed at ${width}px: ${widest}px`
    )
    evidence.examWidths.push({ width, widest })
    const clockRows = await page
      .locator("[data-nav-clock] time > span:first-child")
      .evaluate((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return new Set(Array.from(range.getClientRects(), (rect) => rect.top))
          .size
      })
    assert.equal(clockRows, 1, `The toolbar clock wrapped at ${width}px`)
    if (width === 1440) {
      const checkRail = async () => {
        await rail.focus()
        await page.keyboard.press("Home")
        await page.waitForFunction(() => document.activeElement.scrollLeft <= 1)
        const firstInset = await rail.evaluate((el) => {
          const heading = document.querySelector(".exam-recommendation-heading")
          const first = el.querySelector("[data-recommendation-lane]")
          const inset = Number.parseFloat(getComputedStyle(heading).paddingLeft)
          return (
            first.getBoundingClientRect().left -
            heading.getBoundingClientRect().left -
            inset
          )
        })
        await page.keyboard.press("End")
        await page.waitForFunction(() => {
          const el = document.activeElement
          return el.scrollWidth - el.clientWidth - el.scrollLeft <= 1
        })
        const lastInset = await rail.evaluate((el) => {
          const heading = document.querySelector(".exam-recommendation-heading")
          const last = Array.from(
            el.querySelectorAll("[data-recommendation-lane]")
          ).at(-1)
          const inset = Number.parseFloat(
            getComputedStyle(heading).paddingRight
          )
          return (
            heading.getBoundingClientRect().right -
            inset -
            last.getBoundingClientRect().right
          )
        })
        assert.ok(Math.abs(firstInset) <= 1 && Math.abs(lastInset) <= 1)
        return { firstInset, lastInset }
      }
      const expanded = await checkRail()
      await toggle.click()
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-slot="sidebar-gap"]')
            .getBoundingClientRect().width <= 61
      )
      const collapsed = await checkRail()
      evidence.railAlignment = { expanded, collapsed }
      await toggle.click()
    }
    if (width === 768) {
      const widthOf = (slot) =>
        page
          .locator(`[data-slot="${slot}"]`)
          .evaluate((el) => Math.round(el.getBoundingClientRect().width))
      const before = await widthOf("sidebar-inset")
      assert.equal(before, 708)
      assert.equal(await toggle.getAttribute("aria-expanded"), "false")
      await toggle.click()
      await page.waitForFunction(
        () =>
          document
            .querySelector('[data-slot="sidebar-container"]')
            .getBoundingClientRect().width >= 250
      )
      assert.equal(await widthOf("sidebar-inset"), before)
      await page.keyboard.press("Escape")
      assert.equal(await toggle.getAttribute("aria-expanded"), "false")
      await screenshot("tablet-rail")
    }
    if (width === 390) {
      const enlarged = await page.evaluate(
        () =>
          new Promise((resolve) => {
            document.documentElement.style.fontSize = "200%"
            const widths = [document.documentElement.scrollWidth]
            function sample() {
              widths.push(document.documentElement.scrollWidth)
              if (widths.length === 12) resolve(Math.max(...widths))
              else requestAnimationFrame(sample)
            }
            requestAnimationFrame(sample)
          })
      )
      evidence.enlargedText = enlarged
      assert.ok(
        enlarged <= width + 1,
        `The enlarged-text exam page was ${enlarged}px wide`
      )
      const headerActionsFit = await page
        .locator("header.fixed button:visible")
        .evaluateAll((buttons) =>
          buttons.every((button) => {
            const rect = button.getBoundingClientRect()
            return rect.left >= 0 && rect.right <= innerWidth + 1
          })
        )
      assert.ok(
        headerActionsFit,
        "A toolbar action exceeded the enlarged-text viewport"
      )
      await screenshot("enlarged-text")
    }
  }
  console.log("Passed initial document bounds, tablet rail, and enlarged text")

  await page.setViewportSize({ width: 1440, height: 900 })
  await open(exam)
  const notification = page.getByRole("button", {
    name: "Notifications",
    exact: true,
  })
  const popup = page.locator('[data-slot="popover-content"]')
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme })
    await notification.focus()
    await page.keyboard.press("Enter")
    await popup.waitFor()
    const normal = await popup.evaluate(
      (el) => getComputedStyle(el, "::before").backdropFilter
    )
    assert.equal(normal, "blur(40px) saturate(1.5)")
    await screenshot(`notification-${theme}`)
    if (theme === "dark") {
      const initialScroll = await page.evaluate(() => scrollY)
      await page.mouse.move(750, 640)
      await page.mouse.wheel(0, 240)
      await page.waitForFunction((y) => scrollY > y, initialScroll)
      assert.ok(await popup.isVisible())
      await screenshot("notification-scrolled-backdrop")
    }
    await page.keyboard.press("Escape")
    await popup.waitFor({ state: "hidden" })
    assert.ok(
      await notification.evaluate((el) => el === document.activeElement)
    )
    evidence.glass.push({ theme, normal })
  }

  await cdp.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-reduced-transparency", value: "reduce" },
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  })
  await notification.click()
  await popup.waitFor()
  const reduced = await popup.evaluate((el) => ({
    popup: getComputedStyle(el, "::before").backdropFilter,
    header: getComputedStyle(document.querySelector("header.fixed"))
      .backdropFilter,
    background: getComputedStyle(el).backgroundColor,
    overlayAnimation: getComputedStyle(el).animationName,
    sidebarTransition: getComputedStyle(
      document.querySelector('[data-slot="sidebar-gap"]')
    ).transitionProperty,
  }))
  assert.equal(reduced.popup, "none")
  assert.equal(reduced.header, "none")
  assert.equal(reduced.overlayAnimation, "none")
  assert.equal(reduced.sidebarTransition, "none")
  evidence.glass.push(reduced)
  await screenshot("notification-reduced-transparency")
  await page.keyboard.press("Escape")
  await cdp.send("Emulation.setEmulatedMedia", { features: [] })

  await open(analysis)
  const heatmap = page.getByRole("button", {
    name: /^Question \d+: (Correct|Incorrect|Skipped)/,
  })
  await heatmap.first().waitFor()
  for (const theme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: theme })
    await page.waitForFunction(
      (dark) => document.documentElement.classList.contains("dark") === dark,
      theme === "dark"
    )
    const verdicts = await heatmap.evaluateAll((cells) => {
      const canvas = document.createElement("canvas")
      canvas.width = canvas.height = 1
      const ctx = canvas.getContext("2d", { willReadFrequently: true })
      const luminance = (color) => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 1, 1)
        const rgb = Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3)
        return rgb.reduce((sum, channel, index) => {
          const value = channel / 255
          return (
            sum +
            (value <= 0.04045
              ? value / 12.92
              : ((value + 0.055) / 1.055) ** 2.4) *
              [0.2126, 0.7152, 0.0722][index]
          )
        }, 0)
      }
      return [
        ...new Set(
          cells.map((cell) => {
            const style = getComputedStyle(cell)
            const light = [
              luminance(style.color),
              luminance(style.backgroundColor),
            ].sort((a, b) => b - a)
            return JSON.stringify({
              verdict: cell
                .getAttribute("aria-label")
                .split(": ")[1]
                .split(" ")[0],
              contrast: Number(
                ((light[0] + 0.05) / (light[1] + 0.05)).toFixed(2)
              ),
            })
          })
        ),
      ].map((item) => JSON.parse(item))
    })
    for (const { verdict, contrast } of verdicts) {
      assert.ok(contrast >= 4.5, `${theme} ${verdict} contrast: ${contrast}`)
    }
    evidence.heatmap.push({ theme, verdicts })
    await screenshot(`heatmap-${theme}`)
  }

  const filter = page.getByRole("group", {
    name: "Filter questions by section",
  })
  const sectionButtons = filter.getByRole("button")
  await filter.waitFor()
  const all = (await heatmap.allTextContents()).map((label) => label.trim())
  for (const button of (await sectionButtons.all()).slice(1)) {
    await button.focus()
    await page.keyboard.press("Space")
    assert.equal(await button.getAttribute("aria-pressed"), "true")
    const visible = (await heatmap.allTextContents()).map((label) =>
      label.trim()
    )
    const expectedCount = Number(
      (await button.innerText()).match(/\((\d+)\)$/)?.[1]
    )
    assert.equal(visible.length, expectedCount)
    assert.deepEqual(
      visible,
      all.filter((label) => visible.includes(label))
    )
  }
  await sectionButtons.first().click()
  assert.equal(
    await sectionButtons.first().getAttribute("aria-pressed"),
    "true"
  )
  assert.deepEqual(
    (await heatmap.allTextContents()).map((label) => label.trim()),
    all
  )

  await open(subject)
  await page.getByRole("heading", { name: "Chapters and topics" }).waitFor()
  await page
    .getByRole("heading", { name: "Subject tests", exact: true })
    .first()
    .waitFor()
  await screenshot("subject")

  if (process.env.E2E_DELAY_LINKED_ASSESSMENTS === "1") {
    const database = new URL(process.env.DATABASE_URL ?? "")
    assert.ok(baseUrl.startsWith("http://127.0.0.1:"))
    assert.equal(database.host, "127.0.0.1:55432")
    assert.equal(database.pathname, "/character_arc_fixture")
    const { Client } = await import("pg")
    const client = new Client({ connectionString: database.toString() })
    let sessionClosed = false
    client.on("error", () => {
      sessionClosed = true
    })
    await client.connect()
    try {
      await client.query("BEGIN")
      await client.query("SET LOCAL lock_timeout = '1s'")
      await client.query(
        "SET LOCAL idle_in_transaction_session_timeout = '12s'"
      )
      await client.query(
        "LOCK TABLE public.assessments IN ACCESS EXCLUSIVE MODE"
      )
      await page.goto(baseUrl + subject, {
        waitUntil: "commit",
        timeout: 5_000,
      })
      await page
        .getByRole("heading", { name: "Chapters and topics" })
        .waitFor({ timeout: 5_000 })
      await page
        .getByRole("status")
        .filter({ hasText: "Loading tests" })
        .first()
        .waitFor({ timeout: 5_000 })
      await page.screenshot({
        path: `${output}/learning-while-tests-load.png`,
        animations: "disabled",
        timeout: 2_000,
      })
      evidence.subjectReadyWhileTestsPending = true
    } finally {
      if (!sessionClosed) await client.query("ROLLBACK")
      await client.end()
    }
    await page
      .getByRole("heading", { name: "Subject tests", exact: true })
      .first()
      .waitFor()
  }

  await open(builder)
  await page.getByRole("button", { name: "Edit details", exact: true }).click()
  const details = page.getByRole("dialog", { name: "Edit assessment details" })
  await details
    .getByRole("heading", { name: "Assessment details", exact: true })
    .waitFor()
  await screenshot("builder-edit-details")
  await details.getByRole("button", { name: "Done", exact: true }).click()
  assert.deepEqual(evidence.pageErrors, [])
  console.log(
    "Passed glass preferences and focus, heatmap contrast and section order, subject, and deferred builder settings"
  )
} finally {
  await writeFile(`${output}/result.json`, JSON.stringify(evidence, null, 2))
  await browser.close()
}
