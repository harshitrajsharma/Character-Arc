import { parseToolManifest, type ToolManifest } from "@/lib/tools/contracts"
import type { CapabilityDeclaration } from "./capabilities"
import {
  examPrepAuthoringCapabilities,
  examPrepCapabilities,
} from "./definitions/exam-prep/capabilities"
import { goalsPathsCapabilities } from "./definitions/goals-paths/capabilities"
import {
  mockTestsAuthoringCapabilities,
  mockTestsCapabilities,
} from "./definitions/mock-tests/capabilities"
import { examPrepAuthoringManifest } from "@/lib/tools/definitions/exam-prep/authoring-manifest"
import { examPrepManifest } from "@/lib/tools/definitions/exam-prep/manifest"
import { goalsPathsManifest } from "@/lib/tools/definitions/goals-paths/manifest"
import {
  mockTestsAuthoringManifest,
  mockTestsManifest,
} from "@/lib/tools/definitions/mock-tests/manifest"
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

/**
 * A bridge may list exact, reviewed artifact pairs. The 1.4.1 recovery release
 * has the approved 1.4.0 contract with a distinct version and the same handlers.
 * The currently preferred installation version stays unchanged during staging.
 */
const mockTestsRecoveryManifest = parseToolManifest({
  ...mockTestsManifest,
  release: { ...mockTestsManifest.release, version: "1.4.1" },
})

const releaseArtifacts = [
  {
    manifest: goalsPathsManifest,
    capabilities: goalsPathsCapabilities,
    handlerVersion: "1.0.0",
  },
  {
    manifest: examPrepManifest,
    capabilities: examPrepCapabilities,
    handlerVersion: "1.12.0",
  },
  {
    manifest: examPrepAuthoringManifest,
    capabilities: examPrepAuthoringCapabilities,
    handlerVersion: "1.13.0",
  },
  {
    manifest: mockTestsManifest,
    capabilities: mockTestsCapabilities,
    handlerVersion: "1.4.0",
  },
  {
    manifest: mockTestsRecoveryManifest,
    capabilities: mockTestsCapabilities,
    handlerVersion: "1.4.0",
  },
  {
    manifest: mockTestsAuthoringManifest,
    capabilities: mockTestsAuthoringCapabilities,
    handlerVersion: "1.5.0",
  },
] satisfies TrustedToolRelease[]

export type TrustedToolRelease = {
  manifest: ToolManifest
  capabilities: Readonly<Record<string, CapabilityDeclaration>>
  /** Explicitly reviewed binding release, never inferred from manifest similarity. */
  handlerVersion: string
}

export function listTrustedToolReleases({ includePaused = false } = {}) {
  return releaseArtifacts.filter(
    ({ manifest }) => includePaused || !isToolPaused(manifest.tool.key)
  )
}

export function getTrustedToolRelease(toolKey: string, version: string) {
  if (isToolPaused(toolKey)) return undefined
  return releaseArtifacts.find(
    ({ manifest }) =>
      manifest.tool.key === toolKey && manifest.release.version === version
  )
}

/** Only this exact pair shares the reviewed handlers, schemas, and worker contract. */
export function canChangeInstalledRelease(
  toolKey: string,
  from: string,
  to: string
) {
  return (
    toolKey === "core.mock-tests" &&
    ((from === "1.4.0" && to === "1.4.1") ||
      (from === "1.4.1" && to === "1.4.0"))
  )
}
