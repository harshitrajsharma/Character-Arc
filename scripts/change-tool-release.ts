import { parseArgs } from "node:util"
import { z } from "zod"
import { openReleaseDatabase } from "@/lib/tools/release-database"
import { changeInstalledRelease } from "@/lib/tools/release-activation"

async function main() {
  const { values } = parseArgs({
    options: {
      target: { type: "string" },
      confirm: { type: "boolean" },
      workspace: { type: "string" },
      installation: { type: "string" },
      expect: { type: "string" },
      version: { type: "string" },
      rollback: { type: "string" },
    },
  })
  const workspaceId = z.uuid().parse(values.workspace)
  const installationId = z.uuid().parse(values.installation)
  const version = z.string().regex(/^\d+\.\d+\.\d+$/)
  if (
    !values.confirm ||
    (values.target !== "local-db" && values.target !== "remote-db") ||
    (values.rollback && (values.expect || values.version))
  ) {
    throw new Error(
      "Select an explicit database target and confirm exactly one installation activation or rollback."
    )
  }
  const change = values.rollback
    ? {
        workspaceId,
        installationId,
        receiptId: z.uuid().parse(values.rollback),
      }
    : {
        workspaceId,
        installationId,
        expectedVersion: version.parse(values.expect),
        version: version.parse(values.version),
      }
  const prisma = openReleaseDatabase(
    values.target,
    process.env.CHARACTER_ARC_RELEASE_DATABASE_URL ?? ""
  )
  try {
    const result = await prisma.$transaction(
      (tx) => changeInstalledRelease(tx, change),
      {
        isolationLevel: "Serializable",
        timeout: 10_000,
      }
    )
    console.log(JSON.stringify(result, null, 2))
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error && error.constructor === Error
      ? error.message
      : "Release change failed. Verify the explicit target, current installation, and approved compatibility."
  console.error(message)
  process.exitCode = 1
})
