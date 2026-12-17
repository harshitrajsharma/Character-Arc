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
}))
mock.module("@/components/ui/dialog", () => ({
  Dialog: ({
    open,
    children,
  }: {
    open?: boolean
    children?: React.ReactNode
  }) => (open ? <div data-dialog-root="">{children}</div> : null),
  DialogContent: ({
    children,
    showCloseButton = true,
    className,
    ...props
  }: {
    children?: React.ReactNode
    showCloseButton?: boolean
    className?: string
  } & Record<string, unknown>) => (
    <div
      role="dialog"
      data-show-close={String(showCloseButton)}
      className={className}
      {...props}
    >
      {showCloseButton ? <button type="button" aria-label="Close" /> : null}
      {children}
    </div>
  ),
  DialogHeader: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
  DialogTitle: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <h2 className={className}>{children}</h2>
  ),
  DialogDescription: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <p className={className}>{children}</p>
  ),
  DialogBody: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
  DialogFooter: ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}))

const { AttemptSubmissionDialog } = await import(
  "@/components/tools/mock-tests/attempt-submission-dialog"
)
const {
  SubmissionStatus,
  computeNextReceiptPollDelay,
  formatReceiptTimestamp,
} = await import("@/components/tools/mock-tests/submission-status")
const { SubmissionReceiptView } = await import(
  "@/components/tools/mock-tests/submission-receipt-view"
)

const BASE_STATS = {
  answered: 2,
  answeredAndMarked: 1,
  markedForReview: 1,
  notAnswered: 1,
  notVisited: 1,
}

function renderDialog(
  overrides: Partial<React.ComponentProps<typeof AttemptSubmissionDialog>> = {}
) {
  return renderToStaticMarkup(
    <AttemptSubmissionDialog
      open
      onOpenChange={() => {}}
      assessmentTitle="GATE CS Full Mock 2027 — Operating Systems"
      totalQuestions={6}
      stats={BASE_STATS}
      deadlineAt="2026-12-15T18:30:00.000Z"
      serverNow="2026-12-15T18:00:00.000Z"
      deadlineReached={false}
      submitting={false}
      submitPhase="idle"
      confirmingSubmission={false}
      needsReload={false}
      hasRevisionConflict={false}
      submissionIssue={null}
      pendingSyncCount={0}
      isOnline
      onSubmit={() => {}}
      onReloadAttempt={() => {}}
      onDiscardDraftAndReload={() => {}}
      {...overrides}
    />
  )
}

