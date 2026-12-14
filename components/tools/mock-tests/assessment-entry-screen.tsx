"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button, buttonVariants } from "@/components/ui/button"
import { ExamRoomHeader } from "./exam-room-header"
import {
  AssessmentInstructions,
  type AssessmentEntryPaper,
} from "./assessment-instructions"
import { useAssessmentDisplay } from "./attempt-display-notice"
import {
  canUseAssessmentDisplayNow,
  MIN_ASSESSMENT_HEIGHT,
  MIN_ASSESSMENT_WIDTH,
} from "@/lib/tools/mock-tests/attempt-display"
import { withSubjectReturn } from "@/lib/tools/exam-prep/assessment-study-context"
import { createIdempotencyKey } from "@/lib/forms/idempotency-key"
import { createAttemptAction } from "@/lib/tools/mock-tests/actions/attempt-actions"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export function AssessmentEntryScreen({
  paper,
  workspaceSlug,
  assessmentId,
  community,
  testRun,
  backHref,
  returnTo,
}: {
  paper: AssessmentEntryPaper
  workspaceSlug: string
  assessmentId: string
  community: boolean
  testRun: boolean
  backHref: string
  returnTo?: string
}) {
  const router = useRouter()
  const supported = useAssessmentDisplay()
  const [showInstructions, setShowInstructions] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()
  const [idempotencyKey] = useState(createIdempotencyKey)
  const heading = useRef<HTMLHeadingElement>(null)
  const startLabel = testRun ? "Start test run" : "Start assessment"

  useEffect(() => {
    heading.current?.focus()
  }, [showInstructions])

  function startAssessment() {
    if (!accepted || pending || !canUseAssessmentDisplayNow()) return
    setError("")
    startTransition(async () => {
      try {
        const attempt = await createAttemptAction({
          workspaceSlug,
          assessmentId,
          community,
          idempotencyKey,
          instructionsAccepted: true,
        })
        router.replace(
          withSubjectReturn(
            workspaceRoutes.mockTests.attempt(workspaceSlug, attempt.attemptId),
            returnTo
          )
        )
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message
            : "Couldn’t start the assessment."
        )
      }
    })
  }

  return (
    <main
      aria-labelledby="entry-heading"
      className="cbt-exam-root light fixed inset-0 z-50 flex flex-col overflow-hidden bg-card text-foreground"
      data-cbt-theme="light"
      data-theme="light"
    >
      {showInstructions ? (
        <>
          <ExamRoomHeader title={paper.title} />
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-5xl px-5 py-5 sm:px-8">
              <h2
                id="entry-heading"
                ref={heading}
                tabIndex={-1}
                className="mb-4 border-b border-border pb-2 text-lg font-semibold"
              >
                Assessment instructions
              </h2>
              {(testRun || paper.durationMinutes !== null) && (
                <div className="mb-4 border-l-4 border-(--cbt-accent) bg-(--cbt-palette) px-3 py-2 text-sm">
                  {testRun && (
                    <p>
                      This test run uses the published paper and adds an attempt
                      to your history.
                    </p>
                  )}
                  {paper.durationMinutes !== null && (
                    <p>
                      The timer starts when you select{" "}
                      <strong>{startLabel}</strong>.
                    </p>
                  )}
                </div>
              )}
              <AssessmentInstructions paper={paper} />
            </div>
          </div>
          <footer className="shrink-0 border-t border-border bg-muted">
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-8">
              <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm">
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={accepted}
                    disabled={pending}
                    onChange={(event) => setAccepted(event.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-(--cbt-accent)"
                  />
                  <span>
                    I’ve read and understood the instructions and I’m ready to
                    start.
                  </span>
                </label>
                {supported === false && (
                  <p role="status">
                    Use a screen at least {MIN_ASSESSMENT_WIDTH} ×{" "}
                    {MIN_ASSESSMENT_HEIGHT} pixels to start.
                  </p>
                )}
                {error && (
                  <p role="alert" className="text-destructive">
                    {error}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="h-10 rounded-none bg-card"
                  disabled={pending}
                  onClick={() => {
                    setAccepted(false)
                    setError("")
                    setShowInstructions(false)
                  }}
                >
                  Back
                </Button>
                <Button
                  className="h-10 rounded-none bg-(--cbt-accent) text-white hover:bg-sky-800"
                  disabled={!accepted || pending || supported !== true}
                  onClick={startAssessment}
                >
                  {pending ? "Starting…" : startLabel}
                </Button>
              </div>
            </div>
          </footer>
        </>
      ) : (
        <>
          <header className="border-b border-(--cbt-accent) bg-(--cbt-toolbar) px-6 py-5 text-slate-50 sm:px-10">
            {paper.candidateName && (
              <p className="text-xs font-medium tracking-wide text-slate-300 uppercase">
                Candidate
              </p>
            )}
            <h1
              id="entry-heading"
              ref={heading}
              tabIndex={-1}
              className="mt-1 text-2xl font-semibold"
            >
              {paper.candidateName ?? "Assessment entry"}
            </h1>
            <p className="mt-2 text-sm">{paper.title}</p>
          </header>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-4 py-8">
            <p
              id="start-help"
              className="text-center text-sm text-muted-foreground"
            >
              Read the instructions before starting the assessment.
            </p>
            <Button
              className="h-11 min-w-36 rounded-none bg-(--cbt-accent) text-white hover:bg-sky-800"
              aria-describedby="start-help"
              onClick={() => setShowInstructions(true)}
            >
              Start
            </Button>
            <Link
              href={backHref}
              className={buttonVariants({
                variant: "link",
                className: "text-foreground",
              })}
            >
              Back to assessment
            </Link>
          </div>
        </>
      )}
    </main>
  )
}
