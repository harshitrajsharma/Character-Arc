import { Pool } from "pg"
import { PrismaPg } from "@prisma/adapter-pg"
import { readRuntimeBudget } from "@/lib/config/runtime-budget"
import { PrismaClient } from "../generated/prisma/client"

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
  pool: Pool | undefined
}

let prisma: PrismaClient
let pool: Pool

if (globalForPrisma.prisma && globalForPrisma.pool) {
  prisma = globalForPrisma.prisma
  pool = globalForPrisma.pool
} else {
  const budget = readRuntimeBudget(process.env)
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: budget.poolMax,
    idleTimeoutMillis: budget.poolIdleMillis,
    connectionTimeoutMillis: budget.poolConnectMillis,
  })
  // This module owns the pool; CLI $disconnect must release it as well.
  const adapter = new PrismaPg(pool, { disposeExternalPool: true })

  prisma = new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  })

  globalForPrisma.pool = pool
  globalForPrisma.prisma = prisma
}

export { prisma }

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma
  globalForPrisma.pool = pool
}
