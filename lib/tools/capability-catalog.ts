import { formatMcpToolName, isCompactMcpAction } from "@/lib/mcp/contracts"
import {
  isCapabilityDeveloperKeyEligible,
  isCapabilityOAuthEligible,
  type CapabilityDeclaration,
} from "./capabilities"
import {
  getTrustedToolRelease,
  listTrustedToolReleases,
  type TrustedToolRelease,
} from "./registry"

export type CapabilityGrantRef = Readonly<{
  id: string
  major: number
}>

export type McpGrantModelValue = "LEGACY_COMPAT" | "CAPABILITY_GRANTS"

export const CAPABILITY_RUNTIME_FLOORS = {
  PHASE_1_LEGACY: 1,
  PHASE_2A_SCOPED: 2,
} as const

export const SUPPORTED_CAPABILITY_RUNTIME_FLOOR: number =
  CAPABILITY_RUNTIME_FLOORS.PHASE_2A_SCOPED

export const MAX_CAPABILITY_GRANTS = 200
export const MAX_CREDENTIAL_PURPOSE_LENGTH = 200
export const MAX_CAPABILITY_MAJOR = 1000

const CAPABILITY_ID_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9-]+)*\.[a-z0-9-]+$/

export type CapabilityActionRef = Readonly<{
  toolKey: string
  actionKey: string
  wireName: string
  legacyOAuth?: CapabilityDeclaration["legacyOAuth"]
  legacyDeveloperKey?: boolean
  oauthEligible?: boolean
  developerKeyEligible?: boolean
}>

export type CapabilityCatalogEntry = {
  id: string
  major: number
  key: string
  effect: CapabilityDeclaration["effect"]
  boundary: CapabilityDeclaration["boundary"]
  minimumRole: CapabilityDeclaration["minimumRole"]
  toolKeys: readonly string[]
  actionKeys: readonly string[]
  wireNames: readonly string[]
  actions: readonly CapabilityActionRef[]
  toolCount: number
  legacyOAuth: CapabilityDeclaration["legacyOAuth"]
  legacyDeveloperKey: boolean
  oauthEligible: boolean
  developerKeyEligible: boolean
  title: string
  description: string
  categoryLabel: string
}

export type DeveloperKeyProfileKey =
  | "read_only"
  | "oauth_workspace"
  | "non_destructive_authoring"
  | "full_workbench"
  | "custom"

export type DeveloperKeyProfileDescriptor = {
  key: Exclude<DeveloperKeyProfileKey, "custom">
  label: string
  summary: string
  defaultPurposePlaceholder: string
  grants: readonly CapabilityGrantRef[]
  toolCount: number
}

export type ConsentCapabilityGroup = {
  id: string
  major: number
  key: string
  effect: "read" | "mutate"
  minimumRole: CapabilityDeclaration["minimumRole"]
  title: string
  description: string
  categoryLabel: string
  toolCount: number
  wireNames: readonly string[]
  defaultSelectedForRead: boolean
  defaultSelectedForWrite: boolean
}

type CapabilityUiDescription = {
  title: string
  description: string
  categoryLabel: string
}

