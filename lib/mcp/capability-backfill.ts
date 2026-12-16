import type { PrismaClient } from "@/generated/prisma/client"
import {
  areCapabilityGrantSetsEqual,
  buildActiveCapabilityCatalog,
  getLegacyDeveloperKeyGrants,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  parseCapabilityGrants,
  type CapabilityGrantRef,
} from "@/lib/tools/capability-catalog"

export type LegacyCapabilityBackfillResult = {
  connectionsScanned: number
  connectionsUpdated: number
  tokensScanned: number
  tokensUpdated: number
  dryRun: boolean
}

export type LegacyCapabilityBackfillOptions = {
  batchSize?: number
  dryRun?: boolean
}

function sameJsonGrants(
  existing: unknown,
  expected: readonly CapabilityGrantRef[],
  surface: "oauth" | "developer-key",
  oauthMode?: "read" | "write"
): boolean {
  const parsed = parseCapabilityGrants(existing, {
    surface,
    oauthMode,
    allowEmpty: false,
  })
  return parsed.valid && areCapabilityGrantSetsEqual(parsed.grants, expected)
}

/**
 * Idempotently backfills frozen legacy compatibility capability-major grants onto
 * pre-Phase-2A `LEGACY_COMPAT` credentials in bounded batches without mutating
 * authorization epochs (`grantVersion`), approval state, or expiry.
 */
export async function backfillLegacyCapabilityGrants(
  db: PrismaClient,
  options: LegacyCapabilityBackfillOptions = {}
): Promise<LegacyCapabilityBackfillResult> {
  const batchSize = Math.min(Math.max(options.batchSize ?? 100, 1), 250)
  const dryRun = options.dryRun === true

  const catalog = buildActiveCapabilityCatalog()
  const legacyOAuthRead = getLegacyOAuthReadGrants(catalog)
  const legacyOAuthWrite = getLegacyOAuthWriteGrants(catalog)
  const legacyDevKey = getLegacyDeveloperKeyGrants(catalog)

  let connectionsScanned = 0
  let connectionsUpdated = 0
  let connectionCursor: string | undefined

  for (;;) {
    const rows = await db.mcpConnection.findMany({
      take: batchSize,
      ...(connectionCursor ? { skip: 1, cursor: { id: connectionCursor } } : {}),
      where: { grantModel: "LEGACY_COMPAT" },
      orderBy: { id: "asc" },
      select: {
        id: true,
        canWrite: true,
        grantVersion: true,
        capabilityGrants: true,
      },
    })
    if (!rows.length) break
    connectionsScanned += rows.length
    connectionCursor = rows.at(-1)!.id

    for (const row of rows) {
      const targetGrants = row.canWrite ? legacyOAuthWrite : legacyOAuthRead
      const mode = row.canWrite ? "write" : "read"
      if (
        row.capabilityGrants !== null &&
        sameJsonGrants(row.capabilityGrants, targetGrants, "oauth", mode)
      ) {
        continue
      }
      if (!dryRun) {
        // CAS on id + grantModel + grantVersion + canWrite avoids advancing
        // epochs or overwriting concurrent Phase 2A consent updates.
        const updated = await db.mcpConnection.updateMany({
          where: {
            id: row.id,
            grantModel: "LEGACY_COMPAT",
            grantVersion: row.grantVersion,
            canWrite: row.canWrite,
          },
          data: {
            capabilityGrants: targetGrants.map(({ id, major }) => ({
              id,
              major,
            })),
          },
        })
        connectionsUpdated += updated.count
      } else {
        connectionsUpdated += 1
      }
    }

    if (rows.length < batchSize) break
  }

  let tokensScanned = 0
  let tokensUpdated = 0
  let tokenCursor: string | undefined

  for (;;) {
    const rows = await db.mcpToken.findMany({
      take: batchSize,
      ...(tokenCursor ? { skip: 1, cursor: { id: tokenCursor } } : {}),
      where: { grantModel: "LEGACY_COMPAT" },
      orderBy: { id: "asc" },
      select: {
        id: true,
        profileKey: true,
        grantVersion: true,
        capabilityGrants: true,
      },
    })
    if (!rows.length) break
    tokensScanned += rows.length
    tokenCursor = rows.at(-1)!.id

    for (const row of rows) {
      const grantsSynced =
        row.capabilityGrants !== null &&
        sameJsonGrants(row.capabilityGrants, legacyDevKey, "developer-key")
      const profileSynced = row.profileKey === "legacy_full"
      if (grantsSynced && profileSynced) continue

      if (!dryRun) {
        const updated = await db.mcpToken.updateMany({
          where: {
            id: row.id,
            grantModel: "LEGACY_COMPAT",
            grantVersion: row.grantVersion,
          },
          data: {
            profileKey: "legacy_full",
            capabilityGrants: legacyDevKey.map(({ id, major }) => ({
              id,
              major,
            })),
          },
        })
        tokensUpdated += updated.count
      } else {
        tokensUpdated += 1
      }
    }

    if (rows.length < batchSize) break
  }

  return {
    connectionsScanned,
    connectionsUpdated,
    tokensScanned,
    tokensUpdated,
    dryRun,
  }
}
