// @ts-expect-error Bun supplies this module at test runtime.
import { expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { releaseDatabaseConfig } from "@/lib/tools/release-database"

const projectRef = "abcdefghijklmnopqrst"
const other = "bcdefghijklmnopqrstu"

test("strict TLS target checking accepts direct and tenant-qualified session endpoints", () => {
  const dir = mkdtempSync(join(tmpdir(), "character-arc-ca-"))
  try {
    const caFile = join(dir, "root.pem")
    const ca =
      "-----BEGIN CERTIFICATE-----\nfixture\n-----END CERTIFICATE-----\n"
    writeFileSync(caFile, ca)
    for (const destination of [
      `postgres:test@db.${projectRef}.supabase.co`,
      `postgres.${projectRef}:test@aws-1-ap-south-1.pooler.supabase.com:5432`,
    ]) {
      const config = releaseDatabaseConfig(
        "remote-db",
        `postgresql://${destination}/postgres?sslmode=verify-full`,
        { projectRef, caFile }
      )
      expect(config.database).toBe("postgres")
      expect(config.pool.ssl).toEqual({ ca, rejectUnauthorized: true })
      expect(config.pool.connectionString).not.toContain("?")
      expect(new URL(config.pool.connectionString!).port).toBe("5432")
    }
  } finally {
    rmSync(dir, { recursive: true })
  }
})

test("wrong projects, ambiguous hosted targets and TLS overrides fail before connecting", () => {
  for (const url of [
    `postgresql://postgres:test@db.${other}.supabase.co:5432/postgres`,
    `postgresql://postgres.${other}:test@aws-1-ap-south-1.pooler.supabase.com/postgres`,
    `postgresql://postgres:test@db.${projectRef}.supabase.co/postgres?sslmode=require`,
    `postgresql://postgres:test@db.${projectRef}.supabase.co/postgres?sslmode=verify-full&sslmode=verify-full`,
    `postgresql://postgres.${projectRef}:test@aws-1-ap-south-1.pooler.supabase.com:6543/postgres`,
    "postgresql://postgres:test@127.0.0.1/postgres",
  ]) {
    expect(() =>
      releaseDatabaseConfig("remote-db", url, { projectRef })
    ).toThrow()
  }
  expect(() =>
    releaseDatabaseConfig(
      "remote-db",
      `postgresql://postgres:test@db.${projectRef}.supabase.co/postgres`
    )
  ).toThrow()
  expect(() =>
    releaseDatabaseConfig(
      "local-db",
      `postgresql://postgres:test@db.${projectRef}.supabase.co/postgres`
    )
  ).toThrow()
})
