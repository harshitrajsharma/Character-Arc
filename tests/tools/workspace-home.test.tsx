// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"
import { buildExamHorizonSummary } from "@/lib/workspaces/workspace-home-cockpit"
import type { SubjectWithRelations } from "@/types/progressapp/domain"
import {
  getAssessmentDestination,
  getAssessmentLibraryLinks,
} from "@/components/sidebar/assessment-navigation"
import type { WorkspaceHomeData } from "@/lib/workspaces/workspace-home"
import {
  getLearningDestinations,
  getNavbarDestinations,
  isNavbarDestinationActive,
  resolveNavigationWorkspace,
} from "@/components/navigation/navbar-data"

mock.module("server-only", () => ({}))
const { WorkspaceHomeView } = await import(
  "@/components/workspace/workspace-home"
)

const data: WorkspaceHomeData = {
  workspace: {
    id: "workspace",
    userId: "owner",
    name: "Learning",
    slug: "my space",
    kind: "PERSONAL",
    role: "OWNER",
    timezone: "Asia/Kolkata",
  },
  installations: [],
  hasExamPrep: true,
  hasAssessments: true,
  activeAttempt: null,
  greeting: {
    heading: "Good morning, Learning",
    subtitle:
      "Fresh mind, best retention. Tackle your highest-priority topic first.",
  },
  today: "2026-11-12",
  nowIso: "2026-11-12T06:00:00.000Z",
  scheduledTests: [],
  studyTimeline: null,
  activePracticeSessions: [],
  readyTests: [
    {
      id: "draft",
      title: "Mock Paper #1",
      durationMinutes: 60,
      totalMarks: 60,
      questionCount: 30,
      isUntaken: true,
      href: "/assessments/start/my%20space/draft",
    },
  ],
  trajectoryTests: [
    {
      id: "result",
      source: "cbt",
      kind: "cbt",
      examId: "exam",
      examTitle: "GATE DA",
      subjectTitle: null,
      title: "My completed test",
      score: 0,
      maxScore: 60,
      percentage: 0,
      dateIso: "2026-11-10T00:00:00.000Z",
      href: "/workspace/my%20space/assessments/attempts/result/analysis",
    },
  ],
  pendingSubmission: null,
  mcpStatus: { activeConnections: 0 },
  exams: [
    buildExamHorizonSummary({
      exam: {
        id: "exam",
        title: "GATE DA",
        examCode: "DA",
        expectedStartDate: "2026-12-31",
        officialStartAt: null,
        scheduleStatus: "expected",
      },
      rawSubjects: [
        {
          id: "subject",
          name: "Linear Algebra",
          weightage: 15,
          isRequired: true,
          expectedMarks: null,
          foundationLevel: "Beginner",
          overallProgress: 0,
          learningProgress: 0,
          revisionProgress: 0,
          practiceProgress: 0,
          testProgress: 0,
          position: 0,
          userId: "user",
          createdAt: new Date("2026-11-01T00:00:00.000Z"),
          updatedAt: new Date("2026-11-10T00:00:00.000Z"),
          chapterCount: 1,
          topicCount: 1,
          chapters: [
            {
              id: "chapter",
              name: "Eigenvalues",
              important: true,
              overallProgress: 0,
              learningProgress: 0,
              revisionProgress: 0,
              practiceProgress: 0,
              testProgress: 0,
              position: 0,
              subjectId: "subject",
              createdAt: new Date("2026-11-01T00:00:00.000Z"),
              updatedAt: new Date("2026-11-10T00:00:00.000Z"),
              topicCount: 1,
              topics: [
                {
                  id: "topic-1",
                  name: "Spectral theorem",
                  important: true,
                  learningStatus: true,
                  revisionCount: 0,
                  practiceCount: 0,
                  testCount: 0,
                  position: 0,
                  learningCompletedAt: new Date("2026-11-09T00:00:00.000Z"),
                  lastRevised: null,
                  lastPracticed: null,
                  nextRevision: null,
                  chapterId: "chapter",
                  createdAt: new Date("2026-11-01T00:00:00.000Z"),
                  updatedAt: new Date("2026-11-10T00:00:00.000Z"),
                },
              ],
              testRecords: [],
              subject: null as unknown as SubjectWithRelations,
            },
          ],
          tests: [],
          mockTests: [],
        },
      ],
      timeZone: "Asia/Kolkata",
      referenceDateIso: "2026-11-12",
      now: new Date("2026-11-12T06:00:00.000Z"),
    }),
  ],
}

