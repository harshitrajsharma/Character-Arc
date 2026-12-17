// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import type {
  ExamOverviewItem,
  QuickFocusSubjectTarget,
} from "@/lib/tools/definitions/exam-prep/repository"

let currentOverview: {
  exams: ExamOverviewItem[]
  quickFocusSubject: QuickFocusSubjectTarget | null
  issue: "data_unavailable" | null
} = {
  exams: [],
  quickFocusSubject: null,
  issue: null,
}

mock.module("server-only", () => ({}))
mock.module("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/workspace/study-prep/exam-prep",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {
    throw new Error("redirect")
  },
  notFound: () => {
    throw new Error("notFound")
  },
}))
mock.module("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    href,
    children,
    className,
    prefetch: _prefetch,
    onNavigate: _onNavigate,
    ...rest
  }: {
    href: string
    children?: React.ReactNode
    className?: string
    prefetch?: boolean
    onNavigate?: unknown
  } & Record<string, unknown>) => (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  ),
}))
mock.module("@/components/navigation/breadcrumb-context", () => ({
  useBreadcrumbIntent: () => ({
    begin: () => 1,
    finish: () => {},
  }),
}))
mock.module("@/components/navigation/navigation-link-feedback", () => ({
  NavigationLinkFeedback: () => null,
}))
mock.module("@/components/settings/settings-provider", () => ({
  useSettings: () => ({
    openSettings: () => {},
  }),
}))
mock.module("@/lib/workspaces/workspace-access", () => ({
  getWorkspaceIdentity: async () => ({
    id: "ws-1",
    userId: "user-1",
    name: "Study Prep",
    slug: "study-prep",
    kind: "PERSONAL",
    role: "OWNER",
    timezone: "UTC",
  }),
  getActiveToolInstallation: async () => ({
    id: "inst-1",
  }),
  requireActiveToolInstallation: async () => ({
    id: "inst-1",
  }),
  getAppShellData: async () => [],
  getAuthorizedActiveToolInstallations: async () => [],
}))
mock.module("@/lib/tools/definitions/exam-prep/repository", () => ({
  getExamsOverview: async () => currentOverview,
  getExamDetail: async () => ({ exam: null, issue: "not_found" }),
}))

const { default: ExamPrepPage } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/exam-prep/(overview)/page"
)

function makeExam(overrides: Partial<ExamOverviewItem> = {}): ExamOverviewItem {
  return {
    id: "exam-1",
    title: "GATE CS 2027",
    summary: "Core syllabus",
    examCode: "GATE-CS",
    expectedStartDate: "2099-02-06",
    officialStartAt: null,
    scheduleStatus: "expected",
    targetMarks: 75,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
    lifecycleStatus: "active",
    progressPercent: 55,
    subjectCount: 3,
    topicCount: 18,
    stageProgress: {
      learning: 80,
      revision: 60,
      practice: 50,
      test: 20,
    },
    lastActivityAt: null,
    ...overrides,
  }
}

describe("ExamPrepPage overview states and responsive CTA", () => {
  test("renders Study Focus Strip, lifecycle groups, and full-width mobile CTA when exams exist", async () => {
    currentOverview = {
      exams: [
        makeExam({ id: "e1", title: "Active Exam", lifecycleStatus: "active" }),
        makeExam({
          id: "e2",
          title: "Fresh Exam",
          lifecycleStatus: "not_started",
          progressPercent: 0,
        }),
        makeExam({
          id: "e3",
          title: "Paused Exam",
          lifecycleStatus: "paused",
          progressPercent: 10,
        }),
        makeExam({
          id: "e4",
          title: "Completed Exam",
          lifecycleStatus: "completed",
          progressPercent: 100,
        }),
      ],
      quickFocusSubject: {
        examId: "e1",
        examTitle: "Active Exam",
        subjectId: "subj-1",
        subjectTitle: "Operating Systems",
        overallProgress: 20,
      },
      issue: null,
    }

    const element = await ExamPrepPage({
      params: Promise.resolve({ workspaceSlug: "study-prep" }),
    })
    const html = renderToStaticMarkup(element)

    expect(html).toContain("w-full sm:w-auto")
    expect(html).toContain("New exam")
    expect(html).toContain("Next exam milestone")
    expect(html).toContain("Active syllabus coverage")
    expect(html).toContain("Quick action")
    expect(html).toContain("Operating Systems")
    expect(html).toContain("Current exams")
    expect(html).toContain("In progress")
    expect(html).toContain("Not started")
    expect(html).toContain("Paused")
    expect(html).toContain("Completed")
  })

  test("omits Study Focus Strip in empty and issue states", async () => {
    currentOverview = { exams: [], quickFocusSubject: null, issue: null }
    const emptyEl = await ExamPrepPage({
      params: Promise.resolve({ workspaceSlug: "study-prep" }),
    })
    const emptyHtml = renderToStaticMarkup(emptyEl)
    expect(emptyHtml).toContain("Start your first exam prep")
    expect(emptyHtml).not.toContain("Next exam milestone")
    expect(emptyHtml).not.toContain("Current exams")

    currentOverview = {
      exams: [],
      quickFocusSubject: null,
      issue: "data_unavailable",
    }
    const issueEl = await ExamPrepPage({
      params: Promise.resolve({ workspaceSlug: "study-prep" }),
    })
    const issueHtml = renderToStaticMarkup(issueEl)
    expect(issueHtml).toContain("Your exams are temporarily unavailable")
    expect(issueHtml).not.toContain("Next exam milestone")
    expect(issueHtml).not.toContain("Current exams")
  })
})
