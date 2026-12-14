import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { mkdir, writeFile } from "node:fs/promises"
import { chromium } from "playwright"
import {
  getBrowserTestConfig,
  requireBrowserMutationOptIn,
} from "./lib/browser-test-config.ts"
import { workspaceRoutes } from "../lib/routes/workspace-tools.ts"

const { baseUrl, email, password, workspaceSlug } = getBrowserTestConfig()
requireBrowserMutationOptIn()
assert.match(new URL(baseUrl).origin, /^http:\/\/127\.0\.0\.1:32[0-9]{2}$/)
for (const variable of ["DATABASE_URL", "DIRECT_URL"]) {
  const database = new URL(process.env[variable])
  assert.ok(
    database.host === "127.0.0.1:55432" &&
      database.pathname === "/character_arc_fixture",
    "Use the isolated cloud fixture"
  )
}
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:55421")

const output = process.env.E2E_MOBILE_PREP_OUTPUT ?? "scratch/mobile-exam-prep"
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
})
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: "block",
})
const page = await context.newPage()
page.setDefaultTimeout(25_000)
const completed = []
const pageErrors = []
page.on("pageerror", (error) => pageErrors.push(error.name))
const examTitle = `Mobile review ${randomUUID().slice(0, 8)}`
const subjectTitle = "Probability and statistics"
const chapterTitle = "Conditional probability"
const topicTitle = "Bayes' rule"
const testTitle = "Timed probability practice"
const button = (name) => page.getByRole("button", { name, exact: true }).first()
const dialog = (name) => page.getByRole("dialog", { name, exact: true })

try {
  await page.goto(baseUrl + "/login")
  await page.locator('[name="email"]').fill(email)
  await page.locator('[name="password"]').fill(password)
  await button("Sign in").tap()
  await page.waitForURL(
    (url) => url.pathname === workspaceRoutes.home(workspaceSlug)
  )

  await page
    .getByRole("link", { name: "Exam Prep", exact: true })
    .filter({ visible: true })
    .first()
    .tap()
  await button("New exam").tap()
  const createExam = page.getByRole("dialog")
  await createExam.getByLabel(/Exam Name/).fill(examTitle)
  const response = page.waitForResponse(
    (result) =>
      result.request().method() === "POST" &&
      Boolean(result.request().headers()["next-action"])
  )
  await createExam
    .getByRole("button", { name: "Create Exam", exact: true })
    .tap()
  assert.ok((await response).ok())
  await createExam.waitFor({ state: "hidden" })
  await page
    .getByRole("link")
    .filter({ has: page.getByText(examTitle, { exact: true }) })
    .tap()
  await page.getByRole("heading", { name: examTitle, exact: true }).waitFor()
  completed.push("create-exam")

  await page
    .getByRole("button", { name: /Add.*subject/i })
    .first()
    .tap()
  const createSubject = dialog("Add a subject")
  await createSubject.getByLabel("Subject title").fill(subjectTitle)
  await createSubject.getByLabel("Weightage").fill("50")
  await createSubject.getByRole("button", { name: "Create subject" }).tap()
  await page
    .getByRole("link", {
      name: `View subject details for ${subjectTitle}`,
      exact: false,
    })
    .tap()
  await page.getByRole("heading", { name: subjectTitle, exact: true }).waitFor()
  completed.push("create-subject")

  await button("Add Chapter").tap()
  const createChapter = dialog("Add New Chapter")
  await createChapter.getByLabel(/Chapter name/).fill(chapterTitle)
  await createChapter.getByRole("button", { name: "Create Chapter" }).tap()
  await page.getByText(chapterTitle, { exact: true }).first().waitFor()
  await button(`Add topic to ${chapterTitle}`).tap()
  const topic = page.getByRole("textbox", { name: "New topic name" })
  await topic.fill(topicTitle)
  await topic.press("Enter")
  await page.getByText(`Added: ${topicTitle}`, { exact: true }).waitFor()
  await button("Done").tap()
  const learn = page.getByRole("checkbox", {
    name: `Mark ${topicTitle} as learned`,
  })
  await learn.tap()
  await learn
    .and(page.locator('[aria-checked="true"]:not([aria-describedby])'))
    .waitFor()
  completed.push("chapter-topic-learning")

  for (const [label, stage] of [
    ["Revise", "revision"],
    ["Practice", "practice"],
  ]) {
    await button(label).tap()
    await button(`Increase ${stage} progress`).tap()
    await page
      .getByRole("group", {
        name: new RegExp(`^${stage} progress: 1 completed,`),
      })
      .and(page.locator('[aria-busy="false"]'))
      .first()
      .waitFor()
    completed.push(stage)
  }

  await button("Test").tap()
  await page.getByText(/linked to this chapter/).waitFor()
  completed.push("chapter-tests")

  await page.setViewportSize({ width: 667, height: 320 })
  await button("Schedule a test").tap()
  const schedule = dialog("Schedule a test")
  await schedule.getByLabel("Test title").fill(testTitle)
  const future = new Date(Date.now() + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10)
  await schedule.getByLabel("Date", { exact: true }).fill(future)
  await schedule.getByLabel("Minutes").fill("45")
  await schedule.getByLabel("Total marks").fill("20")
  await page.screenshot({ path: `${output}/schedule-landscape.png` })
  await schedule
    .getByRole("button", { name: "Schedule test", exact: true })
    .tap()
  await schedule.waitFor({ state: "hidden" })
  await page.reload()
  await page.getByText(testTitle, { exact: true }).first().waitFor()
  completed.push("persist-scheduled-test")
  await page.screenshot({ path: `${output}/subject-with-plan.png` })
  assert.deepEqual(pageErrors, [])
  console.log(completed.join(" → "))
} catch (error) {
  // The fixture screenshot and visible feedback distinguish form failures
  // from navigation or roster-list failures.
  const feedback = await page.locator("[data-sonner-toast]").allTextContents()
  if (feedback.length) console.error(feedback.join("\n"))
  await page.screenshot({ path: `${output}/failure.png` }).catch(() => {})
  throw error
} finally {
  await writeFile(
    `${output}/result.json`,
    JSON.stringify({ completed, pageErrors }, null, 2)
  )
  await browser.close()
}
