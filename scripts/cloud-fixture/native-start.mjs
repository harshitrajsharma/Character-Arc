import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { createServer } from "node:http"
import { mkdir, open, rename, rm, stat } from "node:fs/promises"
import { join } from "node:path"
import { spawn, spawnSync } from "node:child_process"
import { once } from "node:events"

const [directory, project] = process.argv.slice(2)
assert.ok(directory && project)
assert.equal(process.platform, "linux")
assert.equal(process.arch, "x64")
const cli = join(directory, "package/bin/supabase")
const assets = join(directory, "artifacts")
const registry = "https://registry.npmjs.org"
const releases = "https://supabase-cli-artifacts.s3.us-east-1.amazonaws.com"
const versions = {
  postgres: "17.12.0.006-r0",
  auth: "v2.199.0-r0",
  storage: "v1.106.5-r0",
}

async function download(url, path) {
  if (await stat(path).catch(() => null)) return
  const temp = `${path}.${process.pid}.tmp`
  try {
    const result = spawnSync(
      "curl",
      ["-fsSL", "--retry", "2", "--max-time", "120", "-o", temp, url],
      { stdio: "inherit" }
    )
    assert.equal(
      result.status,
      0,
      `Download failed for ${new URL(url).hostname}`
    )
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
}

await mkdir(assets, { recursive: true })
if (!(await stat(cli).catch(() => null))) {
  const archive = join(directory, "supabase-cli-linux-x64-3.6.0.tgz")
  await download(
    `${registry}/@supabase/cli-linux-x64/-/cli-linux-x64-3.6.0.tgz`,
    archive
  )
  const hash = createHash("sha512")
  for await (const chunk of createReadStream(archive)) hash.update(chunk)
  assert.equal(
    hash.digest("base64"),
    "/At/BWXOj8WdUu8jISetZDCmds1pjHOO/45sA4pprXRBjxpQ5GEZoAvIVlsyV1P2aXYaql/iQcygc9gEa0drDQ==",
    "Supabase CLI package checksum mismatch"
  )
  assert.equal(
    spawnSync("tar", ["-xzf", archive, "-C", directory], { stdio: "inherit" })
      .status,
    0
  )
  await rm(archive)
}

const paths = new Map()
for (const [service, version] of Object.entries(versions)) {
  const tag = `${service}-${version}`
  for (const extension of [".manifest.json", ".tar.zst"]) {
    const name = `${tag}-linux-amd64${extension}`
    const path = join(assets, name)
    await download(`${releases}/${service}/${version}/${name}`, path)
    paths.set(`/${tag}/${name}`, path)
  }
}

// Use the normal HTTPS proxy for downloads. The pinned CLI independently verifies
// both release checksums before it extracts anything from this loopback mirror.
const mirror = createServer((request, response) => {
  const path = paths.get(request.url)
  if (request.method !== "GET" || !path) {
    response.writeHead(404).end()
    return
  }
  const stream = createReadStream(path)
  stream.once("error", () => response.destroy()).pipe(response)
})
mirror.listen(0, "127.0.0.1")
await once(mirror, "listening")
const log = await open(join(directory, "start.log"), "w", 0o600)
try {
  const child = spawn(
    cli,
    [
      "start",
      "--runtime",
      "native",
      "--eager",
      "--exclude",
      "rest,realtime,studio,functions,analytics,pooler,mail",
    ],
    {
      cwd: project,
      env: {
        ...process.env,
        SUPABASE_INTERNAL_SLIM_RELEASES_URL: `http://127.0.0.1:${mirror.address().port}`,
      },
      stdio: ["ignore", log.fd, log.fd],
    }
  )
  const [status] = await once(child, "exit")
  if (status !== 0)
    throw new Error(
      `Native Supabase failed (exit ${status}). Inspect its private start.log.`
    )
} finally {
  mirror.close()
  await log.close()
}
