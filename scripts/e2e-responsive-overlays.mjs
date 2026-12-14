import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { chromium, webkit } from "playwright"
import { getBrowserTestConfig } from "./lib/browser-test-config.ts"
import { workspaceRoutes } from "../lib/routes/workspace-tools.ts"

const { baseUrl, email, password, workspaceSlug } = getBrowserTestConfig()
const [examId, subjectId, assessmentId] = process.argv.slice(2)
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
assert.ok([examId, subjectId, assessmentId].every((id) => uuid.test(id ?? "")))
const engine = process.env.E2E_OVERLAY_ENGINE ?? "chromium"
assert.ok(engine === "chromium" || engine === "webkit")
const browser =
  engine === "chromium"
    ? await chromium.launch({
        executablePath:
          process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
      })
    : await webkit.launch()
const output = process.env.E2E_OVERLAY_OUTPUT ?? "scratch/responsive-overlays"
await mkdir(output, { recursive: true })
const evidence = { engine, surfaces: [], pageErrors: [] }
const home = workspaceRoutes.home(workspaceSlug)
const exam = workspaceRoutes.examPrep.exam(workspaceSlug, examId)
const subject = workspaceRoutes.examPrep.subject(
  workspaceSlug,
  examId,
  subjectId
)
const editPaper = workspaceRoutes.mockTests.edit(workspaceSlug, assessmentId)
const detailPaper = workspaceRoutes.mockTests.detail(
  workspaceSlug,
  assessmentId
)
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: "block",
})
const page = await context.newPage()
page.setDefaultTimeout(12_000)
page.on("pageerror", (error) => {
  const redactUrl = (value) =>
    value.replace(/(?:https?:\/\/|\/\/?)\d[\w.:/?=&%-]+/g, "[URL]")
  evidence.pageErrors.push({
    name: redactUrl(error.name),
    message: redactUrl(error.message),
  })
})

async function open(path) {
  // Full-document test navigation should let the active page finish its
  // visible-link prefetches. The separate breadcrumb test interrupts RSC calls.
  if (engine === "webkit" && page.url() !== "about:blank") {
    await page.waitForLoadState("networkidle", { timeout: 12_000 })
  }
  return page.goto(baseUrl + path, { waitUntil: "domcontentloaded" })
}

function button(name) {
  return page.getByRole("button", { name }).filter({ visible: true }).first()
}

async function examine(title, scenario, role = "dialog") {
  const dialog = page.getByRole(role, { name: title, exact: true })
  await dialog.waitFor()
  await page.evaluate(() => document.fonts.ready)
  await dialog.evaluate((el) =>
    Promise.all(
      el.getAnimations().map((animation) => animation.finished.catch(() => {}))
    )
  )
  const result = await dialog.evaluate((el) => {
    const v = window.visualViewport
    const rect = el.getBoundingClientRect()
    const x = v?.offsetLeft ?? 0
    const y = v?.offsetTop ?? 0
    const right = x + (v?.width ?? innerWidth)
    const bottom = y + (v?.height ?? innerHeight)
    return {
      frame: {
        x: Math.round(x),
        y: Math.round(y),
        right: Math.round(right),
        bottom: Math.round(bottom),
      },
      panel: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        right: Math.round(rect.right),
        bottom: Math.round(rect.bottom),
      },
      backdropFilter: getComputedStyle(el).backdropFilter,
      documentWidth: document.documentElement.scrollWidth,
      width: innerWidth,
    }
  })
  evidence.surfaces.push({ scenario, ...result })
  assert.ok(
    result.panel.x >= result.frame.x - 1 &&
      result.panel.right <= result.frame.right + 1,
    scenario + " exceeded the visible width"
  )
  assert.ok(
    result.panel.y >= result.frame.y - 1 &&
      result.panel.bottom <= result.frame.bottom + 1,
    scenario + " exceeded the visible height"
  )
  assert.ok(
    result.documentWidth <= result.width + 1,
    scenario + " exceeded the document width"
  )
  return dialog
}

function capture(name) {
  return page.screenshot({
    path: `${output}/${name}.png`,
    animations: "disabled",
  })
}