describe("AttemptSubmissionDialog presentation and states", () => {
  test("displays assessment identity, timer, separated 5-category counts, and preserves Submit Test", () => {
    const html = renderDialog()
    expect(html).toContain("GATE CS Full Mock 2027 — Operating Systems")
    expect(html).toContain("30:00")
    expect(html).toContain("3 of 6 answered (50%)")
    expect(html).toContain("Answered &amp; Marked")
    expect(html).toContain("Marked (No Answer)")
    expect(html).toContain("will be evaluated")
    expect(html).toContain("Resume Test")
    expect(html).toContain("Submit Test")
    expect(html).toContain('data-show-close="true"')
  })

  test("distinguishes syncing_answers and confirming_submission without premature scorecard messaging", () => {
    const syncingHtml = renderDialog({
      submitting: true,
      submitPhase: "syncing_answers",
      pendingSyncCount: 2,
    })
    expect(syncingHtml).toContain("Saving Answers...")
    expect(syncingHtml).toContain("Saving your latest response changes...")
    expect(syncingHtml).toContain("2 pending")
    expect(syncingHtml).toContain('data-show-close="false"')
    expect(syncingHtml).not.toContain("Generating diagnostic scorecard")

    const confirmingHtml = renderDialog({
      submitting: true,
      submitPhase: "confirming_submission",
      confirmingSubmission: true,
    })
    expect(confirmingHtml).toContain("Submitting Exam...")
    expect(confirmingHtml).toContain("Confirming submission receipt...")
    expect(confirmingHtml).toContain('aria-busy="true"')
    expect(confirmingHtml).toContain('data-show-close="false"')
  })

  test("locks dismissal and clarifies deadline submission when time expires", () => {
    const html = renderDialog({
      deadlineReached: true,
      submitting: true,
      submitPhase: "confirming_submission",
    })
    expect(html).toContain("Time limit reached")
    expect(html).toContain("Submitting automatically on deadline")
    expect(html).toContain("00:00 · Time up")
    expect(html).toContain('data-show-close="false"')
  })

  test("surfaces revision conflict, offline sync warning, and retry/reload recovery", () => {
    const offlineHtml = renderDialog({
      pendingSyncCount: 1,
      isOnline: false,
    })
    expect(offlineHtml).toContain("You appear offline with 1 unsaved change")

    const conflictHtml = renderDialog({
      hasRevisionConflict: true,
      needsReload: true,
      confirmingSubmission: true,
      submissionIssue:
        "Another session saved newer answers. Your draft is still on this device.",
    })
    expect(conflictHtml).toContain("Reload saved attempt")
    expect(conflictHtml).toContain("Use server answers")
    expect(conflictHtml).toContain("Retry submission")
    expect(conflictHtml).toContain('role="alert"')

    const expiredConflictHtml = renderDialog({
      hasRevisionConflict: true,
      deadlineReached: true,
      needsReload: true,
      submissionIssue: "Attempt closed on server.",
    })
    expect(expiredConflictHtml).toContain("Reload saved attempt")
    expect(expiredConflictHtml).not.toContain("Use server answers")
  })

  test("surfaces unsaved selection notice with 1-click Save Q#N & Continue and Submit Without Saving Q#N unless deadline expired", () => {
    const unsavedHtml = renderDialog({
      unsavedQuestion: { questionNumber: 2, hasAnswer: true },
      onSaveUnsavedQuestion: () => {},
    })
    expect(unsavedHtml).toContain("data-unsaved-submit-warning")
    expect(unsavedHtml).toContain(
      "You have an unsaved selection on Question #2 that will not be counted unless saved."
    )
    expect(unsavedHtml).toContain("Save Q#2 &amp; Continue")
    expect(unsavedHtml).toContain("Submit Without Saving Q#2")

    const expiredUnsavedHtml = renderDialog({
      deadlineReached: true,
      submitting: true,
      submitPhase: "confirming_submission",
      unsavedQuestion: { questionNumber: 2, hasAnswer: true },
      onSaveUnsavedQuestion: () => {},
    })
    expect(expiredUnsavedHtml).not.toContain("data-unsaved-submit-warning")
    expect(expiredUnsavedHtml).not.toContain("Submit Without Saving")
  })

  test("removes legacy square colors and premature full-screen overlay from AttemptPlayer", () => {
    const playerSource = readFileSync(
      path.join(
        process.cwd(),
        "components/tools/mock-tests/attempt-player.tsx"
      ),
      "utf8"
    )
    expect(playerSource).not.toContain("Generating diagnostic scorecard")
    expect(playerSource).not.toContain("Confirm Exam Submission")
    expect(playerSource).toContain("<AttemptSubmissionDialog")
  })
})

