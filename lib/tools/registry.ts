import { examPrepManifest } from "@/lib/tools/definitions/exam-prep/manifest"
import { goalsPathsManifest } from "@/lib/tools/definitions/goals-paths/manifest"
import { mockTestsManifest } from "@/lib/tools/definitions/mock-tests/manifest"
import { isToolPaused } from "@/lib/tools/availability"

const firstPartyManifests = new Map([
  [goalsPathsManifest.tool.key, goalsPathsManifest],
  [examPrepManifest.tool.key, examPrepManifest],
  [mockTestsManifest.tool.key, mockTestsManifest],
])

export function getFirstPartyToolManifest(toolKey: string) {
  return isToolPaused(toolKey)
    ? null
    : (firstPartyManifests.get(toolKey) ?? null)
}

export function listFirstPartyToolManifests({ includePaused = false } = {}) {
  return Array.from(firstPartyManifests.values()).filter(
    (manifest) => includePaused || !isToolPaused(manifest.tool.key)
  )
}
