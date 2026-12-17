import { changeInstalledRelease } from "@/lib/tools/release-activation"
import { openReleaseDatabase } from "@/lib/tools/release-database"
import {
  formatRedactedTarget,
  planWorkspacePromotions,
  rejectCliCredentialArgs,
  selectLatestTrustedReleases,
  type WorkspacePromotionRecord,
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
      "Usage: npm run db:promote-releases:remote",
      "",
      "Interactive helper for safely promoting active remote workspaces to latest reviewed tool releases.",
      "- Accepts no URL/credential CLI arguments (only --help) to protect shell history.",
      "- Requires an interactive TTY terminal and masks entered PostgreSQL URLs.",
      "- Never loads .env or .env.local.",
      "- Stage target ToolRelease artifacts first with: npm run db:sync-registry:remote",
      "- Runs changeInstalledRelease inside a Serializable transaction per active installation.",
      "- Prints every rollback receiptId created during promotion.",
    ].join("\n")
  )
}

async function main() {
  const mode = rejectCliCredentialArgs(process.argv.slice(2))
  if (mode === "help") {
    printUsage()
    return
  }

  if (!assertInteractiveTty()) return

  const latestReleases = selectLatestTrustedReleases()
  if (latestReleases.length === 0) {
    throw new Error("No active trusted tool releases are available.")
  }

  const target = await promptRemoteDatabaseContext()

  const committedReceipts: Array<{
    workspaceSlug: string
    toolKey: string
    previousVersion: string
    version: string
    receiptId: string
  }> = []

  await runWithReleaseDatabaseUrl(target.url, async () => {
    const prisma = await openReleaseDatabase("remote-db", target.url, {
      projectRef: target.projectRef,
      caFile: target.caFile,
    })

    try {
      const workspaceRows = await prisma.workspace.findMany({
        where: { archivedAt: null },
        orderBy: [{ createdAt: "asc" }, { slug: "asc" }],
        select: {
          id: true,
          slug: true,
          name: true,
          kind: true,
          toolInstallations: {
            orderBy: { toolDefinition: { key: "asc" } },
            select: {
              id: true,
              status: true,
              toolDefinition: {
                select: { key: true, name: true, enabled: true },
              },
              toolRelease: {
                select: { version: true },
              },
            },
          },
        },
      })

      if (workspaceRows.length === 0) {
        console.log("\nNo active workspaces found on remote target.")
        return
      }

      const targetByTool = new Map(
        latestReleases.map((item) => [item.toolKey, item.version])
      )
      const workspaces: WorkspacePromotionRecord[] = workspaceRows.map(
        (ws) => ({
          workspaceId: ws.id,
          slug: ws.slug,
          name: ws.name,
          kind: ws.kind,
          installations: ws.toolInstallations.map((inst) => ({
            installationId: inst.id,
            toolKey: inst.toolDefinition.key,
            toolName: inst.toolDefinition.name,
            status: inst.status,
            enabled: inst.toolDefinition.enabled,
            currentVersion: inst.toolRelease.version,
          })),
        })
      )

      const fullPlan = planWorkspacePromotions(workspaces, latestReleases)

      console.log("\nActive workspaces and installed tool versions:")
      workspaces.forEach((ws, idx) => {
        console.log(`  ${idx + 1}. ${ws.slug} (${ws.name}, ${ws.kind})`)
        if (ws.installations.length === 0) {
          console.log("     (no tool installations)")
          return
        }
        for (const inst of ws.installations) {
          const targetVersion = targetByTool.get(inst.toolKey)
          let note = ""
          if (!targetVersion) {
            note = " [no target release]"
          } else if (!inst.enabled || inst.status !== "ACTIVE") {
            note = ` [${inst.status}]`
          } else if (inst.currentVersion === targetVersion) {
            note = " [latest]"
          } else {
            const planned = fullPlan.promotions.find(
              (p) => p.installationId === inst.installationId
            )
            note = planned
              ? ` -> ${targetVersion} (promotable)`
              : ` (skipped: no reviewed transition to ${targetVersion})`
          }
          console.log(`     - ${inst.toolKey}: ${inst.currentVersion}${note}`)
        }
      })

      if (fullPlan.promotions.length === 0) {
        console.log(
          "\nAll eligible active installations are already at latest or have no reviewed transition."
        )
        if (fullPlan.skipped.length > 0) {
          console.log("Skipped installations:")
          for (const skip of fullPlan.skipped) {
            console.log(
              `  - ${skip.workspaceSlug} | ${skip.toolKey}@${skip.currentVersion}: ${skip.reason}`
            )
          }
        }
        return
      }

      const publishedTargetRows = await prisma.toolRelease.findMany({
        where: {
          status: "PUBLISHED",
          toolDefinition: {
            key: { in: latestReleases.map((item) => item.toolKey) },
          },
        },
        select: {
          version: true,
          toolDefinition: { select: { key: true } },
        },
      })
      const publishedSet = new Set(
        publishedTargetRows.map(
          (row) => `${row.toolDefinition.key}@${row.version}`
        )
      )
      const missingTargets = latestReleases.filter(
        (item) => !publishedSet.has(`${item.toolKey}@${item.version}`)
      )
      if (missingTargets.length > 0) {
        throw new Error(
          `Target releases not staged/published on remote DB: ${missingTargets
            .map((item) => `${item.toolKey}@${item.version}`)
            .join(", ")}. Run npm run db:sync-registry:remote first.`
        )
      }

      const latestLabel = latestReleases
        .map((item) => item.version)
        .join(" / ")

      console.log("\nChoose promotion scope:")
      console.log(
        `  [1] Promote ALL active workspaces to latest (${latestLabel}) (${fullPlan.promotions.length} installation${fullPlan.promotions.length === 1 ? "" : "s"}) [default]`
      )
      console.log("  [2] Pick a single workspace")

      const scopeAnswer = (await askPlainLine("Selection [1]: ")).trim()
      let chosenWorkspaces = workspaces
      if (scopeAnswer === "2") {
        const pickRaw = (
          await askPlainLine(
            `Enter workspace number (1-${workspaces.length}): `
          )
        ).trim()
        if (!/^\d+$/.test(pickRaw)) {
          throw new Error("Invalid workspace number.")
        }
        const pickIndex = Number.parseInt(pickRaw, 10)
        if (pickIndex < 1 || pickIndex > workspaces.length) {
          throw new Error(
            `Select a workspace number between 1 and ${workspaces.length}.`
          )
        }
        chosenWorkspaces = [workspaces[pickIndex - 1]!]
      } else if (scopeAnswer !== "" && scopeAnswer !== "1") {
        throw new Error("Invalid selection. Enter 1 or 2.")
      }

      const selectedPlan = planWorkspacePromotions(
        chosenWorkspaces,
        latestReleases
      )
      if (selectedPlan.promotions.length === 0) {
        console.log(
          "\nSelected workspace has no eligible installations to promote."
        )
        return
      }

      const uniqueTargetReleases = latestReleases.filter((rel) =>
        selectedPlan.promotions.some((p) => p.toolKey === rel.toolKey)
      )

      console.log(
        "\nReview remote release promotion target (credentials redacted):"
      )
      console.log(
        formatRedactedTarget({
          url: target.url,
          projectRef: target.projectRef,
          caFile: target.caFile,
          releases: uniqueTargetReleases,
        })
      )
      console.log("  Planned installation promotions:")
      for (const item of selectedPlan.promotions) {
        console.log(
          `    - ${item.workspaceSlug} | ${item.toolKey}: ${item.expectedVersion} -> ${item.targetVersion}`
        )
      }
      if (selectedPlan.skipped.length > 0) {
        console.log("  Skipped installations (unchanged):")
        for (const skip of selectedPlan.skipped) {
          console.log(
            `    - ${skip.workspaceSlug} | ${skip.toolKey}@${skip.currentVersion}: ${skip.reason}`
          )
        }
      }

      const confirm = (
        await askPlainLine(
          `\nType exact project ref "${target.projectRef}" to confirm promotion: `
        )
      ).trim()

      if (confirm !== target.projectRef) {
        console.log(
          "Confirmation did not match project ref. Aborted without mutating installations."
        )
        process.exitCode = 1
        return
      }

      let promotionFailed = false
      try {
        for (const item of selectedPlan.promotions) {
          const result = await prisma.$transaction(
            (tx) =>
              changeInstalledRelease(tx, {
                workspaceId: item.workspaceId,
                installationId: item.installationId,
                expectedVersion: item.expectedVersion,
                version: item.targetVersion,
              }),
            {
              isolationLevel: "Serializable",
              timeout: 15_000,
            }
          )
          committedReceipts.push({
            workspaceSlug: item.workspaceSlug,
            toolKey: item.toolKey,
            previousVersion: result.previousVersion,
            version: result.version,
            receiptId: result.receiptId,
          })
        }
      } catch (error) {
        promotionFailed = true
        throw error
      } finally {
        if (promotionFailed && committedReceipts.length > 0) {
          console.error(
            "\nReceipts already committed prior to failure (preserve for rollback):"
          )
          for (const receipt of committedReceipts) {
            console.error(
              `  - ${receipt.workspaceSlug} | ${receipt.toolKey}: ${receipt.previousVersion} -> ${receipt.version} | receiptId=${receipt.receiptId}`
            )
          }
        }
      }

      console.log("\nRemote release promotion complete. Receipts:")
      for (const receipt of committedReceipts) {
        console.log(
          `  - ${receipt.workspaceSlug} | ${receipt.toolKey}: ${receipt.previousVersion} -> ${receipt.version} | receiptId=${receipt.receiptId}`
        )
      }
      console.log(
        "To roll back an activation using its receipt, run: npm run db:change-tool-release"
      )
    } finally {
      await prisma.$disconnect()
    }
  })
}

main().catch((error: unknown) => {
  handleRemoteCliError(
    error,
    "Remote release promotion failed. Check receipts above if any completed before failure."
  )
})
