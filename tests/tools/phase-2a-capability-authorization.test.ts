// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, mock, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

mock.module("server-only", () => ({}))
mock.module("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {},
    push: () => {},
    replace: () => {},
  }),
  usePathname: () => "/workspace/gate-prep/mock-tests",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {
    throw new Error("REDIRECT")
  },
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
}))

const { BlueprintFormFields } = await import(
  "@/components/tools/mock-tests/blueprint-form-fields"
)
const { AssessmentOverviewCard } = await import(
  "@/components/tools/mock-tests/detail/assessment-overview-card"
)

import {
  buildActiveCapabilityCatalog,
  diffCapabilityGrants,
  getCapabilityIssuanceFloorStatus,
  getLegacyDeveloperKeyGrants,
  getLegacyOAuthReadGrants,
  getLegacyOAuthWriteGrants,
  isCapabilitySubset,
  listDeveloperKeyProfiles,
  listOAuthConsentCapabilities,
  parseCapabilityGrants,
} from "@/lib/tools/capability-catalog"
import {
  evaluateStoredDeveloperKeyPolicy,
  evaluateStoredOAuthPolicy,
} from "@/lib/mcp/credential-policy"
import {
  evaluateToolAccess,
  resolveInstalledRelease,
  type AccessInstallation,
} from "@/lib/tools/effective-access"
import { formatMcpToolName } from "@/lib/mcp/contracts"
import { getTrustedToolRelease, listTrustedToolReleases } from "@/lib/tools/registry"
import { backfillLegacyCapabilityGrants } from "@/lib/mcp/capability-backfill"
import { validateToolActionInput } from "@/lib/tools/action-contract"
import { examPrepManifest } from "@/lib/tools/definitions/exam-prep/manifest"

const EXPECTED_OAUTH_READ_TOOLS = [
  "core_exam_prep__exam_get_context",
  "core_exam_prep__exam_get_weak_topics",
  "core_exam_prep__exam_list",
  "core_exam_prep__subject_get_context",
  "core_exam_prep__subject_get_progress",
  "core_exam_prep__subject_list",
  "core_mock_tests__assessment_get_questions",
  "core_mock_tests__assessment_get_weak_topics",
  "core_mock_tests__assessment_list",
  "core_mock_tests__attempt_get_analysis",
  "core_mock_tests__attempt_list",
  "core_mock_tests__question_list",
]

const EXPECTED_OAUTH_WRITE_TOOLS = [
  ...EXPECTED_OAUTH_READ_TOOLS,
  "core_exam_prep__exam_create",
  "core_exam_prep__subject_create",
  "core_exam_prep__topic_set_progress",
  "core_mock_tests__assessment_create",
  "core_mock_tests__attempt_create",
  "core_mock_tests__attempt_record_answer",
  "core_mock_tests__attempt_record_answers",
  "core_mock_tests__attempt_submit",
].sort()

function activeToolsFor(
  principal: Parameters<typeof evaluateToolAccess>[2],
  options?: Parameters<typeof evaluateToolAccess>[4] & {
    examPrepVersion?: "1.12.0" | "1.13.0"
    mockTestsVersion?: "1.4.0" | "1.5.0"
  }
) {
  const names: string[] = []
  const targetExamPrepVersion = options?.examPrepVersion ?? "1.12.0"
  const targetMockTestsVersion = options?.mockTestsVersion ?? "1.4.0"
  for (const { manifest } of listTrustedToolReleases({ includePaused: false })) {
    if (
      manifest.tool.key === "core.exam-prep" &&
      manifest.release.version !== targetExamPrepVersion
    ) {
      continue
    }
    if (
      manifest.tool.key === "core.mock-tests" &&
      manifest.release.version !== targetMockTestsVersion
    ) {
      continue
    }
    const installation: AccessInstallation = {
      id: `inst-${manifest.tool.key}`,
      toolKey: manifest.tool.key,
      definitionEnabled: true,
      status: "ACTIVE",
      releaseStatus: "PUBLISHED",
      version: manifest.release.version,
      manifest,
      grants: manifest.defaultGrants,
    }
    const resolved = resolveInstalledRelease(manifest.tool.key, installation)
    for (const action of manifest.actions) {
      const decision = evaluateToolAccess(
        resolved,
        action.key,
        principal,
        () => true,
        options
      )
      if (decision.reason === null) {
        names.push(formatMcpToolName(manifest.tool.key, action.key))
      }
    }
  }
  return names.sort()
}

