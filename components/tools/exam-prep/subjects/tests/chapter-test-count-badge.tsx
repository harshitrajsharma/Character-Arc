"use client"

import { useMemo } from "react"
import { CircleCheckIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { getScheduledTestsForChapter } from "@/lib/tools/exam-prep/scheduled-test-selectors"
import type {
  ScheduledTest,
  SubjectLinkedAssessment,
} from "@/types/progressapp/domain"
import type { BaseTestRecord } from "@/types/progressapp/domain/assessment"
import {
  useSubjectAssessments,
  useSubjectProgress,
} from "../subject-progress-context"
import { assessmentsForScope, joinTestRecords } from "./unified-test-helpers"

export type ChapterTestRecordInput = BaseTestRecord & {
  source?: string | null
}

export type ChapterTestCounts = {
  attempted: number
  available: number
  attemptedMockTests: number
  availableMockTests: number
  completedManualTests: number
  availableManualTests: number
  isComplete: boolean
}

export function getChapterTestCounts({
  assessments,
  scheduledTests,
  testRecords,
  chapterId,
}: {
  assessments: SubjectLinkedAssessment[]
  scheduledTests: readonly ScheduledTest[]
  testRecords: readonly ChapterTestRecordInput[]
  chapterId: string
}): ChapterTestCounts {
  const chapterAssessments = assessmentsForScope(assessments, chapterId)
  const availableMockTests = chapterAssessments.length
  const attemptedMockTests = chapterAssessments.filter((assessment) =>
    assessment.attempts.some((attempt) => attempt.status === "EVALUATED")
  ).length

  const chapterPlans = getScheduledTestsForChapter(scheduledTests, chapterId)
  const manualChapterRecords = testRecords.filter(
    (record) =>
      record.source !== "mock-test" &&
      (record.chapterId === chapterId ||
        record.targetChapterIds?.includes(chapterId))
  )

  const { scheduled, standalone } = joinTestRecords(
    chapterPlans,
    manualChapterRecords
  )
  const activeScheduled = scheduled.filter(
    ({ plan }) => plan.status.toLowerCase() !== "cancelled"
  )
  const availableManualTests = activeScheduled.length + standalone.length
  const completedManualTests =
    activeScheduled.filter(({ record }) => Boolean(record)).length +
    standalone.length

  const attempted = attemptedMockTests + completedManualTests
  const available = availableMockTests + availableManualTests

  return {
    attempted,
    available,
    attemptedMockTests,
    availableMockTests,
    completedManualTests,
    availableManualTests,
    isComplete: available > 0 && attempted >= available,
  }
}

export function ChapterTestCountBadge({ chapterId }: { chapterId: string }) {
  const { assessments } = useSubjectAssessments()
  const { subject } = useSubjectProgress()

  const counts = useMemo(
    () =>
      getChapterTestCounts({
        assessments,
        scheduledTests: subject.scheduledTests ?? [],
        testRecords: (subject.testRecords ?? []) as ChapterTestRecordInput[],
        chapterId,
      }),
    [assessments, subject.scheduledTests, subject.testRecords, chapterId]
  )

  const label = `${counts.attempted} of ${counts.available} chapter tests attempted`

  return (
    <Badge
      variant={counts.isComplete ? "outline" : "secondary"}
      className={cn(
        counts.isComplete &&
          "border-success-line bg-success-soft text-success-ink"
      )}
      title={label}
      aria-label={label}
    >
      {counts.isComplete ? <CircleCheckIcon aria-hidden="true" /> : null}
      {counts.attempted}/{counts.available}
    </Badge>
  )
}
