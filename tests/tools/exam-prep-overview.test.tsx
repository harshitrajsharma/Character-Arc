// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"
import { GraduationCapIcon } from "lucide-react"

import { ExamPrepPageSkeleton } from "@/components/skeletons/exam-prep/exam-prep-page-skeleton"
import { ExamCountdownMeta } from "@/components/tools/exam-prep/exam-countdown-meta"
import { ToolListRow } from "@/components/tools/tool-list-row"
import { calculateDashboardProgress } from "@/lib/tools/exam-prep/calculations/dashboard-progress"
import {
  categorizeExamForOverview,
  diffCalendarDays,
  getExamCountdownSummary,
  groupExamsForOverview,
  resolveAuthoritativeExamDate,
  resolveExamTimeZone,
} from "@/lib/tools/exam-prep/overview"
import {
  buildSubjectWithRelationsForOverview,
  computeExamsOverviewProgressFromData,
} from "@/lib/tools/exam-prep/overview-progress"

const BASE_TIME = new Date("2026-12-15T12:00:00.000Z")

describe("Exam Prep overview timezone and countdown semantics", () => {
  test("computes exact calendar-day differences across DST and timezone boundaries", () => {
    expect(resolveExamTimeZone("Asia/Kolkata", "UTC")).toBe("Asia/Kolkata")
    expect(resolveExamTimeZone("Invalid/Zone", "America/New_York")).toBe(
      "America/New_York"
    )
    expect(resolveExamTimeZone(null, "Invalid/Zone")).toBe("UTC")

    // DST spring forward (America/New_York loses 1 hour -> 23h day must still equal 1 calendar day)
    expect(diffCalendarDays("2026-03-09", "2026-03-08")).toBe(1)
    // DST fall back (America/New_York gains 1 hour -> 25h day must still equal 1 calendar day)
    expect(diffCalendarDays("2026-11-02", "2026-11-01")).toBe(1)

    // Midnight UTC boundary: 2026-12-15T20:00:00Z is already 2026-12-16 in Asia/Kolkata (+05:30)
    const summaryKolkata = getExamCountdownSummary({
      expectedStartDate: "2026-12-17",
      officialStartAt: null,
      scheduleStatus: "confirmed",
      lifecycleStatus: "active",
      examTimezone: "Asia/Kolkata",
      workspaceTimezone: "UTC",
      referenceDate: new Date("2026-12-15T20:00:00.000Z"),
    })
    expect(summaryKolkata.label).toBe("1 day left")
    expect(summaryKolkata.daysRemaining).toBe(1)
    expect(summaryKolkata.urgency).toBe("urgent")

    const summaryUtc = getExamCountdownSummary({
      expectedStartDate: "2026-12-17",
      officialStartAt: null,
      scheduleStatus: "confirmed",
      lifecycleStatus: "active",
      examTimezone: "UTC",
      workspaceTimezone: "UTC",
      referenceDate: new Date("2026-12-15T20:00:00.000Z"),
    })
    expect(summaryUtc.label).toBe("2 days left")
    expect(summaryUtc.daysRemaining).toBe(2)
  })

  test("prefers valid officialStartAt over expectedStartDate", () => {
    const resolved = resolveAuthoritativeExamDate({
      expectedStartDate: "2027-02-06",
      officialStartAt: "2027-02-07T03:30:00.000Z",
      examTimezone: "Asia/Kolkata",
      workspaceTimezone: "UTC",
    })
    expect(resolved.source).toBe("official")
    expect(resolved.targetYmd).toBe("2027-02-07")

    const summary = getExamCountdownSummary({
      expectedStartDate: "2027-02-06",
      officialStartAt: "2027-02-07T03:30:00.000Z",
      scheduleStatus: "confirmed",
      lifecycleStatus: "active",
      examTimezone: "Asia/Kolkata",
      workspaceTimezone: "UTC",
      referenceDate: BASE_TIME,
    })
    expect(summary.label).toBe("54 days left")
    expect(summary.dateSource).toBe("official")
  })

  test("handles all required countdown states", () => {
    expect(
      getExamCountdownSummary({
        expectedStartDate: "2027-02-07",
        officialStartAt: null,
        scheduleStatus: "expected",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({ kind: "future", label: "54 days left", urgency: "normal" })

    expect(
      getExamCountdownSummary({
        expectedStartDate: "2026-12-22",
        officialStartAt: null,
        scheduleStatus: "expected",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({ kind: "future", label: "7 days left", urgency: "urgent" })

    expect(
      getExamCountdownSummary({
        expectedStartDate: "2026-12-16",
        officialStartAt: null,
        scheduleStatus: "announced",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({ kind: "tomorrow", label: "1 day left", urgency: "urgent" })

    expect(
      getExamCountdownSummary({
        expectedStartDate: "2026-12-15",
        officialStartAt: null,
        scheduleStatus: "confirmed",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({ kind: "today", label: "Exam today", urgency: "urgent" })

    expect(
      getExamCountdownSummary({
        expectedStartDate: "2026-12-14",
        officialStartAt: null,
        scheduleStatus: "confirmed",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({
      kind: "past",
      label: "Exam date passed",
      urgency: "neutral",
    })

    expect(
      getExamCountdownSummary({
        expectedStartDate: null,
        officialStartAt: null,
        scheduleStatus: "expected",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({ kind: "no_date", label: "No countdown", urgency: "neutral" })

    expect(
      getExamCountdownSummary({
        expectedStartDate: null,
        officialStartAt: null,
        scheduleStatus: "postponed",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({ kind: "postponed", label: "Postponed", urgency: "neutral" })

    // Old elapsed date with postponed status still has no valid replacement schedule
    expect(
      getExamCountdownSummary({
        expectedStartDate: "2026-12-01",
        officialStartAt: null,
        scheduleStatus: "postponed",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({ kind: "postponed", label: "Postponed", urgency: "neutral" })

    // Postponed exam with valid future replacement date counts down to replacement
    expect(
      getExamCountdownSummary({
        expectedStartDate: "2027-01-10",
        officialStartAt: null,
        scheduleStatus: "postponed",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({ kind: "future", label: "26 days left", urgency: "normal" })

    expect(
      getExamCountdownSummary({
        expectedStartDate: "2027-01-10",
        officialStartAt: null,
        scheduleStatus: "cancelled",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({
      kind: "cancelled",
      label: "Cancelled",
      urgency: "neutral",
      targetYmd: null,
    })

    // Completed preparation suppresses urgency countdown
    expect(
      getExamCountdownSummary({
        expectedStartDate: "2026-12-16",
        officialStartAt: null,
        scheduleStatus: "confirmed",
        lifecycleStatus: "completed",
        referenceDate: BASE_TIME,
      })
    ).toMatchObject({
      kind: "completed_suppressed",
      label: null,
      urgency: "suppressed",
    })
  })
})

describe("Exam Prep overview categorization precedence", () => {
  test("groups exams cleanly into single categories without mutating lifecycle", () => {
    expect(
      categorizeExamForOverview({
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "confirmed",
        lifecycleStatus: "archived",
        referenceDate: BASE_TIME,
      })
    ).toBeNull()

    // Completed preparation wins over past/future date or cancelled schedule
    expect(
      categorizeExamForOverview({
        expectedStartDate: "2026-10-01",
        officialStartAt: null,
        scheduleStatus: "confirmed",
        lifecycleStatus: "completed",
        referenceDate: BASE_TIME,
      })
    ).toBe("completed")

    // Cancelled non-completed goes to cancelled category
    expect(
      categorizeExamForOverview({
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "cancelled",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toBe("cancelled")

    // Postponed without replacement preserves preparation lifecycle
    expect(
      categorizeExamForOverview({
        expectedStartDate: "2026-11-01",
        officialStartAt: null,
        scheduleStatus: "postponed",
        lifecycleStatus: "paused",
        referenceDate: BASE_TIME,
      })
    ).toBe("paused")

    // Elapsed authoritative date moves non-completed/non-postponed/non-cancelled to past_date
    expect(
      categorizeExamForOverview({
        expectedStartDate: "2026-12-14",
        officialStartAt: null,
        scheduleStatus: "expected",
        lifecycleStatus: "active",
        referenceDate: BASE_TIME,
      })
    ).toBe("past_date")

    // Rescheduling elapsed date to future returns exam to its lifecycle category automatically
    expect(
      categorizeExamForOverview({
        expectedStartDate: "2027-01-20",
        officialStartAt: null,
        scheduleStatus: "expected",
        lifecycleStatus: "not_started",
        referenceDate: BASE_TIME,
      })
    ).toBe("not_started")
  })

  test("deduplicates and assigns each exam to exactly one bucket with accurate counts", () => {
    const exams = [
      {
        id: "exam-active",
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "confirmed" as const,
        lifecycleStatus: "active" as const,
      },
      {
        id: "exam-active", // duplicate id guard
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "confirmed" as const,
        lifecycleStatus: "active" as const,
      },
      {
        id: "exam-past",
        expectedStartDate: "2026-12-01",
        officialStartAt: null,
        scheduleStatus: "expected" as const,
        lifecycleStatus: "active" as const,
      },
      {
        id: "exam-not-started",
        expectedStartDate: null,
        officialStartAt: null,
        scheduleStatus: "expected" as const,
        lifecycleStatus: "not_started" as const,
      },
      {
        id: "exam-paused",
        expectedStartDate: null,
        officialStartAt: null,
        scheduleStatus: "postponed" as const,
        lifecycleStatus: "paused" as const,
      },
      {
        id: "exam-completed",
        expectedStartDate: "2026-11-01",
        officialStartAt: null,
        scheduleStatus: "confirmed" as const,
        lifecycleStatus: "completed" as const,
      },
      {
        id: "exam-cancelled",
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "cancelled" as const,
        lifecycleStatus: "active" as const,
      },
      {
        id: "exam-archived",
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "confirmed" as const,
        lifecycleStatus: "archived" as const,
      },
    ]

    const buckets = groupExamsForOverview(exams, { referenceDate: BASE_TIME })
    expect(buckets.active.map((e) => e.id)).toEqual(["exam-active"])
    expect(buckets.not_started.map((e) => e.id)).toEqual(["exam-not-started"])
    expect(buckets.paused.map((e) => e.id)).toEqual(["exam-paused"])
    expect(buckets.past_date.map((e) => e.id)).toEqual(["exam-past"])
    expect(buckets.completed.map((e) => e.id)).toEqual(["exam-completed"])
    expect(buckets.cancelled.map((e) => e.id)).toEqual(["exam-cancelled"])

    const totalVisible = Object.values(buckets).reduce(
      (sum, list) => sum + list.length,
      0
    )
    expect(totalVisible).toBe(6)
  })
})

describe("Exam Prep overview canonical progress aggregation", () => {
  const now = new Date("2026-12-01T00:00:00.000Z")

  test("handles empty syllabus, zero, partial, complete, weighted, missing weightage, shared subjects, policies, and test evidence", () => {
    const examZero = "10000000-0000-4000-8000-000000000001"
    const examPartial = "10000000-0000-4000-8000-000000000002"
    const examComplete = "10000000-0000-4000-8000-000000000003"
    const examEmpty = "10000000-0000-4000-8000-000000000004"
    const examEmptyChapter = "10000000-0000-4000-8000-000000000005"

    const subShared = "20000000-0000-4000-8000-000000000001"
    const subComplete = "20000000-0000-4000-8000-000000000002"
    const subZero = "20000000-0000-4000-8000-000000000003"
    const subNoTopics = "20000000-0000-4000-8000-000000000004"

    const chapShared = "30000000-0000-4000-8000-000000000001"
    const chapComplete = "30000000-0000-4000-8000-000000000002"
    const chapZero = "30000000-0000-4000-8000-000000000003"
    const chapEmpty = "30000000-0000-4000-8000-000000000004"

    const topShared1 = "40000000-0000-4000-8000-000000000001"
    const topShared2 = "40000000-0000-4000-8000-000000000002"
    const topComplete = "40000000-0000-4000-8000-000000000003"
    const topZero = "40000000-0000-4000-8000-000000000004"

    const dataset = {
      examIds: [examZero, examPartial, examComplete, examEmpty, examEmptyChapter],
      examSubjectRelations: [
        // examZero has subZero with 0 weightage (falls back to 1)
        {
          fromBlockId: examZero,
          toBlockId: subZero,
          position: 0,
          examSubject: { weightage: 0, isRequired: true },
        },
        // examPartial shares subShared (weight 80) + subZero (weight 20)
        {
          fromBlockId: examPartial,
          toBlockId: subShared,
          position: 0,
          examSubject: { weightage: 80, isRequired: true },
        },
        {
          fromBlockId: examPartial,
          toBlockId: subZero,
          position: 1,
          examSubject: { weightage: 20, isRequired: true },
        },
        // examComplete shares subShared (weight 30) + subComplete (weight 70)
        {
          fromBlockId: examComplete,
          toBlockId: subShared,
          position: 0,
          examSubject: { weightage: 30, isRequired: true },
        },
        {
          fromBlockId: examComplete,
          toBlockId: subComplete,
          position: 1,
          examSubject: { weightage: 70, isRequired: true },
        },
        // examEmptyChapter has subNoTopics (chapter with 0 topics)
        {
          fromBlockId: examEmptyChapter,
          toBlockId: subNoTopics,
          position: 0,
          examSubject: { weightage: null, isRequired: true },
        },
      ],
      subjects: [
        {
          id: subShared,
          title: "Shared Algorithms",
          // Custom progress policy: 1 rev, 1 practice, 1 chapter test, 1 subject test
          properties: {
            revisionTarget: 1,
            practiceTarget: 1,
            highYieldRevisionTarget: 2,
            highYieldPracticeTarget: 2,
            chapterTestTarget: 1,
            subjectTestTarget: 1,
          },
          createdAt: now,
          updatedAt: now,
          subjectDetails: { foundationLevel: "MODERATE" as const },
        },
        {
          id: subComplete,
          title: "Completed Databases",
          properties: {
            revisionTarget: 1,
            practiceTarget: 1,
            highYieldRevisionTarget: 1,
            highYieldPracticeTarget: 1,
            chapterTestTarget: 1,
            subjectTestTarget: 0,
          },
          createdAt: now,
          updatedAt: now,
          subjectDetails: { foundationLevel: "ADVANCED" as const },
        },
        {
          id: subZero,
          title: "Fresh Physics",
          properties: {},
          createdAt: now,
          updatedAt: now,
          subjectDetails: { foundationLevel: "BEGINNER" as const },
        },
        {
          id: subNoTopics,
          title: "Empty Syllabus Subject",
          properties: {},
          createdAt: now,
          updatedAt: now,
          subjectDetails: { foundationLevel: "BEGINNER" as const },
        },
      ],
      subjectChapterRelations: [
        { fromBlockId: subShared, toBlockId: chapShared, position: 0 },
        { fromBlockId: subComplete, toBlockId: chapComplete, position: 0 },
        { fromBlockId: subZero, toBlockId: chapZero, position: 0 },
        { fromBlockId: subNoTopics, toBlockId: chapEmpty, position: 0 },
      ],
      chapters: [
        {
          id: chapShared,
          title: "Graphs",
          properties: {},
          createdAt: now,
          updatedAt: now,
          chapterDetails: { isImportant: false },
        },
        {
          id: chapComplete,
          title: "Transactions",
          properties: {},
          createdAt: now,
          updatedAt: now,
          chapterDetails: { isImportant: true },
        },
        {
          id: chapZero,
          title: "Kinematics",
          properties: {},
          createdAt: now,
          updatedAt: now,
          chapterDetails: { isImportant: false },
        },
        {
          id: chapEmpty,
          title: "No Topics Yet",
          properties: {},
          createdAt: now,
          updatedAt: now,
          chapterDetails: { isImportant: false },
        },
      ],
      chapterTopicRelations: [
        { fromBlockId: chapShared, toBlockId: topShared1, position: 0 },
        { fromBlockId: chapShared, toBlockId: topShared2, position: 1 },
        { fromBlockId: chapComplete, toBlockId: topComplete, position: 0 },
        { fromBlockId: chapZero, toBlockId: topZero, position: 0 },
      ],
      topics: [
        {
          id: topShared1,
          title: "BFS & DFS",
          properties: { learningStatus: true, revisionCount: 1, practiceCount: 1 },
          createdAt: now,
          updatedAt: now,
          topicDetails: { isImportant: false },
        },
        {
          id: topShared2,
          title: "Shortest Paths",
          // High-yield topic requires 2 revisions & 2 practices under custom policy
          properties: { learningStatus: false, revisionCount: 1, practiceCount: 0 },
          createdAt: now,
          updatedAt: now,
          topicDetails: { isImportant: true },
        },
        {
          id: topComplete,
          title: "ACID",
          properties: { learningStatus: true, revisionCount: 1, practiceCount: 1 },
          createdAt: now,
          updatedAt: now,
          topicDetails: { isImportant: false },
        },
        {
          id: topZero,
          title: "Vectors",
          properties: { learningStatus: false, revisionCount: 0, practiceCount: 0 },
          createdAt: now,
          updatedAt: now,
          topicDetails: { isImportant: false },
        },
      ],
      testRecords: [
        // Test record only exists for examComplete + subComplete (chapter test) & examPartial + subShared (subject test)
        {
          id: "50000000-0000-4000-8000-000000000001",
          examId: examPartial,
          subjectId: subShared,
          chapterId: null,
          scope: "SUBJECT",
          marksObtained: 18,
          totalMarks: 25,
          createdAt: now,
        },
        {
          id: "50000000-0000-4000-8000-000000000002",
          examId: examComplete,
          subjectId: subComplete,
          chapterId: chapComplete,
          scope: "CHAPTER",
          marksObtained: 25,
          totalMarks: 25,
          createdAt: now,
        },
      ],
    }

    const progressMap = computeExamsOverviewProgressFromData(dataset)

    expect(progressMap.get(examZero)).toMatchObject({
      status: "ready",
      percent: 0,
      subjectCount: 1,
      topicCount: 1,
    })

    expect(progressMap.get(examEmpty)).toEqual({
      status: "no_syllabus",
      percent: null,
      subjectCount: 0,
      topicCount: 0,
    })

    expect(progressMap.get(examEmptyChapter)).toEqual({
      status: "no_syllabus",
      percent: null,
      subjectCount: 1,
      topicCount: 0,
    })

    const partial = progressMap.get(examPartial)!
    const complete = progressMap.get(examComplete)!
    expect(partial.status).toBe("ready")
    expect(complete.status).toBe("ready")

    // Verify exact numeric parity against direct calculateDashboardProgress
    const sharedModelForPartial = buildSubjectWithRelationsForOverview({
      subject: dataset.subjects[0],
      weightage: 80,
      chapterTemplates: [
        {
          chapter: dataset.chapters[0],
          position: 0,
          topics: [
            { topic: dataset.topics[0], position: 0 },
            { topic: dataset.topics[1], position: 1 },
          ],
        },
      ],
      testRecords: [
        {
          id: "50000000-0000-4000-8000-000000000001",
          examId: examPartial,
          subjectId: subShared,
          chapterId: null,
          scheduledTestId: null,
          scope: "subject",
          targetChapterIds: [],
          title: "Test",
          marksObtained: 18,
          totalMarks: 25,
          summary: null,
          attemptedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      ],
    })
    const zeroModel = buildSubjectWithRelationsForOverview({
      subject: dataset.subjects[2],
      weightage: 20,
      chapterTemplates: [
        {
          chapter: dataset.chapters[2],
          position: 0,
          topics: [{ topic: dataset.topics[3], position: 0 }],
        },
      ],
      testRecords: [],
    })
    const expectedPartialDashboard = calculateDashboardProgress([
      sharedModelForPartial,
      zeroModel,
    ])
    expect(partial.status === "ready" && partial.percent).toBe(
      expectedPartialDashboard.overall
    )

    // Verify shared topic mutation updates all linked exams cleanly
    const mutatedTopics = dataset.topics.map((topic) =>
      topic.id === topShared2
        ? {
            ...topic,
            properties: {
              learningStatus: true,
              revisionCount: 2,
              practiceCount: 2,
            },
          }
        : topic
    )
    const afterMutation = computeExamsOverviewProgressFromData({
      ...dataset,
      topics: mutatedTopics,
    })
    const partialAfter = afterMutation.get(examPartial)!
    const completeAfter = afterMutation.get(examComplete)!
    expect(
      partialAfter.status === "ready" &&
        partial.status === "ready" &&
        partialAfter.percent > partial.percent
    ).toBe(true)
    expect(
      completeAfter.status === "ready" &&
        complete.status === "ready" &&
        completeAfter.percent > complete.percent
    ).toBe(true)

    // Completing everything on a 100%-weight syllabus yields 100%
    const singleCompleteExam = computeExamsOverviewProgressFromData({
      examIds: [examComplete],
      examSubjectRelations: [dataset.examSubjectRelations[4]],
      subjects: [dataset.subjects[1]],
      subjectChapterRelations: [dataset.subjectChapterRelations[1]],
      chapters: [dataset.chapters[1]],
      chapterTopicRelations: [dataset.chapterTopicRelations[2]],
      topics: [dataset.topics[2]],
      testRecords: [dataset.testRecords[1]],
    })
    expect(singleCompleteExam.get(examComplete)).toMatchObject({
      status: "ready",
      percent: 100,
    })
  })
})

describe("Exam Prep overview UI components and ToolListRow compatibility", () => {
  test("ToolListRow preserves existing goals-paths rendering and renders new states cleanly", () => {
    const legacyHtml = renderToStaticMarkup(
      <ToolListRow
        href="/workspace/demo/goals-paths/g1"
        title="Ship Product"
        summary="Milestones for Q1"
        icon={GraduationCapIcon}
        progressPercent={42}
        timelineLabel="Target: 01-03-2027"
      />
    )
    expect(legacyHtml).toContain("Ship Product")
    expect(legacyHtml).toContain("42%")
    expect(legacyHtml).toContain('role="progressbar"')
    expect(legacyHtml).toContain('aria-valuenow="42"')
    expect(legacyHtml).not.toContain("exam-countdown-meta")

    const emptySyllabusHtml = renderToStaticMarkup(
      <ToolListRow
        href="/workspace/demo/exam-prep/e1"
        title="GATE CSIT"
        titleAddon={
          <ExamCountdownMeta
            expectedStartDate="2027-02-07"
            officialStartAt={null}
            scheduleStatus="expected"
            lifecycleStatus="active"
            examTimezone={null}
            workspaceTimezone="UTC"
            initialReferenceYmd="2026-12-15"
          />
        }
        summary={null}
        icon={GraduationCapIcon}
        progressPercent={null}
        progressState="empty"
        progressStatusText="No syllabus"
      />
    )
    expect(emptySyllabusHtml).toContain("GATE CSIT")
    expect(emptySyllabusHtml).toContain("54 days left")
    expect(emptySyllabusHtml).toContain("No syllabus")
    expect(emptySyllabusHtml).not.toContain("0%")

    const unavailableHtml = renderToStaticMarkup(
      <ToolListRow
        href="/workspace/demo/exam-prep/e2"
        title="GATE DA"
        titleAddon={
          <ExamCountdownMeta
            expectedStartDate="2026-12-16"
            officialStartAt={null}
            scheduleStatus="confirmed"
            lifecycleStatus="completed"
            examTimezone={null}
            workspaceTimezone="UTC"
            initialReferenceYmd="2026-12-15"
          />
        }
        summary={null}
        icon={GraduationCapIcon}
        progressPercent={null}
        progressState="unavailable"
        progressStatusText="Unavailable"
      />
    )
    expect(unavailableHtml).toContain("GATE DA")
    expect(unavailableHtml).toContain("Unavailable")
    expect(unavailableHtml).not.toContain("0%")
    // Completed lifecycle suppresses urgency countdown
    expect(unavailableHtml).not.toContain("1 day left")

    const skeletonHtml = renderToStaticMarkup(<ExamPrepPageSkeleton />)
    expect(skeletonHtml).toContain('aria-busy="true"')
  })
})
