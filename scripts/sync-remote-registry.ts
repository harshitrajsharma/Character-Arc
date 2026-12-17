import { createInterface } from "node:readline/promises"
import { listTrustedToolReleases } from "@/lib/tools/registry"
import { ReleaseDatabaseTargetError } from "@/lib/tools/release-database"
import { syncTools } from "@/lib/tools/sync-registry"
import {
  extractSupabaseProjectRef,
  formatRedactedTarget,
  groupTrustedReleasesByTool,
  rejectCliCredentialArgs,
  selectLatestTrustedReleases,
  validateRemoteSyncTarget,
  type SelectedToolRelease,
} from "./lib/remote-registry-sync-helpers"

const SUPABASE_REF_PATTERN = /^[a-z0-9]{20}$/

class InterruptedPromptError extends Error {
  constructor() {
    super("Aborted by user.")
  }
}

function printUsage() {
  console.log(
    [
      "Usage: npm run db:sync-registry:remote",
      "",
      "Interactive helper for safely staging trusted tool releases to a remote Supabase DB.",
      "- Accepts no URL/credential CLI arguments (only --help) to protect shell history.",
      "- Requires an interactive TTY terminal and masks entered PostgreSQL URLs.",
      "- Never loads .env or .env.local.",
      "- Supports Supabase direct (db.<ref>.supabase.co:5432) and session pooler",
      "  (postgres.<ref>@aws-<n>-<region>.pooler.supabase.com:5432) URLs.",
      "- Stages immutable ToolRelease rows only; workspace installation pointers are preserved.",
      "- Activate staged releases per workspace with: npm run db:change-tool-release",
    ].join("\n")
  )
}

async function readMaskedLine(promptText: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("Interactive TTY terminal is required for masked input.")
  }

  process.stdout.write(promptText)

  return new Promise<string>((resolve, reject) => {
    const chars: string[] = []
    let skippingEscape = false
    const wasRaw = Boolean(process.stdin.isRaw)

    const cleanup = () => {
      process.stdin.removeListener("data", onData)
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(wasRaw)
      }
      process.stdin.pause()
    }

    const onData = (chunk: string | Buffer) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8")
      for (const ch of text) {
        if (skippingEscape) {
          if (ch >= "@" && ch <= "~") {
            skippingEscape = false
          }
          continue
        }
        if (ch === "\u0003") {
          cleanup()
          process.stdout.write("\n")
          reject(new InterruptedPromptError())
          return
        }
        if (ch === "\r" || ch === "\n") {
          cleanup()
          process.stdout.write("\n")
          resolve(chars.join(""))
          return
        }
        if (ch === "\u001b") {
          skippingEscape = true
          continue
        }
        if (ch === "\u007f" || ch === "\b") {
          if (chars.length > 0) {
            chars.pop()
            process.stdout.write("\b \b")
          }
          continue
        }
        if (ch < " ") {
          continue
        }
        chars.push(ch)
        process.stdout.write("*")
      }
    }

    process.stdin.setRawMode(true)
    process.stdin.resume()
    process.stdin.on("data", onData)
  })
}

async function askPlainLine(promptText: string): Promise<string> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  try {
    return await rl.question(promptText)
  } finally {
    rl.close()
  }
}

async function resolveDatabaseUrl(
  existingEnvUrl: string | undefined
): Promise<string> {
  if (existingEnvUrl && existingEnvUrl.trim().length > 0) {
    const answer = (
      await askPlainLine(
        "CHARACTER_ARC_RELEASE_DATABASE_URL is already set in this environment. Reuse it? [Y/n]: "
      )
    )
      .trim()
      .toLowerCase()
    if (answer === "" || answer === "y" || answer === "yes") {
      return existingEnvUrl.trim()
    }
    if (answer !== "n" && answer !== "no") {
      throw new Error("Please answer Y or n when choosing whether to reuse the environment URL.")
    }
  }

  const entered = (
    await readMaskedLine(
      "Enter remote Supabase PostgreSQL URL (port 5432 direct or session pooler, masked): "
    )
  ).trim()

  if (!entered) {
    throw new Error("No database URL entered. Aborted.")
  }
  return entered
}

