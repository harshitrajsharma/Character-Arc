// @ts-expect-error Bun supplies the module in test runs.
import { describe, expect, mock, test } from "bun:test"

mock.module("server-only", () => ({}))
import {
  evaluateToolAccess,
  resolveInstalledRelease,
  type AccessInstallation,
} from "@/lib/tools/effective-access"
import { matchesTrustedManifest } from "@/lib/tools/manifest-identity"
import {
  listTrustedToolReleases,
  getTrustedToolRelease,
} from "@/lib/tools/registry"

function installation(version = "1.4.0"): AccessInstallation {
  const { manifest } = getTrustedToolRelease("core.mock-tests", version)!
  return {
    id: "installed",
    toolKey: manifest.tool.key,
    version,
    manifest,
    status: "ACTIVE",
    definitionEnabled: true,
    releaseStatus: "PUBLISHED",
    grants: manifest.defaultGrants,
  }
}

const writer = {
  role: "OWNER",
  surface: "mcp",
  credential: "oauth-write",
} as const

describe("Phase 1 capability and release integrity", () => {
  test("classifies every reviewed action and preserves source OAuth and developer-key ceilings", () => {
    const artifacts = listTrustedToolReleases({ includePaused: true })
    expect(
      artifacts.map(({ manifest, capabilities }) => [
        manifest.release.version,
        Object.keys(capabilities).length,
      ])
    ).toEqual([
      ["1.0.0", 5],
      ["1.12.0", 39],
      ["1.13.0", 41],
      ["1.14.0", 41],
      ["1.15.0", 47],
      ["1.16.0", 49],
      ["1.4.0", 24],
      ["1.4.1", 24],
      ["1.5.0", 28],
      ["1.6.0", 31],
      ["1.7.0", 36],
      ["1.8.0", 36],
    ])
    const consolidatedCaps = artifacts
      .filter(({ manifest }) =>
        ["1.15.0", "1.16.0", "1.7.0", "1.8.0"].includes(manifest.release.version)
      )
      .flatMap(({ capabilities }) => Object.values(capabilities))
    expect(
      consolidatedCaps.filter((action) => action.legacyOAuth === "read")
    ).toHaveLength(26)
    expect(
      consolidatedCaps.filter((action) => action.legacyOAuth === "write")
    ).toHaveLength(16)
    expect(
      consolidatedCaps.filter((action) => action.legacyDeveloperKey)
    ).toHaveLength(128)
    const release116 = artifacts.find(
      ({ manifest }) =>
        manifest.tool.key === "core.exam-prep" &&
        manifest.release.version === "1.16.0"
    )!
    const release116Caps = Object.values(release116.capabilities)
    expect(
      release116Caps.filter((action) => action.legacyOAuth === "read")
    ).toHaveLength(6)
    expect(
      release116Caps.filter((action) => action.legacyOAuth === "write")
    ).toHaveLength(3)
    expect(
      release116Caps.filter((action) => action.legacyDeveloperKey)
    ).toHaveLength(39)
    expect(release116.capabilities["subject.update"]).toMatchObject({
      id: "study.syllabus.edit",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: true,
      developerKeyEligible: true,
    })
    expect(release116.capabilities["subject.delete"]).toMatchObject({
      id: "study.remove",
      boundary: "destructive",
      legacyOAuth: null,
      legacyDeveloperKey: false,
      oauthEligible: false,
      developerKeyEligible: true,
    })
    const caps = artifacts
      .filter(({ manifest }) =>
        ["1.12.0", "1.4.0"].includes(manifest.release.version)
      )
      .flatMap(({ capabilities }) => Object.values(capabilities))
    expect(caps.filter((action) => action.legacyOAuth === "read")).toHaveLength(
      12
    )
    expect(
      caps.filter((action) => action.legacyOAuth === "write")
    ).toHaveLength(8)
    expect(caps.filter((action) => action.legacyDeveloperKey)).toHaveLength(63)
    const stagedCaps = artifacts
      .filter(
        ({ manifest }) =>
          (manifest.tool.key === "core.exam-prep" &&
            manifest.release.version === "1.12.0") ||
          (manifest.tool.key === "core.mock-tests" &&
            manifest.release.version === "1.5.0")
      )
      .flatMap(({ capabilities }) => Object.values(capabilities))
    expect(
      stagedCaps.filter((action) => action.legacyOAuth === "read")
    ).toHaveLength(12)
    expect(
      stagedCaps.filter((action) => action.legacyOAuth === "write")
    ).toHaveLength(8)
    expect(
      stagedCaps.filter((action) => action.legacyDeveloperKey)
    ).toHaveLength(63)

    const examPrep113 = artifacts.find(
      ({ manifest }) =>
        manifest.tool.key === "core.exam-prep" &&
        manifest.release.version === "1.13.0"
    )!
    const examPrep113Caps = Object.values(examPrep113.capabilities)
    expect(
      examPrep113Caps.filter((action) => action.legacyOAuth === "read")
    ).toHaveLength(6)
    expect(
      examPrep113Caps.filter((action) => action.legacyOAuth === "write")
    ).toHaveLength(3)
    expect(
      examPrep113Caps.filter((action) => action.legacyDeveloperKey)
    ).toHaveLength(39)
    expect(
      examPrep113Caps.filter((action) => action.oauthEligible)
    ).toHaveLength(33)
    expect(
      examPrep113Caps.filter((action) => action.developerKeyEligible)
    ).toHaveLength(41)
  })

  test("rejects the pre-b328bf8 publish contract at the identical version", () => {
    const row = installation()
    const { manifest } = getTrustedToolRelease(row.toolKey, row.version)!
    const variant = structuredClone(manifest)
    const publish = variant.actions.find(
      (action) => action.key === "assessment.publish"
    )!
    publish.description =
      "Publishes a draft mock test so users can attempt it. Requires at least one question."
    const properties = publish.inputSchema.properties as Record<string, unknown>
    delete properties.resultReleaseAt
    delete properties.revealSolutions
    expect(variant.release.version).toBe(manifest.release.version)
    expect(matchesTrustedManifest(variant, manifest)).toBe(false)
    expect(
      resolveInstalledRelease(row.toolKey, { ...row, manifest: variant }).reason
    ).toBe("stored_manifest_mismatch")
    expect(
      resolveInstalledRelease(row.toolKey, {
        ...row,
        manifest: { ...manifest, unexpectedSecurityField: true },
      }).reason
    ).toBe("stored_manifest_mismatch")
  })

  test("fails closed on inactive installation, missing grants, unknown capability or surface", () => {
    const row = installation()
    const resolve = (overrides: Partial<AccessInstallation> = {}) =>
      resolveInstalledRelease(row.toolKey, { ...row, ...overrides })
    const bound = () => true
    expect(resolve({ definitionEnabled: false }).reason).toBe(
      "definition_disabled"
    )
    expect(resolve({ version: "1.2.0" }).reason).toBe(
      "installed_release_version_mismatch"
    )
    expect(
      evaluateToolAccess(
        resolve({ grants: [] }),
        "assessment.create",
        writer,
        bound
      ).reason
    ).toBe("grant_not_allowed")
    expect(
      evaluateToolAccess(resolve(), "assessment.create", writer, () => false)
        .reason
    ).toBe("trusted_handler_missing")
    expect(evaluateToolAccess(resolve(), "unknown", writer, bound).reason).toBe(
      "unsupported_capability"
    )
    expect(
      evaluateToolAccess(
        resolve(),
        "assessment.create",
        {
          ...writer,
          capabilityGrants: [{ id: "assessment.draft.create", major: 2 }],
        },
        bound
      ).reason
    ).toBe("capability_not_granted")
    const trusted = resolve()
    if (trusted.reason !== null)
      throw new Error("Fixture release failed to resolve")
    const changed = (overrides: object) => ({
      ...trusted,
      release: {
        ...trusted.release,
        capabilities: {
          ...trusted.release.capabilities,
          "assessment.create": {
            ...trusted.release.capabilities["assessment.create"],
            ...overrides,
          },
        },
      },
    })
    expect(
      evaluateToolAccess(
        changed({ major: 2 }),
        "assessment.create",
        writer,
        bound
      ).reason
    ).toBe("unsupported_capability")
    expect(
      evaluateToolAccess(
        changed({ surfaces: ["web"] }),
        "assessment.create",
        writer,
        bound
      ).reason
    ).toBe("unsupported_surface")
  })
})

test("diagnostics preserve full counts through a compatible installation and fail closed on a stale one", async () => {
  const { auditMcpCapabilities, fixtureRegistry } =
    await import("../../scripts/lib/mcp-capability-audit")
  const healthy = await auditMcpCapabilities(fixtureRegistry("healthy"))
  expect(healthy.protocol["OWNER/oauth-read"].count).toBe(13)
  expect(healthy.protocol["OWNER/oauth-write"].count).toBe(21)
  expect(healthy.protocol["OWNER/developer-key"].count).toBe(64)

  const compatible = await auditMcpCapabilities(
    fixtureRegistry("compatible-release")
  )
  expect(compatible.protocol["OWNER/oauth-read"].count).toBe(12)
  expect(compatible.protocol["OWNER/oauth-write"].count).toBe(20)
  expect(compatible.protocol["OWNER/developer-key"].count).toBe(63)

  const stale = await auditMcpCapabilities(fixtureRegistry("stale-release"))
  expect(stale.protocol["OWNER/oauth-write"].count).toBe(9)
})
