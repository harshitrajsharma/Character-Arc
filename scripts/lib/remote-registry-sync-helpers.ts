import {
  canChangeInstalledRelease,
  listTrustedToolReleases,
  type TrustedToolRelease,
} from "@/lib/tools/registry"
import {
  releaseDatabaseConfig,
  ReleaseDatabaseTargetError,
} from "@/lib/tools/release-database"

const SUPABASE_REF_PATTERN = /^[a-z0-9]{20}$/
const DIRECT_HOST_PATTERN = /^db\.([a-z0-9]{20})\.supabase\.co$/
const POOLER_HOST_PATTERN = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/

export type SelectedToolRelease = {
  toolKey: string
  version: string
  name: string
  release: TrustedToolRelease
}

export type RedactedTargetInput = {
  url: string
  projectRef: string
  caFile?: string
  releases: ReadonlyArray<Pick<SelectedToolRelease, "toolKey" | "version">>
}

function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((part) => Number.parseInt(part, 10))
  const pb = b.split(".").map((part) => Number.parseInt(part, 10))
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i += 1) {
    const na = Number.isFinite(pa[i]) ? pa[i]! : 0
    const nb = Number.isFinite(pb[i]) ? pb[i]! : 0
    if (na !== nb) return na - nb
  }
  return a.localeCompare(b)
}

/**
 * Rejects any CLI flags or positional values so DB URLs or passwords never end
 * up in shell history or process listings. Only empty args or `--help` pass.
 */
export function rejectCliCredentialArgs(
  argv: readonly string[]
): "run" | "help" {
  if (argv.length === 0) return "run"
  if (argv.length === 1 && argv[0] === "--help") return "help"
  throw new Error(
    "CLI arguments and credential flags are disabled so database URLs and passwords never appear in shell history or process listings. Run without arguments or pass --help."
  )
}

/**
 * Extracts a 20-character Supabase project reference from either a direct
 * (`db.<ref>.supabase.co`) or session/transaction pooler tenant username
 * (`<role>.<ref>@aws-<n>-<region>.pooler.supabase.com`) PostgreSQL URL.
 */
export function extractSupabaseProjectRef(rawUrl: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return null
  }
  if (!["postgresql:", "postgres:"].includes(parsed.protocol)) {
    return null
  }

  const directMatch = DIRECT_HOST_PATTERN.exec(parsed.hostname)
  if (directMatch?.[1] && SUPABASE_REF_PATTERN.test(directMatch[1])) {
    return directMatch[1]
  }

  if (POOLER_HOST_PATTERN.test(parsed.hostname)) {
    let username: string
    try {
      username = decodeURIComponent(parsed.username)
    } catch {
      return null
    }
    const parts = username.split(".")
    if (
      parts.length === 2 &&
      parts[0].length > 0 &&
      SUPABASE_REF_PATTERN.test(parts[1] ?? "")
    ) {
      return parts[1]!
    }
  }

  return null
}

/**
 * Selects the highest reviewed release version for every active (non-paused)
 * trusted tool, sorted stably by `toolKey`.
 */
export function selectLatestTrustedReleases(
  releases: readonly TrustedToolRelease[] = listTrustedToolReleases({
    includePaused: false,
  })
): SelectedToolRelease[] {
  const latestByTool = new Map<string, SelectedToolRelease>()
  for (const release of releases) {
    const toolKey = release.manifest.tool.key
    const version = release.manifest.release.version
    const name = release.manifest.tool.name
    const current = latestByTool.get(toolKey)
    if (!current || compareSemver(version, current.version) > 0) {
      latestByTool.set(toolKey, { toolKey, version, name, release })
    }
  }
  return [...latestByTool.values()].sort((a, b) =>
    a.toolKey.localeCompare(b.toolKey)
  )
}

/**
 * Groups all trusted releases by tool key (versions ascending by semver) while
 * marking which release is latest per tool.
 */
