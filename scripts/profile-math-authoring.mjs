import assert from "node:assert/strict"
import { mkdir, writeFile } from "node:fs/promises"
import { chromium } from "playwright"
import { getBrowserTestConfig } from "./lib/browser-test-config.ts"
import { workspaceRoutes } from "../lib/routes/workspace-tools.ts"

const { baseUrl, email, password, workspaceSlug } = getBrowserTestConfig()
const [paperId] = process.argv.slice(2)
const checkDeferredMath = process.env.E2E_CHECK_DEFERRED_MATH === "1"
assert.match(paperId ?? "", /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i)
const output =
  process.env.E2E_PROFILE_OUTPUT ?? "scratch/math-authoring-profile"
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
})
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
})
const samples = []
const paper = workspaceRoutes.mockTests.edit(workspaceSlug, paperId)
try {
  const signIn = await context.newPage()
  await signIn.goto(baseUrl + "/login")
  await signIn.locator('[name="email"]').fill(email)
  await signIn.locator('[name="password"]').fill(password)
  await signIn.getByRole("button", { name: "Sign in", exact: true }).click()
  await signIn.waitForURL(
    (url) => url.pathname === workspaceRoutes.home(workspaceSlug)
  )
  await signIn.close()
  for (let i = 0; i < 3; i++) {
    const page = await context.newPage()
    await page.addInitScript(() => {
      window.authoringTasks = []
      new PerformanceObserver((list) => {
        window.authoringTasks.push(
          ...list.getEntries().map((task) => ({
            start: Math.round(task.startTime),
            duration: Math.round(task.duration),
          }))
        )
      }).observe({ type: "longtask", buffered: true })
    })
    const started = performance.now()
    await page.goto(baseUrl + paper, { waitUntil: "commit" })
    const row = page.getByRole("button", {
      name: "Expand question 1",
      exact: true,
    })
    await row.click()
    const edit = page
      .getByRole("button", { name: "Edit question content", exact: true })
      .first()
    await edit.waitFor()
    const rosterReadyMs = Math.round(performance.now() - started)
    const builder = await page.evaluate(() => {
      const navigation = performance.getEntriesByType("navigation")[0]
      const mathAtoms = document.querySelectorAll(
        "[data-math-inline], [data-math-block]"
      ).length
      return {
        ttfbMs: Math.round(navigation.responseStart),
        responseEndMs: Math.round(navigation.responseEnd),
        decodedScriptBytes: performance
          .getEntriesByType("resource")
          .filter(
            (item) =>
              item.name.includes(".js") && item.initiatorType === "script"
          )
          .reduce((sum, item) => sum + item.decodedBodySize, 0),
        cards: document.querySelectorAll("[data-question-card]").length,
        mathAtoms,
        mathRendered: document.querySelectorAll(".katex").length,
        tasks: [...window.authoringTasks],
      }
    })

    await page.evaluate(() => performance.mark("question-editor-opening"))
    const opening = performance.now()
    await edit.click()
    const editor = page.getByRole("textbox", {
      name: "Question *",
      exact: true,
    })
    await editor.waitFor()
    await editor.press("End")
    const editorReadyMs = Math.round(performance.now() - opening)
    const inputStart = performance.now()
    await page.keyboard.insertText(" Profile marker")
    assert.match(await editor.innerText(), /Profile marker/)
    const editEchoMs = Math.round(performance.now() - inputStart)
    const editorTasks = await page.evaluate(() =>
      window.authoringTasks.filter(
        (task) =>
          task.start >=
          performance.getEntriesByName("question-editor-opening")[0].startTime
      )
    )
    samples.push({
      rosterReadyMs,
      editorReadyMs,
      editEchoMs,
      ...builder,
      editorTasks,
    })
    await page.close({ runBeforeUnload: false })
  }
  if (checkDeferredMath) {
    assert.ok(samples.every((sample) => sample.mathAtoms > sample.mathRendered))
    const page = await context.newPage()
    await page.goto(baseUrl + paper)
    const lastSummary = page
      .locator("[data-question-card] [data-question-summary]")
      .last()
    await lastSummary.scrollIntoViewIfNeeded()
    await lastSummary.locator(".katex").first().waitFor({ state: "attached" })
    await page.close()
  }
  console.log(JSON.stringify(samples, null, 2))
} finally {
  await writeFile(
    output + "/result.json",
    JSON.stringify({ samples, checkDeferredMath }, null, 2)
  )
  await browser.close()
}
