import { config } from "dotenv"

config({ path: ".env.local", quiet: true })
config({ quiet: true })

async function main() {
  const dryRun = process.argv.includes("--dry-run")
  const batchArg = process.argv.find((arg) => arg.startsWith("--batch-size="))
  const batchSize = batchArg ? Number(batchArg.split("=")[1]) : undefined

  const { prisma } = await import("../lib/prisma")
  const { backfillLegacyCapabilityGrants } = await import(
    "../lib/mcp/capability-backfill"
  )

  try {
    const result = await backfillLegacyCapabilityGrants(prisma, {
      dryRun,
      ...(batchSize && Number.isInteger(batchSize) ? { batchSize } : {}),
    })
    console.log(JSON.stringify(result, null, 2))
  } finally {
    await prisma.$disconnect()
  }
}

await main()
