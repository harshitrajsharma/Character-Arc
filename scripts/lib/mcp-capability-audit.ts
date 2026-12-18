import assert from "node:assert/strict"
import type { AuthenticatedMcpPrincipal } from "@/lib/mcp/auth"
import { mcpAccessPrincipal } from "@/lib/mcp/discovery-access"
import { formatMcpToolName } from "@/lib/mcp/contracts"
import {
  evaluateToolAccess,
  resolveInstalledRelease,
} from "@/lib/tools/effective-access"
import {
  processMcpJsonRpcRequest,
  type McpServerDependencies,
} from "@/lib/mcp/server"
import { isToolPaused } from "@/lib/tools/availability"
import { hasTrustedToolActionHandler } from "@/lib/tools/execute-tool-action"
import { matchesTrustedManifest } from "@/lib/tools/manifest-identity"
import type { ToolGrantLike } from "@/lib/tools/permissions"
import {
  listFirstPartyToolManifests,
  listTrustedToolReleases,
} from "@/lib/tools/registry"
import { isNativeLearningModule } from "@/lib/workspaces/native-modules"

const manifests = listFirstPartyToolManifests({ includePaused: true })
const roles = ["OWNER", "EDITOR", "VIEWER"] as const
const credentialModes = ["developer-key", "oauth-read", "oauth-write"] as const
type Role = (typeof roles)[number]
type CredentialMode = (typeof credentialModes)[number]

type Release = { version: string; status: string; manifest: unknown }
type Installation = {
  releaseBelongsToDefinition?: boolean
  id: string
  status: string
  toolRelease: Release
  grants: ToolGrantLike[]
}
export type RegistrySnapshot = {
  archived: boolean
  definitions: Array<{
    key: string
    enabled: boolean
    releases: Release[]
    installations: Installation[]
  }>
}

export const fixtureScenarios = [
  "healthy",
  "stale-release",
  "compatible-release",
  "manifest-drift",
  "missing-grants",
  "write-grant-only-missing",
  "unpublished-release",
  "disabled-installation",
] as const

export function fixtureRegistry(
  scenario: (typeof fixtureScenarios)[number]
): RegistrySnapshot {
  return {
    archived: false,
    definitions: manifests.map((manifest) => {
      const release = {
        version: manifest.release.version,
        status: "PUBLISHED",
        manifest,
      }
      const installation: Installation = {
        id: manifest.tool.key,
        status: "ACTIVE",
        toolRelease: release,
        grants: [...manifest.defaultGrants],
      }
      if (manifest.tool.key === "core.mock-tests") {
        switch (scenario) {
          case "stale-release":
            installation.toolRelease = { ...release, version: "1.3.0" }
            break
          case "compatible-release": {
            const artifact = listTrustedToolReleases().find(
              ({ manifest }) =>
                manifest.tool.key === "core.mock-tests" &&
                manifest.release.version === "1.4.1"
            )!
            installation.toolRelease = {
              version: artifact.manifest.release.version,
              manifest: artifact.manifest,
              status: "PUBLISHED",
            }
            break
          }
          case "manifest-drift":
            installation.toolRelease = {
              ...release,
              manifest: {
                ...manifest,
                tool: {
                  ...manifest.tool,
                  description: "Different stored description",
                },
              },
            }
            break
          case "missing-grants":
            installation.grants = []
            break
          case "write-grant-only-missing":
            installation.grants = installation.grants.filter(
              (grant) => !grant.permissionKey.startsWith("blocks.write")
            )
            break
          case "unpublished-release":
            installation.toolRelease = { ...release, status: "DRAFT" }
            break
          case "disabled-installation":
            installation.status = "DISABLED"
        }
      }
      return {
        key: manifest.tool.key,
        enabled: true,
        releases: [
          scenario === "stale-release" ? release : installation.toolRelease,
        ],
        installations: [installation],
      }
    }),
  }
}

function principalFor(
  role: Role,
  mode: CredentialMode
): AuthenticatedMcpPrincipal {
  return {
    userId: "simulation",
    workspaceId: "simulation",
    role,
    credential: {
      id: "simulation",
      source: mode === "developer-key" ? "developer-key" : "oauth",
    },
    oauthCanWrite: mode === "oauth-write",
  }
}

async function probeProtocol(
  principal: AuthenticatedMcpPrincipal,
  deps: McpServerDependencies
) {
  const pages: Array<{ names: string[]; hasNextCursor: boolean }> = []
  const names = new Set<string>()
  const cursors = new Set<string>()
  let cursor: string | undefined
  do {
    const reply = await processMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: pages.length + 1,
        method: "tools/list",
        params: cursor === undefined ? {} : { cursor },
      },
      principal,
      deps,
      { surface: "full" }
    )
    assert.ok(reply && "result" in reply, "Discovery returned a JSON-RPC error")
    const page = reply.result as {
      tools: Array<{ name: string }>
      nextCursor?: string
    }
    assert.ok(
      Array.isArray(page.tools) && page.tools.length <= 40,
      "Invalid tools/list page"
    )
    const pageNames = page.tools.map(({ name }) => name)
    for (const name of pageNames) {
      assert.ok(!names.has(name), "Repeated tool name or schema name collision")
      names.add(name)
    }
    cursor = page.nextCursor
    if (cursor !== undefined) {
      assert.ok(
        typeof cursor === "string" && !cursors.has(cursor),
        "Invalid or repeating nextCursor"
      )
      cursors.add(cursor)
    }
    pages.push({ names: pageNames, hasNextCursor: cursor !== undefined })
  } while (cursor !== undefined)
  return { pages, names }
}

