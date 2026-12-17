// Restore this key when Goals & Paths is ready to return to the web and MCP catalog.
export const pausedToolKeys = ["core.goals-paths"] as const

export function isToolPaused(key: string) {
  return pausedToolKeys.some((paused) => paused === key)
}

// Clear this entry when Community assessment discovery is ready to return.
export const pausedFeatureKeys = ["community.discovery"] as const

export function isFeaturePaused(key: string) {
  return pausedFeatureKeys.some((paused) => paused === key)
}

export function isCommunityDiscoveryEnabled() {
  return !isFeaturePaused("community.discovery")
}
