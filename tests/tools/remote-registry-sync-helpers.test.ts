// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { parseToolManifest } from "@/lib/tools/contracts"
import type { TrustedToolRelease } from "@/lib/tools/registry"
import { ReleaseDatabaseTargetError } from "@/lib/tools/release-database"
import { mockTestsManifest } from "@/lib/tools/definitions/mock-tests/manifest"
import {
  extractSupabaseProjectRef,
  formatRedactedTarget,
  groupTrustedReleasesByTool,
  normalizeOptionalPathInput,
  planWorkspacePromotions,
  rejectCliCredentialArgs,
  selectLatestTrustedReleases,
  validateRemoteSyncTarget,
} from "../../scripts/lib/remote-registry-sync-helpers"

const VALID_REF = "abcdefghijklmnopqrst"
const SECRET_PASS = "Sup3rS3cret!P@ss_2026"
const ENCODED_PASS = encodeURIComponent(SECRET_PASS)

describe("remote-registry-sync-helpers", () => {
  test("extractSupabaseProjectRef extracts direct and pooler Supabase refs and rejects untrusted hosts", () => {
    expect(
      extractSupabaseProjectRef(
        `postgresql://postgres:${ENCODED_PASS}@db.${VALID_REF}.supabase.co:5432/postgres`
      )
    ).toBe(VALID_REF)

    expect(
      extractSupabaseProjectRef(
        `postgres://postgres:${ENCODED_PASS}@db.${VALID_REF}.supabase.co/character_arc?sslmode=verify-full`
      )
    ).toBe(VALID_REF)

    expect(
      extractSupabaseProjectRef(
        `postgresql://postgres.${VALID_REF}:${ENCODED_PASS}@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`
      )
    ).toBe(VALID_REF)

    expect(
      extractSupabaseProjectRef(
        `  postgresql://custom_role.${VALID_REF}:${ENCODED_PASS}@aws-1-us-east-1.pooler.supabase.com:5432/app_db  `
      )
    ).toBe(VALID_REF)

    // Still extracts ref on port 6543 so validateRemoteSyncTarget can report explicit port-6543 guidance.
    expect(
      extractSupabaseProjectRef(
        `postgresql://postgres.${VALID_REF}:${ENCODED_PASS}@aws-0-ap-south-1.pooler.supabase.com:6543/postgres`
      )
    ).toBe(VALID_REF)

    for (const bad of [
      "",
      "not-a-url",
      `https://db.${VALID_REF}.supabase.co/postgres`,
      `mysql://postgres:${ENCODED_PASS}@db.${VALID_REF}.supabase.co:5432/postgres`,
      `postgresql://postgres:${ENCODED_PASS}@localhost:5432/postgres`,
      `postgresql://postgres:${ENCODED_PASS}@db.${VALID_REF}.supabase.co.evil.com:5432/postgres`,
      `postgresql://postgres:${ENCODED_PASS}@db.shortref.supabase.co:5432/postgres`,
      `postgresql://postgres:${ENCODED_PASS}@db.ABCDEFGHIJKLMNOPQRST.supabase.co:5432/postgres`,
      `postgresql://a.b.${VALID_REF}:${ENCODED_PASS}@aws-0-us-west-1.pooler.supabase.com:5432/postgres`,
      `postgresql://.${VALID_REF}:${ENCODED_PASS}@aws-0-us-west-1.pooler.supabase.com:5432/postgres`,
      `postgresql://postgres:${ENCODED_PASS}@aws-0-us-west-1.pooler.supabase.com:5432/postgres`,
    ]) {
      expect(extractSupabaseProjectRef(bad)).toBeNull()
    }
  })

  test("formatRedactedTarget prints safe metadata only and never leaks credentials or raw query strings", () => {
    const customUser = `sync_operator.${VALID_REF}`
    const summary = formatRedactedTarget({
      url: `postgresql://${customUser}:${ENCODED_PASS}@aws-0-ap-south-1.pooler.supabase.com/prod_db?sslmode=verify-full`,
      projectRef: VALID_REF,
      caFile: "/etc/ssl/certs/prod-ca-2021.crt",
      releases: [
        { toolKey: "core.exam-prep", version: "1.14.0" },
        { toolKey: "core.mock-tests", version: "1.6.0" },
      ],
    })

    expect(summary).toContain("Host:        aws-0-ap-south-1.pooler.supabase.com")
    expect(summary).toContain("Port:        5432")
    expect(summary).toContain("Database:    prod_db")
    expect(summary).toContain(`Project Ref: ${VALID_REF}`)
    expect(summary).toContain("CA File:     /etc/ssl/certs/prod-ca-2021.crt")
    expect(summary).toContain("core.exam-prep@1.14.0")
    expect(summary).toContain("core.mock-tests@1.6.0")

    expect(summary).not.toContain(SECRET_PASS)
    expect(summary).not.toContain(ENCODED_PASS)
    expect(summary).not.toContain(customUser)
    expect(summary).not.toContain("sslmode=verify-full")

    const noCaSummary = formatRedactedTarget({
      url: `postgresql://postgres:${ENCODED_PASS}@db.${VALID_REF}.supabase.co:5432/postgres`,
      projectRef: VALID_REF,
      releases: [{ toolKey: "core.mock-tests", version: "1.6.0" }],
    })
    expect(noCaSummary).not.toContain("CA File:")
    expect(noCaSummary).not.toContain(SECRET_PASS)
  })

  test("selectLatestTrustedReleases returns 1.17.0 & 1.13.0 and handles multi-digit numeric semver cleanly", () => {
    const latest = selectLatestTrustedReleases()
    expect(latest.map((item) => `${item.toolKey}@${item.version}`)).toEqual([
      "core.exam-prep@1.17.0",
      "core.mock-tests@1.13.0",
    ])

    const grouped = groupTrustedReleasesByTool()
    expect(grouped.map((g) => [g.toolKey, g.latestVersion])).toEqual([
      ["core.exam-prep", "1.17.0"],
      ["core.mock-tests", "1.13.0"],
    ])
    expect(grouped[0]!.versions.map((v) => v.version)).toEqual([
      "1.12.0",
      "1.13.0",
      "1.14.0",
      "1.15.0",
      "1.16.0",
      "1.17.0",
    ])
    expect(grouped[1]!.versions.map((v) => v.version)).toEqual([
      "1.4.0",
      "1.4.1",
      "1.5.0",
      "1.6.0",
      "1.7.0",
      "1.8.0",
      "1.9.0",
      "1.10.0",
      "1.11.0",
      "1.12.0",
      "1.13.0",
    ])

    // Custom synthetic semver check: 1.10.0 > 1.9.0 (numeric, not string compare).
    const fakeV9: TrustedToolRelease = {
      manifest: parseToolManifest({
        ...mockTestsManifest,
        release: { version: "1.9.0", schemaVersion: 1 },
      }),
      capabilities: {},
      handlerVersion: "1.9.0",
    }
    const fakeV10: TrustedToolRelease = {
      manifest: parseToolManifest({
        ...mockTestsManifest,
        release: { version: "1.10.0", schemaVersion: 1 },
      }),
      capabilities: {},
      handlerVersion: "1.10.0",
    }
    expect(selectLatestTrustedReleases([fakeV10, fakeV9])[0]!.version).toBe(
      "1.10.0"
    )
  })

  test("rejectCliCredentialArgs permits only empty args or --help and blocks any credential flags", () => {
    expect(rejectCliCredentialArgs([])).toBe("run")
    expect(rejectCliCredentialArgs(["--help"])).toBe("help")

    for (const argv of [
      ["--url=postgresql://postgres:secret@db.abcdefghijklmnopqrst.supabase.co:5432/postgres"],
      ["postgresql://postgres:secret@db.abcdefghijklmnopqrst.supabase.co:5432/postgres"],
      ["--password", "secret"],
      ["--target=remote-db"],
      ["--project-ref=abcdefghijklmnopqrst"],
      ["--help", "--extra"],
      [""],
    ]) {
      expect(() => rejectCliCredentialArgs(argv)).toThrow()
    }
  })

  test("validateRemoteSyncTarget delegates strictly to releaseDatabaseConfig and explains port 6543 and query rejections", () => {
    const valid = validateRemoteSyncTarget({
      url: `postgresql://postgres.${VALID_REF}:${ENCODED_PASS}@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=verify-full`,
      projectRef: VALID_REF,
    })
    expect(valid.database).toBe("postgres")

    try {
      validateRemoteSyncTarget({
        url: `postgresql://postgres.${VALID_REF}:${ENCODED_PASS}@aws-0-ap-south-1.pooler.supabase.com:6543/postgres`,
        projectRef: VALID_REF,
      })
      throw new Error("Expected transaction pooler port 6543 to fail")
    } catch (error) {
      expect(error).toBeInstanceOf(ReleaseDatabaseTargetError)
      const message = (error as Error).message
      expect(message).toContain("6543")
      expect(message).not.toContain(SECRET_PASS)
      expect(message).not.toContain(ENCODED_PASS)
    }

    try {
      validateRemoteSyncTarget({
        url: `postgresql://postgres:${ENCODED_PASS}@db.${VALID_REF}.supabase.co:5432/postgres?pgbouncer=true`,
        projectRef: VALID_REF,
      })
      throw new Error("Expected unsupported query parameter to fail")
    } catch (error) {
      expect(error).toBeInstanceOf(ReleaseDatabaseTargetError)
      const message = (error as Error).message
      expect(message).toContain("query parameter")
      expect(message).not.toContain(SECRET_PASS)
      expect(message).not.toContain(ENCODED_PASS)
    }

    expect(() =>
      validateRemoteSyncTarget({
        url: `postgresql://postgres:secret@127.0.0.1:5432/postgres`,
        projectRef: VALID_REF,
      })
    ).toThrow(ReleaseDatabaseTargetError)
  })

  test("sync-remote-registry CLI enforces --help, argument rejection, and TTY requirement", () => {
    const helpRun = spawnSync("bun", ["run", "scripts/sync-remote-registry.ts", "--help"], {
      encoding: "utf8",
    })
    expect(helpRun.status).toBe(0)
    expect(helpRun.stdout).toContain("npm run db:sync-registry:remote")

    const secretArg = `postgresql://postgres:${SECRET_PASS}@db.${VALID_REF}.supabase.co:5432/postgres`
    const rejectedRun = spawnSync(
      "bun",
      ["run", "scripts/sync-remote-registry.ts", secretArg],
      { encoding: "utf8" }
    )
    expect(rejectedRun.status).not.toBe(0)
    expect(`${rejectedRun.stdout}${rejectedRun.stderr}`).not.toContain(SECRET_PASS)

    const nonTtyRun = spawnSync("bun", ["run", "scripts/sync-remote-registry.ts"], {
      input: "",
      encoding: "utf8",
    })
    expect(nonTtyRun.status).not.toBe(0)
    expect(nonTtyRun.stderr).toContain("TTY")
  })

  test("normalizeOptionalPathInput strips balanced single or double surrounding quotes", () => {
    expect(normalizeOptionalPathInput("")).toBeUndefined()
    expect(normalizeOptionalPathInput("   ")).toBeUndefined()
    expect(normalizeOptionalPathInput('""')).toBeUndefined()
    expect(normalizeOptionalPathInput("''")).toBeUndefined()
    expect(normalizeOptionalPathInput('  "C:\\certs\\prod-ca.crt"  ')).toBe(
      "C:\\certs\\prod-ca.crt"
    )
    expect(normalizeOptionalPathInput("  '/etc/ssl/prod ca.crt'  ")).toBe(
      "/etc/ssl/prod ca.crt"
    )
    expect(normalizeOptionalPathInput("/etc/ssl/prod.crt")).toBe(
      "/etc/ssl/prod.crt"
    )
    expect(normalizeOptionalPathInput('"unbalanced/path.crt')).toBe(
      '"unbalanced/path.crt'
    )
  })

  test("planWorkspacePromotions plans reviewed upgrades, detects latest, and skips unsupported or disabled installs", () => {
    const plan = planWorkspacePromotions([
      {
        workspaceId: "ws-1",
        slug: "personal-1",
        name: "Personal 1",
        kind: "PERSONAL",
        installations: [
          {
            installationId: "inst-1a",
            toolKey: "core.exam-prep",
            toolName: "Exam Prep",
            status: "ACTIVE",
            enabled: true,
            currentVersion: "1.12.0",
          },
          {
            installationId: "inst-1b",
            toolKey: "core.mock-tests",
            toolName: "Mock Tests",
            status: "ACTIVE",
            enabled: true,
            currentVersion: "1.4.0",
          },
        ],
      },
      {
        workspaceId: "ws-2",
        slug: "personal-2",
        name: "Personal 2",
        kind: "PERSONAL",
        installations: [
          {
            installationId: "inst-2a",
            toolKey: "core.exam-prep",
            toolName: "Exam Prep",
            status: "ACTIVE",
            enabled: true,
            currentVersion: "1.17.0",
          },
          {
            installationId: "inst-2b",
            toolKey: "core.mock-tests",
            toolName: "Mock Tests",
            status: "DISABLED",
            enabled: true,
            currentVersion: "1.4.1",
          },
          {
            installationId: "inst-2c",
            toolKey: "core.mock-tests",
            toolName: "Mock Tests",
            status: "ACTIVE",
            enabled: true,
            currentVersion: "1.3.0",
          },
        ],
      },
    ])

    expect(plan.promotions).toEqual([
      {
        workspaceId: "ws-1",
        workspaceSlug: "personal-1",
        workspaceName: "Personal 1",
        installationId: "inst-1a",
        toolKey: "core.exam-prep",
        expectedVersion: "1.12.0",
        targetVersion: "1.17.0",
      },
      {
        workspaceId: "ws-1",
        workspaceSlug: "personal-1",
        workspaceName: "Personal 1",
        installationId: "inst-1b",
        toolKey: "core.mock-tests",
        expectedVersion: "1.4.0",
        targetVersion: "1.13.0",
      },
    ])
    expect(plan.alreadyLatest).toEqual([
      {
        workspaceId: "ws-2",
        workspaceSlug: "personal-2",
        toolKey: "core.exam-prep",
        version: "1.17.0",
      },
    ])
    expect(plan.skipped).toEqual([
      {
        workspaceId: "ws-2",
        workspaceSlug: "personal-2",
        toolKey: "core.mock-tests",
        status: "DISABLED",
        currentVersion: "1.4.1",
        targetVersion: "1.13.0",
        reason: "Installation status is DISABLED.",
      },
      {
        workspaceId: "ws-2",
        workspaceSlug: "personal-2",
        toolKey: "core.mock-tests",
        status: "ACTIVE",
        currentVersion: "1.3.0",
        targetVersion: "1.13.0",
        reason: "No reviewed transition from 1.3.0 to 1.13.0.",
      },
    ])
  })

  test("promote-remote-releases CLI enforces --help, argument rejection, and TTY requirement", () => {
    const helpRun = spawnSync(
      "bun",
      ["run", "scripts/promote-remote-releases.ts", "--help"],
      { encoding: "utf8" }
    )
    expect(helpRun.status).toBe(0)
    expect(helpRun.stdout).toContain("npm run db:promote-releases:remote")

    const secretArg = `postgresql://postgres:${SECRET_PASS}@db.${VALID_REF}.supabase.co:5432/postgres`
    const rejectedRun = spawnSync(
      "bun",
      ["run", "scripts/promote-remote-releases.ts", secretArg],
      { encoding: "utf8" }
    )
    expect(rejectedRun.status).not.toBe(0)
    expect(`${rejectedRun.stdout}${rejectedRun.stderr}`).not.toContain(SECRET_PASS)

    const nonTtyRun = spawnSync(
      "bun",
      ["run", "scripts/promote-remote-releases.ts"],
      {
        input: "",
        encoding: "utf8",
      }
    )
    expect(nonTtyRun.status).not.toBe(0)
    expect(nonTtyRun.stderr).toContain("TTY")
  })
})
