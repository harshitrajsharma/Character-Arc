"use client"

import Link from "next/link"
import { ArrowLeftIcon, ClockIcon, ShieldCheckIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { withSubjectReturn } from "@/lib/tools/exam-prep/assessment-study-context"
import type { ProcessingState } from "@/lib/tools/mock-tests/submission-receipt"
import { cn } from "@/lib/utils"
import {
  SubmissionStatus,
  formatReceiptTimestamp,
  useReceiptTimeZone,
} from "./submission-status"
import { UnconfirmedAnswerNotice } from "./unconfirmed-answer-notice"

export function SubmissionReceiptView({
  attemptId,
  title,
  submittedAt,
  initialProcessing,
  releaseAt,
  isShared,
  paperHref,
  allAssessmentsHref,
  subjectReturnHref,
}: {
  attemptId: string
  title: string
  submittedAt: string
  initialProcessing: ProcessingState
  releaseAt: string | null
  isShared: boolean
  paperHref: string
  allAssessmentsHref: string
  subjectReturnHref?: string | null
}) {
  const timeZone = useReceiptTimeZone()
  const formattedSubmittedAt = formatReceiptTimestamp(submittedAt, timeZone)
  const paperReturnHref = withSubjectReturn(paperHref, subjectReturnHref)

  return (
    <main className="mx-auto w-full max-w-3xl min-w-0 space-y-6 px-4 pt-20 pb-[calc(5.5rem+env(safe-area-inset-bottom))] font-sans text-foreground antialiased sm:px-6 sm:pt-24 sm:pb-16">
      <section
        aria-labelledby="submission-receipt-heading"
        className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-sm"
      >
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-brand-violet via-brand-violet/60 to-transparent"
        />

        <div className="space-y-6 p-5 sm:p-7">
          <header className="space-y-3 border-b border-border/70 pb-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                Submission Receipt
              </span>
              {isShared ? (
                <Badge
                  variant="outline"
                  className="border-brand-violet-line bg-brand-violet-soft/60 text-brand-violet-ink"
                >
                  Shared Assessment
                </Badge>
              ) : null}
            </div>

            <h1
              id="submission-receipt-heading"
              className="font-heading text-2xl font-bold tracking-tight break-words text-foreground sm:text-3xl"
            >
              {title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              {formattedSubmittedAt ? (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ClockIcon
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground/80"
                  />
                  <span>
                    Submitted{" "}
                    <time dateTime={submittedAt} className="tabular-nums">
                      {formattedSubmittedAt}
                    </time>
                  </span>
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheckIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-success-ink"
                />
                <span>Responses locked & saved safely</span>
              </span>
            </div>
          </header>

          <SubmissionStatus
            key={initialProcessing ?? "queued"}
            attemptId={attemptId}
            initialState={initialProcessing}
            releaseAt={releaseAt}
          />

          <UnconfirmedAnswerNotice attemptId={attemptId} />

          <footer className="flex flex-wrap items-center gap-2.5 border-t border-border/70 pt-5">
            {subjectReturnHref ? (
              <Link
                href={subjectReturnHref}
                className={cn(
                  buttonVariants({ variant: "default", size: "sm" }),
                  "min-h-11 rounded-full bg-brand-violet px-4 text-brand-violet-foreground hover:bg-brand-violet/90 sm:min-h-9"
                )}
              >
                <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
                Back to Subject tests
              </Link>
            ) : null}

            <Link
              href={paperReturnHref}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "min-h-11 rounded-full px-4 sm:min-h-9"
              )}
            >
              {!subjectReturnHref ? (
                <ArrowLeftIcon aria-hidden="true" className="size-3.5" />
              ) : null}
              Back to assessment
            </Link>

            <Link
              href={allAssessmentsHref}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "min-h-11 rounded-full px-4 text-muted-foreground sm:min-h-9"
              )}
            >
              All assessments
            </Link>
          </footer>
        </div>
      </section>
    </main>
  )
}
