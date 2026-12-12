// Restore this key when Goals & Paths is ready to return to the web and MCP catalog.
export const pausedToolKeys = ["core.goals-paths"] as const

export function isToolPaused(key: string) {
  return pausedToolKeys.some((paused) => paused === key)
}
