import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { readFile, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"
import { Client } from "pg"

const folder = process.argv[2]
assert.ok(folder)
const state = JSON.parse(
  await readFile(resolve(folder, "native-status.json"), "utf8")
)
assert.equal(state.runtime, "native")
assert.equal(state.env.API_URL, "http://127.0.0.1:55421")
const database = new URL(state.env.DB_URL)
assert.equal(database.protocol, "postgresql:")
assert.equal(database.host, "127.0.0.1:55432")
assert.equal(database.pathname, "/postgres")
assert.ok(!database.search && !database.hash)
const client = new Client({
  connectionString: database.href,
  connectionTimeoutMillis: 5000,
})
await client.connect()
try {
  const { rowCount } = await client.query(
    "SELECT 1 FROM pg_database WHERE datname = 'character_arc_fixture'"
  )
  if (!rowCount)
    await client.query(
      "CREATE DATABASE character_arc_fixture OWNER postgres TEMPLATE template0"
    )
} finally {
  await client.end()
}

const passwordFile = resolve(folder, "test-password")
let password = await readFile(passwordFile, "utf8").catch((error) => {
  if (error.code !== "ENOENT") throw error
  return ""
})
if (!password) {
  password = `LocalAa9-${randomBytes(20).toString("base64url")}`
  await writeFile(passwordFile, password, { mode: 0o600, flag: "wx" })
}
database.pathname = "/character_arc_fixture"
const env = {
  ...process.env,
  DATABASE_URL: database.href,
  FIXTURE_TEST_PASSWORD: password,
  FIXTURE_ANON_KEY: state.env.PUBLISHABLE_KEY,
  FIXTURE_SERVICE_KEY: state.env.SECRET_KEY,
}
const seedAccounts = fileURLToPath(new URL("./seed-auth.mjs", import.meta.url))
assert.equal(
  spawnSync(process.execPath, [seedAccounts, resolve(folder, "app.env")], {
    env,
    stdio: "inherit",
  }).status,
  0
)
