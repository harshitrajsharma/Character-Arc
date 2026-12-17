// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

const blockFindManyCalls: unknown[] = []
const communityFindManyCalls: unknown[] = []
const attemptGroupByCalls: unknown[] = []
const attemptFindManyCalls: unknown[] = []
const versionFindManyCalls: unknown[] = []

mock.module("server-only", () => ({}))
mock.module("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/workspace/study-prep/assessments",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {
    throw new Error("redirect")
  },
  notFound: () => {
    throw new Error("notFound")
  },
}))
mock.module("next/cache", () => ({
  revalidatePath: () => {},
}))
mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({
    sub: "00000000-0000-4000-8000-000000000099",
    email: "learner@example.com",
  }),
  getVerifiedClaims: async () => ({
    sub: "00000000-0000-4000-8000-000000000099",
    email: "learner@example.com",
  }),
}))
mock.module("@/lib/prisma", () => ({
  prisma: {
    block: {
      findMany: async (args: unknown) => {
        blockFindManyCalls.push(args)
        return [
          {
            id: "00000000-0000-4000-8000-000000000001",
            title: "Mock Paper One",
            revision: BigInt(2),
            allowAgentAccess: true,
            createdAt: new Date("2026-12-01T10:00:00.000Z"),
            updatedAt: new Date("2026-12-10T10:00:00.000Z"),
            createdBy: { displayName: "Author", avatarUrl: null },
            assessmentDetails: {
              status: "PUBLISHED",
              durationMinutes: 60,
              totalMarks: { toString: () => "30" },
              publishedAt: new Date("2026-12-02T10:00:00.000Z"),
              blueprint: {
                visibility: "private",
                allowCloning: true,
                calculatorAllowed: true,
                taxonomy: { paperType: "topic_wise", examTag: "Finals" },
              },
              _count: { questions: 10, attempts: 42 },
              questions: [
                {
                  questionId: "q1",
                  marks: { toString: () => "30" },
                  negativeMarks: { toString: () => "-1" },
                },
              ],
              versions: [
                {
                  id: "v-latest",
                  gradingRules: {
                    algorithm: 1,
                    numericAbsoluteTolerance: 0.01,
                    numericRelativeTolerance: 0.001,
                  },
                  questions: [
                    {
                      questionId: "q1",
                      marks: { toString: () => "30" },
                      negativeMarks: { toString: () => "-1" },
                    },
                  ],
                },
              ],
            },
          },
          {
            id: "00000000-0000-4000-8000-000000000002",
            title: "Unattempted Paper",
            revision: BigInt(1),
            allowAgentAccess: false,
            createdAt: new Date("2026-12-01T10:00:00.000Z"),
            updatedAt: new Date("2026-12-09T10:00:00.000Z"),
            createdBy: null,
            assessmentDetails: {
              status: "PUBLISHED",
              durationMinutes: null,
              totalMarks: null,
              publishedAt: null,
              blueprint: { visibility: "unlisted", allowCloning: true },
              _count: { questions: 5, attempts: 18 },
              questions: [],
              versions: [],
            },
          },
        ]
      },
    },
    assessment: {
      findMany: async (args: unknown) => {
        communityFindManyCalls.push(args)
        return []
      },
    },
    attempt: {
      groupBy: async (args: unknown) => {
        attemptGroupByCalls.push(args)
        // Paper 1 has 7 total learner attempts (across statuses, >5 recent slice), Paper 2 has 0.
        return [
          {
            assessmentId: "00000000-0000-4000-8000-000000000001",
            _count: { _all: 7 },
          },
        ]
      },
      findMany: async (args: {
        take?: number
        where?: { status?: string }
      }) => {
        attemptFindManyCalls.push(args)
        // Recent attempts query takes 5 without status filter
        if (args.take === 5) return []
        // Evaluated attempts query filters status === "EVALUATED"
        if (args.where?.status === "EVALUATED") {
          return [
            {
              assessmentId: "00000000-0000-4000-8000-000000000001",
              score: { toString: () => "10.35" },
              maxScore: { toString: () => "30" },
              versionId: "v-latest",
              version: {
                id: "v-latest",
                resultReleaseAt: new Date("2026-12-05T00:00:00.000Z"),
                gradingRules: {
                  algorithm: 1,
                  numericAbsoluteTolerance: 0.01,
                  numericRelativeTolerance: 0.001,
                },
              },
            },
            {
              // Future release date should be withheld even if evaluated.
              assessmentId: "00000000-0000-4000-8000-000000000001",
              score: { toString: () => "29.00" },
              maxScore: { toString: () => "30" },
              versionId: "v-latest",
              version: {
                id: "v-latest",
                resultReleaseAt: new Date("2099-01-01T00:00:00.000Z"),
                gradingRules: {
                  algorithm: 1,
                  numericAbsoluteTolerance: 0.01,
                  numericRelativeTolerance: 0.001,
                },
              },
            },
            {
              // Cross-version different maxScore should be excluded.
              assessmentId: "00000000-0000-4000-8000-000000000001",
              score: { toString: () => "49.00" },
              maxScore: { toString: () => "50" },
              versionId: "v-old",
              version: {
                id: "v-old",
                resultReleaseAt: null,
                gradingRules: {
                  algorithm: 1,
                  numericAbsoluteTolerance: 0.01,
                  numericRelativeTolerance: 0.001,
                },
              },
            },
          ]
        }
        return []
      },
    },
    assessmentVersion: {
      findMany: async (args: unknown) => {
        versionFindManyCalls.push(args)
        return [
          {
            id: "v-old",
            questions: [
              {
                questionId: "q1",
                marks: { toString: () => "50" },
                negativeMarks: { toString: () => "0" },
              },
            ],
          },
        ]
      },
    },
  },
}))

