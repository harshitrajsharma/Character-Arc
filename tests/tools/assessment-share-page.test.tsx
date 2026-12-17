// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { readFileSync } from "node:fs"
import path from "node:path"

mock.module("server-only", () => ({}))
mock.module("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {},
    push: () => {},
  }),
  useSearchParams: () => new URLSearchParams(),
}))

mock.module("@/lib/tools/mock-tests/actions/assessment-actions", () => ({
  cloneAssessmentAction: async () => ({
    assessmentId: "00000000-0000-4000-8000-000000000999",
    runId: "run-1",
  }),
}))

import type {
  CommunityLeaderboardEntry,
  CommunityLeaderboardPage,
  CommunityPaperDetailView,
} from "@/lib/tools/definitions/mock-tests/repository"

const {
  buildAssessmentMetaDescription,
  computeSectionStats,
  formatAuthorAttribution,
  resolveShareWorkspace,
  resolveVisibilityPresentation,
  summarizePaperMetadata,
} = await import("@/lib/tools/mock-tests/share-page-model")
const {
  LEADERBOARD_PAGE_SIZE,
  buildCommunityLeaderboardWhere,
  isLeaderboardAttemptReleased,
  leaderboardPageBounds,
  mapCommunityLeaderboardEntries,
} = await import("@/lib/tools/mock-tests/community-leaderboard-query")
const { CommunityPaperLanding } = await import(
  "@/components/tools/mock-tests/community-paper-landing"
)

const BASE_PAPER: CommunityPaperDetailView = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Algorithms & Graph Theory Diagnostic",
  summary: "<p>Timed diagnostic covering shortest paths and DP.</p>",
  instructions: "<p>Read every numerical prompt carefully before submitting.</p>",
  questionCount: 4,
  durationMinutes: 60,
  totalMarks: 12,
  publishedAt: "2026-11-10T09:00:00.000Z",
  attemptsCount: 2,
  authorName: "Harshit",
  authorAvatarUrl: null,
  workspaceName: "Harshit",
  workspaceSlug: "personal-harshit",
  taxonomy: {
    paperType: "subject_wise",
    subjectScope: "single_subject",
    examTag: "Algorithms",
    subjects: ["Graphs", "Dynamic Programming"],
  },
  visibility: "public",
  allowCloning: true,
  calculatorAllowed: false,
  avgScorePercentage: 75,
  sections: [
    {
      key: "sec-1",
      title: "Core Graph Algorithms",
      description: "BFS, DFS, and shortest path variants",
    },
    {
      key: "sec-2",
      title: "Dynamic Programming",
    },
  ],
  questionsPreview: [
    {
      id: "q1",
      kind: "SINGLE_CHOICE",
      section: "sec-1",
      position: 1,
      marks: 2,
      negativeMarks: -0.67,
    },
    {
      id: "q2",
      kind: "MULTIPLE_CHOICE",
      section: "sec-1",
      position: 2,
      marks: 4,
      negativeMarks: 0,
    },
    {
      id: "q3",
      kind: "NUMERIC",
      section: "sec-2",
      position: 3,
      marks: 4,
      negativeMarks: 0,
    },
    {
      id: "q4",
      kind: "TRUE_FALSE",
      section: "sec-2",
      position: 4,
      marks: 2,
      negativeMarks: 0.5, // Legacy positive value treated as zero penalty by grader
    },
  ],
}