const CAPABILITY_UI_DESCRIPTIONS: Record<string, CapabilityUiDescription> = {
  "study.context.read": {
    title: "Read exam plans & progress",
    description:
      "View accessible exams, subjects, syllabus topics, weak areas, and preparation progress.",
    categoryLabel: "Exam Prep",
  },
  "study.recommendations.read": {
    title: "Read study recommendations",
    description:
      "Read personalized study-path ordering and subject eligibility recommendations.",
    categoryLabel: "Exam Prep",
  },
  "study.create": {
    title: "Create exams & subjects",
    description:
      "Create new exam roadmaps and subjects inside the authorized workspace.",
    categoryLabel: "Exam Prep",
  },
  "study.syllabus.edit": {
    title: "Edit syllabus & settings",
    description:
      "Update exam details, chapters, topics, ordering, and subject settings on accessible items.",
    categoryLabel: "Exam Prep",
  },
  "study.syllabus.apply": {
    title: "Apply bulk syllabus edits",
    description:
      "Create, update, attach, and reorder chapters, topics, and subjects in one bounded transaction.",
    categoryLabel: "Exam Prep",
  },
  "study.progress.set": {
    title: "Update topic progress",
    description:
      "Mark topics learned and set mastery progress on agent-accessible exams.",
    categoryLabel: "Exam Prep",
  },
  "study.progress.record": {
    title: "Record revision & practice counts",
    description:
      "Increment revision, practice, and test counters on accessible syllabus topics.",
    categoryLabel: "Exam Prep",
  },
  "study.progress.apply": {
    title: "Apply bulk topic progress",
    description:
      "Apply multiple topic learning, count, and session progress updates in one bounded transaction.",
    categoryLabel: "Exam Prep",
  },
  "study.schedule.edit": {
    title: "Manage scheduled tests",
    description:
      "Create, update, complete, reopen, cancel, or restore scheduled study tests.",
    categoryLabel: "Exam Prep",
  },
  "study.records.edit": {
    title: "Manage test score records",
    description:
      "Log, edit, or delete manual mock and subject test records.",
    categoryLabel: "Exam Prep",
  },
  "study.remove": {
    title: "Delete exam prep plans",
    description:
      "Delete exams, subjects, chapters, or topics from the workspace.",
    categoryLabel: "Exam Prep",
  },
  "assessment.inventory.read": {
    title: "Read mock tests & questions",
    description:
      "List mock tests, browse workspace question bank items, and inspect stems without answer keys.",
    categoryLabel: "Mock Tests",
  },
  "assessment.results.read": {
    title: "Read attempt history & analysis",
    description:
      "List practice attempts and read released scores and post-test topic analysis.",
    categoryLabel: "Mock Tests",
  },
  "assessment.bank.author": {
    title: "Author question bank items",
    description:
      "Create and update questions and solutions in the workspace question bank.",
    categoryLabel: "Mock Tests",
  },
  "assessment.bank.batch": {
    title: "Batch create question bank items",
    description:
      "Atomically create up to 20 validated questions and solutions in the workspace bank.",
    categoryLabel: "Mock Tests",
  },
  "assessment.draft.create": {
    title: "Create draft mock tests",
    description:
      "Create new draft mock test blueprints in the authorized workspace.",
    categoryLabel: "Mock Tests",
  },
  "assessment.draft.author": {
    title: "Configure & assemble mock test drafts",
    description:
      "Update draft metadata, sections, and question ordering on accessible mock tests (excluding visibility, cloning, and publish state).",
    categoryLabel: "Mock Tests",
  },
  "assessment.draft.compose": {
    title: "Compose complete mock test papers",
    description:
      "Create draft papers with inline/bank questions and apply bounded edits, reordering, and section updates.",
    categoryLabel: "Mock Tests",
  },
  "assessment.readiness.read": {
    title: "Validate mock test readiness",
    description:
      "Run server-side readiness checks on accessible mock tests without exposing solutions or publishing.",
    categoryLabel: "Mock Tests",
  },
  "assessment.draft.edit": {
    title: "Legacy draft paper edits & cloning",
    description:
      "Create-and-attach questions, rename papers, unlink questions, and clone accessible papers.",
    categoryLabel: "Mock Tests",
  },
  "assessment.publish.legacy": {
    title: "Publish mock tests",
    description:
      "Publish finalized mock tests for workspace practice attempts.",
    categoryLabel: "Mock Tests",
  },
  "assessment.publish.private": {
    title: "Publish private practice tests",
    description:
      "Publish immutable private mock tests in a personal workspace without changing visibility or cloning.",
    categoryLabel: "Mock Tests",
  },
  "assessment.publish.workspace": {
    title: "Publish workspace mock tests",
    description:
      "Publish immutable workspace mock tests within an existing private or shared workspace audience.",
    categoryLabel: "Mock Tests",
  },
  "assessment.remove": {
    title: "Archive assessments or questions",
    description:
      "Archive assessments and workspace question bank items from active use.",
    categoryLabel: "Mock Tests",
  },
  "assessment.attempt.legacy": {
    title: "Take & submit practice attempts",
    description:
      "Start practice attempts, save answers, and submit completed attempts for grading.",
    categoryLabel: "Mock Tests",
  },
  "assessment.attempt.abandon": {
    title: "Abandon in-progress attempts",
    description: "Mark active in-progress test attempts as abandoned.",
    categoryLabel: "Mock Tests",
  },
  "practice.session.create": {
    title: "Create practice sessions",
    description:
      "Create untimed Practice Room sessions from selected questions or multi-topic filters without creating mock tests or attempts.",
    categoryLabel: "Mock Tests",
  },
  "practice.insights.read": {
    title: "Read practice insights & sessions",
    description:
      "View Practice Room activity summaries, unified weak topics, recurring missed questions, and practice session lists.",
    categoryLabel: "Mock Tests",
  },
}