describe("Phase 2A capability-major catalog, compatibility, and fail-closed enforcement", () => {
  test("preserves exact 12 OAuth Read-only, 20 OAuth Read & Write, and 63 Developer-key tool inventories by authority", () => {
    const readTools = activeToolsFor({
      role: "OWNER",
      surface: "mcp",
      credential: "oauth-read",
      credentialGrantModel: "LEGACY_COMPAT",
      capabilityGrants: getLegacyOAuthReadGrants(),
    })
    expect(readTools).toEqual(EXPECTED_OAUTH_READ_TOOLS)

    const writeTools = activeToolsFor({
      role: "OWNER",
      surface: "mcp",
      credential: "oauth-write",
      credentialGrantModel: "LEGACY_COMPAT",
      capabilityGrants: getLegacyOAuthWriteGrants(),
    })
    expect(writeTools).toEqual(EXPECTED_OAUTH_WRITE_TOOLS)

    const viewerOnWriteToken = activeToolsFor({
      role: "VIEWER",
      surface: "mcp",
      credential: "oauth-write",
      credentialGrantModel: "LEGACY_COMPAT",
      capabilityGrants: getLegacyOAuthWriteGrants(),
    })
    expect(viewerOnWriteToken).toEqual(EXPECTED_OAUTH_READ_TOOLS)

    const legacyDevTools = activeToolsFor({
      role: "OWNER",
      surface: "mcp",
      credential: "developer-key",
      credentialGrantModel: "LEGACY_COMPAT",
      capabilityGrants: getLegacyDeveloperKeyGrants(),
    })
    expect(legacyDevTools).toHaveLength(63)

    // Paused core.goals-paths, legacy/public publication, and destructive actions are never advertised on OAuth consent.
    const oauthConsentCaps = listOAuthConsentCapabilities()
    expect(oauthConsentCaps.every((cap) => !cap.id.startsWith("arcs."))).toBe(true)
    expect(
      oauthConsentCaps.every(
        (cap) =>
          cap.effect === "read" ||
          [
            "study.create",
            "study.progress.set",
            "study.syllabus.edit",
            "study.syllabus.apply",
            "study.progress.record",
            "study.progress.apply",
            "study.schedule.edit",
            "study.records.edit",
            "assessment.draft.create",
            "assessment.attempt.legacy",
            "assessment.bank.author",
            "assessment.bank.batch",
            "assessment.draft.author",
            "assessment.draft.compose",
            "assessment.publish.private",
            "assessment.publish.workspace",
            "practice.session.create",
          ].includes(cap.id)
      )
    ).toBe(true)
    const catalogByKey = new Map(
      buildActiveCapabilityCatalog().map((entry) => [entry.key, entry])
    )
    expect(
      oauthConsentCaps.every((cap) => {
        const entry = catalogByKey.get(cap.key)
        return (
          entry !== undefined &&
          (entry.boundary !== "publication" ||
            entry.id === "assessment.publish.private" ||
            entry.id === "assessment.publish.workspace") &&
          entry.boundary !== "destructive"
        )
      })
    ).toBe(true)

    // Upgrading core.mock-tests to 1.5.0 and core.exam-prep to 1.13.0 preserves exact 12 / 20 / 63 LEGACY_COMPAT baselines.
    for (const versionCombo of [
      { mockTestsVersion: "1.5.0" as const },
      { examPrepVersion: "1.13.0" as const },
      { examPrepVersion: "1.13.0" as const, mockTestsVersion: "1.5.0" as const },
    ]) {
      expect(
        activeToolsFor(
          {
            role: "OWNER",
            surface: "mcp",
            credential: "oauth-read",
            credentialGrantModel: "LEGACY_COMPAT",
            capabilityGrants: getLegacyOAuthReadGrants(),
          },
          versionCombo
        )
      ).toEqual(EXPECTED_OAUTH_READ_TOOLS)
      expect(
        activeToolsFor(
          {
            role: "OWNER",
            surface: "mcp",
            credential: "oauth-write",
            credentialGrantModel: "LEGACY_COMPAT",
            capabilityGrants: getLegacyOAuthWriteGrants(),
          },
          versionCombo
        )
      ).toEqual(EXPECTED_OAUTH_WRITE_TOOLS)
      expect(
        activeToolsFor(
          {
            role: "OWNER",
            surface: "mcp",
            credential: "developer-key",
            credentialGrantModel: "LEGACY_COMPAT",
            capabilityGrants: getLegacyDeveloperKeyGrants(),
          },
          versionCombo
        )
      ).toHaveLength(63)
    }

    const profiles = listDeveloperKeyProfiles()
    expect(profiles.map((p) => [p.key, p.toolCount])).toEqual([
      ["read_only", 6],
      ["oauth_workspace", 8],
      ["non_destructive_authoring", 23],
      ["full_workbench", 25],
    ])
  })

  test("supports capability major versions > 1 without hardcoding major === 1 and blocks silent legacy upgrade", () => {
    const base = getTrustedToolRelease("core.exam-prep", "1.12.0")!
    const v2Capabilities = {
      ...base.capabilities,
      "exam.list": {
        ...base.capabilities["exam.list"],
        major: 2,
        legacyOAuth: null,
        legacyDeveloperKey: false,
      },
    }
    const resolvedV2 = {
      reason: null,
      release: { ...base, capabilities: v2Capabilities },
      installation: {
        id: "inst",
        toolKey: "core.exam-prep",
        definitionEnabled: true,
        status: "ACTIVE",
        releaseStatus: "PUBLISHED",
        version: "1.12.0",
        manifest: base.manifest,
        grants: base.manifest.defaultGrants,
      },
    } as const

    const v2Catalog = [{ id: "study.context.read", major: 2 }]

    // Existing legacy major=1 or LEGACY_COMPAT grants must NEVER unlock major=2.
    expect(
      evaluateToolAccess(
        resolvedV2,
        "exam.list",
        {
          role: "OWNER",
          surface: "mcp",
          credential: "developer-key",
          credentialGrantModel: "LEGACY_COMPAT",
          capabilityGrants: [{ id: "study.context.read", major: 1 }],
        },
        () => true,
        { supportedCapabilities: v2Catalog }
      ).reason
    ).toBe("capability_not_granted")

    // Explicit major=2 CAPABILITY_GRANTS credential unlocks the v2 capability cleanly.
    expect(
      evaluateToolAccess(
        resolvedV2,
        "exam.list",
        {
          role: "OWNER",
          surface: "mcp",
          credential: "developer-key",
          credentialGrantModel: "CAPABILITY_GRANTS",
          capabilityGrants: [{ id: "study.context.read", major: 2 }],
        },
        () => true,
        { supportedCapabilities: v2Catalog }
      ).reason
    ).toBeNull()

    // Catalog builder supports releases declaring major > 1 cleanly.
    const catalog = buildActiveCapabilityCatalog([
      {
        manifest: base.manifest,
        capabilities: v2Capabilities,
        handlerVersion: "1.12.0",
      },
    ])
    expect(
      catalog.some(
        (entry) => entry.id === "study.context.read" && entry.major === 2
      )
    ).toBe(true)
  })

  test("fails closed on malformed, duplicate, unknown, extra-field, destructive, or unsupported-major grants", () => {
    const validOne = { id: "study.context.read", major: 1 }

    const malformedInputs: unknown[] = [
      null,
      "study.context.read@1",
      [],
      [validOne, { id: "study.context.read", major: 99 }],
      [validOne, { id: "unknown.capability", major: 1 }],
      [validOne, { id: "study.context.read", major: 1 }],
      [validOne, { id: "study.context.read", major: 1, extra: true }],
      [{ id: "bad", major: 1 }],
      [{ id: "study.context.read", major: 0 }],
      [{ id: "study.context.read", major: 1.5 }],
      [{ id: "assessment.publish.legacy", major: 1 }], // non-OAuth capability submitted to OAuth
      [{ id: "assessment.draft.edit", major: 1 }], // non-OAuth capability submitted to OAuth
    ]

    for (const candidate of malformedInputs) {
      expect(
        parseCapabilityGrants(candidate, { surface: "oauth", oauthMode: "write" }).valid
      ).toBe(false)
      expect(
        evaluateStoredOAuthPolicy({
          canWrite: true,
          approvedAt: new Date(),
          grantModel: "CAPABILITY_GRANTS",
          capabilityGrants: candidate,
          minRuntimeFloor: 2,
        }).valid
      ).toBe(false)
    }

    // Read-only OAuth cannot hold write capability even under LEGACY_COMPAT or CAPABILITY_GRANTS.
    expect(
      evaluateStoredOAuthPolicy({
        canWrite: false,
        approvedAt: new Date(),
        grantModel: "CAPABILITY_GRANTS",
        capabilityGrants: [{ id: "study.create", major: 1 }],
        minRuntimeFloor: 2,
      }).valid
    ).toBe(false)

    // Mixed [valid, invalid] grant fails CLOSED on evaluateToolAccess even for exam.list.
    const resolvedExamPrep = resolveInstalledRelease("core.exam-prep", {
      id: "inst",
      toolKey: "core.exam-prep",
      definitionEnabled: true,
      status: "ACTIVE",
      releaseStatus: "PUBLISHED",
      version: "1.12.0",
      manifest: getTrustedToolRelease("core.exam-prep", "1.12.0")!.manifest,
      grants: getTrustedToolRelease("core.exam-prep", "1.12.0")!.manifest.defaultGrants,
    })
    expect(
      evaluateToolAccess(
        resolvedExamPrep,
        "exam.list",
        {
          role: "OWNER",
          surface: "mcp",
          credential: "developer-key",
          credentialGrantModel: "CAPABILITY_GRANTS",
          capabilityGrants: [validOne, { id: "not.real", major: 1 }],
        },
        () => true
      ).reason
    ).toBe("capability_not_granted")

    // Expired credentials & unsupported future runtime floor fail closed.
    expect(
      evaluateStoredDeveloperKeyPolicy({
        grantModel: "CAPABILITY_GRANTS",
        capabilityGrants: [validOne],
        minRuntimeFloor: 2,
        expiresAt: new Date("2020-01-01T00:00:00Z"),
      }).valid
    ).toBe(false)

    expect(
      evaluateStoredOAuthPolicy({
        canWrite: false,
        approvedAt: new Date(),
        grantModel: "CAPABILITY_GRANTS",
        capabilityGrants: [validOne],
        minRuntimeFloor: 99,
      }).valid
    ).toBe(false)

    expect(
      evaluateToolAccess(
        resolvedExamPrep,
        "exam.list",
        {
          role: "OWNER",
          surface: "mcp",
          credential: "developer-key",
          credentialGrantModel: "CAPABILITY_GRANTS",
          capabilityGrants: [validOne],
          credentialRuntimeFloor: 99,
        },
        () => true
      ).reason
    ).toBe("unsupported_runtime_floor")
  })

  test("enforces compatible rollback floor checks and computes capability additions vs reductions accurately", () => {
    expect(getCapabilityIssuanceFloorStatus({})).toMatchObject({ allowed: true })
    expect(
      getCapabilityIssuanceFloorStatus({ CHARACTER_ARC_COMPATIBLE_ROLLBACK_FLOOR: "1" })
    ).toMatchObject({ allowed: false, reason: "rollback_floor_locked" })
    expect(
      getCapabilityIssuanceFloorStatus({ CHARACTER_ARC_COMPATIBLE_ROLLBACK_FLOOR: "2" })
    ).toMatchObject({ allowed: true, targetGrantFloor: 2 })
    expect(
      getCapabilityIssuanceFloorStatus({ CHARACTER_ARC_COMPATIBLE_ROLLBACK_FLOOR: "3" })
    ).toMatchObject({ allowed: false, reason: "unsupported_rollback_floor" })
    expect(
      getCapabilityIssuanceFloorStatus({ CHARACTER_ARC_COMPATIBLE_ROLLBACK_FLOOR: "invalid" })
    ).toMatchObject({ allowed: false, reason: "unsupported_rollback_floor" })

    const readSet = getLegacyOAuthReadGrants()
    const writeSet = getLegacyOAuthWriteGrants()
    expect(isCapabilitySubset(readSet, writeSet)).toBe(true)
    expect(isCapabilitySubset(writeSet, readSet)).toBe(false)

    const expandDiff = diffCapabilityGrants(readSet, writeSet, {
      previousWorkspaceId: "ws-1",
      nextWorkspaceId: "ws-1",
    })
    expect(expandDiff.isMaterialExpansion).toBe(true)
    expect(expandDiff.added.length).toBe(4)

    const narrowDiff = diffCapabilityGrants(writeSet, readSet, {
      previousWorkspaceId: "ws-1",
      nextWorkspaceId: "ws-1",
    })
    expect(narrowDiff.isMaterialExpansion).toBe(false)
    expect(narrowDiff.removed.length).toBe(4)

    const wsSwitchDiff = diffCapabilityGrants(readSet, readSet, {
      previousWorkspaceId: "ws-1",
      nextWorkspaceId: "ws-2",
    })
    expect(wsSwitchDiff.workspaceChanged).toBe(true)
    expect(wsSwitchDiff.isMaterialExpansion).toBe(true)
  })

  test("legacy compatibility backfill is bounded, idempotent, and preserves epochs/grantVersion", async () => {
    const initialEpochConn = randomUUID()
    const initialEpochToken = randomUUID()
    const connections = [
      {
        id: "conn-1",
        canWrite: false,
        grantModel: "LEGACY_COMPAT",
        grantVersion: initialEpochConn,
        capabilityGrants: null as unknown,
      },
      {
        id: "conn-2",
        canWrite: true,
        grantModel: "LEGACY_COMPAT",
        grantVersion: initialEpochConn,
        capabilityGrants: null as unknown,
      },
    ]
    const tokens = [
      {
        id: "tok-1",
        profileKey: null as string | null,
        grantModel: "LEGACY_COMPAT",
        grantVersion: initialEpochToken,
        capabilityGrants: null as unknown,
      },
    ]

    const mockDb = {
      mcpConnection: {
        findMany: async () => connections,
        updateMany: async ({
          where,
          data,
        }: {
          where: { id: string; grantVersion: string }
          data: { capabilityGrants: unknown }
        }) => {
          const row = connections.find(
            (c) => c.id === where.id && c.grantVersion === where.grantVersion
          )
          if (!row) return { count: 0 }
          row.capabilityGrants = data.capabilityGrants
          return { count: 1 }
        },
      },
      mcpToken: {
        findMany: async () => tokens,
        updateMany: async ({
          where,
          data,
        }: {
          where: { id: string; grantVersion: string }
          data: { profileKey: string; capabilityGrants: unknown }
        }) => {
          const row = tokens.find(
            (t) => t.id === where.id && t.grantVersion === where.grantVersion
          )
          if (!row) return { count: 0 }
          row.profileKey = data.profileKey
          row.capabilityGrants = data.capabilityGrants
          return { count: 1 }
        },
      },
    } as unknown as Parameters<typeof backfillLegacyCapabilityGrants>[0]

    const firstPass = await backfillLegacyCapabilityGrants(mockDb, { batchSize: 10 })
    expect(firstPass).toEqual({
      connectionsScanned: 2,
      connectionsUpdated: 2,
      tokensScanned: 1,
      tokensUpdated: 1,
      dryRun: false,
    })
    expect(connections[0]!.grantVersion).toBe(initialEpochConn)
    expect(connections[1]!.grantVersion).toBe(initialEpochConn)
    expect(tokens[0]!.grantVersion).toBe(initialEpochToken)
    expect(tokens[0]!.profileKey).toBe("legacy_full")

    // Re-running is completely idempotent: zero updates, zero epoch churn.
    const secondPass = await backfillLegacyCapabilityGrants(mockDb, { batchSize: 10 })
    expect(secondPass.connectionsUpdated).toBe(0)
    expect(secondPass.tokensUpdated).toBe(0)
  })

  test("native access parity: exam.update-settings manifest stays strict while draft Mock Tests UI exposes independent allowAgentAccess control", () => {
    // Manifest contract still forbids allowAgentAccess / visibility from agents.
    const agentAttempt = validateToolActionInput(
      examPrepManifest,
      "exam.update-settings",
      {
        examId: randomUUID(),
        allowAgentAccess: true,
        visibility: "PUBLIC",
      }
    )
    expect(agentAttempt.success).toBe(false)

    // BlueprintFormFields exposes native AI agent access switch independently.
    const blueprintHtml = renderToStaticMarkup(
      createElement(BlueprintFormFields, {
        title: "Mock Paper",
        setTitle: () => {},
        instructions: "",
        setInstructions: () => {},
        paperType: "full_length",
        setPaperType: () => {},
        examTag: "",
        setExamTag: () => {},
        subjects: "",
        setSubjects: () => {},
        durationMinutes: "60",
        setDurationMinutes: () => {},
        totalMarks: "100",
        setTotalMarks: () => {},
        passingBenchmark: 33,
        setPassingBenchmark: () => {},
        distinctionBenchmark: 70,
        setDistinctionBenchmark: () => {},
        calculatorAllowed: false,
        setCalculatorAllowed: () => {},
        allowAgentAccess: false,
        setAllowAgentAccess: () => {},
      })
    )
    expect(blueprintHtml).toContain("AI agent access")
    expect(blueprintHtml).toContain("Allow MCP agent access")
    expect(blueprintHtml).toContain("Separate from link sharing")

    // Draft overview card shows inline native AI agent access toggle and status indicator.
    const draftOverviewHtml = renderToStaticMarkup(
      createElement(AssessmentOverviewCard, {
        workspaceSlug: "gate-prep",
        canWrite: true,
        onOpenShare: () => {},
        onToggleAgentAccess: () => {},
        assessment: {
          id: randomUUID(),
          title: "Private Draft",
          summary: null,
          status: "draft",
          revision: 1,
          durationMinutes: 60,
          totalMarks: 100,
          questionCount: 2,
          questionMarks: 10,
          penalty: { minimum: -1, maximum: 0 },
          instructions: null,
          passingBenchmark: 33,
          distinctionBenchmark: 70,
          publishedAt: null,
          createdAt: "2026-12-15T00:00:00Z",
          updatedAt: "2026-12-15T00:00:00Z",
          sections: [],
          unsectioned: { questionCount: 2, marks: 10 },
          visibility: "private",
          allowCloning: false,
          allowAgentAccess: false,
          coverage: {
            items: [],
            total: 0,
            page: 1,
            pageSize: 10,
            totalPages: 1,
            unmapped: 0,
          },
        },
        activity: { active: null, latest: null, trend: [], evaluatedCount: 0 },
      })
    )
    expect(draftOverviewHtml).toContain("AI restricted")
    expect(draftOverviewHtml).toContain("Allow AI agent access")
    expect(draftOverviewHtml).toContain('id="assessment-agent-access"')
    expect(draftOverviewHtml).toContain("Private")

    // Published overview cards also retain inline native AI agent access toggle for writers.
    const publishedOverviewHtml = renderToStaticMarkup(
      createElement(AssessmentOverviewCard, {
        workspaceSlug: "gate-prep",
        canWrite: true,
        onOpenShare: () => {},
        onToggleAgentAccess: () => {},
        assessment: {
          id: randomUUID(),
          title: "Published Mock",
          summary: null,
          status: "published",
          revision: 2,
          durationMinutes: 60,
          totalMarks: 100,
          questionCount: 2,
          questionMarks: 10,
          penalty: { minimum: -1, maximum: 0 },
          instructions: null,
          passingBenchmark: 33,
          distinctionBenchmark: 70,
          publishedAt: "2026-12-16T00:00:00Z",
          createdAt: "2026-12-15T00:00:00Z",
          updatedAt: "2026-12-16T00:00:00Z",
          sections: [],
          unsectioned: { questionCount: 2, marks: 10 },
          visibility: "public",
          allowCloning: true,
          allowAgentAccess: true,
          coverage: {
            items: [],
            total: 0,
            page: 1,
            pageSize: 10,
            totalPages: 1,
            unmapped: 0,
          },
        },
        activity: { active: null, latest: null, trend: [], evaluatedCount: 0 },
      })
    )
    expect(publishedOverviewHtml).toContain("AI enabled")
    expect(publishedOverviewHtml).toContain('id="assessment-agent-access"')

    // Viewer/archived views must never render the write toggle.
    const viewerOverviewHtml = renderToStaticMarkup(
      createElement(AssessmentOverviewCard, {
        workspaceSlug: "gate-prep",
        canWrite: false,
        onOpenShare: () => {},
        onToggleAgentAccess: () => {},
        assessment: {
          id: randomUUID(),
          title: "Viewer Published Mock",
          summary: null,
          status: "published",
          revision: 2,
          durationMinutes: 60,
          totalMarks: 100,
          questionCount: 2,
          questionMarks: 10,
          penalty: { minimum: -1, maximum: 0 },
          instructions: null,
          passingBenchmark: 33,
          distinctionBenchmark: 70,
          publishedAt: "2026-12-16T00:00:00Z",
          createdAt: "2026-12-15T00:00:00Z",
          updatedAt: "2026-12-16T00:00:00Z",
          sections: [],
          unsectioned: { questionCount: 2, marks: 10 },
          visibility: "public",
          allowCloning: true,
          allowAgentAccess: true,
          coverage: {
            items: [],
            total: 0,
            page: 1,
            pageSize: 10,
            totalPages: 1,
            unmapped: 0,
          },
        },
        activity: { active: null, latest: null, trend: [], evaluatedCount: 0 },
      })
    )
    expect(viewerOverviewHtml).not.toContain('id="assessment-agent-access"')
  })
})
