// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const ASSESSMENT_ID = "55555555-5555-4555-8555-555555555555"
const EXAM_ID = "66666666-6666-4666-8666-666666666666"

mock.module("server-only", () => ({}))
mock.module("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    href,
    children,
    ...props
  }: {
    href: string
    children?: React.ReactNode
  } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
mock.module("next/navigation", () => ({
  useRouter: () => ({
    push: () => {},
    replace: () => {},
    refresh: () => {},
  }),
  usePathname: () => "/workspace/demo-ws",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {
    throw new Error("REDIRECT")
  },
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
}))
mock.module("@/components/navigation/breadcrumb-context", () => ({
  useBreadcrumbIntent: () => ({
    begin: () => 1,
    finish: () => {},
  }),
}))
mock.module("@/components/settings/settings-provider", () => ({
  useSettings: () => ({ openSettings: () => {} }),
}))

const { AssessmentManagementActions } = await import(
  "@/components/tools/mock-tests/dashboard/assessment-management-actions"
)
const { AssessmentOverviewCard } = await import(
  "@/components/tools/mock-tests/detail/assessment-overview-card"
)
const { ExamDetailHeader } = await import(
  "@/components/tools/exam-prep/exam-detail-header"
)
const { MockTestDetailView } = await import(
  "@/components/tools/mock-tests/mock-test-detail-view"
)

const sampleAssessment = {
  id: ASSESSMENT_ID,
  workspaceId: WORKSPACE_ID,
  title: "Full Length Mock Test 1 - Systems and Algorithms",
  summary: "<p>Timed diagnostic.</p>",
  status: "draft" as const,
  revision: 3,
  durationMinutes: 90,
  totalMarks: 100,
  questionCount: 10,
  questionMarks: 100,
  penalty: { minimum: -0.33, maximum: 0 },
  instructions: null,
  passingBenchmark: 40,
  distinctionBenchmark: 75,
  publishedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-10T00:00:00.000Z",
  sections: [],
  unsectioned: { questionCount: 10, marks: 100 },
  visibility: "private" as const,
  allowCloning: false,
  allowAgentAccess: true,
  coverage: {
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
    totalPages: 1,
    unmapped: 0,
  },
}