const ROLE_ORDER = new Map<CapabilityDeclaration["minimumRole"], number>([
  ["member", 0],
  ["writer", 1],
])

export function formatCapabilityKey(grant: CapabilityGrantRef): string {
  return `${grant.id}@${grant.major}`
}

export function isValidCapabilityIdSyntax(id: unknown): id is string {
  return (
    typeof id === "string" &&
    id.length >= 3 &&
    id.length <= 120 &&
    CAPABILITY_ID_PATTERN.test(id)
  )
}

export function isValidCapabilityMajor(major: unknown): major is number {
  return (
    typeof major === "number" &&
    Number.isInteger(major) &&
    major >= 1 &&
    major <= MAX_CAPABILITY_MAJOR
  )
}

function humanizeCapabilityFallback(id: string): CapabilityUiDescription {
  const [prefix] = id.split(".")
  const categoryLabel =
    prefix === "study"
      ? "Exam Prep"
      : prefix === "assessment"
        ? "Mock Tests"
        : "Workspace"
  const title = id
    .split(".")
    .map((part) =>
      part
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ")
    )
    .join(" · ")
  return {
    title,
    description: `Authorized ${id} capability.`,
    categoryLabel,
  }
}

export function compareCapabilityGrants(
  left: CapabilityGrantRef,
  right: CapabilityGrantRef
) {
  const idCompare = left.id.localeCompare(right.id)
  return idCompare !== 0 ? idCompare : left.major - right.major
}

export function normalizeCapabilityGrantRefs(
  grants: readonly CapabilityGrantRef[]
): CapabilityGrantRef[] {
  const seen = new Map<string, CapabilityGrantRef>()
  for (const grant of grants) {
    seen.set(formatCapabilityKey(grant), { id: grant.id, major: grant.major })
  }
  return [...seen.values()].sort(compareCapabilityGrants)
}

/**
 * Builds the active capability catalog directly from currently trusted,
 * non-paused tool releases. Supports arbitrary semantic major versions >= 1.
 */
