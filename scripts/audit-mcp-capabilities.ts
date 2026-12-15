import { register } from "node:module"
import { parseArgs } from "node:util"
import { PrismaPg } from "@prisma/adapter-pg"
import { Pool } from "pg"
import { PrismaClient } from "@/generated/prisma/client"
import { listFirstPartyToolManifests } from "@/lib/tools/registry"
import type { RegistrySnapshot } from "./lib/mcp-capability-audit"

class AuditTargetError extends Error {}

const usage = `Usage:
  npm run mcp:audit -- --target source
  npm run mcp:audit -- --target fixture [--scenario NAME]
  npm run mcp:audit -- --target local-db|remote-db --workspace SLUG [--connection UUID]

Database targets require MCP_DIAGNOSTIC_DATABASE_URL in the process environment.
remote-db requires TLS certificate and hostname verification. Provides no auth or grant changes.
The optional connection ID is a non-secret record identifier scoped to the selected workspace.`

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function readSnapshot(
  target: "local-db" | "remote-db",
  workspaceSlug: string,
  connectionId?: string
) {
  let url: URL
  try {
    url = new URL(process.env.MCP_DIAGNOSTIC_DATABASE_URL ?? "")
  } catch {
    throw new AuditTargetError("Database URL is missing or invalid.")
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  const verifyFull = url.search === "?sslmode=verify-full"
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.pathname.slice(1) ||
    url.hash ||
    (target === "local-db" && (!loopback || url.search)) ||
    (target === "remote-db" && (loopback || (url.search && !verifyFull)))
  )
    throw new AuditTargetError("Database target or TLS options rejected.")

  // Use explicit Node TLS options instead of driver-dependent sslmode fallbacks.
  url.search = ""
  const pool = new Pool({
    connectionString: url.href,
    ssl: target === "remote-db" ? { rejectUnauthorized: true } : false,
    max: 1,
    connectionTimeoutMillis: 5_000,
  })
  const db = new PrismaClient({
    adapter: new PrismaPg(pool, { disposeExternalPool: true }),
  })
  try {
    const manifests = listFirstPartyToolManifests({ includePaused: true })
    return await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`
        const workspace = await tx.workspace.findUnique({
          where: { slug: workspaceSlug },
          select: { id: true, archivedAt: true },
        })
        if (!workspace) return null
        const definitions = await tx.toolDefinition.findMany({
          where: { key: { in: manifests.map(({ tool }) => tool.key) } },
          select: {
            id: true,
            key: true,
            enabled: true,
            releases: {
              where: {
                version: {
                  in: manifests.map(({ release }) => release.version),
                },
              },
              select: { version: true, status: true, manifest: true },
            },
            installations: {
              where: { workspaceId: workspace.id },
              select: {
                id: true,
                status: true,
                toolRelease: {
                  select: {
                    toolDefinitionId: true,
                    version: true,
                    status: true,
                    manifest: true,
                  },
                },
                grants: {
                  select: {
                    permissionKey: true,
                    effect: true,
                    constraints: true,
                  },
                },
              },
            },
          },
        })
        let selectedConnection = null
        if (connectionId) {
          const connection = await tx.mcpConnection.findFirst({
            where: { id: connectionId, workspaceId: workspace.id },
            select: {
              userId: true,
              approvedAt: true,
              revokedAt: true,
              canWrite: true,
            },
          })
          if (connection) {
            const member = await tx.workspaceMember.findUnique({
              where: {
                workspaceId_userId: {
                  workspaceId: workspace.id,
                  userId: connection.userId,
                },
              },
              select: { role: true },
            })
            const mode = connection.canWrite ? "oauth-write" : "oauth-read"
            const active =
              !!connection.approvedAt &&
              !connection.revokedAt &&
              !!member &&
              !workspace.archivedAt
            selectedConnection = {
              state: active
                ? "approved_membership_present"
                : "authentication_gate_closed",
              scope: mode,
              membershipRole: member?.role ?? null,
              applicableSimulation: active ? `${member!.role}/${mode}` : null,
            }
          } else {
            selectedConnection = { state: "not_found_in_selected_workspace" }
          }
        }
        const snapshot: RegistrySnapshot = {
          archived: !!workspace.archivedAt,
          definitions: definitions.map((definition) => ({
            ...definition,
            installations: definition.installations.map((installation) => ({
              ...installation,
              releaseBelongsToDefinition:
                installation.toolRelease.toolDefinitionId === definition.id,
            })),
          })),
        }
        return { snapshot, selectedConnection }
      },
      { maxWait: 7_000, timeout: 10_000 }
    )
  } finally {
    await db.$disconnect()
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      target: { type: "string" },
      scenario: { type: "string" },
      workspace: { type: "string" },
      connection: { type: "string" },
      help: { type: "boolean" },
    },
  })
  const { target, scenario, workspace, connection } = values
  if (values.help) {
    console.log(usage)
    return
  }
  const databaseTarget = target === "local-db" || target === "remote-db"
  if (
    (!databaseTarget && target !== "fixture" && target !== "source") ||
    (databaseTarget
      ? !workspace || workspace.length > 120
      : !!workspace || !!connection) ||
    (connection && !uuid.test(connection)) ||
    (scenario && target !== "fixture")
  ) {
    console.error(usage)
    process.exitCode = 2
    return
  }

  // Match Next's empty server-only marker for this Node CLI. Keep React on its
  // normal conditions and leave all request handlers inside the application.
  const resolver = `export function resolve(specifier, context, next) {
    if (specifier === "server-only") {
      return next(specifier, {...context, conditions: [...context.conditions, "react-server"]});
    }
    return next(specifier, context);
  }`
  register(`data:text/javascript,${encodeURIComponent(resolver)}`)
  const { auditMcpCapabilities, fixtureRegistry, fixtureScenarios } =
    await import("./lib/mcp-capability-audit")
  if (databaseTarget && workspace) {
    const result = await readSnapshot(target, workspace, connection)
    if (!result) {
      console.error("No workspace matched the explicit database target.")
      process.exitCode = 1
      return
    }
    console.log(
      JSON.stringify(
        {
          target,
          evidence: "database_snapshot_replayed_through_local_json_rpc",
          selectedConnection: result.selectedConnection,
          ...(await auditMcpCapabilities(result.snapshot)),
        },
        null,
        2
      )
    )
    return
  }

  const selectedScenarios = fixtureScenarios.filter(
    (item) => !scenario || item === scenario
  )
  if (!selectedScenarios.length) {
    console.error(`Available scenarios: ${fixtureScenarios.join(", ")}`)
    process.exitCode = 2
    return
  }
  const scenarios =
    target === "source" ? (["healthy"] as const) : selectedScenarios
  const reports = await Promise.all(
    scenarios.map(async (item) => [
      item,
      await auditMcpCapabilities(fixtureRegistry(item)),
    ])
  )
  console.log(
    JSON.stringify(
      {
        target,
        evidence: "synthetic_registry_local_json_rpc",
        scenarios: Object.fromEntries(reports),
      },
      null,
      2
    )
  )
}

main().catch((error: unknown) => {
  const code =
    error && typeof error === "object" && "code" in error ? error.code : null
  const safeCode =
    typeof code === "string" &&
    /^(P[0-9]{4}|[0-9A-Z]{5}|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|UNABLE_TO_VERIFY_LEAF_SIGNATURE|ERR_TLS_CERT_ALTNAME_INVALID)$/.test(
      code
    )
      ? ` (${code})`
      : ""
  console.error(
    error instanceof AuditTargetError
      ? error.message
      : `MCP audit failed${safeCode}. Check the explicit target, read-only database access, TLS trust, and local build dependencies. No connection details were printed.`
  )
  process.exitCode = 1
})