export async function auditMcpCapabilities(snapshot: RegistrySnapshot) {
  const eligibleDbInstallations = snapshot.definitions.flatMap((definition) => {
    const installation = definition.installations[0]
    if (snapshot.archived || !installation) return []
    return [
      {
        id: installation.id,
        toolKey: definition.key,
        definitionEnabled: definition.enabled,
        status: installation.status,
        releaseStatus:
          installation.releaseBelongsToDefinition === false
            ? "INVALID"
            : installation.toolRelease.status,
        grants: installation.grants,
        version: installation.toolRelease.version,
        manifest: installation.toolRelease.manifest,
      },
    ]
  })
  const deps: McpServerDependencies = {
    installations: async (_, toolKey) =>
      eligibleDbInstallations.filter(
        (row) => !toolKey || row.toolKey === toolKey
      ),
    execute: async () => {
      throw new Error("The diagnostic cannot invoke tools")
    },
  }

  const simulations = roles.flatMap((role) =>
    credentialModes.map((mode) => ({
      key: `${role}/${mode}`,
      principal: principalFor(role, mode),
    }))
  )
  const protocol = await Promise.all(
    simulations.map(async ({ key, principal }) => ({
      key,
      ...(await probeProtocol(principal, deps)),
    }))
  )

  const modules = manifests.map((manifest) => {
    const toolKey = manifest.tool.key
    const expectedVersion = manifest.release.version
    const definition = snapshot.definitions.find((item) => item.key === toolKey)
    const publishedRelease = definition?.releases.find(
      (release) => release.version === expectedVersion
    )
    const installation = definition?.installations[0]
    const installedRelease = installation?.toolRelease
    const paused = isToolPaused(toolKey)
    const installed = eligibleDbInstallations.find(
      (row) => row.toolKey === toolKey
    )
    const resolved = resolveInstalledRelease(toolKey, installed)
    const trustedVersions = listTrustedToolReleases({
      includePaused: true,
    }).filter((release) => release.manifest.tool.key === toolKey)
    const trustedInstalled = trustedVersions.find(
      (release) =>
        release.manifest.release.version === installedRelease?.version
    )
    const trustedManifestMatch =
      installedRelease && trustedInstalled
        ? matchesTrustedManifest(
            installedRelease.manifest,
            trustedInstalled.manifest
          )
        : null
    const moduleExclusion = paused
      ? "module_paused"
      : snapshot.archived
        ? "workspace_archived"
        : !definition
          ? "definition_missing"
          : resolved.reason
    const classified =
      resolved.reason === null
        ? resolved.release
        : trustedVersions.find((release) => release.manifest === manifest)!
    return {
      toolKey,
      nativeModule: isNativeLearningModule(toolKey),
      paused,
      supportedReleaseVersions: trustedVersions.map(
        (release) => release.manifest.release.version
      ),
      registeredActionCount: manifest.actions.length,
      settingsActionCount: paused ? 0 : manifest.actions.length,
      definitionEnabled: definition?.enabled ?? null,
      expectedReleaseVersion: expectedVersion,
      expectedReleaseStatus: publishedRelease?.status ?? null,
      installedReleaseVersion: installedRelease?.version ?? null,
      installedReleaseStatus: installedRelease?.status ?? null,
      installationStatus: installation?.status ?? null,
      trustedManifestMatch,
      moduleExclusion,
      actions: classified.manifest.actions.map((action) => {
        const name = formatMcpToolName(toolKey, action.key)
        const capability = classified.capabilities[action.key]
        const trustedHandler = hasTrustedToolActionHandler(
          toolKey,
          action.key,
          classified.manifest.release.version
        )
        return {
          actionKey: action.key,
          mcpToolName: name,
          capability,
          trustedHandler,
          requiredPermissions: action.requiredPermissions,
          oauthEligibility: {
            read: capability?.legacyOAuth === "read",
            readWrite: !!capability?.legacyOAuth,
          },
          decisions: Object.fromEntries(
            simulations.map(({ key, principal }, i) => {
              const access = evaluateToolAccess(
                resolved,
                action.key,
                mcpAccessPrincipal(principal),
                hasTrustedToolActionHandler
              )
              const reason = moduleExclusion ?? access.reason
              const discovered = protocol[i].names.has(name)
              assert.equal(
                discovered,
                reason === null,
                `Diagnostic disagrees with protocol for ${name} (${key})`
              )
              const details =
                "permission" in access
                  ? {
                      roleAllowed: access.roleAllowed,
                      oauthAllowed: access.oauthAllowed,
                      capabilityAllowed: access.capabilityAllowed,
                      permission: access.permission,
                    }
                  : {}
              return [key, { ...details, discovered, reason }]
            })
          ),
        }
      }),
    }
  })

  return {
    modules,
    protocol: Object.fromEntries(
      protocol.map(({ key, names, pages }) => [
        key,
        { count: names.size, pages },
      ])
    ),
  }
}