export function buildActiveCapabilityCatalog(
  releases: readonly TrustedToolRelease[] = listTrustedToolReleases({
    includePaused: false,
  })
): CapabilityCatalogEntry[] {
  type Accumulator = {
    id: string
    major: number
    effect: CapabilityDeclaration["effect"]
    boundary: CapabilityDeclaration["boundary"]
    minimumRole: CapabilityDeclaration["minimumRole"]
    toolKeys: Set<string>
    actionKeys: Set<string>
    wireNames: Set<string>
    actions: Map<string, CapabilityActionRef>
    legacyOAuth: CapabilityDeclaration["legacyOAuth"]
    legacyDeveloperKey: boolean
    oauthEligible: boolean
    developerKeyEligible: boolean
  }

  const catalogActions = new Set<string>()
  for (const release of releases) {
    const toolKey = release.manifest.tool.key
    for (const action of release.manifest.actions) {
      const capability = release.capabilities[action.key]
      if (!capability || !isValidCapabilityMajor(capability.major)) continue
      catalogActions.add(`${toolKey}:${action.key}`)
    }
  }

  const byKey = new Map<string, Accumulator>()

  for (const release of releases) {
    const toolKey = release.manifest.tool.key
    for (const action of release.manifest.actions) {
      const capability = release.capabilities[action.key]
      if (!capability || !isValidCapabilityMajor(capability.major)) continue
      const key = formatCapabilityKey(capability)
      const wireName = formatMcpToolName(toolKey, action.key)
      const actionKeyId = `${toolKey}:${action.key}`
      const capOAuthEligible = isCapabilityOAuthEligible(capability)
      const capDevKeyEligible = isCapabilityDeveloperKeyEligible(capability)
      const actionRef: CapabilityActionRef = {
        toolKey,
        actionKey: action.key,
        wireName,
        legacyOAuth: capability.legacyOAuth,
        legacyDeveloperKey: capability.legacyDeveloperKey,
        oauthEligible: capOAuthEligible,
        developerKeyEligible: capDevKeyEligible,
      }
      // Exclude redundant legacy actions when their replacement exists in this
      // catalog so individual capability badges match compact discovery, while
      // keeping full `actions` metadata for replacement-aware grant counting.
      const compactWireNames = isCompactMcpAction(
        toolKey,
        action.key,
        catalogActions
      )
        ? [wireName]
        : []
      const existing = byKey.get(key)
      if (!existing) {
        byKey.set(key, {
          id: capability.id,
          major: capability.major,
          effect: capability.effect,
          boundary: capability.boundary,
          minimumRole: capability.minimumRole,
          toolKeys: new Set([toolKey]),
          actionKeys: new Set([action.key]),
          wireNames: new Set(compactWireNames),
          actions: new Map([[actionKeyId, actionRef]]),
          legacyOAuth: capability.legacyOAuth,
          legacyDeveloperKey: capability.legacyDeveloperKey,
          oauthEligible: capOAuthEligible,
          developerKeyEligible: capDevKeyEligible,
        })
      } else {
        existing.toolKeys.add(toolKey)
        existing.actionKeys.add(action.key)
        const existingAction = existing.actions.get(actionKeyId)
        if (!existingAction) {
          existing.actions.set(actionKeyId, actionRef)
        } else {
          existing.actions.set(actionKeyId, {
            ...existingAction,
            legacyDeveloperKey:
              Boolean(existingAction.legacyDeveloperKey) ||
              capability.legacyDeveloperKey,
            oauthEligible:
              Boolean(existingAction.oauthEligible) || capOAuthEligible,
            developerKeyEligible:
              Boolean(existingAction.developerKeyEligible) || capDevKeyEligible,
            legacyOAuth:
              capability.legacyOAuth === "write" ||
              existingAction.legacyOAuth === "write"
                ? "write"
                : (capability.legacyOAuth ?? existingAction.legacyOAuth ?? null),
          })
        }
        for (const compactWireName of compactWireNames) {
          existing.wireNames.add(compactWireName)
        }
        if (capability.boundary === "destructive") {
          existing.boundary = "destructive"
        }
        if (
          (ROLE_ORDER.get(capability.minimumRole) ?? 0) >
          (ROLE_ORDER.get(existing.minimumRole) ?? 0)
        ) {
          existing.minimumRole = capability.minimumRole
        }
        existing.legacyDeveloperKey =
          existing.legacyDeveloperKey || capability.legacyDeveloperKey
        existing.oauthEligible = existing.oauthEligible || capOAuthEligible
        existing.developerKeyEligible =
          existing.developerKeyEligible || capDevKeyEligible
        if (capability.legacyOAuth === "write") {
          existing.legacyOAuth = "write"
        } else if (
          capability.legacyOAuth === "read" &&
          existing.legacyOAuth === null
        ) {
          existing.legacyOAuth = "read"
        }
      }
    }
  }

  return [...byKey.values()]
    .map((item) => {
      const copy =
        CAPABILITY_UI_DESCRIPTIONS[item.id] ??
        humanizeCapabilityFallback(item.id)
      const wireNames = [...item.wireNames].sort()
      const actions = [...item.actions.values()].sort((a, b) =>
        a.wireName.localeCompare(b.wireName)
      )
      return {
        id: item.id,
        major: item.major,
        key: formatCapabilityKey(item),
        effect: item.effect,
        boundary: item.boundary,
        minimumRole: item.minimumRole,
        toolKeys: [...item.toolKeys].sort(),
        actionKeys: [...item.actionKeys].sort(),
        wireNames,
        actions,
        toolCount: wireNames.length,
        legacyOAuth: item.legacyOAuth,
        legacyDeveloperKey: item.legacyDeveloperKey,
        oauthEligible: item.oauthEligible,
        developerKeyEligible: item.developerKeyEligible,
        title: copy.title,
        description: copy.description,
        categoryLabel: copy.categoryLabel,
      } satisfies CapabilityCatalogEntry
    })
    .sort((left, right) => {
      if (left.effect !== right.effect) {
        return left.effect === "read" ? -1 : 1
      }
      const cat = left.categoryLabel.localeCompare(right.categoryLabel)
      if (cat !== 0) return cat
      return compareCapabilityGrants(left, right)
    })
}

