import assert from "node:assert/strict"
import { performance } from "node:perf_hooks"
import { chromium, type CDPSession, type Page, type Request } from "playwright"
import { setTimeout as sleep } from "node:timers/promises"
import {
  getAssessmentBenchmarkConfig,
  seedAssessmentBenchmark,
} from "./lib/assessment-benchmark-fixture"

function boundedInteger(
  value: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number
) {
  const count = value === undefined ? fallback : Number(value)
  assert.ok(
    Number.isInteger(count) && count >= minimum && count <= maximum,
    `Use an integer between ${minimum} and ${maximum}`
  )
  return count
}

function stats(samples: number[]) {
  const ordered = samples
    .map((value) => Math.round(value))
    .sort((a, b) => a - b)
  const quantile = (q: number) => ordered[Math.ceil(q * ordered.length) - 1]
  const mid = Math.floor(ordered.length / 2)
  const median =
    ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2
  return {
    count: ordered.length,
    samplesMs: ordered,
    p50Ms: ordered.length > 0 ? median : null,
    ...(ordered.length >= 20 ? { p95Ms: quantile(0.95) } : {}),
    ...(ordered.length >= 100 ? { p99Ms: quantile(0.99) } : {}),
  }
}

function observeActionRequests(page: Page, origin: string) {
  const started = new Map<Request, number>()
  const durations: number[] = []
  let failures = 0
  let count = 0
  page.on("request", (request) => {
    if (!isActionRequest(request, origin)) return
    count++
    started.set(request, performance.now())
  })
  page.on("response", (response) => {
    const start = started.get(response.request())
    if (start === undefined) return
    durations.push(performance.now() - start)
    started.delete(response.request())
    if (!response.ok()) failures++
  })
  page.on("requestfailed", (request) => {
    if (started.delete(request)) failures++
  })
  return { snapshot: () => ({ count, failures, durations }) }
}

function isActionRequest(request: Request, origin: string) {
  return (
    request.method() === "POST" &&
    new URL(request.url()).origin === origin &&
    Boolean(request.headers()["next-action"])
  )
}

async function measure(operation: () => Promise<void>) {
  const start = performance.now()
  await operation()
  return performance.now() - start
}

const numericInput = "#nat-input"
const paperTitle = "Benchmark assessment"

async function readRenderingCounters(cdp: CDPSession) {
  const { metrics } = await cdp.send("Performance.getMetrics")
  const value = (name: string) => {
    const metric = metrics.find((row) => row.name === name)
    assert.ok(metric, `Chromium did not expose ${name}`)
    return metric.value * 1000
  }
  return {
    mainThread: value("TaskDuration"),
    script: value("ScriptDuration"),
    layoutAndStyle: value("LayoutDuration") + value("RecalcStyleDuration"),
  }
}

function renderDelta(
  before: Awaited<ReturnType<typeof readRenderingCounters>>,
  after: Awaited<ReturnType<typeof readRenderingCounters>>
) {
  return {
    mainThread: after.mainThread - before.mainThread,
    script: after.script - before.script,
    layoutAndStyle: after.layoutAndStyle - before.layoutAndStyle,
  }
}

async function waitForLocalDraft(
  page: Page,
  answer: string,
  expectBatch: boolean
) {
  const attemptId = new URL(page.url()).pathname.split("/").at(-1)
  assert.ok(attemptId)
  await page.waitForFunction(
    ({ attemptId, answer, expectBatch }) =>
      new Promise<boolean>((resolve, reject) => {
        const opening = indexedDB.open("character-arc-exam-room", 1)
        opening.onerror = () => reject(opening.error)
        opening.onsuccess = () => {
          const db = opening.result
          const reading = db
            .transaction("attempt-answer-drafts")
            .objectStore("attempt-answer-drafts")
            .get(attemptId)
          reading.onerror = () => {
            db.close()
            reject(reading.error)
          }
          reading.onsuccess = () => {
            const draft = reading.result as
              | { answers: { answerText: string | null }[]; batch: unknown }
              | undefined
            db.close()
            resolve(
              draft?.answers.some((row) => row.answerText === answer) ===
                true && Boolean(draft?.batch) === expectBatch
            )
          }
        }
      }),
    { attemptId, answer, expectBatch }
  )
}

