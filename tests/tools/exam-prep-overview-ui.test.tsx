// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import type { ExamOverviewItem } from "@/lib/tools/definitions/exam-prep/repository"
import { buildStudyFocusSummary } from "@/lib/tools/exam-prep/overview"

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

const { ExamListRow } = await import(
  "@/components/tools/exam-prep/exam-list-row"
)
const { StudyFocusStrip } = await import(
  "@/components/tools/exam-prep/study-focus-strip"
)
const { default: ExamPrepLoading } = await import(
  "@/app/(app)/workspace/[workspaceSlug]/exam-prep/(overview)/loading"
)

function makeExamItem(
  overrides: Partial<ExamOverviewItem> = {}
): ExamOverviewItem {
  return {
    id: "exam-1",
    title: "GATE Computer Science 2027",
    summary: "Core computer science syllabus and spaced revision plan.",
    examCode: "GATE-CS",
    expectedStartDate: "2027-02-06",
    officialStartAt: null,
    scheduleStatus: "expected",
    targetMarks: 75,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
    lifecycleStatus: "active",
    progressPercent: 45,
    subjectCount: 4,
    topicCount: 32,
    stageProgress: {
      learning: 80,
      revision: 50,
      practice: 30,
      test: 20,
    },
    lastActivityAt: null,
    ...overrides,
  }
}

describe("ExamListRow, StudyFocusStrip, and loading skeleton", () => {
  test("renders progress bar, countdown pill tones, syllabus counts, and 4-stage stats cleanly", () => {
    const html = renderToStaticMarkup(
      <ExamListRow
        workspaceSlug="study-prep"
        exam={makeExamItem()}
        referenceDateIso="2026-12-17"
        timeZone="UTC"
      />
    )

    expect(html).toContain("GATE Computer Science 2027")
    expect(html).toContain("4 subjects · 32 topics")
    expect(html).toContain("Feb 6, 2027")
    expect(html).toContain("51d left")
    expect(html).toContain("bg-brand-violet-soft text-brand-violet-ink")
    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-valuenow="45"')
    expect(html).toContain("bg-brand-violet")
    expect(html).toContain("45%")
    expect(html).toContain("80%")
    expect(html).toContain("50%")
    expect(html).toContain("30%")
    expect(html).toContain("20%")
    expect(html).toContain("grid-cols-4")
    expect(html).toContain("Open actions for GATE Computer Science 2027")
    // Trailing arrow was removed next to the action button
    expect(html).not.toContain("lucide-arrow-right")
  })

  test("switches countdown and completion colors appropriately for <=30d, Today, Past, missing date, and 100%", () => {
    const soonHtml = renderToStaticMarkup(
      <ExamListRow
        workspaceSlug="study-prep"
        exam={makeExamItem({ expectedStartDate: "2027-01-05" })}
        referenceDateIso="2026-12-17"
        timeZone="UTC"
      />
    )
    expect(soonHtml).toContain("19d left")
    expect(soonHtml).toContain("bg-brand-amber-soft text-brand-amber-ink")

    const todayHtml = renderToStaticMarkup(
      <ExamListRow
        workspaceSlug="study-prep"
        exam={makeExamItem({
          officialStartAt: "2026-12-17T08:00:00.000Z",
          scheduleStatus: "confirmed",
        })}
        referenceDateIso="2026-12-17"
        timeZone="UTC"
      />
    )
    expect(todayHtml).toContain("Today")
    expect(todayHtml).toContain("bg-brand-amber-soft text-brand-amber-ink")

    const pastCompletedHtml = renderToStaticMarkup(
      <ExamListRow
        workspaceSlug="study-prep"
        exam={makeExamItem({
          expectedStartDate: "2026-12-01",
          progressPercent: 100,
          lifecycleStatus: "completed",
        })}
        referenceDateIso="2026-12-17"
        timeZone="UTC"
      />
    )
    expect(pastCompletedHtml).toContain("Past")
    expect(pastCompletedHtml).toContain("bg-muted text-muted-foreground")
    expect(pastCompletedHtml).toContain("bg-success text-success-foreground")
    expect(pastCompletedHtml).toContain("bg-success")
    expect(pastCompletedHtml).toContain("100%")

    const noDateHtml = renderToStaticMarkup(
      <ExamListRow
        workspaceSlug="study-prep"
        exam={makeExamItem({
          expectedStartDate: null,
          officialStartAt: null,
        })}
        referenceDateIso="2026-12-17"
        timeZone="UTC"
      />
    )
    expect(noDateHtml).toContain("No date set")
    expect(noDateHtml).not.toContain("d left")
  })

  test("StudyFocusStrip renders 3 responsive cards with subject quick action and exam fallback", () => {
    const exam = makeExamItem()
    const summaryWithSubject = buildStudyFocusSummary(
      [exam],
      {
        examId: exam.id,
        examTitle: exam.title,
        subjectId: "subj-os",
        subjectTitle: "Operating Systems",
        overallProgress: 15,
      },
      { referenceDateIso: "2026-12-17", timeZone: "UTC" }
    )

    const stripHtml = renderToStaticMarkup(
      <StudyFocusStrip workspaceSlug="study-prep" summary={summaryWithSubject} />
    )
    expect(stripHtml).toContain("sm:grid-cols-3")
    expect(stripHtml).toContain("overflow-x-auto")
    expect(stripHtml).toContain("min-w-[230px]")
    expect(stripHtml).toContain("Next exam milestone")
    expect(stripHtml).toContain("51d left")
    expect(stripHtml).toContain("Feb 6, 2027 · Expected")
    expect(stripHtml).toContain("Active syllabus coverage")
    expect(stripHtml).toContain("45%")
    expect(stripHtml).toContain("4 subjects · 32 topics")
    expect(stripHtml).toContain("bg-brand-violet")
    expect(stripHtml).toContain("Quick action")
    expect(stripHtml).toContain("Operating Systems")
    expect(stripHtml).toContain(
      'href="/workspace/study-prep/exam-prep/exam-1/subjects/subj-os"'
    )
    expect(stripHtml).toContain("Open")

    const summaryFallback = buildStudyFocusSummary(
      [makeExamItem({ subjectCount: 0, topicCount: 0, progressPercent: 0 })],
      null,
      { referenceDateIso: "2026-12-17", timeZone: "UTC" }
    )
    const fallbackHtml = renderToStaticMarkup(
      <StudyFocusStrip workspaceSlug="study-prep" summary={summaryFallback} />
    )
    expect(fallbackHtml).toContain(
      'href="/workspace/study-prep/exam-prep/exam-1"'
    )
  })

  test("ExamPrepLoading renders reduced-motion-safe Focus Strip and row skeletons", () => {
    const html = renderToStaticMarkup(<ExamPrepLoading />)

    expect(html).toContain('aria-busy="true"')
    expect(html).toContain("Loading Exam Prep")
    expect(html).toContain("motion-reduce:animate-none")
    expect(html).toContain("sm:grid-cols-3")
    expect(html).toContain("grid-cols-4")
  })
})
