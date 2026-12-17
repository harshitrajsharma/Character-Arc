import { listTrustedToolReleases } from "@/lib/tools/registry"
import { syncTools } from "@/lib/tools/sync-registry"
import {
  formatRedactedTarget,
  groupTrustedReleasesByTool,
  rejectCliCredentialArgs,
  selectLatestTrustedReleases,
  type SelectedToolRelease,
} from "./lib/remote-registry-sync-helpers"
import {
  askPlainLine,
  assertInteractiveTty,
  handleRemoteCliError,
  promptRemoteDatabaseContext,
  runWithReleaseDatabaseUrl,
} from "./lib/remote-release-cli"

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
      "- Activate staged releases across workspaces with: npm run db:promote-releases:remote",
      "  or per installation with: npm run db:change-tool-release",
    ].join("\n")
  )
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
  console.log(
    `  [1] Latest version of every active tool (${latestSummary}) [default]`
  )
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
    throw new Error(
      `Select a release number between 1 and ${numbered.length}.`
    )
  }
  return [numbered[pickIndex - 1]!]
}

async function main() {
  const mode = rejectCliCredentialArgs(process.argv.slice(2))
  if (mode === "help") {
    printUsage()
    return
  }

  if (!assertInteractiveTty()) return

  const target = await promptRemoteDatabaseContext()
  const selectedReleases = await selectReleasesToStage()

  console.log("\nReview remote registry staging target (credentials redacted):")
  console.log(
    formatRedactedTarget({
      url: target.url,
      projectRef: target.projectRef,
      caFile: target.caFile,
      releases: selectedReleases,
    })
  )
  console.log(
    "\nNote: Only immutable ToolRelease rows and metadata will be staged; existing workspace installation pointers stay unchanged."
  )

  const confirm = (
    await askPlainLine(
      `Type exact project ref "${target.projectRef}" to confirm staging: `
    )
  ).trim()

  if (confirm !== target.projectRef) {
    console.log(
      "Confirmation did not match project ref. Aborted without connecting."
    )
    process.exitCode = 1
    return
  }

  await runWithReleaseDatabaseUrl(target.url, async () => {
    for (const item of selectedReleases) {
      console.log(`\nStaging ${item.toolKey}@${item.version}...`)
      await syncTools([item.toolKey], item.version, "remote-db", {
        projectRef: target.projectRef,
        caFile: target.caFile,
      })
    }
  })

  console.log("\nRemote registry staging complete:")
  for (const item of selectedReleases) {
    console.log(`  - ${item.toolKey}@${item.version}`)
  }
  console.log("Existing workspace installation pointers were preserved.")
  console.log(
    "When ready to promote workspace installations, use: npm run db:promote-releases:remote"
  )
  console.log(
    "Or activate/roll back a single installation with: npm run db:change-tool-release"
  )
}

main().catch((error: unknown) => {
  handleRemoteCliError(
    error,
    "Remote registry sync failed. No changes guaranteed."
  )
})
