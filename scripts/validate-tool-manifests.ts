import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { formatMcpToolName } from "@/lib/mcp/contracts"
import { parseToolManifest } from "@/lib/tools/contracts"
import { canonicalJson } from "@/lib/tools/manifest-identity"
import { listTrustedToolReleases } from "@/lib/tools/registry"

import { assertProtectedReleaseLedger, ledgerPath } from "./lib/protected-release-ledger"
const ledger = JSON.parse(readFileSync(ledgerPath, "utf8")) as Record<
  string,
  string
>
const wireNames = new Map<string, string>()
const artifacts = listTrustedToolReleases({ includePaused: true })

for (const { manifest, capabilities, handlerVersion } of artifacts) {
  const parsed = parseToolManifest(manifest)
  const identity = `${parsed.tool.key}@${parsed.release.version}`
  if (
    new Set(parsed.actions.map((action) => action.key)).size !==
    Object.keys(capabilities).length
  )
    throw new Error(`Incomplete capability classifications for ${identity}`)
  for (const action of parsed.actions) {
    const capability = capabilities[action.key]
    if (
      !capability ||
      !Number.isInteger(capability.major) ||
      capability.major < 1 ||
      capability.effect !==
        (action.requiredPermissions.every((key) =>
          key.startsWith("blocks.read")
        )
          ? "read"
          : "mutate") ||
      (capability.legacyOAuth === "read" && !action.readOnly) ||
      (capability.legacyOAuth === "write" && Boolean(action.readOnly))
    )
      throw new Error(
        `Unreviewed capability contract for ${identity}:${action.key}`
      )
    const wireName = formatMcpToolName(parsed.tool.key, action.key)
    const key = `${parsed.tool.key}:${action.key}`
    if (wireNames.has(wireName) && wireNames.get(wireName) !== key)
      throw new Error(`Conflicting MCP tool name: ${wireName}`)
    wireNames.set(wireName, key)
  }
  const fingerprint = createHash("sha256")
    .update(canonicalJson({ manifest, capabilities, handlerVersion }))
    .digest("hex")
  if (ledger[identity] !== fingerprint)
    throw new Error(
      `Immutable release fingerprint mismatch for ${identity}. Publish a new version.`
    )
  console.log(`Validated ${identity}`)
}

// The event provides an immutable base SHA. Local fallback is the checked-out
// parent, when available. GitHub uses an all-zero before SHA for a first push.
const base = process.env.CHARACTER_ARC_RELEASE_BASE
if (base && !/^0{40}$/.test(base)) assertProtectedReleaseLedger(base, ledger)
else if (!base) {
  const parent = spawnSync("git", ["rev-parse", "--verify", "HEAD^"], { stdio: "ignore" })
  if (parent.status === 0) assertProtectedReleaseLedger("HEAD^", ledger)
}