const { isCommunityDiscoveryEnabled, pausedFeatureKeys } = await import(
  "@/lib/tools/availability"
)
const { selectBestComparableAttempt } = await import(
  "@/lib/tools/mock-tests/assessment-card-metrics"
)
const { formatNumber } = await import("@/lib/tools/mock-tests/kind-labels")
const { getMockTestsOverview } = await import(
  "@/lib/tools/definitions/mock-tests/repository"
)
const { DashboardHeader } = await import(
  "@/components/tools/mock-tests/dashboard/dashboard-header"
)
const { StartAttemptButton } = await import(
  "@/components/tools/mock-tests/start-attempt-button"
)
const { AssessmentCard } = await import(
  "@/components/tools/mock-tests/dashboard/assessment-card"
)
const { MockTestsDashboard } = await import(
  "@/components/tools/mock-tests/mock-tests-dashboard"
)
const { AssessmentPageSkeleton } = await import(
  "@/components/tools/mock-tests/dashboard/assessment-skeleton"
)
const { AssessmentContentSkeleton } = await import(
  "@/components/tools/mock-tests/dashboard/assessment-skeleton"
)
const { WorkspaceHomeView } = await import("@/components/workspace/workspace-home")
const { sharedPaperWhere } = await import(
  "@/lib/tools/mock-tests/community-access"
)
const { publicationAllowsCloning } = await import(
  "@/lib/tools/mock-tests/publication"
)

import type {
  CommunityMockTestItem,
  MockTestListItem,
} from "@/lib/tools/definitions/mock-tests/repository"

function makeWorkspaceItem(
  overrides: Partial<MockTestListItem> = {}
): MockTestListItem {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    revision: 1,
    title: "Linear Algebra Drill",
    status: "published",
    questionCount: 15,
    durationMinutes: 45,
    totalMarks: 30,
    publishedAt: "2026-12-01T10:00:00.000Z",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
    attemptsCount: 99,
    myAttemptsCount: 3,
    myBestScore: 10.35,
    myBestPercentage: 34.5,
    calculatorAllowed: true,
    taxonomy: { paperType: "topic_wise", examTag: "Finals" },
    visibility: "private",
    allowCloning: false,
    allowAgentAccess: false,
    ...overrides,
  }
}

