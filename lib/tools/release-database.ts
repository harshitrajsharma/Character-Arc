import { readFileSync } from "node:fs"
import { PrismaPg } from "@prisma/adapter-pg"
import { Pool, type PoolConfig } from "pg"
import { PrismaClient } from "@/generated/prisma/client"

export type ReleaseDatabaseTarget = "local-db" | "remote-db"
type TargetOptions = { projectRef?: string; caFile?: string }

export class ReleaseDatabaseTargetError extends Error {}

export function releaseDatabaseConfig(
  target: ReleaseDatabaseTarget,
  value: string,
  options: TargetOptions = {}
): { pool: PoolConfig; database: string } {
  let url: URL
  let username: string
  let database: string
  try {
    url = new URL(value)
    username = decodeURIComponent(url.username)
    database = decodeURIComponent(url.pathname.slice(1))
  } catch {
    throw new ReleaseDatabaseTargetError("Database URL is missing or invalid.")
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  const query = [...url.searchParams]
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname ||
    !username ||
    !/^[A-Za-z0-9_-]+$/.test(database) ||
    loopback !== (target === "local-db") ||
    url.hash ||
    (loopback
      ? query.length > 0
      : query.length > 1 ||
        (query.length === 1 &&
          (query[0][0] !== "sslmode" || query[0][1] !== "verify-full")))
  )
    throw new ReleaseDatabaseTargetError(
      "Database target or TLS options rejected."
    )

  const { projectRef, caFile } = options
  if (loopback && (projectRef || caFile))
    throw new ReleaseDatabaseTargetError(
      "Hosted identity options require a remote database target."
    )
  if (!loopback) {
    if (!projectRef || !/^[a-z0-9]{20}$/.test(projectRef))
      throw new ReleaseDatabaseTargetError(
        "Remote target requires an explicit Supabase project ref."
      )
    const direct = url.hostname === `db.${projectRef}.supabase.co`
    const pooler =
      /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
      username.endsWith(`.${projectRef}`) &&
      username.split(".").length === 2
    if ((!direct && !pooler) || (url.port !== "" && url.port !== "5432"))
      throw new ReleaseDatabaseTargetError(
        "Database target does not identify the expected Supabase project on the direct or session endpoint."
      )
  }
  let ca: string | undefined
  if (caFile) {
    try {
      ca = readFileSync(caFile, "utf8")
      if (!ca.includes("-----BEGIN CERTIFICATE-----")) throw new Error()
    } catch {
      throw new ReleaseDatabaseTargetError(
        "Could not read the trusted Supabase CA certificate."
      )
    }
  }
  url.search = ""
  // Pin the default explicitly so PGPORT cannot pick an implicit destination.
  if (!url.port) url.port = "5432"
  return {
    database,
    pool: {
      connectionString: url.href,
      ssl: loopback
        ? false
        : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
      max: 1,
      connectionTimeoutMillis: 5_000,
    },
  }
}

export async function openReleaseDatabase(
  target: ReleaseDatabaseTarget,
  value: string,
  options?: TargetOptions
) {
  const config = releaseDatabaseConfig(target, value, options)
  const pool = new Pool(config.pool)
  try {
    // Direct hostname or the TLS-verified session pooler's tenant-qualified
    // username identifies the project. The SQL check also confirms the DB name.
    const { rows } = await pool.query<{ database: string }>(
      "SELECT current_database() AS database"
    )
    if (rows[0]?.database !== config.database)
      throw new ReleaseDatabaseTargetError(
        "Connected database name did not match the explicit URL."
      )
    return new PrismaClient({
      adapter: new PrismaPg(pool, { disposeExternalPool: true }),
    })
  } catch (error) {
    await pool.end()
    if (error instanceof ReleaseDatabaseTargetError) throw error
    throw new ReleaseDatabaseTargetError(
      "Database connection failed. Check the explicit target, TLS CA, and database access."
    )
  }
}