try {
  await open("/login")
  await page.locator('[name="email"]').fill(email)
  await page.locator('[name="password"]').fill(password)
  await button("Sign in").click()
  await page.waitForURL((url) => url.pathname === home)

  for (const [width, height, theme] of [
    [390, 844, "dark"],
    [667, 320, "light"],
    [320, 568, "light"],
    [820, 1180, "dark"],
    [1440, 900, "light"],
  ]) {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ colorScheme: theme })
    await open(home)
    const launch = button(/Search Character Arc/)
    await launch.click()
    const search = await examine(
      "Command & Search",
      `search-${width}x${height}`
    )
    const query = search.getByRole("combobox")
    assert.ok(await query.evaluate((input) => input === document.activeElement))
    await query.fill("assessment")
    await search
      .getByRole("option", { name: /Assessment/ })
      .first()
      .waitFor()
    await capture(`search-${width}x${height}`)
    if (width < 640) {
      await search
        .getByRole("button", { name: "Close search", exact: true })
        .click()
    } else {
      await page.keyboard.press("Escape")
    }
    await search.waitFor({ state: "hidden" })
    assert.ok(
      await launch.evaluate((trigger) => trigger === document.activeElement)
    )

    await open(exam)
    await button(/Add.*subject/i).click()
    const addSubject = await examine(
      "Add a subject",
      `add-subject-${width}x${height}`
    )
    const submit = addSubject.getByRole("button", {
      name: "Create subject",
      exact: true,
    })
    await submit.scrollIntoViewIfNeeded()
    const footer = await submit.boundingBox()
    assert.ok(footer && footer.y >= 0 && footer.y + footer.height <= height + 1)
    await capture(`add-subject-${width}x${height}`)
    await addSubject.getByRole("button", { name: "Close", exact: true }).click()
    await addSubject.waitFor({ state: "hidden" })
  }

  await page.setViewportSize({ width: 667, height: 320 })
  await open(home)
  await button("Open more menu").click()
  const more = page.getByRole("dialog").last()
  await more.getByRole("button", { name: "Settings", exact: true }).click()
  await examine("Settings", "settings-landscape")
  const settings = page.locator("[data-unified-settings]")
  await settings.getByRole("button", { name: "Developer", exact: true }).click()
  await settings
    .getByRole("button", { name: "Create key", exact: true })
    .waitFor()
  await capture("settings-developer-landscape")
  await settings
    .getByRole("button", { name: "Create key", exact: true })
    .click()
  const key = await examine("Generate Agent Key", "nested-settings-dialog")
  await key.getByRole("textbox").fill("Unsaved overlay test")
  await page.keyboard.press("Escape")
  await key.waitFor({ state: "hidden" })
  assert.ok(await settings.isVisible())
  assert.ok(
    await settings
      .getByRole("button", { name: "Create key", exact: true })
      .evaluate((button) => button === document.activeElement)
  )
  await settings.getByRole("button", { name: "Close", exact: true }).click()
  await settings.waitFor({ state: "hidden" })

  await open(editPaper)
  await button(/^Add (questions|from bank)$/).click()
  const picker = await examine("Add questions", "bank-picker-landscape")
  const dropdown = picker
    .getByRole("combobox")
    .filter({ visible: true })
    .first()
  await dropdown.click()
  const options = page.getByRole("listbox").filter({ visible: true }).last()
  await options.getByRole("option").first().click()
  await picker.getByRole("button", { name: "Done", exact: true }).click()
  await picker.waitFor({ state: "hidden" })

  await page.setViewportSize({ width: 390, height: 320 })
  await button("Actions for question 1").click()
  await page.getByRole("menuitem", { name: "Remove question" }).click()
  const confirm = await examine(
    "Remove question from paper?",
    "confirm-removal-short-viewport",
    "alertdialog"
  )
  await capture("confirm-removal-short-viewport")
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click()
  await confirm.waitFor({ state: "hidden" })
  assert.ok(await button("Actions for question 1").isVisible())

  await page.setViewportSize({ width: 667, height: 320 })
  await open(detailPaper)
  await button(/^Share( assessment)?$/i).click()
  const share = await examine("Share assessment", "sharing-landscape")
  const body = share.locator('[data-slot="overlay-body"]')
  assert.ok(await body.evaluate((el) => el.scrollHeight > el.clientHeight))
  if (engine === "chromium") {
    const cdp = await context.newCDPSession(page)
    const bounds = await body.boundingBox()
    assert.ok(bounds && bounds.height > 80)
    const x = Math.round(bounds.x + bounds.width / 2)
    const y = Math.round(bounds.y + bounds.height - 10)
    const pageScroll = await page.evaluate(() => scrollY)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    })
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y - 32 }],
    })
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y - 70 }],
    })
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    })
    await page.waitForFunction(
      () => document.querySelector('[data-slot="overlay-body"]')?.scrollTop > 0
    )
    assert.equal(await page.evaluate(() => scrollY), pageScroll)
    await cdp.detach()
  }
  await share.getByRole("button", { name: "Cancel", exact: true }).click()

  await page.setViewportSize({ width: 390, height: 844 })
  await open(subject)
  await button(/Add.*chapter/i).click()
  const chapter = page.getByRole("dialog", { name: /chapter/i })
  await chapter.getByRole("textbox").first().fill("Unsaved landscape draft")
  await page.setViewportSize({ width: 667, height: 320 })
  assert.equal(
    await chapter.getByRole("textbox").first().inputValue(),
    "Unsaved landscape draft"
  )
  await chapter.getByRole("button", { name: "Cancel", exact: true }).click()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" })
  await open(home)
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%"
  })
  await button(/Search Character Arc/).click()
  await examine("Command & Search", "search-200-percent-root-text")
  await capture("search-200-percent-root-text")
  await page.keyboard.press("Escape")
  await open(home)
  await button(/Search Character Arc/).click()

  // Inject the geometry a keyboard reports so the visualViewport resize and
  // offset paths can be exercised without claiming this is a device keyboard.
  await page.evaluate(() => {
    const viewport = window.visualViewport
    Object.defineProperty(viewport, "height", {
      configurable: true,
      value: 245,
    })
    Object.defineProperty(viewport, "offsetTop", {
      configurable: true,
      value: 32,
    })
    viewport.dispatchEvent(new Event("resize"))
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-slot="overlay-viewport"]')
        .style.getPropertyValue("--overlay-viewport-height") === "245px"
  )
  const keyboardSearch = await examine("Command & Search", "simulated-keyboard")
  assert.equal(
    await keyboardSearch.evaluate((el) => getComputedStyle(el).animationName),
    "none"
  )
  await capture("simulated-keyboard")
  if (engine === "chromium") {
    const cdp = await context.newCDPSession(page)
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
    })
    await page.waitForFunction(
      () => matchMedia("(prefers-reduced-transparency: reduce)").matches
    )
    const reduced = await examine("Command & Search", "reduced-transparency")
    assert.equal(
      await reduced.evaluate((el) => getComputedStyle(el).backdropFilter),
      "none"
    )
    await capture("reduced-transparency")
    await cdp.detach()
  }
  assert.deepEqual(evidence.pageErrors, [])
  console.log(
    "Passed responsive search, subject forms, nested settings, question bank, sharing and keyboard geometry"
  )
} finally {
  await writeFile(output + "/result.json", JSON.stringify(evidence, null, 2))
  await browser.close()
}