async function selectReleasesToStage(): Promise<SelectedToolRelease[]> {
  const activeReleases = listTrustedToolReleases({ includePaused: false })
  const grouped = groupTrustedReleasesByTool(activeReleases)
  const latestReleases = selectLatestTrustedReleases(activeReleases)

  if (latestReleases.length === 0) {
    throw new Error("No active trusted tool releases are available to stage.")
  }

  const numbered: SelectedToolRelease[] = []
  console.log("\nActive trusted tool releases:")
  for (const group of grouped) {
    console.log(`  ${group.toolKey} (${group.name}):`)
    for (const item of group.versions) {
      numbered.push(item)
      const index = numbered.length
      const suffix = item.version === group.latestVersion ? " [latest]" : ""
      console.log(`    ${index}. ${item.toolKey}@${item.version}${suffix}`)
    }
  }

  const latestSummary = latestReleases
    .map((item) => `${item.toolKey}@${item.version}`)
    .join(", ")

  console.log("\nChoose releases to stage:")
  console.log(`  [1] Latest version of every active tool (${latestSummary}) [default]`)
  console.log("  [2] Pick one specific tool@version from the numbered list")

  const modeAnswer = (await askPlainLine("Selection [1]: ")).trim()
  if (modeAnswer === "" || modeAnswer === "1") {
    return latestReleases
  }
  if (modeAnswer !== "2") {
    throw new Error("Invalid selection. Enter 1 or 2.")
  }

  const pickRaw = (
    await askPlainLine(`Enter release number (1-${numbered.length}): `)
  ).trim()
  if (!/^\d+$/.test(pickRaw)) {
    throw new Error("Invalid release number.")
  }
  const pickIndex = Number.parseInt(pickRaw, 10)
  if (pickIndex < 1 || pickIndex > numbered.length) {
    throw new Error(`Select a release number between 1 and ${numbered.length}.`)
  }
  return [numbered[pickIndex - 1]!]
}

async function main() {
  const mode = rejectCliCredentialArgs(process.argv.slice(2))
  if (mode === "help") {
    printUsage()
    return
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      "Interactive TTY terminal required: stdin and stdout must be TTYs so PostgreSQL credentials are read via masked input without shell history exposure."
    )
    process.exitCode = 1
    return
  }

  const hadOriginalEnvUrl = Object.prototype.hasOwnProperty.call(
    process.env,
    "CHARACTER_ARC_RELEASE_DATABASE_URL"
  )
  const originalEnvUrl = process.env.CHARACTER_ARC_RELEASE_DATABASE_URL

  const url = await resolveDatabaseUrl(originalEnvUrl)

  let projectRef = extractSupabaseProjectRef(url)
  if (projectRef) {
    console.log(`Detected Supabase project ref: ${projectRef}`)
  } else {
    console.log(
      "Could not infer the Supabase project ref automatically from URL host/username."
    )
    projectRef = (
      await askPlainLine(
        "Enter Supabase project ref (20 lowercase alphanumeric characters): "
      )
    ).trim()
    if (!SUPABASE_REF_PATTERN.test(projectRef)) {
      throw new ReleaseDatabaseTargetError(
        "Invalid Supabase project ref. Expected 20 lowercase alphanumeric characters."
      )
    }
  }

  const caRaw = (
    await askPlainLine(
      "Optional Supabase CA certificate path (Enter to skip / use OS trust store): "
    )
  ).trim()
  const caFile = caRaw || undefined

  validateRemoteSyncTarget({ url, projectRef, caFile })

  const selectedReleases = await selectReleasesToStage()

  console.log("\nReview remote registry staging target (credentials redacted):")
  console.log(
    formatRedactedTarget({
      url,
      projectRef,
      caFile,
      releases: selectedReleases,
    })
  )
  console.log(
    "\nNote: Only immutable ToolRelease rows and metadata will be staged; existing workspace installation pointers stay unchanged."
  )

  const confirm = (
    await askPlainLine(
      `Type exact project ref "${projectRef}" to confirm staging: `
    )
  ).trim()

  if (confirm !== projectRef) {
    console.log("Confirmation did not match project ref. Aborted without connecting.")
    process.exitCode = 1
    return
  }

  process.env.CHARACTER_ARC_RELEASE_DATABASE_URL = url
  try {
    for (const item of selectedReleases) {
      console.log(`\nStaging ${item.toolKey}@${item.version}...`)
      await syncTools([item.toolKey], item.version, "remote-db", {
        projectRef,
        caFile,
      })
    }
  } finally {
    if (hadOriginalEnvUrl) {
      process.env.CHARACTER_ARC_RELEASE_DATABASE_URL = originalEnvUrl
    } else {
      delete process.env.CHARACTER_ARC_RELEASE_DATABASE_URL
    }
  }

  console.log("\nRemote registry staging complete:")
  for (const item of selectedReleases) {
    console.log(`  - ${item.toolKey}@${item.version}`)
  }
  console.log(
    "Existing workspace installation pointers were preserved."
  )
  console.log(
    "When ready to activate or roll back a workspace installation, use: npm run db:change-tool-release"
  )
}

main().catch((error: unknown) => {
  if (error instanceof InterruptedPromptError) {
    console.error("Aborted by user.")
    process.exitCode = 130
    return
  }
  if (error instanceof ReleaseDatabaseTargetError) {
    console.error(`Target validation failed: ${error.message}`)
    process.exitCode = 1
    return
  }
  const message =
    error instanceof Error && error.message
      ? error.message
      : "Remote registry sync failed. No changes guaranteed."
  console.error(message)
  process.exitCode = 1
})