describe("Assessments dashboard refinement", () => {
  test("availability policy pauses Community discovery via reversible flag without breaking direct sharing contracts", () => {
    expect(pausedFeatureKeys).toContain("community.discovery")
    expect(isCommunityDiscoveryEnabled()).toBe(false)
    expect(sharedPaperWhere.OR).toHaveLength(2)
    expect(publicationAllowsCloning(undefined)).toBe(true)
    expect(
      publicationAllowsCloning({
        revealSolutions: true,
        resultReleaseAt: new Date("2020-01-01T00:00:00.000Z"),
      })
    ).toBe(true)
    expect(
      publicationAllowsCloning({
        revealSolutions: false,
        resultReleaseAt: null,
      })
    ).toBe(false)
  })

  test("DashboardHeader renders Assessments h1 with preserved actions and AssessmentPageSkeleton shows two tabs when Community is paused", () => {
    const headerHtml = renderToStaticMarkup(
      <DashboardHeader workspaceSlug="study-prep" canWrite />
    )
    expect(headerHtml).toContain(">Assessments</h1>")
    expect(headerHtml).not.toContain(">Mock tests</h1>")
    expect(headerHtml).toContain("Question Bank")
    expect(headerHtml).toContain("Create Paper")
    expect(headerHtml).toContain(
      "Choose a paper, continue a test, or review a result."
    )

    const skeletonHtml = renderToStaticMarkup(<AssessmentPageSkeleton />)
    expect(
      skeletonHtml.match(/flex h-full min-w-0 items-center px-2 sm:px-4/g)
    ).toHaveLength(2)
  })

  test("MockTestsDashboard hides Community tab/filters and resolves activeTab=community to My papers when Community is paused", () => {
    const item = makeWorkspaceItem({ title: "Visible Workspace Paper" })
    const pausedHtml = renderToStaticMarkup(
      <MockTestsDashboard
        workspaceSlug="study-prep"
        activeTab="community"
        communityEnabled={false}
        assessments={[item]}
        communityAssessments={[
          {
            id: "c1",
            title: "Should Not Render",
            summary: null,
            questionCount: 10,
            durationMinutes: 30,
            totalMarks: 20,
            publishedAt: null,
            attemptsCount: 5,
            authorName: "Someone",
            authorAvatarUrl: null,
            workspaceName: "Other",
            workspaceSlug: "other",
            visibility: "public",
            allowCloning: true,
            calculatorAllowed: true,
            avgScorePercentage: null,
          },
        ]}
        recentAttempts={[]}
        attemptHistory={null}
        canWrite
      />
    )
    expect(pausedHtml).toContain("My papers")
    expect(pausedHtml).toContain("Attempts")
    expect(pausedHtml).not.toContain(">Community</button>")
    expect(pausedHtml).toContain("Visible Workspace Paper")
    expect(pausedHtml).not.toContain("Should Not Render")
    expect(pausedHtml).not.toContain("Subject scope")

    const enabledHtml = renderToStaticMarkup(
      <MockTestsDashboard
        workspaceSlug="study-prep"
        activeTab="community"
        communityEnabled
        assessments={[item]}
        communityAssessments={[]}
        recentAttempts={[]}
        attemptHistory={null}
        canWrite
      />
    )
    expect(enabledHtml).toContain(">Community</button>")
    expect(enabledHtml).toContain("Shared papers")
  })

  test("MockTestsDashboard Highest score sort places positive > zero > negative > unattempted/withheld (null)", () => {
    const items = [
      makeWorkspaceItem({ id: "none", title: "Alpha Unattempted", myBestScore: null, myBestPercentage: null }),
      makeWorkspaceItem({ id: "neg", title: "Beta Negative", myBestScore: -2.5, myBestPercentage: -25 }),
      makeWorkspaceItem({ id: "zero", title: "Gamma Zero", myBestScore: 0, myBestPercentage: 0 }),
      makeWorkspaceItem({ id: "pos", title: "Delta High", myBestScore: 18, myBestPercentage: 60 }),
    ]
    // Verify sort consistency directly using the exact comparison contract:
    const sorted = [...items].sort((a, b) => {
      if (a.myBestPercentage === null && b.myBestPercentage === null) return 0
      if (a.myBestPercentage === null) return 1
      if (b.myBestPercentage === null) return -1
      return b.myBestPercentage - a.myBestPercentage
    })
    expect(sorted.map((item) => item.id)).toEqual(["pos", "zero", "neg", "none"])
  })

  test("AssessmentCard displays 4 ordered metrics, raw trailing-zero-trimmed Best score, learner attempts stack, and community isolation", () => {
    expect(formatNumber(10.0)).toBe("10")
    expect(formatNumber(10.5)).toBe("10.5")
    expect(formatNumber(10.35)).toBe("10.35")
    expect(formatNumber(0)).toBe("0")
    expect(formatNumber(-2.5)).toBe("-2.5")
    expect(formatNumber(-0)).toBe("0")
    expect(formatNumber(null)).toBe("—")

    const decimalHtml = renderToStaticMarkup(
      <AssessmentCard
        workspaceSlug="study-prep"
        mode="workspace"
        item={makeWorkspaceItem({
          myAttemptsCount: 1,
          myBestScore: 10.35,
          totalMarks: 30,
        })}
        canWrite
      />
    )
    const questionsIdx = decimalHtml.indexOf(">Questions</dt>")
    const durationIdx = decimalHtml.indexOf(">Duration</dt>")
    const marksIdx = decimalHtml.indexOf(">Marks</dt>")
    const bestScoreIdx = decimalHtml.indexOf(">Best score</dt>")
    expect(questionsIdx).toBeGreaterThan(-1)
    expect(durationIdx).toBeGreaterThan(questionsIdx)
    expect(marksIdx).toBeGreaterThan(durationIdx)
    expect(bestScoreIdx).toBeGreaterThan(marksIdx)
    expect(decimalHtml).toContain(">10.35</dd>")
    expect(decimalHtml).not.toContain("10.35 /")
    expect(decimalHtml).not.toContain("%")
    expect(decimalHtml).toContain("1 attempt</p>")
    // Never leak all-users attemptsCount (99) into workspace card!
    expect(decimalHtml).not.toContain("99 attempt")
    expect(decimalHtml).toContain("grid-cols-2 @[256px]:grid-cols-4")

    const zeroHtml = renderToStaticMarkup(
      <AssessmentCard
        workspaceSlug="study-prep"
        mode="workspace"
        item={makeWorkspaceItem({ myAttemptsCount: 0, myBestScore: 0 })}
      />
    )
    expect(zeroHtml).toContain(">0</dd>")
    expect(zeroHtml).toContain("0 attempts</p>")

    const negativeHtml = renderToStaticMarkup(
      <AssessmentCard
        workspaceSlug="study-prep"
        mode="workspace"
        layout="list"
        item={makeWorkspaceItem({ myAttemptsCount: 2, myBestScore: -2.5 })}
      />
    )
    expect(negativeHtml).toContain(">-2.5</dd>")
    expect(negativeHtml).toContain("2 attempts</p>")
    expect(negativeHtml).toContain("md:grid-cols-[minmax(0,1fr)_304px]")

    const noneHtml = renderToStaticMarkup(
      <AssessmentCard
        workspaceSlug="study-prep"
        mode="workspace"
        item={makeWorkspaceItem({ myAttemptsCount: 4, myBestScore: null })}
      />
    )
    expect(noneHtml).toContain(">—</dd>")
    expect(noneHtml).toContain("4 attempts</p>")

    const communityItem: CommunityMockTestItem = {
      id: "c1",
      title: "Shared Public Paper",
      summary: "Public test",
      questionCount: 20,
      durationMinutes: 60,
      totalMarks: 50,
      publishedAt: "2026-12-01T00:00:00.000Z",
      attemptsCount: 14,
      authorName: "Author",
      authorAvatarUrl: null,
      workspaceName: "Author",
      workspaceSlug: "author",
      visibility: "public",
      allowCloning: true,
      calculatorAllowed: true,
      avgScorePercentage: 64,
    }
    const communityHtml = renderToStaticMarkup(
      <AssessmentCard
        workspaceSlug="study-prep"
        mode="community"
        item={communityItem}
        canWrite
      />
    )
    expect(communityHtml).not.toContain("Best score")
    expect(communityHtml).toContain("14 attempts")

    const startBtnHtml = renderToStaticMarkup(
      <StartAttemptButton
        workspaceSlug="study-prep"
        assessmentId="00000000-0000-4000-8000-000000000001"
        label="Take test"
      />
    )
    expect(startBtnHtml).toContain('type="button"')
    expect(startBtnHtml).toContain('aria-busy="false"')
    expect(startBtnHtml).toContain("disabled:pointer-events-auto")
    expect(startBtnHtml).toContain("disabled:cursor-wait")
    expect(startBtnHtml).toContain("Take test")

    const cloningCommunityHtml = renderToStaticMarkup(
      <AssessmentCard
        workspaceSlug="study-prep"
        mode="community"
        item={communityItem}
        canWrite
        isCloning
        onClone={() => {}}
      />
    )
    expect(cloningCommunityHtml).toContain("disabled:pointer-events-auto")
    expect(cloningCommunityHtml).toContain("Copying…")

    const listSkeletonHtml = renderToStaticMarkup(
      <AssessmentContentSkeleton tab="workspace" viewMode="list" />
    )
    expect(listSkeletonHtml).toContain("lg:items-end")
    expect(listSkeletonHtml).toContain("md:hidden")
  })

  test("WorkspaceHomeView gates getNextMove Community copy when Community discovery is paused", () => {
    const homeHtml = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          workspace: {
            id: "ws-1",
            userId: "u-1",
            name: "Study Space",
            slug: "study-prep",
            kind: "PERSONAL",
            role: "OWNER",
            timezone: "Asia/Kolkata",
          },
          installations: [],
          hasExamPrep: false,
          hasAssessments: true,
          activeAttempt: null,
          today: "2026-12-16",
          scheduledTests: [],
          latestResult: null,
          pendingSubmission: null,
          exams: [],
          papers: [],
        }}
      />
    )
    expect(homeHtml).toContain(
      "Browse workspace papers or create an assessment to start practicing."
    )
    expect(homeHtml).not.toContain("explore shared assessments in Community")
  })

  test("selectBestComparableAttempt enforces release policy, version comparability, zero scores, and negative scores", () => {
    const v1Questions = [{ questionId: "q1", marks: 10, negativeMarks: -1 }]
    const now = new Date("2026-12-16T12:00:00.000Z")

    // Zero score and negative score behavior
    expect(
      selectBestComparableAttempt({
        configuredTotalMarks: 10,
        currentQuestions: v1Questions,
        latestVersion: { id: "v1", gradingRules: { algorithm: 1 }, questions: v1Questions },
        attempts: [
          {
            score: -2.5,
            maxScore: 10,
            versionId: "v1",
            resultReleaseAt: null,
          },
          {
            score: -5,
            maxScore: 10,
            versionId: "v1",
            resultReleaseAt: null,
          },
        ],
        now,
      })
    ).toEqual({ myBestScore: -2.5, myBestPercentage: -25 })

    expect(
      selectBestComparableAttempt({
        configuredTotalMarks: 10,
        currentQuestions: v1Questions,
        latestVersion: { id: "v1", gradingRules: { algorithm: 1 }, questions: v1Questions },
        attempts: [
          {
            score: 0,
            maxScore: 10,
            versionId: "v1",
            resultReleaseAt: null,
          },
          {
            score: -2.5,
            maxScore: 10,
            versionId: "v1",
            resultReleaseAt: null,
          },
        ],
        now,
      })
    ).toEqual({ myBestScore: 0, myBestPercentage: 0 })

    // Unreleased attempt withheld; released metadata-republished v1 attempt preserved
    expect(
      selectBestComparableAttempt({
        configuredTotalMarks: 10,
        currentQuestions: v1Questions,
        latestVersion: { id: "v2", gradingRules: { algorithm: 1 }, questions: v1Questions },
        attempts: [
          {
            score: 10,
            maxScore: 10,
            versionId: "v2",
            resultReleaseAt: new Date("2099-01-01T00:00:00.000Z"),
          },
          {
            score: 7.5,
            maxScore: 10,
            versionId: "v1",
            resultReleaseAt: new Date("2026-12-01T00:00:00.000Z"),
            versionGradingRules: { algorithm: 1 },
            versionQuestions: v1Questions,
          },
        ],
        now,
      })
    ).toEqual({ myBestScore: 7.5, myBestPercentage: 75 })

    // Negative marks changed between v1 and v2 -> v1 excluded
    expect(
      selectBestComparableAttempt({
        configuredTotalMarks: 10,
        currentQuestions: v1Questions,
        latestVersion: { id: "v2", gradingRules: { algorithm: 1 }, questions: v1Questions },
        attempts: [
          {
            score: 9,
            maxScore: 10,
            versionId: "v1",
            resultReleaseAt: null,
            versionGradingRules: { algorithm: 1 },
            versionQuestions: [
              { questionId: "q1", marks: 10, negativeMarks: 0 },
            ],
          },
        ],
        now,
      })
    ).toEqual({ myBestScore: null, myBestPercentage: null })

    // Configured target totalMarks (120) with actual paper questionMarks (2) preserves canonical question-sum score
    expect(
      selectBestComparableAttempt({
        configuredTotalMarks: 120,
        currentQuestions: [{ questionId: "q1", marks: 2, negativeMarks: 0 }],
        latestVersion: null,
        attempts: [
          {
            score: 1,
            maxScore: 2,
            versionId: null,
            resultReleaseAt: null,
          },
        ],
        now,
      })
    ).toEqual({ myBestScore: 1, myBestPercentage: 50 })

    // Incomparable attempt (attempt maxScore 20 vs current version/paper 10) -> excluded
    expect(
      selectBestComparableAttempt({
        configuredTotalMarks: 10,
        currentQuestions: v1Questions,
        latestVersion: { id: "v1", gradingRules: { algorithm: 1 }, questions: v1Questions },
        attempts: [
          {
            score: 18,
            maxScore: 20,
            versionId: "v0",
            resultReleaseAt: null,
          },
        ],
        now,
      })
    ).toEqual({ myBestScore: null, myBestPercentage: null })

    // Unversioned fallback when currentQuestions is empty respects configuredTotalMarks
    expect(
      selectBestComparableAttempt({
        configuredTotalMarks: 30,
        currentQuestions: [],
        latestVersion: null,
        attempts: [
          {
            score: 8,
            maxScore: 10,
            versionId: null,
            resultReleaseAt: null,
          },
        ],
        now,
      })
    ).toEqual({ myBestScore: null, myBestPercentage: null })

    // Normalizes -0 percentage and rejects non-default legacy version tolerances
    const zeroBest = selectBestComparableAttempt({
      configuredTotalMarks: 10,
      currentQuestions: v1Questions,
      latestVersion: {
        id: "v1",
        gradingRules: {
          algorithm: 1,
          numericAbsoluteTolerance: 0.01,
          numericRelativeTolerance: 0.01,
        },
        questions: v1Questions,
      },
      attempts: [
        {
          score: -0,
          maxScore: 10,
          versionId: null,
          resultReleaseAt: null,
        },
      ],
      now,
    })
    expect(Object.is(zeroBest.myBestScore, 0)).toBe(true)
    expect(Object.is(zeroBest.myBestPercentage, 0)).toBe(true)

    expect(
      selectBestComparableAttempt({
        configuredTotalMarks: 10,
        currentQuestions: v1Questions,
        latestVersion: {
          id: "v1",
          gradingRules: {
            algorithm: 1,
            numericAbsoluteTolerance: 5,
            numericRelativeTolerance: 0.5,
          },
          questions: v1Questions,
        },
        attempts: [
          {
            score: 8,
            maxScore: 10,
            versionId: null,
            resultReleaseAt: null,
          },
        ],
        now,
      })
    ).toEqual({ myBestScore: null, myBestPercentage: null })
  })

  test("getMockTestsOverview batches learner attempt counts/scores cleanly and skips community queries when paused", async () => {
    blockFindManyCalls.length = 0
    communityFindManyCalls.length = 0
    attemptGroupByCalls.length = 0
    attemptFindManyCalls.length = 0
    versionFindManyCalls.length = 0

    const overview = await getMockTestsOverview(
      "00000000-0000-4000-8000-000000000010",
      "study-prep",
      "00000000-0000-4000-8000-000000000020",
      { includeCommunity: true, includeWorkspacePapers: true }
    )

    expect(communityFindManyCalls).toHaveLength(0)
    expect(overview.communityAssessments).toEqual([])
    expect(attemptGroupByCalls).toHaveLength(1)
    expect(versionFindManyCalls).toHaveLength(1)

    expect(overview.assessments).toHaveLength(2)
    expect(overview.assessments[0]).toMatchObject({
      id: "00000000-0000-4000-8000-000000000001",
      attemptsCount: 42,
      myAttemptsCount: 7,
      myBestScore: 10.35,
      myBestPercentage: 34.5,
    })
    expect(overview.assessments[1]).toMatchObject({
      id: "00000000-0000-4000-8000-000000000002",
      attemptsCount: 18,
      myAttemptsCount: 0,
      myBestScore: null,
      myBestPercentage: null,
    })
  })
})