export function getLegacyOAuthReadGrants(
  catalog: readonly CapabilityCatalogEntry[] = buildActiveCapabilityCatalog()
): CapabilityGrantRef[] {
  return normalizeCapabilityGrantRefs(
    catalog
      .filter((entry) => entry.legacyOAuth === "read")
      .map(({ id, major }) => ({ id, major }))
  )
}

export function getLegacyOAuthWriteGrants(
  catalog: readonly CapabilityCatalogEntry[] = buildActiveCapabilityCatalog()
): CapabilityGrantRef[] {
  return normalizeCapabilityGrantRefs(
    catalog
      .filter(
        (entry) =>
          entry.legacyOAuth === "read" || entry.legacyOAuth === "write"
      )
      .map(({ id, major }) => ({ id, major }))
  )
}

export function getLegacyDeveloperKeyGrants(
  catalog: readonly CapabilityCatalogEntry[] = buildActiveCapabilityCatalog()
): CapabilityGrantRef[] {
  return normalizeCapabilityGrantRefs(
    catalog
      .filter((entry) => entry.legacyDeveloperKey)
      .map(({ id, major }) => ({ id, major }))
  )
}

export function isTrustedReleaseCapabilitySupported(
  toolKey: string,
  releaseVersion: string,
  actionKey: string,
  capability: Pick<CapabilityDeclaration, "id" | "major">
): boolean {
  if (!isValidCapabilityIdSyntax(capability.id)) return false
  if (!isValidCapabilityMajor(capability.major)) return false
  const trusted = getTrustedToolRelease(toolKey, releaseVersion)
  if (!trusted) return false
  const reviewed = trusted.capabilities[actionKey]
  return Boolean(
    reviewed &&
      reviewed.id === capability.id &&
      reviewed.major === capability.major
  )
}

export type ParseCapabilityGrantsOptions = {
  surface: "oauth" | "developer-key"
  oauthMode?: "read" | "write"
  allowEmpty?: boolean
  catalog?: readonly CapabilityCatalogEntry[]
}

export type ParseCapabilityGrantsResult =
  | { valid: true; grants: CapabilityGrantRef[] }
  | { valid: false; reason: string }

/**
 * Strictly parses stored or user-submitted capability grants. Fails closed on
 * malformed shapes, duplicate entries, unknown IDs, unsupported majors,
 * or capabilities not eligible on the target surface.
 */
export function parseCapabilityGrants(
  raw: unknown,
  options: ParseCapabilityGrantsOptions
): ParseCapabilityGrantsResult {
  if (!Array.isArray(raw)) {
    return { valid: false, reason: "malformed_capability_grants" }
  }
  if (raw.length > MAX_CAPABILITY_GRANTS) {
    return { valid: false, reason: "too_many_capability_grants" }
  }
  if (raw.length === 0 && !options.allowEmpty) {
    return { valid: false, reason: "empty_capability_grants" }
  }

  const catalog = options.catalog ?? buildActiveCapabilityCatalog()
  const byKey = new Map(catalog.map((entry) => [entry.key, entry]))
  const seen = new Set<string>()
  const parsed: CapabilityGrantRef[] = []

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { valid: false, reason: "malformed_capability_grant_entry" }
    }
    const keys = Object.keys(item as Record<string, unknown>)
    if (keys.some((key) => key !== "id" && key !== "major")) {
      return { valid: false, reason: "unexpected_capability_grant_field" }
    }
    const candidate = item as { id?: unknown; major?: unknown }
    if (
      !isValidCapabilityIdSyntax(candidate.id) ||
      !isValidCapabilityMajor(candidate.major)
    ) {
      return { valid: false, reason: "invalid_capability_identifier" }
    }
    const ref: CapabilityGrantRef = {
      id: candidate.id,
      major: candidate.major,
    }
    const key = formatCapabilityKey(ref)
    if (seen.has(key)) {
      return { valid: false, reason: "duplicate_capability_grant" }
    }
    seen.add(key)

    const catalogEntry = byKey.get(key)
    if (!catalogEntry) {
      return { valid: false, reason: "unsupported_capability_grant" }
    }
    if (options.surface === "oauth") {
      if (!catalogEntry.oauthEligible) {
        return { valid: false, reason: "capability_not_oauth_eligible" }
      }
      if (options.oauthMode === "read" && catalogEntry.effect !== "read") {
        return { valid: false, reason: "write_capability_on_read_grant" }
      }
    } else if (!catalogEntry.developerKeyEligible) {
      return { valid: false, reason: "capability_not_key_eligible" }
    }

    parsed.push(ref)
  }

  return {
    valid: true,
    grants: parsed.sort(compareCapabilityGrants),
  }
}

