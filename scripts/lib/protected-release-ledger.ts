import { execFileSync } from "node:child_process"

export const ledgerPath = "lib/tools/trusted-release-fingerprints.json"

function git(args: string[]) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim()
}

export function assertProtectedReleaseLedger(
  ref: string,
  ledger: Record<string, string>
) {
  let contents: string
  try {
    if (git(["rev-parse", "--is-shallow-repository"]) !== "false")
      throw new Error("Full Git history is required.")
    const commit = git([
      "rev-parse",
      "--verify",
      "--end-of-options",
      `${ref}^{commit}`,
    ])
    git(["merge-base", "--is-ancestor", commit, "HEAD"])
    const entry = git(["ls-tree", commit, "--", ledgerPath])
    if (!entry) {
      // A missing path is valid only before the ledger ever appeared on this
      // base's history. Full history is required to distinguish deletion.
      if (
        git(["log", "--full-history", "--format=%H", commit, "--", ledgerPath])
      )
        throw new Error("The protected ledger was deleted.")
      return
    }
    contents = git(["show", `${commit}:${ledgerPath}`])
  } catch {
    throw new Error(
      "Protected release ledger base is unavailable or its history is invalid."
    )
  }
  const previous: unknown = JSON.parse(contents)
  if (
    !previous ||
    typeof previous !== "object" ||
    Array.isArray(previous) ||
    Object.keys(previous).length === 0
  )
    throw new Error("Protected release ledger is invalid.")
  for (const [version, fingerprint] of Object.entries(previous)) {
    if (
      typeof fingerprint !== "string" ||
      !/^[a-f0-9]{64}$/.test(fingerprint) ||
      ledger[version] !== fingerprint
    )
      throw new Error(`Previously reviewed fingerprint changed for ${version}.`)
  }
}