describe("workspace-first navigation", () => {
  test("has one home and exposes only installed learning destinations", () => {
    expect(getNavbarDestinations("my space").map((item) => item.key)).toEqual([
      "workspace",
      "tools",
    ])
    expect(getNavbarDestinations()[0].href).toBe("/workspace")
    expect(
      getLearningDestinations("my space", []).map((item) => item.key)
    ).toEqual(["workspace"])
    const destinations = getLearningDestinations("my space", [
      "core.exam-prep",
      "core.mock-tests",
    ])
    expect(destinations.map((item) => item.key)).toEqual([
      "workspace",
      "exam-prep",
      "assessments",
    ])
    expect(destinations[1].href).toBe("/workspace/my%20space/exam-prep")
    expect(
      isNavbarDestinationActive(
        "/workspace/my%20space/exam-prep/exam/subjects/subject",
        destinations[1]
      )
    ).toBe(true)
    expect(
      isNavbarDestinationActive(
        "/workspace/my%20space/exam-prep-extra",
        destinations[1]
      )
    ).toBe(false)
    expect(
      isNavbarDestinationActive(
        "/workspace/my%20space/exam-prep",
        destinations[0]
      )
    ).toBe(false)
  })

  test("preserves selected workspace metadata for installation and role filtering", () => {
    const selected = resolveNavigationWorkspace(
      "/workspace/second/assessments",
      [
        { slug: "first", role: "OWNER" },
        { slug: "second", role: "VIEWER" },
      ]
    )
    expect(selected?.role).toBe("VIEWER")
  })

  test("assessment navigation identifies exact tabs and their nested pages", () => {
    const base = "/workspace/my%20space/assessments"
    expect(
      getAssessmentLibraryLinks("my space").map((link) => link.url)
    ).toEqual([
      `${base}/practice`,
      `${base}/questions`,
      `${base}?tab=attempts`,
      `${base}/practice?tab=history`,
    ])
    expect(
      getAssessmentLibraryLinks("my space").map((link) => link.title)
    ).toEqual([
      "Practice room",
      "Question bank",
      "Assessment history",
      "Practice history",
    ])
    expect(
      getAssessmentLibraryLinks("my space", { communityEnabled: true }).map(
        (link) => link.url
      )
    ).toEqual([
      `${base}/practice`,
      `${base}/questions`,
      `${base}?tab=community`,
      `${base}?tab=attempts`,
      `${base}/practice?tab=history`,
    ])
    expect(getAssessmentDestination(base, base, "community")).toBe(
      "assessments"
    )
    expect(
      getAssessmentDestination(base, base, "community", {
        communityEnabled: true,
      })
    ).toBe("community")
    expect(getAssessmentDestination(base, base, "attempts")).toBe("attempts")
    expect(getAssessmentDestination(base, base, "unknown")).toBe("assessments")
    expect(getAssessmentDestination(`${base}/practice`, base, null)).toBe(
      "practice"
    )
    expect(getAssessmentDestination(`${base}/practice`, base, "history")).toBe(
      "practice-history"
    )
    expect(
      getAssessmentDestination(`${base}/practice/session-1`, base, "attempts")
    ).toBe("practice")
    expect(
      getAssessmentDestination(`${base}/practice/session-1`, base, "history")
    ).toBe("practice")
    expect(
      getAssessmentDestination(`${base}/practice-old`, base, null)
    ).toBe("assessments")
    expect(
      getAssessmentDestination(`${base}/questions/q/edit`, base, "community")
    ).toBe("questions")
    expect(
      getAssessmentDestination(`${base}/attempts/a/analysis`, base, null)
    ).toBe("attempts")
    expect(
      getAssessmentDestination(`${base}/questions-paper`, base, null)
    ).toBe("assessments")
    expect(getAssessmentDestination(`${base}-archived`, base, null)).toBeNull()
  })
})

