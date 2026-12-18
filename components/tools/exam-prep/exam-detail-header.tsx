"use client"
import { parseTimestamp as getOfficialStart } from "@/lib/dates/local-date"
import {
  DEFAULT_APP_TIMEZONE,
  parseIsoDateInTimeZone,
  resolveAppTimeZone,
} from "@/lib/dates/timezone"

import { useMemo, useRef, useState } from "react"
import { CalendarDaysIcon, GraduationCapIcon, InfoIcon } from "lucide-react"

import { ExamCountdown } from "@/components/tools/exam-prep/exam-countdown"
import { ExamDetailsDialogContent } from "@/components/tools/exam-prep/exam-details-dialog"
import { UpdateExamDateDialog } from "./update-exam-date-dialog"
import { useSettings } from "@/components/settings/settings-provider"
import type { ExamDetailHeaderData } from "./exam-detail-types"
import { Dialog } from "@/components/ui/dialog"

export type { ExamDetailHeaderData } from "./exam-detail-types"

type ExamDetailHeaderProps = {
  workspaceSlug: string
  exam: ExamDetailHeaderData
  timeZone?: string
  settingsHref?: string
}

function formatTargetDate(target: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(target)
}

export function ExamDetailHeader({
  workspaceSlug,
  exam,
  timeZone = DEFAULT_APP_TIMEZONE,
  settingsHref: _settingsHref,
}: ExamDetailHeaderProps) {
  const resolvedTimeZone = resolveAppTimeZone(timeZone)
  const [isDetailsOpen, setIsDetailsOpen] = useState(false)
  const { openSettings } = useSettings()
  const detailsTrigger = useRef<HTMLButtonElement>(null)
  const openExamSettings = () =>
    openSettings({ kind: "exam", examId: exam.id }, workspaceSlug)
  const target = useMemo(() => {
    const officialTarget = getOfficialStart(exam.officialStartAt)

    return {
      date:
        officialTarget ??
        (exam.expectedStartDate
          ? parseIsoDateInTimeZone(exam.expectedStartDate, resolvedTimeZone)
          : null),
      hasActualDate:
        exam.scheduleStatus === "confirmed" || Boolean(officialTarget),
      dateTime: officialTarget ? exam.officialStartAt : exam.expectedStartDate,
    }
  }, [
    exam.expectedStartDate,
    exam.officialStartAt,
    exam.scheduleStatus,
    resolvedTimeZone,
  ])

  return (
    <>
      <header className="grid min-w-0 gap-3 border-b border-border pb-4 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-center">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2 sm:flex-nowrap">
          <div className="flex min-w-[8rem] flex-1 items-start gap-2.5 sm:min-w-0">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-violet-soft text-brand-violet-ink sm:size-10">
              <GraduationCapIcon className="size-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">
                Exam Prep
              </p>
              <h1 className="font-heading text-xl leading-tight font-bold tracking-tight wrap-break-word text-balance text-foreground sm:text-2xl lg:text-3xl">
                {exam.title}
              </h1>
            </div>
          </div>

          <div className="ml-auto flex shrink-0 flex-col items-end gap-0.5 text-xs text-muted-foreground sm:text-sm">
            <div className="inline-flex min-h-11 items-center gap-1.5 sm:min-h-9">
              {target.date ? (
                <>
                  <CalendarDaysIcon
                    className="size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <time
                    dateTime={target.dateTime ?? undefined}
                    className="font-medium whitespace-nowrap text-foreground"
                  >
                    <span className="sr-only">Target date </span>
                    {formatTargetDate(target.date, resolvedTimeZone)}
                  </time>
                  {!target.hasActualDate &&
                  exam.scheduleStatus !== "cancelled" ? (
                    <span className="rounded-md bg-brand-amber-soft px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-brand-amber-ink">
                      Estimated
                    </span>
                  ) : null}
                </>
              ) : null}
              <UpdateExamDateDialog
                workspaceSlug={workspaceSlug}
                examId={exam.id}
                expectedStartDate={exam.expectedStartDate}
                triggerClassName="size-11 rounded-full sm:size-9"
              />
            </div>
            <button
              ref={detailsTrigger}
              type="button"
              onClick={() => setIsDetailsOpen(true)}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-1.5 font-semibold whitespace-nowrap text-brand-violet-ink transition-colors outline-none hover:bg-brand-violet-soft focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9"
            >
              <InfoIcon className="size-3.5 shrink-0" aria-hidden="true" />
              View details
            </button>
          </div>
        </div>

        <div className="min-w-0 border-t border-border pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
          <ExamCountdown
            expectedStartDate={exam.expectedStartDate}
            officialStartAt={exam.officialStartAt}
            scheduleStatus={exam.scheduleStatus}
            timeZone={resolvedTimeZone}
            onOpenSettings={openExamSettings}
          />
        </div>
      </header>

      {/* Details Dialog */}
      <Dialog open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
        <ExamDetailsDialogContent
          exam={exam}
          onOpenSettings={() => {
            setIsDetailsOpen(false)
            openSettings(
              { kind: "exam", examId: exam.id },
              workspaceSlug,
              detailsTrigger.current
            )
          }}
        />
      </Dialog>
    </>
  )
}
