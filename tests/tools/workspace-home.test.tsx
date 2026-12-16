// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"
import { WorkspaceHomeView } from "@/components/workspace/workspace-home"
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

const result = {
  id: "result",
  title: "My completed test",
  status: "evaluated",
  score: 0,
  maxScore: 60,
  startedAt: "2026-11-10T00:00:00.000Z",
} as const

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
  today: "2026-11-12",
  scheduledTests: [],
  latestResult: result,
  pendingSubmission: null,
  exams: [
    {
      id: "exam",
      title: "GATE DA",
      code: "DA",
      subjects: [{ id: "subject", title: "Linear Algebra" }],
    },
  ],
  papers: [
    {
      id: "draft",
      title: "My draft",
      status: "DRAFT",
      questionCount: 30,
      durationMinutes: 90,
    },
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
    ).toEqual([`${base}/questions`, `${base}?tab=attempts`])
    expect(
      getAssessmentLibraryLinks("my space", { communityEnabled: true }).map(
        (link) => link.url
      )
    ).toEqual([
      `${base}/questions`,
      `${base}?tab=community`,
      `${base}?tab=attempts`,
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
  test("opens subjects and draft builders directly while preserving zero scores", () => {
    const html = renderToStaticMarkup(<WorkspaceHomeView data={data} />)
    expect(html).toContain(
      "/workspace/my%20space/exam-prep/exam/subjects/subject"
    )
    expect(html).toContain("subjects/subject?stage=test")
    expect(html).toContain("/workspace/my%20space/assessments/draft/edit")
    expect(html).not.toContain("tab=community")
    expect(html).toContain("tab=attempts")
    expect(html).toContain("0 / 60")
    expect(html).not.toContain("Today")
    expect(html).not.toContain("Goals &amp; Paths")
  })

  test("read-only members do not receive create or edit commands", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{ ...data, workspace: { ...data.workspace, role: "VIEWER" } }}
      />
    )
    expect(html).not.toContain("Create assessment")
    expect(html).not.toContain("New exam")
    expect(html).not.toContain("/assessments/draft/edit")
    expect(html).toContain("/assessments/draft")
  })

  test("missing tools have setup guidance instead of dead tool links", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          hasExamPrep: false,
          hasAssessments: false,
          exams: [],
          papers: [],
          latestResult: null,
        }}
      />
    )
    expect(html).toContain("Open your learning features")
    expect(html).toContain('href="/tools"')
    expect(html).not.toContain('href="/workspace/my%20space/assessments')
    expect(html).not.toContain('href="/workspace/my%20space/exam-prep')
  })

  test("continuation uses an existing attempt and explains the running timer", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          activeAttempt: { id: "ongoing", title: "Current test" },
        }}
      />
    )
    expect(html).toContain('href="/assessments/ongoing"')
    expect(html).toContain("The timer continues")
    expect(html).not.toContain("attempts/new")
    expect(html.indexOf("Current test")).toBeLessThan(
      html.indexOf("Study plans")
    )
  })

  test("a scheduled submission links to its receipt without implying a released result", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          latestResult: null,
          pendingSubmission: {
            id: "pending",
            title: "Submitted paper",
            processing: "scheduled",
          },
        }}
      />
    )
    expect(html).toContain("Result scheduled for release")
    expect(html).toContain("/attempts/pending/analysis")
    expect(html).not.toContain("Review answers")
  })

  test("places a test scheduled for the workspace's today before ordinary study", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          scheduledTests: [
            {
              id: "scheduled",
              title: "Timed algebra review",
              scheduledFor: data.today,
              examId: "exam",
              subject: { id: "subject", title: "Linear Algebra" },
            },
          ],
        }}
      />
    )
    expect(html).toContain("Scheduled for today")
    expect(html).toContain("Open subject tests")
    expect(html).toMatch(new RegExp(`datetime="${data.today}"`, "i"))
    expect(html).not.toContain("Study focus")
  })

  test("read-only access cannot resume either a pinned or recent attempt", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          ...data,
          workspace: { ...data.workspace, role: "VIEWER" },
          activeAttempt: { id: "pinned", title: "Pinned test" },
        }}
      />
    )
    expect(html).toContain("read-only")
    expect(html).not.toContain('href="/assessments/pinned"')
    expect(html).not.toContain('href="/assessments/active"')
  })
})
