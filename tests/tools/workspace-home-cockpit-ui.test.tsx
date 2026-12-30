// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"
import WorkspaceLoading from "@/app/(app)/workspace/[workspaceSlug]/loading"
import { ExamHorizonCard } from "@/components/workspace/exam-horizon-card"
import { ReadyTestsCard } from "@/components/workspace/ready-tests-card"
import { TestTrajectoryCard } from "@/components/workspace/test-trajectory-card"
import { UpcomingTestsCard } from "@/components/workspace/upcoming-tests-card"
import { WorkspaceCockpitHeader } from "@/components/workspace/workspace-cockpit-header"
import { buildMonthHeatmapGrid } from "@/lib/workspaces/study-timeline-model"
import type { PracticeSessionSummary } from "@/lib/tools/mock-tests/practice-service"

mock.module("server-only", () => ({}))
mock.module("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/workspace/prep",
  useSearchParams: () => new URLSearchParams(),
}))
const { UpNextStrip } = await import("@/components/workspace/up-next-strip")
const { WorkspaceHomeView } = await import(
  "@/components/workspace/workspace-home"
)
import {
  buildExamHorizonSummary,
  computeTrajectoryStats,
  filterTrajectoryPoints,
  formatTrajectoryAxisLabels,
  getDefaultTrajectoryRange,
  mergeAndSortTrajectoryPoints,
  prioritizeReadyTests,
  type HomeReadyTestItem,
  type UnifiedTestTrajectoryPoint,
} from "@/lib/workspaces/workspace-home-cockpit"
import type {
  BaseTopic,
  SubjectWithRelations,
} from "@/types/progressapp/domain"

const NOW = new Date("2026-12-17T10:00:00.000Z")
const NOW_ISO = NOW.toISOString()

function makeTopic(
  id: string,
  name: string,
  learned: boolean,
  revisions = 0,
  practices = 0
): BaseTopic {
  return {
    id,
    name,
    important: true,
    learningStatus: learned,
    revisionCount: revisions,
    practiceCount: practices,
    testCount: 0,
    position: 0,
    learningCompletedAt: learned ? NOW : null,
    lastRevised: null,
    lastPracticed: null,
    nextRevision: null,
    chapterId: `ch-${id}`,
    createdAt: NOW,
    updatedAt: NOW,
  }
}

function makeSubject(
  id: string,
  name: string,
  weightage: number,
  topics: BaseTopic[]
): SubjectWithRelations {
  return {
    id,
    name,
    weightage,
    isRequired: true,
    expectedMarks: null,
    foundationLevel: "Beginner",
    overallProgress: 0,
    learningProgress: 0,
    revisionProgress: 0,
    practiceProgress: 0,
    testProgress: 0,
    position: 0,
    userId: "u-1",
    createdAt: NOW,
    updatedAt: NOW,
    chapterCount: 1,
    topicCount: topics.length,
    chapters: [
      {
        id: `ch-${id}`,
        name: `${name} Core`,
        important: true,
        overallProgress: 0,
        learningProgress: 0,
        revisionProgress: 0,
        practiceProgress: 0,
        testProgress: 0,
        position: 0,
        subjectId: id,
        createdAt: NOW,
        updatedAt: NOW,
        topicCount: topics.length,
        topics,
        testRecords: [],
        subject: null as unknown as SubjectWithRelations,
      },
    ],
    tests: [],
    mockTests: [],
  }
}

const sampleSubjects: SubjectWithRelations[] = [
  makeSubject("subj-1", "Algorithms", 60, [
    makeTopic("t-1", "Graphs", true, 3, 3),
    makeTopic("t-2", "Dynamic Programming", false),
  ]),
  makeSubject("subj-2", "Linear Algebra", 40, [
    makeTopic("t-3", "Eigenvalues", false),
  ]),
]

