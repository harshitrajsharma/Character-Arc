import { writeFile, rename } from "node:fs/promises"
import { setTimeout as delay } from "node:timers/promises"

const origin = "http://127.0.0.1:55421"
const email = "character-arc-cloud-fixture@example.com"
const password = process.env.FIXTURE_TEST_PASSWORD
const output = process.argv[2]

let database
try {
  database = new URL(process.env.DATABASE_URL)
} catch {
  throw new Error("The fixture database URL is invalid.")
}

if (
  !password ||
  !output ||
  database.protocol !== "postgresql:" ||
  database.hostname !== "127.0.0.1" ||
  database.port !== "55432" ||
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
  if (attempt === 39)
    throw new Error("The local Auth service never became healthy.")
  await delay(1500)
}

async function authenticate(path) {
  return fetch(`${origin}/auth/v1/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      data: { full_name: "Cloud Fixture" },
    }),
    signal: AbortSignal.timeout(10000),
  })
}

let session = await authenticate("token?grant_type=password")
if (session.status === 400) {
  const signup = await authenticate("signup")
  if (!signup.ok)
    throw new Error(`Local fixture signup returned HTTP ${signup.status}.`)
  session = await authenticate("token?grant_type=password")
}
if (!session.ok)
  throw new Error(`Local fixture sign-in returned HTTP ${session.status}.`)

const { user } = await session.json()
if (!/^[0-9a-f-]{36}$/i.test(user?.id ?? "")) {
  throw new Error("Local Auth did not return a valid fixture user.")
}

const values = {
  DATABASE_URL: database.href,
  DIRECT_URL: database.href,
  NEXT_PUBLIC_SUPABASE_URL: origin,
  // The test gateway serves Auth only and does not require an API gateway key.
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "character-arc-loopback-fixture",
  NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3200",
  E2E_BASE_URL: "http://127.0.0.1:3200",
  E2E_USER_EMAIL: email,
  E2E_USER_PASSWORD: password,
  E2E_WORKSPACE_SLUG: `personal-${user.id}`,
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
  "Local Auth sign-in returned HTTP 200 and the fixture identity is available."
)