describe("SubmissionReceiptView, SubmissionStatus, and polling rules", () => {
  test("renders all 5 canonical processing states cleanly without internal worker jargon", () => {
    const states = [
      ["queued", "Queued for evaluation"],
      ["grading", "Evaluation in progress"],
      ["scheduled", "Scheduled release"],
      ["failed", "Answers saved — scoring needs attention"],
      ["available", "Results are available"],
    ] as const

    for (const [state, expectedText] of states) {
      const html = renderToStaticMarkup(
        <SubmissionReceiptView
          attemptId="00000000-0000-4000-8000-000000000101"
          title="All-India Mock Series #04"
          submittedAt="2026-12-15T14:20:00.000Z"
          initialProcessing={state}
          releaseAt="2026-12-24T12:30:00.000Z"
          isShared={state === "queued"}
          paperHref="/workspace/gate-prep/assessments/00000000-0000-4000-8000-000000000201"
          allAssessmentsHref="/workspace/gate-prep/assessments"
          subjectReturnHref="/workspace/gate-prep/exam-prep/e1/subjects/s1?stage=test"
        />
      )
      expect(html).toContain(expectedText)
      expect(html).toContain("All-India Mock Series #04")
      expect(html).toContain("Back to Subject tests")
      expect(html).not.toMatch(/\bworker\b/i)
      if (state === "queued") expect(html).toContain("Shared Assessment")
      if (state === "scheduled") {
        expect(html).toContain('dateTime="2026-12-24T12:30:00.000Z"')
        expect(html).toContain("Scheduled release:")
      }
    }
  })

  test("preserves returnTo links cleanly across receipt navigation", () => {
    const html = renderToStaticMarkup(
      <SubmissionReceiptView
        attemptId="00000000-0000-4000-8000-000000000102"
        title="Algorithms Chapter Quiz"
        submittedAt="2026-12-15T14:20:00.000Z"
        initialProcessing="queued"
        releaseAt={null}
        isShared={false}
        paperHref="/workspace/gate-prep/assessments/paper-1"
        allAssessmentsHref="/workspace/gate-prep/assessments"
        subjectReturnHref="/workspace/gate-prep/exam-prep/e1/subjects/s1?stage=test"
      />
    )
    expect(html).toContain(
      'href="/workspace/gate-prep/exam-prep/e1/subjects/s1?stage=test"'
    )
    expect(html).toContain(
      'href="/workspace/gate-prep/assessments/paper-1?returnTo=%2Fworkspace%2Fgate-prep%2Fexam-prep%2Fe1%2Fsubjects%2Fs1%3Fstage%3Dtest"'
    )

    const analysisSource = readFileSync(
      path.join(
        process.cwd(),
        "app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/page.tsx"
      ),
      "utf8"
    )
    expect(analysisSource.indexOf("resolveSubjectTestsReturn")).toBeLessThan(
      analysisSource.indexOf("if (!analysis)")
    )
  })

  test("formats receipt and release timestamps with explicit timezone awareness", () => {
    const formattedIst = formatReceiptTimestamp(
      "2026-12-24T12:30:00.000Z",
      "Asia/Kolkata"
    )
    expect(formattedIst).toContain("24 Dec 2026")
    expect(formattedIst).toContain("IST")

    const formattedUtc = formatReceiptTimestamp(
      "2026-12-24T12:30:00.000Z",
      "UTC"
    )
    expect(formattedUtc).toContain("UTC")
    expect(formatReceiptTimestamp("invalid-date", "UTC")).toBe("")
  })

  test("computes bounded free-tier polling intervals cleanly without busy-wait or terminal polling", () => {
    expect(
      computeNextReceiptPollDelay({
        state: "available",
        currentWaitMs: 1_800,
      })
    ).toBeNull()
    expect(
      computeNextReceiptPollDelay({
        state: "failed",
        currentWaitMs: 1_800,
      })
    ).toBeNull()

    expect(
      computeNextReceiptPollDelay({
        state: "queued",
        currentWaitMs: 1_800,
      })
    ).toBe(1_800)
    expect(
      computeNextReceiptPollDelay({
        state: "grading",
        currentWaitMs: 25_000,
      })
    ).toBe(12_000)

    const nowMs = Date.parse("2026-12-15T10:00:00.000Z")
    // Distant release (> 15 min): sleeps in 15-minute (900,000 ms) chunks
    expect(
      computeNextReceiptPollDelay({
        state: "scheduled",
        releaseAt: "2026-12-16T10:00:00.000Z",
        currentWaitMs: 1_800,
        nowMs,
      })
    ).toBe(900_000)
    // Near release (<= 15 min, > 1.5s): wakes near exact scheduled release time
    expect(
      computeNextReceiptPollDelay({
        state: "scheduled",
        releaseAt: "2026-12-15T10:02:00.000Z",
        currentWaitMs: 1_800,
        nowMs,
      })
    ).toBe(120_000)
    // Past release: falls back to bounded adaptive polling
    expect(
      computeNextReceiptPollDelay({
        state: "scheduled",
        releaseAt: "2026-12-15T09:59:50.000Z",
        currentWaitMs: 3_300,
        nowMs,
      })
    ).toBe(3_300)
  })

  test("standalone SubmissionStatus renders accessible live region and button text", () => {
    const html = renderToStaticMarkup(
      <SubmissionStatus attemptId="a1" initialState="grading" />
    )
    expect(html).toContain('role="status"')
    expect(html).toContain("Check result")
  })
})
