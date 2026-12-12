import { chromium } from "playwright"
const base = process.env.E2E_BASE_URL
const root = `/workspace/${encodeURIComponent(process.env.E2E_WORKSPACE_SLUG)}`
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
})
const nav = { waitUntil: "domcontentloaded", timeout: 90000 }
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  })
  await page.addInitScript(() => {
    window.__perf = { lcp: 0, cls: 0 }
    for (const type of ["largest-contentful-paint", "layout-shift"]) {
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (type === "largest-contentful-paint")
              window.__perf.lcp = e.startTime
            else if (!e.hadRecentInput) window.__perf.cls += e.value
          }
        }).observe({ type, buffered: true })
      } catch {}
    }
  })
  const errors = []
  page.on("pageerror", (e) => errors.push(e.name))
  await page.goto(base, nav)
  await page.locator("main").first().waitFor()
  await page.waitForTimeout(450)
  const publicMetrics = await page.evaluate(() => ({
    lcp: Math.round(window.__perf.lcp),
    cls: Number(window.__perf.cls.toFixed(3)),
    ttfb: Math.round(
      performance.getEntriesByType("navigation")[0].responseStart
    ),
  }))
  console.log("Landing lab", JSON.stringify(publicMetrics))
  await page.goto(`${base}/login`, nav)
  await page.locator('input[name="email"]').fill(process.env.E2E_USER_EMAIL)
  await page
    .locator('input[name="password"]')
    .fill(process.env.E2E_USER_PASSWORD)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL((u) => u.pathname === root, { timeout: 90000 })
  const samples = {}
  for (const [key, path] of [
    ["workspace", root],
    ["examPrep", `${root}/exam-prep`],
    ["assessments", `${root}/assessments`],
    ["goals", `${root}/goals-paths`],
  ]) {
    samples[key] = []
    for (let i = 0; i < 3; i++) {
      const start = performance.now()
      const response = await page.goto(`${base}${path}`, nav)
      await page.locator("h1").first().waitFor({ timeout: 30000 })
      const shown = Math.round(performance.now() - start)
      const timings = await page.evaluate(() => {
        const m = performance.getEntriesByType("navigation")[0]
        return {
          ttfb: Math.round(m.responseStart),
          dom: Math.round(m.domContentLoadedEventEnd),
          styles: performance
            .getEntriesByType("resource")
            .filter(
              (x) => x.initiatorType === "css" || x.initiatorType === "link"
            ).length,
        }
      })
      samples[key].push({ status: response.status(), shown, ...timings })
    }
  }
  console.log("Fixture navigation", JSON.stringify(samples))
  console.log("Page exceptions", JSON.stringify(errors))
} finally {
  await browser.close()
}
