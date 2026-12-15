import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { formatMcpToolName } from "@/lib/mcp/contracts"
import { parseToolManifest } from "@/lib/tools/contracts"
import { canonicalJson } from "@/lib/tools/manifest-identity"
import { listTrustedToolReleases } from "@/lib/tools/registry"

const ledgerPath = "lib/tools/trusted-release-fingerprints.json"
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
      capability.major !== 1 ||
      capability.effect !==
        (action.requiredPermissions.every((key) =>
          key.startsWith("blocks.read")
        )
          ? "read"
          : "mutate") ||
      (capability.legacyOAuth === "read") !== Boolean(action.readOnly)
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

// CI may set a protected base SHA. Local verification also detects edits to
// fingerprints already reviewed in the parent or on the merge base.
for (const ref of [
  process.env.CHARACTER_ARC_RELEASE_BASE,
  "HEAD^",
  "origin/main",
].filter(Boolean)) {
  const previous = spawnSync("git", ["show", `${ref}:${ledgerPath}`], {
    encoding: "utf8",
  })
  if (previous.status !== 0) {
    if (ref === process.env.CHARACTER_ARC_RELEASE_BASE)
      throw new Error(
        "Configured protected release ledger base is unavailable."
      )
    continue
  }
  for (const [version, fingerprint] of Object.entries(
    JSON.parse(previous.stdout)
  )) {
    if (ledger[version] !== fingerprint)
      throw new Error(`Previously reviewed fingerprint changed for ${version}.`)
  }
}
