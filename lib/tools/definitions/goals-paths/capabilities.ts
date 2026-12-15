import { defineLegacyCapabilities } from "../../capabilities"

export const goalsPathsCapabilities = defineLegacyCapabilities([
  [
    "goals.edit",
    "mutate",
    "ordinary",
    null,
    ["arc.create", "arc.check-in", "arc.set-status", "arc.update"],
  ],
  ["goals.remove", "mutate", "destructive", null, ["arc.delete"]],
])