export function listOAuthConsentCapabilities(
  catalog: readonly CapabilityCatalogEntry[] = buildActiveCapabilityCatalog()
): ConsentCapabilityGroup[] {
  return catalog
    .filter((entry) => entry.oauthEligible)
    .map((entry) => ({
      id: entry.id,
      major: entry.major,
      key: entry.key,
      effect: entry.effect,
      minimumRole: entry.minimumRole,
      title: entry.title,
      description: entry.description,
      categoryLabel: entry.categoryLabel,
      toolCount: entry.toolCount,
      wireNames: entry.wireNames,
      defaultSelectedForRead: entry.effect === "read",
      defaultSelectedForWrite:
        entry.effect === "read" || entry.effect === "mutate",
    }))
}

export function listDeveloperKeyCapabilities(
  catalog: readonly CapabilityCatalogEntry[] = buildActiveCapabilityCatalog()
): CapabilityCatalogEntry[] {
  return catalog.filter((entry) => entry.developerKeyEligible)
}

function isActionPermittedForCount(
  action: CapabilityActionRef,
  options: {
    surface: "oauth" | "developer-key"
    grantModel?: McpGrantModelValue
    oauthMode?: "read" | "write"
  }
) {
  if (options.grantModel === "LEGACY_COMPAT") {
    if (options.surface === "developer-key") {
      return action.legacyDeveloperKey ?? true
    }
    if (options.oauthMode === "read") {
      return action.legacyOAuth === "read"
    }
    return action.legacyOAuth === "read" || action.legacyOAuth === "write"
  }
  return options.surface === "oauth"
    ? action.oauthEligible !== false
    : action.developerKeyEligible !== false
}

export function countToolsForCapabilityGrants(
  grants: readonly CapabilityGrantRef[],
  options: {
    surface: "oauth" | "developer-key"
    role?: "OWNER" | "EDITOR" | "VIEWER"
    grantModel?: McpGrantModelValue
    oauthMode?: "read" | "write"
    catalog?: readonly CapabilityCatalogEntry[]
  }
): number {
  const catalog = options.catalog ?? buildActiveCapabilityCatalog()
  const byKey = new Map(catalog.map((entry) => [entry.key, entry]))
  const eligibleEntries: CapabilityCatalogEntry[] = []

  for (const grant of grants) {
    const entry = byKey.get(formatCapabilityKey(grant))
    if (!entry) continue
    if (options.surface === "oauth" && !entry.oauthEligible) continue
    if (options.surface === "developer-key" && !entry.developerKeyEligible) {
      continue
    }
    if (options.role === "VIEWER" && entry.minimumRole !== "member") continue
    eligibleEntries.push(entry)
  }

  const accessibleActions = new Set<string>()
  const permittedByEntry = new Map<string, CapabilityActionRef[]>()
  for (const entry of eligibleEntries) {
    const permitted = (entry.actions ?? []).filter((action) =>
      isActionPermittedForCount(action, options)
    )
    permittedByEntry.set(entry.key, permitted)
    for (const action of permitted) {
      accessibleActions.add(`${action.toolKey}:${action.actionKey}`)
    }
  }

  const wireNames = new Set<string>()
  for (const entry of eligibleEntries) {
    if (entry.actions && entry.actions.length > 0) {
      for (const action of permittedByEntry.get(entry.key) ?? []) {
        if (
          isCompactMcpAction(action.toolKey, action.actionKey, accessibleActions)
        ) {
          wireNames.add(action.wireName)
        }
      }
    } else {
      for (const wireName of entry.wireNames) {
        wireNames.add(wireName)
      }
    }
  }

  return wireNames.size
}

