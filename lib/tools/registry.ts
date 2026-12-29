import { parseToolManifest, type ToolManifest } from "@/lib/tools/contracts"
import type { CapabilityDeclaration } from "./capabilities"
import {
  examPrepAuthoringCapabilities,
  examPrepCapabilities,
  examPrepCompleteLoopCapabilities,
  examPrepConsolidatedCapabilities,
  examPrepSchemaErgonomicsCapabilities,
  examPrepSubjectManagementCapabilities,
} from "./definitions/exam-prep/capabilities"
import { goalsPathsCapabilities } from "./definitions/goals-paths/capabilities"
import {
  mockTestsAuthoringCapabilities,
  mockTestsCapabilities,
  mockTestsCompleteLoopCapabilities,
  mockTestsConsolidatedCapabilities,
  mockTestsErgonomicsCapabilities,
  mockTestsPracticeRoomCapabilities,
  mockTestsQuestionShuffleCapabilities,
  mockTestsQuestionSourceMarksCapabilities,
  mockTestsQuestionTagsCapabilities,
  mockTestsRecentActivityCapabilities,
} from "./definitions/mock-tests/capabilities"
import {
  examPrepAuthoringManifest,
  examPrepCompleteLoopManifest,
} from "@/lib/tools/definitions/exam-prep/authoring-manifest"
import {
  examPrepConsolidatedManifest,
  examPrepSchemaErgonomicsManifest,
  examPrepSubjectManagementManifest,
} from "@/lib/tools/definitions/exam-prep/consolidated-manifest"
import { examPrepManifest } from "@/lib/tools/definitions/exam-prep/manifest"
import { goalsPathsManifest } from "@/lib/tools/definitions/goals-paths/manifest"
import {
  mockTestsAuthoringManifest,
  mockTestsCompleteLoopManifest,
  mockTestsConsolidatedManifest,
  mockTestsErgonomicsManifest,
  mockTestsManifest,
  mockTestsPracticeRoomManifest,
  mockTestsQuestionShuffleManifest,
  mockTestsQuestionSourceMarksManifest,
  mockTestsQuestionTagsManifest,
  mockTestsRecentActivityManifest,
} from "@/lib/tools/definitions/mock-tests/manifest"
import { isToolPaused } from "@/lib/tools/availability"