export function groupTrustedReleasesByTool(
  releases: readonly TrustedToolRelease[] = listTrustedToolReleases({
    includePaused: false,
  })
): Array<{
  toolKey: string
  name: string
  latestVersion: string
  versions: SelectedToolRelease[]
}> {
  const grouped = new Map<string, SelectedToolRelease[]>()
  for (const release of releases) {
    const toolKey = release.manifest.tool.key
    const list = grouped.get(toolKey) ?? []
    list.push({
      toolKey,
      version: release.manifest.release.version,
      name: release.manifest.tool.name,
      release,
    })
    grouped.set(toolKey, list)
  }
  return [...grouped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([toolKey, list]) => {
      const sorted = [...list].sort((a, b) =>
        compareSemver(a.version, b.version)
      )
      const latest = sorted[sorted.length - 1]!
      return {
        toolKey,
        name: latest.name,
        latestVersion: latest.version,
        versions: sorted,
      }
    })
}

/**
 * Trims an optional operator file path input (such as a CA certificate path)
 * and strips one pair of balanced surrounding single or double quotes added by
 * copy-pasting or dragging paths into a shell.
 */
export function normalizeOptionalPathInput(raw: string): string | undefined {
  let normalized = raw.trim()
  if (
    normalized.length >= 2 &&
    ((normalized.startsWith('"') && normalized.endsWith('"')) ||
      (normalized.startsWith("'") && normalized.endsWith("'")))
  ) {
    normalized = normalized.slice(1, -1).trim()
  }
  return normalized.length > 0 ? normalized : undefined
}

export type WorkspaceInstallationSummary = {
  installationId: string
  toolKey: string
  toolName: string
  status: string
  enabled: boolean
  currentVersion: string
}

export type WorkspacePromotionRecord = {
  workspaceId: string
  slug: string
  name: string
  kind: string
  installations: WorkspaceInstallationSummary[]
}

export type PlannedInstallationPromotion = {
  workspaceId: string
  workspaceSlug: string
  workspaceName: string
  installationId: string
  toolKey: string
  expectedVersion: string
  targetVersion: string
}

export type PlannedWorkspacePromotionResult = {
  promotions: PlannedInstallationPromotion[]
  alreadyLatest: Array<{
    workspaceId: string
    workspaceSlug: string
    toolKey: string
    version: string
  }>
  skipped: Array<{
    workspaceId: string
    workspaceSlug: string
    toolKey: string
    status: string
    currentVersion: string
    targetVersion: string | null
    reason: string
  }>
}

/**
 * Computes reviewed compare-and-set release upgrades from current active
 * workspace installations to the target releases without activating inactive
 * installations or unreviewed source versions.
 */
