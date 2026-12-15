import { PrismaPg } from "@prisma/adapter-pg"
import { Pool } from "pg"
import { PrismaClient } from "@/generated/prisma/client"

export function openReleaseDatabase(
  target: "local-db" | "remote-db",
  value: string
) {
  const url = new URL(value)
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.pathname.slice(1) ||
    loopback !== (target === "local-db") ||
    url.hash ||
    (url.search && (loopback || url.search !== "?sslmode=verify-full"))
  )
    throw new Error("Invalid registry database target.")
  url.search = ""
  const pool = new Pool({
    connectionString: url.href,
    ssl: loopback ? false : { rejectUnauthorized: true },
    max: 1,
    connectionTimeoutMillis: 5_000,
  })
  return new PrismaClient({
    adapter: new PrismaPg(pool, { disposeExternalPool: true }),
  })
}