export function listDeveloperKeyProfiles(
  catalog: readonly CapabilityCatalogEntry[] = buildActiveCapabilityCatalog()
): DeveloperKeyProfileDescriptor[] {
  const devKeyEligible = catalog.filter((entry) => entry.developerKeyEligible)
  const readOnlyGrants = normalizeCapabilityGrantRefs(
    devKeyEligible
      .filter((entry) => entry.effect === "read")
      .map(({ id, major }) => ({ id, major }))
  )
  const oauthConsentEligibleKeys = new Set(
    listOAuthConsentCapabilities(catalog).map((entry) => entry.key)
  )
  const oauthEquivalentGrants = normalizeCapabilityGrantRefs([
    ...getLegacyOAuthWriteGrants(catalog),
    ...devKeyEligible
      .filter(
        (entry) =>
          oauthConsentEligibleKeys.has(entry.key) &&
          (entry.id === "study.syllabus.apply" ||
            entry.id === "study.progress.apply")
      )
      .map(({ id, major }) => ({ id, major })),
  ])
  const nonDestructiveAuthoringGrants = normalizeCapabilityGrantRefs(
    devKeyEligible
      .filter((entry) => entry.boundary !== "destructive")
      .map(({ id, major }) => ({ id, major }))
  )
  const fullWorkbenchGrants = normalizeCapabilityGrantRefs(
    devKeyEligible.map(({ id, major }) => ({ id, major }))
  )

  return [
    {
      key: "read_only",
      label: "Read-only Reader",
      summary:
        "Inspect accessible exams, recommendations, mock tests, and released analysis without making changes.",
      defaultPurposePlaceholder: "e.g. Progress review or read-only audit",
      grants: readOnlyGrants,
      toolCount: countToolsForCapabilityGrants(readOnlyGrants, {
        surface: "developer-key",
        catalog,
      }),
    },
    {
      key: "oauth_workspace",
      label: "Balanced Study & Practice",
      summary:
        "Bounded everyday companion: read context, create exams/subjects and drafts, update progress, and take attempts.",
      defaultPurposePlaceholder: "e.g. Cursor study partner",
      grants: oauthEquivalentGrants,
      toolCount: countToolsForCapabilityGrants(oauthEquivalentGrants, {
        surface: "developer-key",
        catalog,
      }),
    },
    {
      key: "non_destructive_authoring",
      label: "Authoring & Planning (No Deletes)",
      summary:
        "All non-destructive Exam Prep and Mock Tests reads, syllabus edits, scheduling, question authoring, and publishing.",
      defaultPurposePlaceholder: "e.g. Question bank & syllabus pipeline",
      grants: nonDestructiveAuthoringGrants,
      toolCount: countToolsForCapabilityGrants(nonDestructiveAuthoringGrants, {
        surface: "developer-key",
        catalog,
      }),
    },
    {
      key: "full_workbench",
      label: "Full Reviewed Workbench",
      summary:
        "All currently reviewed developer-key capabilities explicitly frozen by capability major (never inherits future releases).",
      defaultPurposePlaceholder: "e.g. Local admin automation script",
      grants: fullWorkbenchGrants,
      toolCount: countToolsForCapabilityGrants(fullWorkbenchGrants, {
        surface: "developer-key",
        catalog,
      }),
    },
  ]
}

export function isCapabilitySubset(
  subset: readonly CapabilityGrantRef[],
  superset: readonly CapabilityGrantRef[]
): boolean {
  const allowed = new Set(superset.map(formatCapabilityKey))
  return subset.every((grant) => allowed.has(formatCapabilityKey(grant)))
}