describe("workspace home outcomes", () => {
  test("opens exams and assessment analysis links directly while preserving zero scores", () => {
    const html = renderToStaticMarkup(<WorkspaceHomeView data={data} />)
    expect(html).toContain("/workspace/my%20space/exam-prep/exam")
    expect(html).not.toContain("tab=community")
    expect(html).toContain("/workspace/my%20space/assessments")
    expect(html).toContain("0 / 60")
    expect(html).toContain("0%")
    expect(html).not.toContain("Goals &amp; Paths")
  })

  test("read-only members do not receive create or edit commands", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          exams: [],
          readyTests: [],
          workspace: { ...data.workspace, role: "VIEWER" },
        }}
      />
    )
    expect(html).not.toContain("Create assessment")
    expect(html).not.toContain("New exam")
    expect(html).not.toContain("Create exam")
    expect(html).not.toContain("/assessments/draft/edit")
  })

  test("missing tools have setup guidance instead of dead tool links", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          hasExamPrep: false,
          hasAssessments: false,
          exams: [],
          trajectoryTests: [],
          readyTests: [],
        }}
      />
    )
    expect(html).toContain("Set up your study workspace")
    expect(html).toContain('href="/tools"')
    expect(html).not.toContain('href="/workspace/my%20space/assessments')
    expect(html).not.toContain('href="/workspace/my%20space/exam-prep')
  })

  test("continuation uses an existing attempt and explains the running timer", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          activeAttempt: {
            id: "ongoing",
            assessmentId: "paper",
            assessmentTitle: "Current test",
            startedAt: "2026-11-12T08:00:00.000Z",
            deadlineAt: null,
          },
        }}
      />
    )
    expect(html).toContain('href="/assessments/ongoing"')
    expect(html).toContain("The timer continues")
    expect(html).not.toContain("attempts/new")
    expect(html.indexOf("Current test")).toBeLessThan(
      html.indexOf("49 days left")
    )
  })

  test("a scheduled submission links to its receipt without implying a released result", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          trajectoryTests: [],
          pendingSubmission: {
            id: "pending",
            assessmentId: "paper",
            title: "Submitted paper",
            isShared: false,
            submittedAt: "2026-11-12T09:00:00.000Z",
            releaseAt: "2026-11-13T09:00:00.000Z",
            processing: "scheduled",
          },
        }}
      />
    )
    expect(html).toContain("Result scheduled for release")
    expect(html).toContain("/attempts/pending/analysis")
    expect(html).not.toContain("Review answers")
  })

  test("renders scheduled test for workspace today with dateTime attribute and subjectTestsHref", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          scheduledTests: [
            {
              id: "scheduled",
              title: "Timed algebra review",
              scope: "subject",
              status: "scheduled",
              scheduledFor: data.today,
              durationMinutes: 60,
              totalMarks: 50,
              examId: "exam",
              examTitle: "GATE DA",
              subjectId: "subject",
              subjectTitle: "Linear Algebra",
              href: "/workspace/my%20space/exam-prep/exam/subjects/subject?stage=test",
            },
          ],
        }}
      />
    )
    expect(html).toContain("Today")
    expect(html).toContain("subjects/subject?stage=test")
    expect(html).toMatch(new RegExp(`datetime="${data.today}"`, "i"))
  })

  test("read-only access cannot resume either a pinned or recent attempt", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          workspace: { ...data.workspace, role: "VIEWER" },
          activeAttempt: {
            id: "pinned",
            assessmentId: "paper",
            assessmentTitle: "Pinned test",
            startedAt: "2026-11-12T08:00:00.000Z",
            deadlineAt: null,
          },
        }}
      />
    )
    expect(html).toContain("read-only")
    expect(html).not.toContain('href="/assessments/pinned"')
    expect(html).not.toContain('href="/assessments/active"')
  })
})