async function durableEvidenceReady(
  count: () => Promise<number>,
  expected: number
) {
  const expires = performance.now() + 30_000
  while (performance.now() < expires) {
    if ((await count()) === expected) return
    await sleep(200)
  }
  assert.equal(await count(), expected, "The evidence worker must finish")
}

async function waitForNumericInput(page: Page) {
  await page.locator(numericInput).waitFor({ state: "visible" })
  assert.ok(
    await page.locator(numericInput).isEnabled(),
    "First question is ready for input"
  )
}

async function run() {
  const { appOrigin, authOrigin } = getAssessmentBenchmarkConfig()
  const candidateCount = boundedInteger(process.argv[2], 1, 1, 6)
  const questionCount = boundedInteger(process.argv[3], 20, 2, 60)
  const retryLostResponse = process.argv[4] === "--lost-save-response"
  const retryLostSubmission = process.argv[4] === "--lost-submission-response"
  const recoverOffline = process.argv[4] === "--offline-reload"
  const waitForDeadline = process.argv[4] === "--deadline"
  const unattendedDeadline = process.argv[4] === "--unattended-deadline"
  assert.ok(
    !process.argv[4] ||
      retryLostResponse ||
      retryLostSubmission ||
      recoverOffline ||
      waitForDeadline ||
      unattendedDeadline,
    "Use --lost-save-response, --lost-submission-response, --offline-reload, --deadline, or --unattended-deadline"
  )
  const automaticSubmission = waitForDeadline || unattendedDeadline
  if (
    retryLostResponse ||
    retryLostSubmission ||
    recoverOffline ||
    automaticSubmission
  )
    assert.equal(candidateCount, 1, "Run a single candidate for this scenario")
  const durationMinutes = automaticSubmission ? 1 : 20
  const appReady = await fetch(`${appOrigin}/login`, {
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  })
  assert.ok(appReady.ok, "Start the loopback fixture application first")
  const { prisma, candidates, workspace, assessmentId, questions, targetId } =
    await seedAssessmentBenchmark(
      candidateCount,
      questionCount,
      durationMinutes
    )
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  })

  let phase = "sign-in"
  let loseNextResponse = false
  let lostSuccessfulResponse = false
  try {
    const participants = []
    for (const [index, candidate] of candidates.entries()) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        serviceWorkers: "block",
      })
      await context.route("**/*", async (route) => {
        if (loseNextResponse && isActionRequest(route.request(), appOrigin)) {
          loseNextResponse = false
          const response = await route.fetch({ maxRedirects: 0 })
          lostSuccessfulResponse = response.ok()
          await response.dispose()
          return route.abort("connectionreset")
        }
        const origin = new URL(route.request().url()).origin
        return [appOrigin, authOrigin].includes(origin)
          ? route.continue()
          : route.abort()
      })
      const page = await context.newPage()
      page.setDefaultTimeout(40_000)
      page.on("dialog", (dialog) => {
        void (dialog.type() === "beforeunload"
          ? dialog.accept()
          : dialog.dismiss())
      })
      const pageErrors: string[] = []
      page.on("pageerror", (error) => pageErrors.push(error.name))
      await page.goto(`${appOrigin}/login`)
      await page.locator('input[name="email"]').fill(candidate.email)
      await page.locator('input[name="password"]').fill(candidate.password)
      await page.getByRole("button", { name: "Sign in", exact: true }).click()
      await page.waitForURL(
        (url) => url.origin === appOrigin && !url.pathname.startsWith("/login")
      )
      const cdp = await context.newCDPSession(page)
      await cdp.send("Performance.enable")
      participants.push({
        page,
        cdp,
        pageErrors,
        requests: observeActionRequests(page, appOrigin),
        // Keep every response distinct and beyond the assessment's 1% tolerance.
        answer: String(123456 + index * 10_000),
        userId: candidate.user.id,
      })
    }

    const measuredStart = performance.now()
    const detail = `${appOrigin}/workspace/${workspace.slug}/assessments/${assessmentId}`
    phase = "open paper"
    const paperOpen = await Promise.all(
      participants.map(({ page }) =>
        measure(async () => {
          await page.goto(detail)
          await page
            .getByRole("heading", { name: paperTitle, exact: true })
            .waitFor()
          await page
            .getByRole("button", { name: "Start test", exact: true })
            .waitFor()
        })
      )
    )

    phase = "candidate start"
    const start = await Promise.all(
      participants.map(({ page }) =>
        measure(async () => {
          await page
            .getByRole("button", { name: "Start test", exact: true })
            .click()
          await page.waitForURL(
            (url) =>
              url.origin === appOrigin &&
              /^\/assessments\/[a-f0-9-]{36}$/.test(url.pathname)
          )
          await waitForNumericInput(page)
        })
      )
    )

    if (recoverOffline) {
      phase = "concurrent tabs protect a local assessment draft"
      const { page } = participants[0]
      const otherTab = await page.context().newPage()
      try {
        await otherTab.goto(page.url())
        await otherTab
          .getByRole("heading", { name: "This attempt is open in another tab" })
          .waitFor()
        assert.equal(await otherTab.locator(numericInput).count(), 0)
      } finally {
        await otherTab.close()
      }
      await page.context().setOffline(true)
      assert.equal(await page.evaluate(() => navigator.onLine), false)
    }

    phase = "numerical answer burst and save"
    loseNextResponse = retryLostResponse
    const numeric = await Promise.all(
      participants.map(async ({ page, cdp, answer, requests, userId }) => {
        const input = page.locator(numericInput)
        const firstPost = requests.snapshot().count
        const renderStart = await readRenderingCounters(cdp)
        const before = performance.now()
        await input.pressSequentially(answer, { delay: 15 })
        assert.equal(await input.inputValue(), answer)
        const visible = performance.now()
        const render = renderDelta(
          renderStart,
          await readRenderingCounters(cdp)
        )
        const attemptUrl = page.url()
        if (recoverOffline)
          await page.getByText("Waiting for connection", { exact: true }).waitFor()
        const savedResponseCount = () =>
          prisma.attemptResponse.count({
            where: {
              attempt: { assessmentId, userId },
              questionId: questions[0].id,
              answerText: answer,
            },
          })
        if (retryLostResponse) {
          phase = "drop a committed save response"
          const retry = page.getByRole("button", {
            name: "Retry save",
            exact: true,
          })
          await retry.waitFor()
          assert.equal(
            lostSuccessfulResponse,
            true,
            "The lost reply came from a real completed server action"
          )
          assert.equal(
            await savedResponseCount(),
            1,
            "The dropped reply must follow a committed answer"
          )
          await waitForLocalDraft(page, answer, true)
          phase = "reload and replay the IndexedDB save journal"
          await page.reload()
          await waitForNumericInput(page)
          assert.equal(await input.inputValue(), answer)
        } else if (recoverOffline) {
          phase = "navigate locally with an uncommitted IndexedDB draft"
          await waitForLocalDraft(page, answer, false)
          await page
            .getByRole("button", { name: "Save & Next", exact: true })
            .click()
          await page.getByRole("radio", { name: "A", exact: true }).waitFor()
          assert.equal(
            requests.snapshot().count,
            firstPost,
            "Offline typing and navigation use no action request"
          )
          assert.equal(
            await savedResponseCount(),
            0,
            "The draft must exist only in IndexedDB before reconnection"
          )
          phase = "close the offline document and reopen the local draft"
          await page.goto("about:blank")
          await page.context().setOffline(false)
          await page.goto(attemptUrl)
          await waitForNumericInput(page)
          assert.equal(
            await input.inputValue(),
            answer,
            "A new document must recover the offline draft"
          )
        }
        await page.getByText("Saved", { exact: true }).waitFor()
        return {
          editMs: visible - before,
          acknowledgementMs: performance.now() - visible,
          requests: requests.snapshot().count - firstPost,
          render,
        }
      })
    )

    phase = "question navigation and multiple-choice save"
    const choice = await Promise.all(
      participants.map(async ({ page, cdp, requests }) => {
        const firstPost = requests.snapshot().count
        const renderStart = await readRenderingCounters(cdp)
        const navigation = await measure(async () => {
          await page
            .getByRole("button", { name: "Save & Next", exact: true })
            .click()
          await page.getByRole("radio", { name: "A", exact: true }).waitFor()
        })
        const render = renderDelta(
          renderStart,
          await readRenderingCounters(cdp)
        )
        assert.equal(
          requests.snapshot().count,
          firstPost,
          "Navigation after acknowledgement sends no action"
        )
        const choiceSave = await measure(async () => {
          await page.keyboard.press("1")
          assert.ok(
            await page
              .getByRole("radio", { name: "A", exact: true })
              .isChecked()
          )
          await page.getByText("Saved", { exact: true }).waitFor()
        })
        return {
          navigation,
          choiceSave,
          requests: requests.snapshot().count - firstPost,
          render,
        }
      })
    )

    phase = "resume and restore answers"
    const resume = await Promise.all(
      participants.map(({ page, answer }) =>
        measure(async () => {
          await page.reload()
          await waitForNumericInput(page)
          assert.equal(
            await page.locator(numericInput).inputValue(),
            answer,
            "Resumed candidate must recover their own answer"
          )
        })
      )
    )

    phase = automaticSubmission
      ? "automatic deadline submission and result"
      : "simultaneous submission and result"
    if (!automaticSubmission) {
      await Promise.all(
        participants.map(({ page }) =>
          page.getByRole("button", { name: /^Submit(?: Exam)?$/i }).click()
        )
      )
    }
    const receipts: number[] = []
    const submit = await Promise.all(
      participants.map(({ page, userId }) =>
        measure(async () => {
          if (!automaticSubmission) {
            if (retryLostSubmission) {
              phase = "drop a durable submission receipt"
              loseNextResponse = true
              await page
                .getByRole("button", { name: "Submit Test", exact: true })
                .click()
              await page
                .getByRole("alert")
                .filter({ hasText: "The submission could not be confirmed." })
                .waitFor()
              assert.equal(lostSuccessfulResponse, true)
              assert.match(
                new URL(page.url()).pathname,
                /^\/assessments\/[a-f0-9-]{36}$/
              )
              const receipt = await prisma.attempt.findFirstOrThrow({
                where: { assessmentId, userId },
                select: {
                  submittedAt: true,
                  status: true,
                  gradingJob: { select: { submissionRunId: true } },
                },
              })
              assert.ok(
                receipt.submittedAt && receipt.gradingJob?.submissionRunId
              )
              assert.ok(
                receipt.status === "SUBMITTED" || receipt.status === "EVALUATED"
              )
              phase = "retry the same submission for its durable receipt"
            }
            const before = performance.now()
            const accepted = page.waitForResponse((response) =>
              isActionRequest(response.request(), appOrigin)
            )
            await page
              .getByRole("button", {
                name: retryLostSubmission ? "Retry submission" : "Submit Test",
                exact: true,
              })
              .click()
            assert.ok((await accepted).ok())
            receipts.push(performance.now() - before)
          } else if (unattendedDeadline) {
            const attemptUrl = page.url()
            await page.context().setOffline(true)
            await page.waitForFunction(() => !navigator.onLine)
            const lateAnswer = "654321"
            await page.locator(numericInput).fill(lateAnswer)
            await waitForLocalDraft(page, lateAnswer, false)
            // No exam document or network can request browser finalization.
            await page.goto("about:blank")
            const expires = performance.now() + 75_000
            while (performance.now() < expires) {
              const row = await prisma.attempt.findFirst({
                where: { assessmentId, userId },
                select: { gradingJob: { select: { autoSubmitted: true } } },
              })
              if (row?.gradingJob?.autoSubmitted) break
              await sleep(500)
            }
            await page.context().setOffline(false)
            await page.goto(attemptUrl)
          }
          await page.waitForURL(
            (url) =>
              url.origin === appOrigin && url.pathname.endsWith("/analysis"),
            { timeout: automaticSubmission ? 75_000 : 40_000 }
          )
          await page
            .getByRole("region", { name: "Score against targets", exact: true })
            .waitFor()
          if (unattendedDeadline) {
            const unconfirmed = page.getByText(
              /One answer change on this device has no server confirmation/
            )
            await unconfirmed.waitFor()
            await page
              .getByRole("button", { name: "Clear local draft" })
              .click()
            await unconfirmed.waitFor({ state: "hidden" })
          }
        })
      )
    )
    const measuredDuration = (performance.now() - measuredStart) / 1000

    phase = "persisted answers, grade, and evidence"
    await durableEvidenceReady(
      () =>
        prisma.progressEvidence.count({
          where: { workspaceId: workspace.id, blockId: targetId },
        }),
      candidateCount * questionCount
    )
    const [attempts, runs, evidence] = await Promise.all([
      prisma.attempt.findMany({
        where: { workspaceId: workspace.id, assessmentId },
        include: {
          gradingJob: { select: { autoSubmitted: true, status: true } },
          responses: {
            include: { selectedOptions: { include: { questionOption: true } } },
          },
        },
      }),
      prisma.toolRun.findMany({
        where: { workspaceId: workspace.id },
        select: {
          actionKey: true,
          startedAt: true,
          completedAt: true,
          status: true,
        },
      }),
      prisma.progressEvidence.findMany({
        where: { workspaceId: workspace.id, blockId: targetId },
      }),
    ])
    assert.equal(attempts.length, candidateCount, "One attempt per candidate")
    for (const [index, { userId, answer }] of participants.entries()) {
      const attempt = attempts.find((row) => row.userId === userId)
      assert.ok(attempt, "Each candidate has a persisted attempt")
      assert.equal(attempt.status, "EVALUATED")
      assert.equal(attempt.gradingJob?.status, "COMPLETE")
      if (automaticSubmission) {
        assert.ok(
          attempt.submittedAt &&
            attempt.submittedAt.getTime() - attempt.startedAt.getTime() >=
              durationMinutes * 60_000,
          "The server finalized the automatic submission at or after its deadline"
        )
      }
      if (unattendedDeadline)
        assert.equal(attempt.gradingJob?.autoSubmitted, true)
      assert.equal(Number(attempt.score), index === 0 ? 2 : 1)
      assert.equal(Number(attempt.maxScore), questionCount)
      assert.equal(
        attempt.responses.find((row) => row.questionId === questions[0].id)
          ?.answerText,
        answer
      )
      assert.deepEqual(
        attempt.responses
          .find((row) => row.questionId === questions[1].id)
          ?.selectedOptions.map((option) => option.questionOption.key),
        ["A"]
      )
      assert.equal(
        evidence.filter(
          (row) => row.attemptId === attempt.id && row.userId === userId
        ).length,
        questionCount,
        "Exactly one proof row per graded question and candidate"
      )
    }
    const network = participants.map(({ requests }) => requests.snapshot())
    assert.equal(
      network.reduce((n, row) => n + row.failures, 0),
      retryLostResponse || retryLostSubmission ? 1 : 0,
      "Only the deliberately lost acknowledgement may fail"
    )
    assert.equal(
      participants.flatMap(({ pageErrors }) => pageErrors).length,
      0,
      "No uncaught browser errors"
    )
    assert.ok(
      runs.every((run) => run.status === "SUCCEEDED"),
      "No failed assessment tool runs"
    )
    const auditedSaves = runs.filter((run) =>
      run.actionKey.startsWith("attempt.record-answer")
    ).length
    if (retryLostResponse || recoverOffline) {
      assert.equal(
        auditedSaves,
        2,
        "Recovery produced only one committed save for each of the two answers"
      )
    }
    if (retryLostSubmission) {
      assert.equal(
        runs.filter(({ actionKey }) => actionKey === "attempt.submit").length,
        1
      )
    }
    const toolRunDuration = (type: string) =>
      stats(
        runs.flatMap((run) =>
          run.actionKey === type && run.startedAt && run.completedAt
            ? [run.completedAt.getTime() - run.startedAt.getTime()]
            : []
        )
      )
    const numericRequests = numeric.map((row) => row.requests)
    console.log(
      JSON.stringify(
        {
          venue: "isolated loopback fixture",
          candidateCount,
          questionCount,
          scenario: retryLostResponse
            ? "recover lost save acknowledgement across document reload"
            : retryLostSubmission
              ? "recover a lost receipt after durable submission"
              : recoverOffline
                ? "offline IndexedDB draft recovery and concurrent tab exclusion"
                : unattendedDeadline
                  ? "server deadline finalization without an open exam browser"
                  : waitForDeadline
                    ? "ordinary automatic deadline submission"
                    : "normal assessment",
          paperOpen: stats(paperOpen),
          startToFirstQuestion: stats(start),
          numericEdit: stats(numeric.map((row) => row.editMs)),
          numericAcknowledgement: stats(
            numeric.map((row) => row.acknowledgementMs)
          ),
          numericRequests,
          nextQuestion: stats(choice.map((row) => row.navigation)),
          choiceAcknowledgement: stats(choice.map((row) => row.choiceSave)),
          navigationAndChoiceRequests: choice.map((row) => row.requests),
          resume: stats(resume),
          ...(automaticSubmission
            ? { waitForAutoSubmitAndResult: stats(submit) }
            : {
                submitToResult: stats(submit),
                submitActionResponse: stats(receipts),
              }),
          chromiumEdit: {
            mainThreadMs: stats(numeric.map(({ render }) => render.mainThread)),
            scriptMs: stats(numeric.map(({ render }) => render.script)),
            layoutAndStyleMs: stats(
              numeric.map(({ render }) => render.layoutAndStyle)
            ),
          },
          chromiumNavigation: {
            mainThreadMs: stats(choice.map(({ render }) => render.mainThread)),
            scriptMs: stats(choice.map(({ render }) => render.script)),
            layoutAndStyleMs: stats(
              choice.map(({ render }) => render.layoutAndStyle)
            ),
          },
          actionResponse: stats(network.flatMap((row) => row.durations)),
          timeInAuditedSubmit: toolRunDuration("attempt.submit"),
          auditedSaves,
          browserActionRequests: network.reduce((n, row) => n + row.count, 0),
          requestsPerSecond: Number(
            (
              network.reduce((n, row) => n + row.count, 0) / measuredDuration
            ).toFixed(2)
          ),
          actionErrors: 0,
          recoveredLostSaveReplies: Number(retryLostResponse),
          recoveredLostSubmissionReplies: Number(retryLostSubmission),
          recoveredOfflineDrafts: Number(recoverOffline),
          persistedAttempts: attempts.length,
          persistedEvidence: evidence.length,
        },
        null,
        2
      )
    )
  } catch (error) {
    console.error(`Assessment benchmark failed during ${phase}.`)
    throw error
  } finally {
    await browser.close()
    await prisma.$disconnect()
  }
}

run().catch((error: unknown) => {
  // Avoid printing connection-string input or browser state from error objects.
  console.error(error instanceof Error ? error.name : "Unknown benchmark error")
  process.exitCode = 1
})