export function areCapabilityGrantSetsEqual(
  left: readonly CapabilityGrantRef[],
  right: readonly CapabilityGrantRef[]
): boolean {
  const a = normalizeCapabilityGrantRefs(left)
  const b = normalizeCapabilityGrantRefs(right)
  if (a.length !== b.length) return false
  return a.every(
    (entry, index) =>
      entry.id === b[index]!.id && entry.major === b[index]!.major
  )
}

export function diffCapabilityGrants(
  previous: readonly CapabilityGrantRef[],
  next: readonly CapabilityGrantRef[],
  options?: {
    previousWorkspaceId?: string | null
    nextWorkspaceId?: string | null
  }
) {
  const previousKeys = new Set(previous.map(formatCapabilityKey))
  const nextKeys = new Set(next.map(formatCapabilityKey))
  const added = normalizeCapabilityGrantRefs(
    next.filter((entry) => !previousKeys.has(formatCapabilityKey(entry)))
  )
  const removed = normalizeCapabilityGrantRefs(
    previous.filter((entry) => !nextKeys.has(formatCapabilityKey(entry)))
  )
  const retained = normalizeCapabilityGrantRefs(
    next.filter((entry) => previousKeys.has(formatCapabilityKey(entry)))
  )
  const workspaceChanged = Boolean(
    options?.previousWorkspaceId &&
      options?.nextWorkspaceId &&
      options.previousWorkspaceId !== options.nextWorkspaceId
  )
  return {
    added,
    removed,
    retained,
    workspaceChanged,
    isMaterialExpansion: workspaceChanged || added.length > 0,
  }
}

export type CapabilityRollbackFloorStatus =
  | {
      allowed: true
      currentRuntimeFloor: number
      targetGrantFloor: number
    }
  | {
      allowed: false
      currentRuntimeFloor: number
      targetGrantFloor: number
      reason: "rollback_floor_locked" | "unsupported_rollback_floor"
    }

/**
 * Verifies that the running application supports issuing Phase 2A scoped
 * capability-major grants without breaking an older pre-Phase-2A runtime floor.
 */
export function getCapabilityIssuanceFloorStatus(
  env: Record<string, string | undefined> = process.env
): CapabilityRollbackFloorStatus {
  const configuredRaw = env.CHARACTER_ARC_COMPATIBLE_ROLLBACK_FLOOR?.trim()
  if (!configuredRaw) {
    return {
      allowed: true,
      currentRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      targetGrantFloor: CAPABILITY_RUNTIME_FLOORS.PHASE_2A_SCOPED,
    }
  }
  if (!/^\d+$/.test(configuredRaw)) {
    return {
      allowed: false,
      currentRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      targetGrantFloor: CAPABILITY_RUNTIME_FLOORS.PHASE_2A_SCOPED,
      reason: "unsupported_rollback_floor",
    }
  }
  const configured = Number(configuredRaw)
  if (
    !Number.isInteger(configured) ||
    configured < CAPABILITY_RUNTIME_FLOORS.PHASE_1_LEGACY
  ) {
    return {
      allowed: false,
      currentRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      targetGrantFloor: CAPABILITY_RUNTIME_FLOORS.PHASE_2A_SCOPED,
      reason: "unsupported_rollback_floor",
    }
  }
  if (configured > SUPPORTED_CAPABILITY_RUNTIME_FLOOR) {
    return {
      allowed: false,
      currentRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      targetGrantFloor: CAPABILITY_RUNTIME_FLOORS.PHASE_2A_SCOPED,
      reason: "unsupported_rollback_floor",
    }
  }
  if (configured < CAPABILITY_RUNTIME_FLOORS.PHASE_2A_SCOPED) {
    return {
      allowed: false,
      currentRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
      targetGrantFloor: CAPABILITY_RUNTIME_FLOORS.PHASE_2A_SCOPED,
      reason: "rollback_floor_locked",
    }
  }
  return {
    allowed: true,
    currentRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
    targetGrantFloor: CAPABILITY_RUNTIME_FLOORS.PHASE_2A_SCOPED,
  }
}

export function normalizeCredentialPurpose(purpose: unknown): string | null {
  if (typeof purpose !== "string") return null
  const trimmed = purpose.trim()
  if (!trimmed) return null
  return trimmed.slice(0, MAX_CREDENTIAL_PURPOSE_LENGTH)
}