describe("share-page metadata, visibility, and attribution helpers", () => {
  test("maps visibility modes accurately without legacy Community Paper copy", () => {
    expect(resolveVisibilityPresentation("unlisted")).toEqual({
      kind: "unlisted",
      label: "Link-only Assessment",
    })
    expect(resolveVisibilityPresentation("public")).toEqual({
      kind: "public",
      label: "Public Assessment",
    })
    expect(resolveVisibilityPresentation("private")).toEqual({
      kind: "private",
      label: "Shared Assessment",
    })
  })

  test("deduplicates identical author and workspace names case-insensitively", () => {
    expect(formatAuthorAttribution("Harshit", "Harshit")).toBe("By Harshit")
    expect(formatAuthorAttribution("  Harshit  ", "harshit")).toBe("By Harshit")
    expect(formatAuthorAttribution("Harshit", "Algorithms Guild")).toBe(
      "By Harshit · Algorithms Guild"
    )
    expect(formatAuthorAttribution(null, "Algorithms Guild")).toBe(
      "Shared assessment · Algorithms Guild"
    )
    expect(formatAuthorAttribution(null, null)).toBe("Shared assessment")
  })

  test("builds clean SEO description from summary or assessment fallback", () => {
    expect(
      buildAssessmentMetaDescription({
        title: "CS Mock 1",
        summary: "<p>Contains &amp; evaluates <strong>core</strong> topics.</p>",
        questionCount: 10,
      })
    ).toBe("Contains & evaluates core topics.")

    const fallback = buildAssessmentMetaDescription({
      title: "CS Mock 1",
      summary: null,
      questionCount: 1,
    })
    expect(fallback).toBe("Take CS Mock 1 (1 question) on Character Arc.")
    expect(fallback.toLowerCase()).not.toContain("cohort leaderboard")

    expect(
      buildAssessmentMetaDescription({
        title: "CS Mock 1",
        summary: "<p></p>",
        questionCount: 2,
      })
    ).toBe("Take CS Mock 1 (2 questions) on Character Arc.")
  })

  test("summarizes question type counts, negative marking policy, and section totals", () => {
    const meta = summarizePaperMetadata(
      BASE_PAPER.questionsPreview,
      BASE_PAPER.calculatorAllowed
    )
    expect(meta.breakdownText).toBe("1 MCQ · 1 MSQ · 1 NAT · 1 True/False")
    expect(meta.hasNegativeMarking).toBe(true)
    expect(meta.negativeMarkingLabel).toBe("Negative marking")
    expect(meta.calculatorLabel).toBe("No calculator")

    const noPenaltyMeta = summarizePaperMetadata(
      [
        {
          id: "q1",
          kind: "NUMERIC",
          section: "sec-1",
          position: 1,
          marks: 2,
          negativeMarks: 1, // Legacy positive penalty is clamped to zero
        },
      ],
      true
    )
    expect(noPenaltyMeta.hasNegativeMarking).toBe(false)
    expect(noPenaltyMeta.negativeMarkingLabel).toBe("No negative marking")
    expect(noPenaltyMeta.calculatorLabel).toBe("Calculator allowed")

    const sectionStats = computeSectionStats(
      BASE_PAPER.sections,
      BASE_PAPER.questionsPreview
    )
    expect(sectionStats.sections).toEqual([
      {
        key: "sec-1",
        title: "Core Graph Algorithms",
        description: "BFS, DFS, and shortest path variants",
        questionCount: 2,
        totalMarks: 6,
        hasNegativeMarking: true,
      },
      {
        key: "sec-2",
        title: "Dynamic Programming",
        description: undefined,
        questionCount: 2,
        totalMarks: 6,
        hasNegativeMarking: false,
      },
    ])
    expect(sectionStats.unassigned.questionCount).toBe(0)
  })

  test("resolves split take, clone, and navigation workspaces using Prisma SHARED/EDITOR roles", () => {
    const memberships = [
      {
        slug: "viewer-only",
        kind: "SHARED",
        role: "VIEWER",
        installations: [{ toolDefinition: { key: "core.mock-tests" } }],
      },
      {
        slug: "shared-study",
        kind: "SHARED",
        role: "EDITOR",
        installations: [{ toolDefinition: { key: "core.mock-tests" } }],
      },
    ]

    expect(resolveShareWorkspace(memberships, "another-ws")).toEqual({
      takeWorkspaceSlug: undefined,
      cloneWorkspaceSlug: "shared-study",
      cloneWorkspaceIsPersonal: false,
      navigationWorkspaceSlug: "shared-study",
      isAuthorOrInSameWorkspace: false,
    })

    expect(
      resolveShareWorkspace(
        [
          ...memberships,
          {
            slug: "personal-harshit",
            kind: "PERSONAL",
            role: "OWNER",
            installations: [{ toolDefinition: { key: "core.mock-tests" } }],
          },
        ],
        "personal-harshit"
      )
    ).toEqual({
      takeWorkspaceSlug: "personal-harshit",
      cloneWorkspaceSlug: "personal-harshit",
      cloneWorkspaceIsPersonal: true,
      navigationWorkspaceSlug: "personal-harshit",
      isAuthorOrInSameWorkspace: true,
    })

    expect(
      resolveShareWorkspace(
        [
          {
            slug: "shared-author-no-tool",
            kind: "SHARED",
            role: "EDITOR",
            installations: [],
          },
        ],
        "shared-author-no-tool"
      )
    ).toEqual({
      takeWorkspaceSlug: undefined,
      cloneWorkspaceSlug: undefined,
      cloneWorkspaceIsPersonal: false,
      navigationWorkspaceSlug: undefined,
      isAuthorOrInSameWorkspace: false,
    })

    expect(
      resolveShareWorkspace(
        [
          {
            slug: "viewer-only",
            kind: "SHARED",
            role: "VIEWER",
            installations: [{ toolDefinition: { key: "core.mock-tests" } }],
          },
        ],
        "other"
      )
    ).toEqual({
      takeWorkspaceSlug: undefined,
      cloneWorkspaceSlug: undefined,
      cloneWorkspaceIsPersonal: false,
      navigationWorkspaceSlug: undefined,
      isAuthorOrInSameWorkspace: false,
    })
  })
})