const exam1 = buildExamHorizonSummary({
  exam: {
    id: "exam-csit",
    title: "GATE CSIT",
    examCode: "CS",
    expectedStartDate: "2027-02-06",
    officialStartAt: null,
    scheduleStatus: "expected",
  },
  rawSubjects: sampleSubjects,
  timeZone: "Asia/Kolkata",
  referenceDateIso: "2026-12-17",
  now: NOW,
})

const exam2 = buildExamHorizonSummary({
  exam: {
    id: "exam-da",
    title: "GATE DA",
    examCode: "DA",
    expectedStartDate: "2027-02-14",
    officialStartAt: null,
    scheduleStatus: "announced",
  },
  rawSubjects: [
    makeSubject("subj-da-1", "Probability", 100, [
      makeTopic("t-da-1", "Bayes", true),
    ]),
  ],
  timeZone: "Asia/Kolkata",
  referenceDateIso: "2026-12-17",
  now: NOW,
})

const sampleTrajectoryPoints: UnifiedTestTrajectoryPoint[] =
  mergeAndSortTrajectoryPoints(
    [
      {
        id: "cbt-old",
        source: "cbt",
        kind: "cbt",
        examId: "exam-csit",
        examTitle: "GATE CSIT",
        subjectTitle: null,
        title: "Old CBT Diagnostic",
        score: 10,
        maxScore: 40,
        percentage: 25,
        dateIso: "2026-10-20T10:00:00.000Z",
        href: "/workspace/prep/assessments/attempts/cbt-old/analysis",
      },
      {
        id: "cbt-recent",
        source: "cbt",
        kind: "cbt",
        examId: "exam-csit",
        examTitle: "GATE CSIT",
        subjectTitle: null,
        title: "GATE CSIT Full Mock #1",
        score: 19.34,
        maxScore: 30,
        percentage: 64.5,
        dateIso: "2026-12-15T10:00:00.000Z",
        href: "/workspace/prep/assessments/attempts/cbt-recent/analysis",
      },
    ],
    [
      {
        id: "log-subj",
        source: "logged",
        kind: "subject",
        examId: "exam-da",
        examTitle: "GATE DA",
        subjectTitle: "Probability",
        title: "Probability Subject Test",
        score: 18,
        maxScore: 20,
        percentage: 90,
        dateIso: "2026-12-08T10:00:00.000Z",
        href: "/workspace/prep/exam-prep/exam-da/subjects/subj-da-1",
      },
      {
        id: "log-ch",
        source: "logged",
        kind: "chapter",
        examId: "exam-csit",
        examTitle: "GATE CSIT",
        subjectTitle: "Algorithms",
        title: "DP Chapter Checkpoint",
        score: 14,
        maxScore: 20,
        percentage: 70,
        dateIso: "2026-12-16T10:00:00.000Z",
        href: "/workspace/prep/exam-prep/exam-csit/subjects/subj-1",
      },
    ]
  )

const sampleReadyTests: HomeReadyTestItem[] = prioritizeReadyTests({
  workspaceSlug: "prep",
  canEdit: true,
  assessments: [
    {
      id: "taken-paper",
      title: "Earlier Full Syllabus Mock",
      durationMinutes: 60,
      totalMarks: 100,
      questionCount: 30,
      isUntaken: false,
    },
    {
      id: "new-mcp-drill",
      title: "AI Weak-Topic Drill",
      durationMinutes: 15,
      totalMarks: 10,
      questionCount: 5,
      isUntaken: true,
    },
  ],
})

const samplePracticeSessions: PracticeSessionSummary[] = [
  {
    id: "ps-1",
    title: "Daily Mixed PYQ Drill",
    note: "Focus on OS scheduling & DP",
    source: "agent",
    status: "active",
    completedCount: 2,
    correctCount: 2,
    totalCount: 10,
    launchUrl: "/workspace/prep/assessments/practice/ps-1",
    createdAt: "2026-12-17T08:00:00.000Z",
    completedAt: null,
  },
]

