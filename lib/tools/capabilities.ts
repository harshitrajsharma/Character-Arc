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
}

type CapabilityGroup = readonly [
  id: string,
  effect: CapabilityDeclaration["effect"],
  boundary: CapabilityDeclaration["boundary"],
  legacyOAuth: CapabilityDeclaration["legacyOAuth"],
  actions: readonly string[],
]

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