describe("leaderboard release gating, pagination, viewer matching, and privacy", () => {
  test("computes bounded leaderboard pagination offsets cleanly", () => {
    expect(leaderboardPageBounds("1", 0)).toEqual({
      page: 1,
      pageSize: LEADERBOARD_PAGE_SIZE,
      totalPages: 1,
      skip: 0,
    })
    expect(leaderboardPageBounds("2", 24)).toEqual({
      page: 2,
      pageSize: LEADERBOARD_PAGE_SIZE,
      totalPages: 3,
      skip: LEADERBOARD_PAGE_SIZE,
    })
    expect(leaderboardPageBounds("999", 24)).toEqual({
      page: 3,
      pageSize: LEADERBOARD_PAGE_SIZE,
      totalPages: 3,
      skip: LEADERBOARD_PAGE_SIZE * 2,
    })
    expect(leaderboardPageBounds("abc", 24)).toEqual({
      page: 1,
      pageSize: LEADERBOARD_PAGE_SIZE,
      totalPages: 3,
      skip: 0,
    })
    expect(leaderboardPageBounds(-3, 24)).toEqual({
      page: 1,
      pageSize: LEADERBOARD_PAGE_SIZE,
      totalPages: 3,
      skip: 0,
    })
  })

  test("buildCommunityLeaderboardWhere includes released versions and excludes future release holds", () => {
    const now = new Date("2026-12-16T10:00:00.000Z")
    const where = buildCommunityLeaderboardWhere(BASE_PAPER.id, now)
    expect(where).toMatchObject({
      assessmentId: BASE_PAPER.id,
      status: "EVALUATED",
      showOnLeaderboard: true,
      OR: [
        { versionId: null },
        {
          version: {
            OR: [
              { resultReleaseAt: null },
              { resultReleaseAt: { lte: now } },
            ],
          },
        },
      ],
    })
  })

  test("excludes unreleased scheduled attempts, omits raw userId, sets stable rowKey, flags isCurrentUser, and applies rankOffset", () => {
    const now = new Date("2026-12-16T10:00:00.000Z")
    expect(isLeaderboardAttemptReleased(null, now)).toBe(true)
    expect(
      isLeaderboardAttemptReleased(
        { resultReleaseAt: new Date("2026-12-16T09:59:59.000Z") },
        now
      )
    ).toBe(true)
    expect(
      isLeaderboardAttemptReleased(
        { resultReleaseAt: new Date("2026-12-16T10:00:01.000Z") },
        now
      )
    ).toBe(false)

    const entries = mapCommunityLeaderboardEntries(
      [
        {
          id: "attempt-released-1",
          userId: "secret-user-1",
          score: 10,
          maxScore: 12,
          timeSpentSeconds: 900,
          submittedAt: new Date("2026-12-15T12:00:00.000Z"),
          version: { resultReleaseAt: new Date("2026-12-16T08:00:00.000Z") },
          user: { displayName: "Aarav", avatarUrl: null },
        },
        {
          id: "attempt-unreleased",
          userId: "secret-user-2",
          score: 12,
          maxScore: 12,
          timeSpentSeconds: 400,
          submittedAt: new Date("2026-12-16T09:00:00.000Z"),
          version: { resultReleaseAt: new Date("2026-12-20T00:00:00.000Z") },
          user: { displayName: "Hidden", avatarUrl: null },
        },
        {
          id: "attempt-released-viewer",
          userId: "viewer-user-99",
          score: 9,
          maxScore: 12,
          timeSpentSeconds: 1200,
          submittedAt: new Date("2026-12-15T15:00:00.000Z"),
          version: null,
          user: { displayName: "   ", avatarUrl: null },
        },
      ],
      "viewer-user-99",
      now,
      10
    )

    expect(entries).toHaveLength(2)
    expect(entries[0]).toEqual({
      rowKey: "attempt-released-1",
      rank: 11,
      isCurrentUser: false,
      userName: "Aarav",
      userAvatarUrl: null,
      score: 10,
      maxScore: 12,
      percentage: 83,
      timeSpentSeconds: 900,
      submittedAt: "2026-12-15T12:00:00.000Z",
    })
    expect(entries[1]).toEqual({
      rowKey: "attempt-released-viewer",
      rank: 12,
      isCurrentUser: true,
      userName: "Candidate 12",
      userAvatarUrl: null,
      score: 9,
      maxScore: 12,
      percentage: 75,
      timeSpentSeconds: 1200,
      submittedAt: "2026-12-15T15:00:00.000Z",
    })
    expect("userId" in entries[0]!).toBe(false)
    expect("userId" in entries[1]!).toBe(false)
  })
})