const sampleStudyTimeline = {
  year: 2026,
  month: 12,
  timeZone: "Asia/Kolkata",
  todayKey: "2026-12-17",
  streaks: { totalActiveDays: 1, currentStreak: 1, maxStreak: 1 },
  countsByDate: { "2026-12-17": 1 },
  examDateKeys: [],
  cells: buildMonthHeatmapGrid(2026, 12, { "2026-12-17": 1 }, []),
  eventsByDate: {},
}

function expectAllLinksClippedRelative(html: string) {
  const anchorMatches = html.match(/<a\b[^>]*>/g) ?? []
  expect(anchorMatches.length).toBeGreaterThan(0)
  for (const tag of anchorMatches) {
    expect(tag).toContain("relative")
    expect(tag).toContain("overflow-hidden")
  }
}

describe("Unified Test Trajectory calculations & client filters", () => {
  test("merges CBT & logged records chronologically, picks default range, filters by time/type/exam, and computes live KPIs", () => {
    expect(sampleTrajectoryPoints.map((p) => p.id)).toEqual([
      "cbt-old",
      "log-subj",
      "cbt-recent",
      "log-ch",
    ])
    expect(getDefaultTrajectoryRange(sampleTrajectoryPoints, NOW_ISO)).toBe(
      "30d"
    )
    expect(
      getDefaultTrajectoryRange([sampleTrajectoryPoints[0]], NOW_ISO)
    ).toBe("all")

    // 7d window keeps tests on Dec 15 & Dec 16; 14d includes Dec 8 logged test
    const last7d = filterTrajectoryPoints(sampleTrajectoryPoints, {
      range: "7d",
      typeFilter: "all",
      examFilter: "all",
      nowIso: NOW_ISO,
    })
    expect(last7d.map((p) => p.id)).toEqual(["cbt-recent", "log-ch"])

    const last14d = filterTrajectoryPoints(sampleTrajectoryPoints, {
      range: "14d",
      typeFilter: "all",
      examFilter: "all",
      nowIso: NOW_ISO,
    })
    expect(last14d.map((p) => p.id)).toEqual([
      "log-subj",
      "cbt-recent",
      "log-ch",
    ])

    // Filter by type: chapter
    const chaptersOnly = filterTrajectoryPoints(sampleTrajectoryPoints, {
      range: "all",
      typeFilter: "chapter",
      examFilter: "all",
      nowIso: NOW_ISO,
    })
    expect(chaptersOnly.map((p) => p.id)).toEqual(["log-ch"])

    // Filter by exam: exam-da
    const examDaOnly = filterTrajectoryPoints(sampleTrajectoryPoints, {
      range: "all",
      typeFilter: "all",
      examFilter: "exam-da",
      nowIso: NOW_ISO,
    })
    expect(examDaOnly.map((p) => p.id)).toEqual(["log-subj"])

    // Live KPI calculation for 30d window: log-subj (90), cbt-recent (64.5), log-ch (70)
    const last30d = filterTrajectoryPoints(sampleTrajectoryPoints, {
      range: "30d",
      typeFilter: "all",
      examFilter: "all",
      nowIso: NOW_ISO,
    })
    expect(computeTrajectoryStats(last30d)).toEqual({
      avgPercent: 75,
      bestPercent: 90,
      totalCount: 3,
      cbtCount: 1,
      loggedCount: 2,
    })

    // Smart X-axis disambiguation: distinct calendar days show date, same calendar day shows HH:mm
    const distinctLabels = formatTrajectoryAxisLabels(
      last30d,
      "Asia/Kolkata"
    )
    expect(distinctLabels).toEqual(["Dec 8", "Dec 15", "Dec 16"])

    const sameDayLabels = formatTrajectoryAxisLabels(
      [
        {
          ...sampleTrajectoryPoints[0],
          id: "same-1",
          dateIso: "2026-12-17T04:45:00.000Z", // 10:15 IST
        },
        {
          ...sampleTrajectoryPoints[1],
          id: "same-2",
          dateIso: "2026-12-17T08:50:00.000Z", // 14:20 IST
        },
        {
          ...sampleTrajectoryPoints[2],
          id: "other-day",
          dateIso: "2026-12-15T10:00:00.000Z", // Dec 15 IST
        },
      ],
      "Asia/Kolkata"
    )
    expect(sameDayLabels).toEqual([
      "Dec 17, 10:15",
      "Dec 17, 14:20",
      "Dec 15",
    ])
  })

  test("buildExamHorizonSummary populates rep counts, touched topics, atTargetCount, and tooltips for Revise and Practice", () => {
    const partialExam = buildExamHorizonSummary({
      exam: {
        id: "exam-partial",
        title: "Partial Stage Exam",
        examCode: null,
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "expected",
      },
      rawSubjects: [
        makeSubject("subj-partial", "Systems", 100, [
          makeTopic("tp-1", "Scheduling", true, 1, 1), // important: true -> target 5
          makeTopic("tp-2", "Memory", false, 0, 0), // important: true -> target 5
        ]),
      ],
      timeZone: "Asia/Kolkata",
      referenceDateIso: "2026-12-19",
      now: new Date("2026-12-18T19:13:00.000Z"),
    })

    const learn = partialExam.stageMetrics.find((m) => m.key === "Learn")!
    const revise = partialExam.stageMetrics.find((m) => m.key === "Revise")!
    const practice = partialExam.stageMetrics.find((m) => m.key === "Practice")!
    const testMetric = partialExam.stageMetrics.find((m) => m.key === "Test")!

    expect(learn.completedCount).toBe(1)
    expect(learn.totalCount).toBe(2)
    expect(learn.caption).toBe("1/2 topics")

    expect(revise.percentage).toBe(10)
    expect(revise.completedCount).toBe(1)
    expect(revise.totalCount).toBe(10)
    expect(revise.secondaryCompletedCount).toBe(1)
    expect(revise.secondaryTotalCount).toBe(2)
    expect(revise.atTargetCount).toBe(0)
    expect(revise.caption).toBe("1/10 reps")
    expect(revise.caption).not.toBe("In progress")
    expect(revise.tooltip).toBe(
      "1 of 10 revision reps done (10%). 1 of 2 topics revised at least once · 0 at full target."
    )

    expect(practice.percentage).toBe(10)
    expect(practice.completedCount).toBe(1)
    expect(practice.totalCount).toBe(10)
    expect(practice.secondaryCompletedCount).toBe(1)
    expect(practice.secondaryTotalCount).toBe(2)
    expect(practice.atTargetCount).toBe(0)
    expect(practice.caption).toBe("1/10 sets")
    expect(practice.caption).not.toBe("In progress")
    expect(practice.tooltip).toBe(
      "1 of 10 practice sets done (10%). 1 of 2 topics practiced at least once · 0 at full target."
    )

    expect(testMetric.secondaryCompletedCount).toBeUndefined()
    expect(testMetric.secondaryTotalCount).toBeUndefined()

    const cardHtml = renderToStaticMarkup(
      <ExamHorizonCard workspaceSlug="prep" exam={partialExam} />
    )
    expect(cardHtml).toContain("1/10")
    expect(cardHtml).toContain("1/2")
    expect(cardHtml).toContain("bg-muted-foreground/30")
    expect(cardHtml).toContain(
      "1 of 10 revision reps done (10%). 1 of 2 topics revised at least once · 0 at full target."
    )
    expect(cardHtml).toContain(
      "1 of 10 practice sets done (10%). 1 of 2 topics practiced at least once · 0 at full target."
    )
    expect(cardHtml).not.toContain("<button")
  })
})

