export type CapabilityDeclaration = {
  id: string
  major: number
  effect: "read" | "mutate"
  surfaces: readonly ("web" | "mcp" | "agent_api")[]
  minimumRole: "member" | "writer"
  boundary: "ordinary" | "author" | "publication" | "candidate" | "destructive"
  approval: "existing-domain"
  legacyOAuth: "read" | "write" | null
  legacyDeveloperKey: boolean
  oauthEligible?: boolean
  developerKeyEligible?: boolean
}

export function isCapabilityOAuthEligible(
  capability: Pick<CapabilityDeclaration, "legacyOAuth" | "oauthEligible">
): boolean {
  return capability.oauthEligible ?? capability.legacyOAuth !== null
}

export function isCapabilityDeveloperKeyEligible(
  capability: Pick<
    CapabilityDeclaration,
    "legacyDeveloperKey" | "developerKeyEligible"
  >
): boolean {
  return capability.developerKeyEligible ?? capability.legacyDeveloperKey
}

type CapabilityGroup = readonly [
  id: string,
  effect: CapabilityDeclaration["effect"],
  boundary: CapabilityDeclaration["boundary"],
  legacyOAuth: CapabilityDeclaration["legacyOAuth"],
  actions: readonly string[],
]

type ScopedCapabilityGroup = readonly [
  id: string,
  options: {
    effect: CapabilityDeclaration["effect"]
    boundary: CapabilityDeclaration["boundary"]
    minimumRole: CapabilityDeclaration["minimumRole"]
    legacyOAuth: CapabilityDeclaration["legacyOAuth"]
    legacyDeveloperKey: boolean
    oauthEligible: boolean
    developerKeyEligible: boolean
  },
  actions: readonly string[],
]

export type CapabilityDefinitionGroup = Readonly<{
  id: string
  effect: CapabilityDeclaration["effect"]
  boundary: CapabilityDeclaration["boundary"]
  legacyOAuth: CapabilityDeclaration["legacyOAuth"]
  legacyDeveloperKey: boolean
  oauthEligible: boolean
  developerKeyEligible: boolean
  actions: readonly string[]
}>

/** The Phase 1 declarations describe only the reviewed legacy surface. */
export function defineLegacyCapabilities(groups: readonly CapabilityGroup[]) {
  const declarations: Record<string, CapabilityDeclaration> =
    Object.create(null)
  for (const [id, effect, boundary, legacyOAuth, actions] of groups) {
    for (const action of actions) {
      if (declarations[action])
        throw new Error(`Duplicate capability declaration for ${action}`)
      declarations[action] = {
        id,
        major: 1,
        effect,
        boundary,
        legacyOAuth,
        legacyDeveloperKey: true,
        surfaces: ["web", "mcp", "agent_api"],
        minimumRole: effect === "read" ? "member" : "writer",
        approval: "existing-domain",
      }
    }
  }
  return declarations
}

/** Reviewed release-scoped capability declarations separating legacy defaults from opt-in scopes. */
export function defineCapabilityDeclarations(
  groups: readonly ScopedCapabilityGroup[]
) {
  const declarations: Record<string, CapabilityDeclaration> =
    Object.create(null)
  for (const [id, options, actions] of groups) {
    for (const action of actions) {
      if (declarations[action])
        throw new Error(`Duplicate capability declaration for ${action}`)
      declarations[action] = {
        id,
        major: 1,
        effect: options.effect,
        boundary: options.boundary,
        legacyOAuth: options.legacyOAuth,
        legacyDeveloperKey: options.legacyDeveloperKey,
        oauthEligible: options.oauthEligible,
        developerKeyEligible: options.developerKeyEligible,
        surfaces: ["web", "mcp", "agent_api"],
        minimumRole: options.minimumRole,
        approval: "existing-domain",
      }
    }
  }
  return declarations
}

/** Phase 2C+ declarations separate legacy compatibility from opt-in scoped OAuth/Developer-key eligibility. */
export function defineCapabilities(
  groups: readonly CapabilityDefinitionGroup[]
) {
  const declarations: Record<string, CapabilityDeclaration> =
    Object.create(null)
  for (const group of groups) {
    for (const action of group.actions) {
      if (declarations[action])
        throw new Error(`Duplicate capability declaration for ${action}`)
      declarations[action] = {
        id: group.id,
        major: 1,
        effect: group.effect,
        boundary: group.boundary,
        legacyOAuth: group.legacyOAuth,
        legacyDeveloperKey: group.legacyDeveloperKey,
        oauthEligible: group.oauthEligible,
        developerKeyEligible: group.developerKeyEligible,
        surfaces: ["web", "mcp", "agent_api"],
        minimumRole: group.effect === "read" ? "member" : "writer",
        approval: "existing-domain",
      }
    }
  }
  return declarations
}
