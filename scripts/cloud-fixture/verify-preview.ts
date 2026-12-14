import assert from "node:assert/strict"
import { chromium } from "playwright"
import sharp from "sharp"
import { prisma } from "../../lib/prisma"

const local = new URL("http://127.0.0.1:3000")
const forwarded = process.argv.includes("--forwarded-preview")
assert.equal(process.env.NEXT_PUBLIC_CHARACTER_ARC_LOCAL_AUTH, "1")
assert.equal(process.env.E2E_BASE_URL, local.origin)
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:55421")
const database = new URL(process.env.DATABASE_URL ?? "")
assert.equal(database.host, "127.0.0.1:55432")
assert.equal(database.pathname, "/character_arc_fixture")
const origin = forwarded
  ? new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "")
  : local
if (forwarded)
  assert.match(origin.hostname, /^[a-z0-9-]+--3000--preview\.chatgpt\.site$/)

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--no-sandbox"],
})
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  })
  const page = await context.newPage()
  page.setDefaultTimeout(60_000)
  page.setDefaultNavigationTimeout(120_000)
  if (forwarded) {
    // Exercise preview Host/Origin, redirects, and Secure cookies without a
    // Codex account session. Requests go to the actual running Next.js app.
    await page.route(`${origin.origin}/**`, async (route) => {
      const request = route.request()
      const source = new URL(request.url())
      const target = new URL(source.pathname + source.search, local)
      const headers = await request.allHeaders()
      delete headers["content-length"]
      delete headers["accept-encoding"]
      headers.host = origin.host
      headers["x-forwarded-host"] = origin.host
      headers["x-forwarded-proto"] = "https"
      const response = await context.request.fetch(target.href, {
        method: request.method(),
        headers,
        data: request.postDataBuffer() ?? undefined,
        maxRedirects: 0,
        timeout: 120_000,
      })
      const location = response.headers().location
      if (
        request.isNavigationRequest() &&
        [301, 302, 303, 307, 308].includes(response.status()) &&
        location
      ) {
        // Chromium can follow an intercepted HTTP redirect outside its route
        // handler. Check the target and issue a new intercepted navigation.
        const next = new URL(location, source)
        assert.equal(next.origin, origin.origin)
        const cookie = response.headers()["set-cookie"]
        await route.fulfill({
          contentType: "text/html",
          ...(cookie && { headers: { "set-cookie": cookie } }),
          body: `<!doctype html><script>location.replace(${JSON.stringify(next.href).replaceAll("<", "\\u003c")})</script>`,
        })
        return
      }
      await route.fulfill({ response })
    })
  }
  const slug = process.env.E2E_WORKSPACE_SLUG ?? ""
  await page.goto(`${origin.origin}/workspace/${slug}`, {
    waitUntil: "domcontentloaded",
  })
  await page.waitForURL(
    (url) => url.origin === origin.origin && url.pathname === "/login"
  )
  assert.equal(
    new URL(page.url()).searchParams.get("next"),
    `/workspace/${slug}`
  )
  const email = process.env.E2E_USER_EMAIL!
  const password = process.env.E2E_USER_PASSWORD!
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await page.waitForURL(
    (url) =>
      url.origin === origin.origin && url.pathname.startsWith("/workspace")
  )
  await page.getByRole("heading", { name: "Workspace", exact: true }).waitFor()
  const session = (await context.cookies(origin.origin)).filter((cookie) =>
    cookie.name.startsWith("sb-127-auth-token")
  )
  assert.ok(
    session.length > 0,
    "Expected a Supabase session cookie on the app origin"
  )
  if (forwarded) assert.ok(session.every((cookie) => cookie.secure))
  const statuses = await page.evaluate(
    async ({ email, password, apikey }) => {
      const root = "/api/local-supabase/auth/v1"
      const login = await fetch(`${root}/token?grant_type=password`, {
        method: "POST",
        headers: { apikey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
      const accessToken = (await login.json()).access_token
      const user = await fetch(`${root}/user`, {
        headers: { apikey, Authorization: `Bearer ${accessToken}` },
      })
      const blocked = await fetch(`${root}/admin/users`, {
        headers: { apikey },
      })
      return [login.status, user.status, blocked.status]
    },
    {
      email,
      password,
      apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    }
  )
  assert.deepEqual(statuses, [200, 200, 404])
  console.log(
    "Workspace sign-in, redirect, session cookies and same-origin Auth passed."
  )

  if (!forwarded) {
    const draft = await prisma.block.findFirstOrThrow({
      where: { slug: "gate-cse-draft", workspace: { slug } },
      select: { id: true },
    })
    await page.goto(
      `${origin.origin}/workspace/${slug}/assessments/${draft.id}/questions/new`,
      {
        waitUntil: "domcontentloaded",
      }
    )
    await page
      .getByRole("button", { name: "Insert image", exact: true })
      .first()
      .click()
    const pixels = await sharp({
      create: { width: 60, height: 40, channels: 3, background: "#173d78" },
    })
      .png()
      .toBuffer()
    await page.getByLabel("Image file", { exact: true }).setInputFiles({
      name: "local-storage-probe.png",
      mimeType: "image/png",
      buffer: pixels,
    })
    await page
      .getByLabel("Image description", { exact: true })
      .fill("Local Storage test diagram")
    await page
      .getByRole("button", { name: "Upload & insert", exact: true })
      .click()
    const image = page.getByRole("img", {
      name: "Local Storage test diagram",
      exact: true,
    })
    await image.waitFor()
    const uri = new URL((await image.getAttribute("src"))!, origin)
    assert.match(uri.pathname, /^\/api\/question-images\/[a-f0-9-]{36}$/)
    const privateImage = await context.request.get(uri.href)
    assert.equal(privateImage.status(), 200)
    assert.match(privateImage.headers()["content-type"], /^image\/webp/)
    const guest = await browser.newContext()
    try {
      const denied = await guest.request.get(uri.href, { maxRedirects: 0 })
      assert.ok([401, 403, 404].includes(denied.status()))
    } finally {
      await guest.close()
    }
    console.log("Question-image upload and protected WebP serving passed.")
  }
} finally {
  await browser.close()
  await prisma.$disconnect()
}