describe("Minimal Workspace Home UI composition & big segmented cards", () => {
  test("renders compact header, stacked Exam Horizon cards, Up next above Study Timeline, Unified Test Trajectory, and full-width Upcoming tests", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          workspace: {
            id: "ws-1",
            userId: "u-1",
            name: "Prep Hub",
            slug: "prep",
            kind: "PERSONAL",
            role: "OWNER",
            timezone: "Asia/Kolkata",
          },
          installations: [],
          hasExamPrep: true,
          hasAssessments: true,
          activeAttempt: null,
          today: "2026-12-17",
          nowIso: NOW_ISO,
          exams: [exam1, exam2],
          trajectoryTests: sampleTrajectoryPoints,
          readyTests: sampleReadyTests,
          activePracticeSessions: samplePracticeSessions,
          studyTimeline: sampleStudyTimeline,
          pendingSubmission: null,
          scheduledTests: [],
          mcpStatus: { activeConnections: 2 },
        }}
      />
    )

    // Minimal compact header & single container (10:00Z = 15:30 IST -> Good afternoon)
    expect(html).toContain(">Good afternoon, Prep</h1>")
    expect(html).toContain(
      "Steady momentum beats cramming. Clear a revision or practice set."
    )
    expect(html).toContain("AI connected · 2")
    expect(html).toContain('href="/workspace/prep/exam-prep"')
    expect(html).not.toContain('aria-label="Exam switcher"')
    expect(html).not.toContain("Recommended next")
    expect(html).not.toContain("Jump into a subject")
    expect(html).not.toContain("AI Study Assistant")

    // Stacked clickable Horizon cards without nested Stage readiness chrome
    expect(html).toContain("GATE CSIT")
    expect(html).toContain("GATE DA")
    expect(html).toContain("51 days left")
    expect(html).toContain("59 days left")
    expect(html).not.toContain("Stage readiness")
    expect(html).toContain("text-brand-cyan-ink")
    expect(html).toContain("bg-brand-cyan")
    expect(html).toContain("bg-brand-neon")
    expect(html).toContain("bg-brand-amber")
    expect(html).toContain("bg-brand-violet")

    // Full-width Unified Test Trajectory big segmented card with bar chart, Avg line, KPI rail
    expect(html).toContain("Test trajectory")
    expect(html).toContain("3 tests")
    expect(html).toContain('aria-label="Time range"')
    expect(html).toContain("Filter by test type")
    expect(html).toContain("All types")
    expect(html).toContain("Filter by exam")
    expect(html).toContain("All exams")
    expect(html).toContain("Best score")
    expect(html).toContain("Tests taken")
    expect(html).toContain("Avg 75%")
    expect(html).toContain("1 CBT · 2 logged")
    expect(html).toContain("DP Chapter Checkpoint") // Latest point auto-selected
    expect(html).toContain("Open subject")

    // Up next strip renders above Study Timeline (active practice sessions + new mocks)
    expect(html).toContain("Up next")
    expect(html).toContain("Practice Room")
    expect(html).toContain("Daily Mixed PYQ Drill")
    expect(html).toContain("2 / 10 solved")
    expect(html).toContain("Resume")
    expect(html).toContain("Agent")
    expect(html).toContain("New Mock")
    expect(html).toContain("AI Weak-Topic Drill")
    expect(html).toContain("5 Qs · 15m · 10 marks")
    expect(html).not.toContain("Earlier Full Syllabus Mock")
    expect(html).not.toContain("Ready to take")
    expect(html.indexOf("GATE DA")).toBeLessThan(html.indexOf("Up next"))
    expect(html.indexOf("Up next")).toBeLessThan(html.indexOf("Study Timeline"))
    expect(html).toContain("Upcoming tests")

    expectAllLinksClippedRelative(html)
  })

  test("UpNextStrip hides when empty, renders single-item bar, and caps combined items at 4", () => {
    expect(
      renderToStaticMarkup(
        <UpNextStrip
          workspaceSlug="prep"
          activePracticeSessions={[]}
          readyTests={[sampleReadyTests[1]]}
          canEdit={true}
        />
      )
    ).toBe("")

    const singleHtml = renderToStaticMarkup(
      <UpNextStrip
        workspaceSlug="prep"
        activePracticeSessions={samplePracticeSessions}
        readyTests={[]}
        canEdit={true}
      />
    )
    expect(singleHtml).toContain("Up next")
    expect(singleHtml).toContain("sm:flex-row sm:items-center sm:justify-between")
    expectAllLinksClippedRelative(singleHtml)

    const cappedHtml = renderToStaticMarkup(
      <UpNextStrip
        workspaceSlug="prep"
        activePracticeSessions={[
          { ...samplePracticeSessions[0], id: "ps-1", title: "Practice 1" },
          { ...samplePracticeSessions[0], id: "ps-2", title: "Practice 2" },
          { ...samplePracticeSessions[0], id: "ps-3", title: "Practice 3" },
        ]}
        readyTests={[
          { ...sampleReadyTests[0], id: "m-1", title: "Mock 1", isUntaken: true },
          { ...sampleReadyTests[0], id: "m-2", title: "Mock 2", isUntaken: true },
        ]}
        canEdit={true}
      />
    )
    expect(cappedHtml).toContain("Practice 1")
    expect(cappedHtml).toContain("Practice 2")
    expect(cappedHtml).toContain("Practice 3")
    expect(cappedHtml).toContain("Mock 1")
    expect(cappedHtml).not.toContain("Mock 2")
    expect(cappedHtml).toContain(">4<")
    expectAllLinksClippedRelative(cappedHtml)
  })

  test("TestTrajectoryCard handles CBT point selection, pending submission, zero-match filter reset, and empty states", () => {
    const selectedCbtHtml = renderToStaticMarkup(
      <TestTrajectoryCard
        workspaceSlug="prep"
        points={sampleTrajectoryPoints}
        examOptions={[
          { id: "exam-csit", title: "GATE CSIT" },
          { id: "exam-da", title: "GATE DA" },
        ]}
        nowIso={NOW_ISO}
        pendingSubmission={{
          id: "pending-1",
          assessmentId: "paper-3",
          title: "Pending Mock",
          submittedAt: "2026-12-17T09:00:00.000Z",
          releaseAt: null,
          processing: null,
        }}
        hasAssessments={true}
        hasExamPrep={true}
        initialSelectedId="cbt-recent"
      />
    )
    expect(selectedCbtHtml).toContain("GATE CSIT Full Mock #1")
    expect(selectedCbtHtml).toContain("19.34 / 30 · 65%")
    expect(selectedCbtHtml).toContain("View analysis")
    expect(selectedCbtHtml).toContain("Pending Mock")
    expectAllLinksClippedRelative(selectedCbtHtml)

    const singleExamCardHtml = renderToStaticMarkup(
      <TestTrajectoryCard
        workspaceSlug="prep"
        points={[{ ...sampleTrajectoryPoints[0], score: 8, percentage: 20 }]}
        examOptions={[{ id: "exam-csit", title: "GATE CSIT" }]}
        nowIso={NOW_ISO}
        pendingSubmission={null}
        hasAssessments={true}
        hasExamPrep={true}
      />
    )
    expect(singleExamCardHtml).not.toContain("Filter by exam")
    expect(singleExamCardHtml).not.toContain("trajectory-avg-line")
    expect(singleExamCardHtml).toContain("1 test")
    expect(singleExamCardHtml).toContain("bg-destructive") // 20% (< 25%) bar uses low-score destructive accent when selected

    const sameDayDisambiguationHtml = renderToStaticMarkup(
      <TestTrajectoryCard
        workspaceSlug="prep"
        points={[
          {
            ...sampleTrajectoryPoints[0],
            id: "sd-1",
            percentage: 2,
            dateIso: "2026-12-17T04:45:00.000Z",
          },
          {
            ...sampleTrajectoryPoints[2],
            id: "sd-2",
            percentage: 80,
            dateIso: "2026-12-17T11:30:00.000Z",
          },
        ]}
        examOptions={[{ id: "exam-csit", title: "GATE CSIT" }]}
        nowIso={NOW_ISO}
        timeZone="Asia/Kolkata"
        pendingSubmission={null}
        hasAssessments={true}
        hasExamPrep={true}
      />
    )
    expect(sameDayDisambiguationHtml).toContain(">Dec 17, 10:15<")
    expect(sameDayDisambiguationHtml).toContain(">Dec 17, 17:00<")
    expect(sameDayDisambiguationHtml).toContain("height:5%") // minimum visible bar height for 2% score
    expect(sameDayDisambiguationHtml).toContain("trajectory-avg-line")

    const emptyTrajectoryHtml = renderToStaticMarkup(
      <TestTrajectoryCard
        workspaceSlug="prep"
        points={[]}
        examOptions={[]}
        nowIso={NOW_ISO}
        pendingSubmission={null}
        hasAssessments={true}
        hasExamPrep={false}
      />
    )
    expect(emptyTrajectoryHtml).toContain("No evaluated or logged tests yet")
    expectAllLinksClippedRelative(emptyTrajectoryHtml)
  })

  test("every Workspace Home component link with NavigationLinkFeedback renders relative overflow-hidden", () => {
    expectAllLinksClippedRelative(
      renderToStaticMarkup(
        <WorkspaceCockpitHeader
          workspaceName="Prep Hub"
          workspaceSlug="prep"
          examCount={0}
          activeConnections={0}
          hasExamPrep={true}
          canEdit={true}
        />
      )
    )

    expectAllLinksClippedRelative(
      renderToStaticMarkup(<ExamHorizonCard workspaceSlug="prep" exam={exam1} />)
    )

    expectAllLinksClippedRelative(
      renderToStaticMarkup(
        <ReadyTestsCard
          workspaceSlug="prep"
          readyTests={sampleReadyTests}
          canEdit={true}
        />
      )
    )

    expectAllLinksClippedRelative(
      renderToStaticMarkup(
        <ReadyTestsCard workspaceSlug="prep" readyTests={[]} canEdit={true} />
      )
    )

    expectAllLinksClippedRelative(
      renderToStaticMarkup(
        <UpcomingTestsCard
          workspaceSlug="prep"
          activeExamId="exam-csit"
          today="2026-12-17"
          scheduledTests={[
            {
              id: "sched-1",
              title: "Topic Quiz",
              scope: "subject",
              status: "scheduled",
              scheduledFor: "2026-12-17",
              durationMinutes: 30,
              totalMarks: 25,
              examId: "exam-csit",
              examTitle: "GATE CSIT",
              subjectId: "subj-1",
              subjectTitle: "Algorithms",
              href: "/workspace/prep/exam-prep/exam-csit/subjects/subj-1?stage=test",
            },
          ]}
        />
      )
    )

    expectAllLinksClippedRelative(
      renderToStaticMarkup(
        <UpcomingTestsCard
          workspaceSlug="prep"
          activeExamId="exam-csit"
          today="2026-12-17"
          scheduledTests={[]}
        />
      )
    )

    expectAllLinksClippedRelative(
      renderToStaticMarkup(
        <WorkspaceHomeView
          data={{
            workspace: {
              id: "ws-1",
              userId: "u-1",
              name: "Prep Hub",
              slug: "prep",
              kind: "PERSONAL",
              role: "OWNER",
              timezone: "Asia/Kolkata",
            },
            installations: [],
            hasExamPrep: false,
            hasAssessments: false,
            activeAttempt: null,
            today: "2026-12-17",
            exams: [],
            trajectoryTests: [],
            readyTests: [],
            scheduledTests: [],
            pendingSubmission: null,
          }}
        />
      )
    )
  })

  test("WorkspaceLoading skeleton exposes accessible status and motion-reduce classes", () => {
    const loadingHtml = renderToStaticMarkup(<WorkspaceLoading />)
    expect(loadingHtml).toContain('role="status"')
    expect(loadingHtml).toContain('aria-busy="true"')
    expect(loadingHtml).toContain("motion-reduce:animate-none")
  })
})