export function planWorkspacePromotions(
  workspaces: readonly WorkspacePromotionRecord[],
  targetReleases: ReadonlyArray<
    Pick<SelectedToolRelease, "toolKey" | "version">
  > = selectLatestTrustedReleases()
): PlannedWorkspacePromotionResult {
  const targetByTool = new Map(
    targetReleases.map((item) => [item.toolKey, item.version])
  )
  const promotions: PlannedInstallationPromotion[] = []
  const alreadyLatest: PlannedWorkspacePromotionResult["alreadyLatest"] = []
  const skipped: PlannedWorkspacePromotionResult["skipped"] = []

  for (const workspace of workspaces) {
    for (const inst of workspace.installations) {
      const targetVersion = targetByTool.get(inst.toolKey) ?? null
      if (!targetVersion) {
        skipped.push({
          workspaceId: workspace.workspaceId,
          workspaceSlug: workspace.slug,
          toolKey: inst.toolKey,
          status: inst.status,
          currentVersion: inst.currentVersion,
          targetVersion: null,
          reason: "No active target release configured for tool.",
        })
        continue
      }
      if (!inst.enabled || inst.status !== "ACTIVE") {
        skipped.push({
          workspaceId: workspace.workspaceId,
          workspaceSlug: workspace.slug,
          toolKey: inst.toolKey,
          status: inst.status,
          currentVersion: inst.currentVersion,
          targetVersion,
          reason: !inst.enabled
            ? "Tool definition is disabled."
            : `Installation status is ${inst.status}.`,
        })
        continue
      }
      if (inst.currentVersion === targetVersion) {
        alreadyLatest.push({
          workspaceId: workspace.workspaceId,
          workspaceSlug: workspace.slug,
          toolKey: inst.toolKey,
          version: inst.currentVersion,
        })
        continue
      }
      if (
        !canChangeInstalledRelease(
          inst.toolKey,
          inst.currentVersion,
          targetVersion
        )
      ) {
        skipped.push({
          workspaceId: workspace.workspaceId,
          workspaceSlug: workspace.slug,
          toolKey: inst.toolKey,
          status: inst.status,
          currentVersion: inst.currentVersion,
          targetVersion,
          reason: `No reviewed transition from ${inst.currentVersion} to ${targetVersion}.`,
        })
        continue
      }
      promotions.push({
        workspaceId: workspace.workspaceId,
        workspaceSlug: workspace.slug,
        workspaceName: workspace.name,
        installationId: inst.installationId,
        toolKey: inst.toolKey,
        expectedVersion: inst.currentVersion,
        targetVersion,
      })
    }
  }

  return { promotions, alreadyLatest, skipped }
}

/**
 * Formats an operator confirmation summary containing only safe connection
 * metadata (host, port, database name, projectRef, optional CA cert path, and
 * `tool@version` targets). Never prints username, password, query, or raw URL.
 */
export function formatRedactedTarget(input: RedactedTargetInput): string {
  const parsed = new URL(input.url.trim())
  const host = parsed.hostname
  const port = parsed.port || "5432"
  let database = ""
  try {
    database = decodeURIComponent(parsed.pathname.slice(1))
  } catch {
    database = parsed.pathname.slice(1)
  }

  const lines = [
    `  Host:        ${host}`,
    `  Port:        ${port}`,
    `  Database:    ${database || "(none)"}`,
    `  Project Ref: ${input.projectRef}`,
  ]
  if (input.caFile) {
    lines.push(`  CA File:     ${input.caFile}`)
  }
  lines.push("  Releases:")
  for (const rel of input.releases) {
    lines.push(`    - ${rel.toolKey}@${rel.version}`)
  }
  return lines.join("\n")
}

/**
 * Validates the target URL, projectRef, and optional CA certificate through the
 * strict canonical `releaseDatabaseConfig("remote-db", ...)` check without
 * weakening any rule, adding safe diagnostic hints for common mistakes.
 */
export function validateRemoteSyncTarget(params: {
  url: string
  projectRef?: string
  caFile?: string
}): { pool: ReturnType<typeof releaseDatabaseConfig>["pool"]; database: string } {
  try {
    return releaseDatabaseConfig("remote-db", params.url.trim(), {
      projectRef: params.projectRef,
      caFile: params.caFile,
    })
  } catch (error) {
    if (error instanceof ReleaseDatabaseTargetError) {
      let parsed: URL | null = null
      try {
        parsed = new URL(params.url.trim())
      } catch {
        parsed = null
      }
      if (parsed) {
        if (parsed.port === "6543") {
          throw new ReleaseDatabaseTargetError(
            `${error.message} Port 6543 (transaction pooler) is rejected; use direct port 5432 or session pooler port 5432.`
          )
        }
        const query = [...parsed.searchParams]
        if (
          query.length > 1 ||
          (query.length === 1 &&
            (query[0]![0] !== "sslmode" || query[0]![1] !== "verify-full"))
        ) {
          throw new ReleaseDatabaseTargetError(
            `${error.message} Remove unsupported query parameters (only no query string or ?sslmode=verify-full is permitted).`
          )
        }
      }
      throw error
    }
    throw error
  }
}