const firstPartyManifests = new Map([
  [goalsPathsManifest.tool.key, goalsPathsManifest],
  [
    examPrepSchemaErgonomicsManifest.tool.key,
    examPrepSchemaErgonomicsManifest,
  ],
  [
    mockTestsQuestionSourceMarksManifest.tool.key,
    mockTestsQuestionSourceMarksManifest,
  ],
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
    manifest: examPrepCompleteLoopManifest,
    capabilities: examPrepCompleteLoopCapabilities,
    handlerVersion: "1.14.0",
  },
  {
    manifest: examPrepConsolidatedManifest,
    capabilities: examPrepConsolidatedCapabilities,
    handlerVersion: "1.15.0",
  },
  {
    manifest: examPrepSubjectManagementManifest,
    capabilities: examPrepSubjectManagementCapabilities,
    handlerVersion: "1.16.0",
  },
  {
    manifest: examPrepSchemaErgonomicsManifest,
    capabilities: examPrepSchemaErgonomicsCapabilities,
    handlerVersion: "1.17.0",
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
  {
    manifest: mockTestsCompleteLoopManifest,
    capabilities: mockTestsCompleteLoopCapabilities,
    handlerVersion: "1.6.0",
  },
  {
    manifest: mockTestsConsolidatedManifest,
    capabilities: mockTestsConsolidatedCapabilities,
    handlerVersion: "1.7.0",
  },
  {
    manifest: mockTestsQuestionShuffleManifest,
    capabilities: mockTestsQuestionShuffleCapabilities,
    handlerVersion: "1.8.0",
  },
  {
    manifest: mockTestsErgonomicsManifest,
    capabilities: mockTestsErgonomicsCapabilities,
    handlerVersion: "1.9.0",
  },
  {
    manifest: mockTestsQuestionTagsManifest,
    capabilities: mockTestsQuestionTagsCapabilities,
    handlerVersion: "1.10.0",
  },
  {
    manifest: mockTestsPracticeRoomManifest,
    capabilities: mockTestsPracticeRoomCapabilities,
    handlerVersion: "1.11.0",
  },
  {
    manifest: mockTestsRecentActivityManifest,
    capabilities: mockTestsRecentActivityCapabilities,
    handlerVersion: "1.12.0",
  },
  {
    manifest: mockTestsQuestionSourceMarksManifest,
    capabilities: mockTestsQuestionSourceMarksCapabilities,
    handlerVersion: "1.13.0",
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

const REVIEWED_RELEASE_TRANSITIONS: Readonly<
  Record<string, ReadonlyArray<readonly [string, string]>>
> = {
  "core.mock-tests": [
    ["1.4.0", "1.4.1"],
    ["1.4.0", "1.6.0"],
    ["1.4.1", "1.6.0"],
    ["1.5.0", "1.6.0"],
    ["1.4.0", "1.7.0"],
    ["1.4.1", "1.7.0"],
    ["1.5.0", "1.7.0"],
    ["1.6.0", "1.7.0"],
    ["1.4.0", "1.8.0"],
    ["1.4.1", "1.8.0"],
    ["1.5.0", "1.8.0"],
    ["1.6.0", "1.8.0"],
    ["1.7.0", "1.8.0"],
    ["1.4.0", "1.9.0"],
    ["1.4.1", "1.9.0"],
    ["1.5.0", "1.9.0"],
    ["1.6.0", "1.9.0"],
    ["1.7.0", "1.9.0"],
    ["1.8.0", "1.9.0"],
    ["1.4.0", "1.10.0"],
    ["1.4.1", "1.10.0"],
    ["1.5.0", "1.10.0"],
    ["1.6.0", "1.10.0"],
    ["1.7.0", "1.10.0"],
    ["1.8.0", "1.10.0"],
    ["1.9.0", "1.10.0"],
    ["1.4.0", "1.11.0"],
    ["1.4.1", "1.11.0"],
    ["1.5.0", "1.11.0"],
    ["1.6.0", "1.11.0"],
    ["1.7.0", "1.11.0"],
    ["1.8.0", "1.11.0"],
    ["1.9.0", "1.11.0"],
    ["1.10.0", "1.11.0"],
    ["1.4.0", "1.12.0"],
    ["1.4.1", "1.12.0"],
    ["1.5.0", "1.12.0"],
    ["1.6.0", "1.12.0"],
    ["1.7.0", "1.12.0"],
    ["1.8.0", "1.12.0"],
    ["1.9.0", "1.12.0"],
    ["1.10.0", "1.12.0"],
    ["1.11.0", "1.12.0"],
    ["1.4.0", "1.13.0"],
    ["1.4.1", "1.13.0"],
    ["1.5.0", "1.13.0"],
    ["1.6.0", "1.13.0"],
    ["1.7.0", "1.13.0"],
    ["1.8.0", "1.13.0"],
    ["1.9.0", "1.13.0"],
    ["1.10.0", "1.13.0"],
    ["1.11.0", "1.13.0"],
    ["1.12.0", "1.13.0"],
  ],
  "core.exam-prep": [
    ["1.12.0", "1.14.0"],
    ["1.13.0", "1.14.0"],
    ["1.12.0", "1.15.0"],
    ["1.13.0", "1.15.0"],
    ["1.14.0", "1.15.0"],
    ["1.12.0", "1.16.0"],
    ["1.13.0", "1.16.0"],
    ["1.14.0", "1.16.0"],
    ["1.15.0", "1.16.0"],
    ["1.12.0", "1.17.0"],
    ["1.13.0", "1.17.0"],
    ["1.14.0", "1.17.0"],
    ["1.15.0", "1.17.0"],
    ["1.16.0", "1.17.0"],
  ],
}

/** Only reviewed pairs share compatible handlers, schemas, and worker contracts. */
export function canChangeInstalledRelease(
  toolKey: string,
  from: string,
  to: string
) {
  const pairs = REVIEWED_RELEASE_TRANSITIONS[toolKey]
  if (!pairs) return false
  return pairs.some(
    ([a, b]) => (from === a && to === b) || (from === b && to === a)
  )
}
