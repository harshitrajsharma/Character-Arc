import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { mkdir } from "node:fs/promises"
import { chromium, type Route } from "playwright"
import {
  getBrowserTestConfig,
  requireBrowserMutationOptIn,
} from "./lib/browser-test-config"
import { prisma } from "../lib/prisma"
import { workspaceRoutes } from "../lib/routes/workspace-tools"

const config = getBrowserTestConfig()
assert.equal(new URL(config.baseUrl).origin, "http://127.0.0.1:3000")
for (const variable of ["DATABASE_URL", "DIRECT_URL"]) {
  const database = new URL(process.env[variable]!)
  assert(
    database.hostname === "127.0.0.1" &&
      database.port === "55432" &&
      database.pathname === "/character_arc_fixture"
  )
}
requireBrowserMutationOptIn()
const dir = "scratch/unified-settings"
await mkdir(dir, { recursive: true })
const workspace = await prisma.workspace.findUniqueOrThrow({
  where: { slug: config.workspaceSlug },
  select: { id: true },
})
const relation = await prisma.blockRelation.findFirstOrThrow({
  where: {
    workspaceId: workspace.id,
    relationType: { key: "exam-prep.exam-has-subject" },
    fromBlock: {
      blockType: { key: "exam-prep.exam" },
      status: "ACTIVE",
      archivedAt: null,
    },
    toBlock: {
      blockType: { key: "exam-prep.subject" },
      status: "ACTIVE",
      archivedAt: null,
    },
  },
  select: {
    fromBlock: { select: { id: true, title: true } },
    toBlock: { select: { id: true, title: true } },
  },
})
await prisma.$disconnect()
const exam = relation.fromBlock
const subject = relation.toBlock
const base = config.baseUrl
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
  })
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: base,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto(base + "/login")
  await page.locator('input[name="email"]').fill(config.email)
  await page.locator('input[name="password"]').fill(config.password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL((url) => url.pathname !== "/login")
  const home = workspaceRoutes.home(config.workspaceSlug)
  await page.goto(base + home, { waitUntil: "networkidle" })

  const dialog = page.locator("[data-unified-settings]")
  const panel = dialog.locator('[data-slot="overlay-body"]')
  const title = dialog.locator("[data-settings-title]")
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true })
  const row = (name: string) => panel.getByRole("button", { name, exact: true })
  const back = () => button("Back").click()
  const waitForTitle = (name: string) =>
    title.getByText(name, { exact: true }).waitFor()
  const screenshot = (name: string) =>
    page.screenshot({ path: `${dir}/${name}.png`, animations: "disabled" })

  await page.keyboard.press("Control+,")
  await dialog.waitFor()
  await screenshot("desktop-root")
  await dialog
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("button", { name: "Exam Prep", exact: true })
    .click()
  await row(exam.title).click()
  await row("Subjects").click()
  await row(subject.title).click()
  await row("Standard Topics").click()
  const standard = panel.locator("#revision-target")
  await standard.waitFor()
  const original = await standard.inputValue()
  const changed = original === "1" ? "2" : String(Number(original) - 1)
  const fill = (value: string) => standard.fill(value)
  await fill(changed)
  await button("Save Changes").waitFor()
  await screenshot("desktop-dirty")

  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 844],
    [430, 932],
    [768, 1024],
    [844, 390],
    [1024, 768],
    [1280, 720],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await waitForTitle("Standard Topics")
    assert.equal(await standard.inputValue(), changed)
    await page.waitForFunction(
      ([w, h]) => {
        const bounds = document
          .querySelector("[data-unified-settings]")
          ?.getBoundingClientRect()
        return (
          bounds &&
          bounds.left >= -1 &&
          bounds.top >= -1 &&
          bounds.right <= w + 1 &&
          bounds.bottom <= h + 1
        )
      },
      [width, height]
    )
    const box = await dialog.boundingBox()
    const actions = await button("Save Changes").boundingBox()
    assert(
      box &&
        box.x >= -1 &&
        box.y >= -1 &&
        box.x + box.width <= width + 1 &&
        box.y + box.height <= height + 1
    )
    assert(
      actions &&
        actions.x >= -1 &&
        actions.y >= -1 &&
        actions.x + actions.width <= width + 1 &&
        actions.y + actions.height <= height + 1
    )
    if (width === 390 || height === 390)
      await screenshot(`dirty-${width}x${height}`)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await back()
  await row("High-Yield Focus").click()
  await panel.locator("#high-yield-revision-target").waitFor()
  await back()
  await back()
  const discard = page.getByRole("alertdialog", { name: "Unsaved changes" })
  await discard
    .getByRole("button", { name: "Continue editing", exact: true })
    .click()
  await row("Standard Topics").click()
  assert.equal(await standard.inputValue(), changed)
  await fill(original)
  await button("Close").waitFor()
  await fill("")
  assert(await button("Save Changes").isDisabled())
  await button("Cancel").click()
  assert.equal(await standard.inputValue(), original)

  await fill(changed)
  let rejected = 0
  const failNextSave = async (route: Route) => {
    const request = route.request()
    if (
      !rejected &&
      request.method() === "POST" &&
      request.headers()["next-action"] &&
      request.postData()?.includes(subject.id) &&
      request.postData()?.includes("revisionTarget")
    ) {
      rejected += 1
      await new Promise((resolve) => setTimeout(resolve, 200))
      await route.fulfill({
        status: 503,
        body: "Controlled settings save failure",
      })
    } else await route.fallback()
  }
  await page.route("**/*", failNextSave)
  try {
    await button("Save Changes").click()
    await button("Saving…").waitFor()
    await panel
      .getByRole("alert")
      .filter({ hasText: "Could not save subject settings" })
      .waitFor()
    assert.equal(rejected, 1)
    assert.equal(await standard.inputValue(), changed)
  } finally {
    await page.unroute("**/*", failNextSave)
  }
  await button("Save Changes").click()
  await button("Close").waitFor()
  assert.equal(await standard.inputValue(), changed)
  await fill(original)
  await button("Save Changes").click()
  await button("Close").waitFor()
  await back()
  await back()
  await back()
  await back()
  await back()
  await waitForTitle("Settings")
  await screenshot("mobile-root")

  await row("AI Connections").click()
  await panel
    .getByRole("heading", {
      name: "Assistant sign-in is unavailable on this deployment",
    })
    .waitFor()
  const endpoint = await panel.locator("code").first().innerText()
  assert.match(endpoint, /\/api\/mcp$/)
  await panel.getByRole("button", { name: "Copy URL", exact: true }).click()
  await panel.getByRole("button", { name: "Copied", exact: true }).waitFor()
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    endpoint
  )
  assert.equal(
    await panel.getByText("Developer API keys", { exact: true }).count(),
    0
  )
  await screenshot("mobile-ai-connections")
  await panel.getByRole("button", { name: "Open Developer settings" }).click()
  const keyName = `Settings regression ${randomUUID().slice(0, 8)}`
  await panel.getByRole("button", { name: "Create key", exact: true }).click()
  const keyForm = page.getByRole("dialog", { name: "Generate Agent Key" })
  await keyForm.getByLabel("Key Label").fill(keyName)
  await keyForm
    .getByRole("button", { name: "Generate Key", exact: true })
    .click()
  const issued = panel.getByRole("textbox", { name: "New agent key" })
  await issued.waitFor()
  const secret = await issued.inputValue()
  assert(
    secret.length > 25,
    "Credential disclosure did not provide an opaque key"
  )
  const invoke = () =>
    context.request.post(endpoint, {
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/json, text/event-stream",
      },
      data: {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "settings-fixture", version: "1" },
        },
      },
    })
  assert.equal((await invoke()).status(), 200)
  await panel
    .getByRole("button", { name: "I saved my key", exact: true })
    .click()
  await issued.waitFor({ state: "hidden" })
  await panel
    .getByRole("button", { name: `Revoke ${keyName}`, exact: true })
    .click()
  const revoke = page.getByRole("alertdialog", { name: "Revoke Agent Key?" })
  await revoke.getByRole("button", { name: "Revoke Key", exact: true }).click()
  await revoke.waitFor({ state: "hidden" })
  assert.equal((await invoke()).status(), 401)
  await button("Close").click()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(new URL(page.url()).pathname, home)

  const examUrl = workspaceRoutes.examPrep.exam(config.workspaceSlug, exam.id)
  await page.goto(base + examUrl, { waitUntil: "networkidle" })
  const examSettings = page.getByRole("button", {
    name: "Open exam settings",
    exact: true,
  })
  await examSettings.click()
  await row("Core Identity").waitFor()
  await button("Close").click()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(new URL(page.url()).pathname, examUrl)
  assert.equal(
    await examSettings.evaluate(
      (element) => element === document.activeElement
    ),
    true
  )

  const examList = workspaceRoutes.examPrep.home(config.workspaceSlug)
  await page.goto(base + examList, { waitUntil: "networkidle" })
  const examActions = page.getByRole("button", {
    name: `Open actions for ${exam.title}`,
    exact: true,
  })
  await examActions.click()
  await page
    .getByRole("menuitem", { name: "Exam settings", exact: true })
    .click()
  await row("Core Identity").waitFor()
  await button("Close").click()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(new URL(page.url()).pathname, examList)
  assert(
    await examActions.evaluate((element) => element === document.activeElement)
  )

  const subjectUrl = workspaceRoutes.examPrep.subject(
    config.workspaceSlug,
    exam.id,
    subject.id
  )
  await page.goto(base + subjectUrl, { waitUntil: "networkidle" })
  const subjectSettings = page.getByRole("button", {
    name: "Subject targets and rules settings",
    exact: true,
  })
  await subjectSettings.click()
  await row("Standard Topics").waitFor()
  await page.goBack()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(new URL(page.url()).pathname, subjectUrl)
  assert.equal(
    await subjectSettings.evaluate(
      (element) => element === document.activeElement
    ),
    true
  )
  assert.deepEqual(errors, [])
  console.log(
    "Unified settings navigation, isolated saves, responsive footer, contextual focus, and AI capability presentation passed."
  )
} finally {
  await browser.close()
}
