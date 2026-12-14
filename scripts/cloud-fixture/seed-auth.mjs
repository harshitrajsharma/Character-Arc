import { createHmac } from "node:crypto"
import { writeFile, rename } from "node:fs/promises"
import { setTimeout as delay } from "node:timers/promises"
import { createClient } from "@supabase/supabase-js"

const origin = "http://127.0.0.1:55421"
const email = "character-arc-cloud-fixture@example.com"
const reviewerEmail = "character-arc-reviewer@example.com"
const {
  FIXTURE_TEST_PASSWORD: password,
  FIXTURE_ANON_KEY: anonKey,
  FIXTURE_SERVICE_KEY: serviceKey,
  FIXTURE_SITE_URL: site,
} = process.env
const output = process.argv[2]
const database = new URL(process.env.DATABASE_URL ?? "")

if (
  !password ||
  !serviceKey ||
  !anonKey ||
  !site ||
  !output ||
  database.protocol !== "postgresql:" ||
  database.host !== "127.0.0.1:55432" ||
  database.pathname !== "/character_arc_fixture"
) {
  throw new Error(
    "The fixture requires its generated credentials and loopback database."
  )
}

for (let attempt = 0; ; attempt++) {
  const health = await fetch(`${origin}/auth/v1/health`, {
    signal: AbortSignal.timeout(1500),
  }).catch(() => null)
  if (health?.ok) break
  if (attempt === 39) throw new Error("Local Auth never became healthy.")
  await delay(1500)
}

async function ensureAccount(email, accountPassword, name) {
  const authenticate = (path) =>
    fetch(`${origin}/auth/v1/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anonKey },
      body: JSON.stringify({
        email,
        password: accountPassword,
        data: { full_name: name },
      }),
      signal: AbortSignal.timeout(10000),
    })
  let session = await authenticate("token?grant_type=password")
  if (session.status === 400) {
    const signup = await authenticate("signup")
    if (!signup.ok)
      throw new Error(`Local signup returned HTTP ${signup.status}.`)
    session = await authenticate("token?grant_type=password")
  }
  if (!session.ok)
    throw new Error(`Local sign-in returned HTTP ${session.status}.`)
  const { user } = await session.json()
  if (!/^[0-9a-f-]{36}$/i.test(user?.id ?? ""))
    throw new Error("Local Auth did not return a valid user.")
  return user
}

const user = await ensureAccount(email, password, "GATE CSE Learner")
const reviewerPassword = `LocalAa9-${createHmac("sha256", password).update(reviewerEmail).digest("base64url")}`
await ensureAccount(reviewerEmail, reviewerPassword, "GATE CSE Reviewer")

const bucket = "character-arc-question-images"
const storage = createClient(origin, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: (input, init) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(3000) }),
  },
}).storage

for (let attempt = 0; ; attempt++) {
  const { data, error } = await storage.getBucket(bucket)
  if (data) {
    if (data.public)
      throw new Error("The question-images bucket must be private.")
    break
  }
  if (String(error?.statusCode) === "404") {
    const { error: creationError } = await storage.createBucket(bucket, {
      public: false,
      allowedMimeTypes: ["image/webp"],
      fileSizeLimit: 5242880,
    })
    if (creationError)
      throw new Error(
        `Local bucket creation failed (HTTP ${creationError.statusCode ?? "unknown"}).`
      )
    break
  }
  if (attempt === 29)
    throw new Error(
      `Local Storage never became ready (HTTP ${error?.statusCode ?? "unknown"}).`
    )
  await delay(1000)
}

const values = {
  DATABASE_URL: database.href,
  DIRECT_URL: database.href,
  NEXT_PUBLIC_SUPABASE_URL: origin,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: anonKey,
  NEXT_PUBLIC_SITE_URL: site,
  SUPABASE_SECRET_KEY: serviceKey,
  SUPABASE_QUESTION_IMAGES_BUCKET: bucket,
  E2E_BASE_URL: "http://127.0.0.1:3000",
  E2E_USER_EMAIL: email,
  E2E_USER_PASSWORD: password,
  E2E_WORKSPACE_SLUG: `personal-${user.id}`,
  FIXTURE_REVIEWER_EMAIL: reviewerEmail,
  FIXTURE_REVIEWER_PASSWORD: reviewerPassword,
}
await writeFile(
  `${output}.tmp`,
  Object.entries(values)
    .map(([key, value]) => `${key}=${value}\n`)
    .join(""),
  { mode: 0o600 }
)
await rename(`${output}.tmp`, output)
console.log(
  "Both local accounts signed in and the private question-images bucket is ready."
)