describe("CommunityPaperLanding component render contracts", () => {
  const sampleEntries: CommunityLeaderboardEntry[] = [
    {
      rowKey: "row-1",
      rank: 1,
      isCurrentUser: true,
      userName: "Harshit",
      userAvatarUrl: null,
      score: 11,
      maxScore: 12,
      percentage: 92,
      timeSpentSeconds: 740,
      submittedAt: "2026-11-10T10:30:00.000Z",
    },
  ]

  const singlePageLeaderboard: CommunityLeaderboardPage = {
    items: sampleEntries,
    total: 1,
    page: 1,
    pageSize: LEADERBOARD_PAGE_SIZE,
    totalPages: 1,
  }

  const emptyLeaderboard: CommunityLeaderboardPage = {
    items: [],
    total: 0,
    page: 1,
    pageSize: LEADERBOARD_PAGE_SIZE,
    totalPages: 1,
  }

  test("logged-out view shows Assessment Leaderboard, single-row flex justify-between taxonomy + author, light mobile heading, and instructions", () => {
    const html = renderToStaticMarkup(
      <CommunityPaperLanding
        paper={{ ...BASE_PAPER, visibility: "unlisted" }}
        leaderboard={singlePageLeaderboard}
        isAuthorOrInSameWorkspace={false}
        signedIn={false}
      />
    )

    expect(html).toContain("Character Arc")
    expect(html).toContain("Copy Link")
    expect(html).toContain("Sign in to take assessment")
    expect(html).toContain("Link-only Assessment")
    expect(html).toContain("Assessment Leaderboard")
    expect(html).not.toContain("Cohort Leaderboard")
    expect(html).toContain("justify-between")
    expect(html).toContain("Algorithms / Graphs, Dynamic Programming")
    expect(html).toContain("By Harshit")
    expect(html).not.toContain("By Harshit · Harshit")
    expect(html).toContain("Marks")
    expect(html).not.toContain("Configured marks")
    expect(html).not.toContain("Public Community Paper")
    expect(html).toContain("Instructions &amp; Rules")
    expect(html).toContain("Read every numerical prompt carefully")
    expect(html).toContain("Timed diagnostic covering shortest paths and DP")
    expect(html).toContain("Negative marking applies")
    expect(html).toContain("tabular-nums")
  })

  test("renders paginated leaderboard range and navigation links when total exceeds pageSize", () => {
    const page2Entries: CommunityLeaderboardEntry[] = [
      {
        ...sampleEntries[0]!,
        rowKey: "row-11",
        rank: 11,
        userName: "Riya",
        isCurrentUser: false,
      },
      {
        ...sampleEntries[0]!,
        rowKey: "row-12",
        rank: 12,
        userName: "Kabir",
        isCurrentUser: true,
      },
    ]

    const html = renderToStaticMarkup(
      <CommunityPaperLanding
        paper={BASE_PAPER}
        leaderboard={{
          items: page2Entries,
          total: 12,
          page: 2,
          pageSize: 10,
          totalPages: 2,
        }}
        takeWorkspaceSlug="personal-harshit"
        cloneWorkspaceSlug="personal-harshit"
        cloneWorkspaceIsPersonal={true}
        navigationWorkspaceSlug="personal-harshit"
        isAuthorOrInSameWorkspace={true}
        signedIn={true}
      />
    )

    expect(html).toContain("#11")
    expect(html).toContain("#12")
    expect(html).toContain("12 ranked")
    expect(html).toContain("11–12 of 12 entries")
    expect(html).toContain("leaderboardPage=1")
    expect(html).toContain("leaderboardPage=2")
    expect(html).toContain("Assessment Leaderboard")
    expect(html).toContain("entries pages")
    expect(html).toContain(
      "md:grid md:grid-cols-[72px_minmax(0,1.5fr)_130px_100px_120px]"
    )
    expect(html).not.toContain("sm:grid-cols-[72px")
  })

  test("signed-in author view prioritizes Open in Workspace without Clone to My Workspace and highlights current user", () => {
    const html = renderToStaticMarkup(
      <CommunityPaperLanding
        paper={BASE_PAPER}
        leaderboard={singlePageLeaderboard}
        takeWorkspaceSlug="personal-harshit"
        cloneWorkspaceSlug="personal-harshit"
        cloneWorkspaceIsPersonal={true}
        navigationWorkspaceSlug="personal-harshit"
        isAuthorOrInSameWorkspace={true}
        signedIn={true}
      />
    )

    expect(html).toContain("Back to Assessments")
    expect(html).toContain("Open in Workspace")
    expect(html).not.toContain("Clone to My Workspace")
    expect(html).toContain('data-current-user="true"')
    expect(html).toContain(">You<")
  })

  test("signed-in external learner sees Take Assessment and Clone to My Workspace", () => {
    const html = renderToStaticMarkup(
      <CommunityPaperLanding
        paper={BASE_PAPER}
        leaderboard={emptyLeaderboard}
        takeWorkspaceSlug="learner-ws"
        cloneWorkspaceSlug="learner-ws"
        cloneWorkspaceIsPersonal={true}
        navigationWorkspaceSlug="learner-ws"
        isAuthorOrInSameWorkspace={false}
        signedIn={true}
      />
    )

    expect(html).toContain("Take Assessment")
    expect(html).toContain("Clone to My Workspace")
    expect(html).toContain("No ranked attempts yet")
    expect(html).not.toContain("Take Mock Test")
  })

  test("signed-in learner with shared-only or missing Assessments gates Take Assessment behind /tools guidance", () => {
    const sharedOnlyHtml = renderToStaticMarkup(
      <CommunityPaperLanding
        paper={BASE_PAPER}
        leaderboard={{
          items: [
            {
              ...sampleEntries[0]!,
              userAvatarUrl: "https://example.com/avatar.png",
            },
          ],
          total: 1,
          page: 1,
          pageSize: LEADERBOARD_PAGE_SIZE,
          totalPages: 1,
        }}
        cloneWorkspaceSlug="shared-ws"
        cloneWorkspaceIsPersonal={false}
        navigationWorkspaceSlug="shared-ws"
        isAuthorOrInSameWorkspace={false}
        signedIn={true}
      />
    )

    expect(sharedOnlyHtml).toContain("Back to Assessments")
    expect(sharedOnlyHtml).toContain("Clone to Workspace")
    expect(sharedOnlyHtml).not.toContain("Clone to My Workspace")
    expect(sharedOnlyHtml).not.toContain("Take Assessment")
    expect(sharedOnlyHtml).toContain("Enable Assessments")
    expect(sharedOnlyHtml).toContain('href="/tools"')
    expect(sharedOnlyHtml).toContain(
      "Enable Assessments in your personal workspace to take shared tests directly"
    )
    expect(sharedOnlyHtml).toContain('alt=""')

    const noToolsHtml = renderToStaticMarkup(
      <CommunityPaperLanding
        paper={{
          ...BASE_PAPER,
          summary: "<p></p>",
          instructions: "<p></p>",
        }}
        leaderboard={emptyLeaderboard}
        isAuthorOrInSameWorkspace={false}
        signedIn={true}
      />
    )

    expect(noToolsHtml).toContain("Learning features")
    expect(noToolsHtml).not.toContain("Back to Assessments")
    expect(noToolsHtml).toContain('href="/tools"')
    expect(noToolsHtml).toContain("Enable Assessments")
    expect(noToolsHtml).not.toContain("Take Assessment")
    expect(noToolsHtml).not.toContain("Clone to Workspace")
    expect(noToolsHtml).not.toContain("Instructions &amp; Rules")
    expect(noToolsHtml).not.toContain("<p></p>")
  })

  test("share components avoid hardcoded palette classes", () => {
    for (const filePath of [
      "components/tools/mock-tests/community-paper-landing.tsx",
      "components/tools/mock-tests/detail/test-profile-hero-card.tsx",
    ]) {
      const source = readFileSync(path.resolve(process.cwd(), filePath), "utf8")
      expect(source).not.toMatch(
        /\b(?:text|bg|border)-(?:amber|zinc|emerald|slate|gray)-\d+/
      )
    }
  })
})