describe("Assessment detail actions & ExamDetailHeader layout", () => {
  test("AssessmentManagementActions uses any-hover for cards and supports header 3-dots menu", () => {
    const cardHtml = renderToStaticMarkup(
      <AssessmentManagementActions
        workspaceSlug="demo-ws"
        item={{
          id: ASSESSMENT_ID,
          title: sampleAssessment.title,
          revision: 3,
        }}
      />
    )
    expect(cardHtml).toContain("data-assessment-mobile-actions")
    expect(cardHtml).toContain("data-assessment-actions")
    expect(cardHtml).toContain(
      "[@media(not_(any-pointer:fine))]:pointer-events-auto [@media(not_(any-pointer:fine))]:opacity-100"
    )
    expect(cardHtml).not.toContain("any-hover:none")
    expect(cardHtml).not.toContain("[@media(hover:none)]")
    expect(cardHtml).not.toContain("data-assessment-header-actions")

    const headerHtml = renderToStaticMarkup(
      <AssessmentManagementActions
        workspaceSlug="demo-ws"
        item={{
          id: ASSESSMENT_ID,
          title: sampleAssessment.title,
          revision: 3,
        }}
        variant="header"
        onDeleted={() => {}}
      />
    )
    expect(headerHtml).toContain("data-assessment-header-actions")
    expect(headerHtml).toContain(
      `aria-label="Actions for ${sampleAssessment.title}"`
    )
    expect(headerHtml).toContain("size-11 sm:size-9")
    expect(headerHtml).not.toContain("data-assessment-mobile-actions")
    expect(headerHtml).not.toContain("data-assessment-actions")
  })

  test("AssessmentOverviewCard renders header actions only for non-archived writable assessments", () => {
    const emptyActivity = {
      active: null,
      latest: null,
      trend: [],
      evaluatedCount: 0,
    }

    const writableHtml = renderToStaticMarkup(
      <AssessmentOverviewCard
        workspaceSlug="demo-ws"
        assessment={sampleAssessment}
        activity={emptyActivity}
        canWrite
        onOpenShare={() => {}}
        onDeleted={() => {}}
      />
    )
    expect(writableHtml).toContain("data-assessment-header-actions")
    expect(writableHtml).toContain(
      `aria-label="Actions for ${sampleAssessment.title}"`
    )
    expect(writableHtml.indexOf('id="assessment-title"')).toBeLessThan(
      writableHtml.indexOf("data-assessment-header-actions")
    )

    const readonlyHtml = renderToStaticMarkup(
      <AssessmentOverviewCard
        workspaceSlug="demo-ws"
        assessment={sampleAssessment}
        activity={emptyActivity}
        canWrite={false}
        onOpenShare={() => {}}
      />
    )
    expect(readonlyHtml).not.toContain("data-assessment-header-actions")

    const archivedHtml = renderToStaticMarkup(
      <AssessmentOverviewCard
        workspaceSlug="demo-ws"
        assessment={{ ...sampleAssessment, status: "archived" }}
        activity={emptyActivity}
        canWrite
        onOpenShare={() => {}}
      />
    )
    expect(archivedHtml).not.toContain("data-assessment-header-actions")

    const detailHtml = renderToStaticMarkup(
      <MockTestDetailView
        workspaceSlug="demo-ws"
        assessment={sampleAssessment}
        activity={emptyActivity}
        history={null}
        canWrite
      />
    )
    expect(detailHtml).toContain("data-assessment-header-actions")
    expect(detailHtml).toContain(
      `aria-label="Actions for ${sampleAssessment.title}"`
    )
  })

  test("ExamDetailHeader stacks target date and View details on the right while preserving countdown layout", () => {
    const longTitle =
      "Graduate Aptitude Test in Engineering Computer Science and Information Technology 2027"

    const estimatedHtml = renderToStaticMarkup(
      <ExamDetailHeader
        workspaceSlug="demo-ws"
        exam={{
          id: EXAM_ID,
          title: longTitle,
          summary: "Comprehensive prep",
          expectedStartDate: "2027-02-07",
          officialStartAt: null,
          scheduleStatus: "expected",
          targetMarks: 80,
          examCode: "GATE-CS",
          conductingBody: "IIT",
          durationMinutes: 180,
          totalMarks: 100,
          officialUrl: null,
          scoringRules: null,
        }}
      />
    )

    expect(estimatedHtml).toContain("lg:grid-cols-[minmax(0,1fr)_17rem]")
    expect(estimatedHtml).toContain(
      "flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2 sm:flex-nowrap"
    )
    expect(estimatedHtml).toContain(
      "flex min-w-[8rem] flex-1 items-start gap-2.5 sm:min-w-0"
    )
    expect(estimatedHtml).toContain("wrap-break-word")
    expect(estimatedHtml).toContain(
      "ml-auto flex shrink-0 flex-col items-end gap-0.5 text-xs text-muted-foreground sm:text-sm"
    )
    expect(estimatedHtml).toContain('aria-label="Update actual date"')
    expect(estimatedHtml).toContain("Estimated")
    expect(estimatedHtml).toContain("px-1.5 font-semibold whitespace-nowrap")
    expect(estimatedHtml).toContain("View details")

    const titleIdx = estimatedHtml.indexOf(longTitle)
    const dateIdx = estimatedHtml.indexOf("Target date ")
    const detailsIdx = estimatedHtml.indexOf("View details")
    expect(titleIdx).toBeGreaterThan(-1)
    expect(dateIdx).toBeGreaterThan(titleIdx)
    expect(detailsIdx).toBeGreaterThan(dateIdx)

    const confirmedHtml = renderToStaticMarkup(
      <ExamDetailHeader
        workspaceSlug="demo-ws"
        exam={{
          id: EXAM_ID,
          title: "Short Exam",
          summary: null,
          expectedStartDate: "2027-02-07",
          officialStartAt: "2027-02-07T04:00:00.000Z",
          scheduleStatus: "confirmed",
          targetMarks: null,
          examCode: null,
          conductingBody: null,
          durationMinutes: null,
          totalMarks: null,
          officialUrl: null,
          scoringRules: null,
        }}
      />
    )
    expect(confirmedHtml).not.toContain("Estimated")
    expect(confirmedHtml).toContain("View details")
  })
})
