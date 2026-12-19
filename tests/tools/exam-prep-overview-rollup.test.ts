// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { beforeEach, describe, expect, mock, test } from "bun:test"

import {
  buildStudyFocusSummary,
  calculateExamRollup,
  formatExamDateAndCountdown,
  selectQuickFocusSubject,
  type ExamOverviewCardData,
} from "@/lib/tools/exam-prep/overview"

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const INSTALLATION_ID = "22222222-2222-4222-8222-222222222222"
const USER_ID = "33333333-3333-4333-8333-333333333333"

const EXAM_IDS = {
  inProgress: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  notStarted: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
  completed: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
  paused: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
  archived: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5",
}

const SUBJECT_IDS = {
  sharedAlgorithms: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  systems: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
  mathZero: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
  pausedSubj: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4",
}

const CHAPTER_IDS = {
  algCh1: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
  sysCh1: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2",
  mathCh1: "cccccccc-cccc-4ccc-8ccc-ccccccccccc3",
}

const TOPIC_IDS = {
  algT1: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
  sysT1: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2",
  mathT1: "dddddddd-dddd-4ddd-8ddd-ddddddddddd3",
}

const REL_TYPE_IDS = {
  "exam-prep.exam-has-subject": "eeeeeee1-eeee-4eee-8eee-eeeeeeeeeeee",
  "exam-prep.subject-has-chapter": "eeeeeee2-eeee-4eee-8eee-eeeeeeeeeeee",
  "exam-prep.chapter-has-topic": "eeeeeee3-eeee-4eee-8eee-eeeeeeeeeeee",
} as const

let examBlockFindManyCalls = 0
let subjectBlockFindManyCalls = 0
let chapterBlockFindManyCalls = 0
let topicBlockFindManyCalls = 0
let relationFindManyCalls = 0
let testRecordFindManyCalls = 0

mock.module("server-only", () => ({}))
mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({
    sub: USER_ID,
    email: "learner@example.com",
  }),
}))

mock.module("@/lib/prisma", () => ({
  prisma: {
    blockRelationType: {
      findUnique: async ({ where }: { where: { key: keyof typeof REL_TYPE_IDS } }) => {
        const id = REL_TYPE_IDS[where.key]
        return id ? { id } : null
      },
    },
    block: {
      findMany: async (args: {
        where?: {
          blockType?: { key?: string }
          id?: { in?: string[] }
        }
      }) => {
        const key = args.where?.blockType?.key
        const now = new Date("2026-12-10T00:00:00.000Z")

        if (key === "exam-prep.exam") {
          examBlockFindManyCalls += 1
          return [
            {
              id: EXAM_IDS.inProgress,
              title: "GATE CS 2027",
              summary: "Core computer science preparation",
              body: null,
              status: "ACTIVE",
              visibility: "PRIVATE",
              allowAgentAccess: true,
              schemaVersion: 1,
              revision: 1,
              createdAt: now,
              updatedAt: new Date("2026-12-15T00:00:00.000Z"),
              originToolInstallationId: INSTALLATION_ID,
              examDetails: {
                examCode: "GATE-CS",
                conductingBody: "IIT",
                durationMinutes: 180,
                totalMarks: 100,
                targetMarks: 75,
                expectedStartDate: new Date("2027-02-06T00:00:00.000Z"),
                officialStartAt: null,
                scheduleStatus: "EXPECTED",
                officialUrl: null,
              },
              userStates: [],
            },
            {
              id: EXAM_IDS.notStarted,
              title: "GATE DA 2027",
              summary: "Data science paper",
              body: null,
              status: "ACTIVE",
              visibility: "PRIVATE",
              allowAgentAccess: true,
              schemaVersion: 1,
              revision: 1,
              createdAt: now,
              updatedAt: new Date("2026-12-14T00:00:00.000Z"),
              originToolInstallationId: INSTALLATION_ID,
              examDetails: {
                examCode: "GATE-DA",
                conductingBody: null,
                durationMinutes: null,
                totalMarks: null,
                targetMarks: null,
                expectedStartDate: new Date("2027-02-13T00:00:00.000Z"),
                officialStartAt: null,
                scheduleStatus: "EXPECTED",
                officialUrl: null,
              },
              userStates: [
                {
                  blockId: EXAM_IDS.notStarted,
                  status: "ACTIVE",
                  progressPercent: 0,
                  lastActivityAt: null,
                },
              ],
            },
            {
              id: EXAM_IDS.completed,
              title: "Algorithms Sprint",
              summary: null,
              body: null,
              status: "ACTIVE",
              visibility: "PRIVATE",
              allowAgentAccess: true,
              schemaVersion: 1,
              revision: 1,
              createdAt: now,
              updatedAt: new Date("2026-12-13T00:00:00.000Z"),
              originToolInstallationId: INSTALLATION_ID,
              examDetails: {
                examCode: null,
                conductingBody: null,
                durationMinutes: null,
                totalMarks: null,
                targetMarks: null,
                expectedStartDate: null,
                officialStartAt: new Date("2026-12-20T09:00:00.000Z"),
                scheduleStatus: "CONFIRMED",
                officialUrl: null,
              },
              userStates: [],
            },
            {
              id: EXAM_IDS.paused,
              title: "Paused Elective",
              summary: null,
              body: null,
              status: "ACTIVE",
              visibility: "PRIVATE",
              allowAgentAccess: true,
              schemaVersion: 1,
              revision: 1,
              createdAt: now,
              updatedAt: new Date("2026-12-12T00:00:00.000Z"),
              originToolInstallationId: INSTALLATION_ID,
              examDetails: {
                examCode: null,
                conductingBody: null,
                durationMinutes: null,
                totalMarks: null,
                targetMarks: null,
                expectedStartDate: new Date("2026-12-22T00:00:00.000Z"),
                officialStartAt: null,
                scheduleStatus: "EXPECTED",
                officialUrl: null,
              },
              userStates: [
                {
                  blockId: EXAM_IDS.paused,
                  status: "PAUSED",
                  progressPercent: 0,
                  lastActivityAt: null,
                },
              ],
            },
            {
              id: EXAM_IDS.archived,
              title: "Archived Old Exam",
              summary: null,
              body: null,
              status: "ACTIVE",
              visibility: "PRIVATE",
              allowAgentAccess: true,
              schemaVersion: 1,
              revision: 1,
              createdAt: now,
              updatedAt: new Date("2026-12-11T00:00:00.000Z"),
              originToolInstallationId: INSTALLATION_ID,
              examDetails: null,
              userStates: [
                {
                  blockId: EXAM_IDS.archived,
                  status: "ARCHIVED",
                  progressPercent: 100,
                  lastActivityAt: null,
                },
              ],
            },
          ]
        }

        if (key === "exam-prep.subject") {
          subjectBlockFindManyCalls += 1
          const requested = new Set(args.where?.id?.in ?? [])
          const rows = [
            {
              id: SUBJECT_IDS.sharedAlgorithms,
              title: "Algorithms",
              properties: {},
              status: "ACTIVE",
              archivedAt: null,
              originToolInstallationId: INSTALLATION_ID,
              workspaceId: WORKSPACE_ID,
              createdAt: now,
              updatedAt: now,
              subjectDetails: { foundationLevel: "MODERATE" },
            },
            {
              id: SUBJECT_IDS.systems,
              title: "Operating Systems",
              properties: {},
              status: "ACTIVE",
              archivedAt: null,
              originToolInstallationId: INSTALLATION_ID,
              workspaceId: WORKSPACE_ID,
              createdAt: now,
              updatedAt: now,
              subjectDetails: { foundationLevel: "BEGINNER" },
            },
            {
              id: SUBJECT_IDS.mathZero,
              title: "Linear Algebra",
              properties: {},
              status: "ACTIVE",
              archivedAt: null,
              originToolInstallationId: INSTALLATION_ID,
              workspaceId: WORKSPACE_ID,
              createdAt: now,
              updatedAt: now,
              subjectDetails: { foundationLevel: "BEGINNER" },
            },
            {
              id: SUBJECT_IDS.pausedSubj,
              title: "Compiler Design",
              properties: {},
              status: "ACTIVE",
              archivedAt: null,
              originToolInstallationId: INSTALLATION_ID,
              workspaceId: WORKSPACE_ID,
              createdAt: now,
              updatedAt: now,
              subjectDetails: { foundationLevel: "BEGINNER" },
            },
          ]
          return rows.filter((row) => requested.has(row.id))
        }

        if (key === "exam-prep.chapter") {
          chapterBlockFindManyCalls += 1
          const requested = new Set(args.where?.id?.in ?? [])
          const rows = [
            {
              id: CHAPTER_IDS.algCh1,
              title: "Graph Theory",
              properties: {},
              createdAt: now,
              updatedAt: now,
              chapterDetails: { isImportant: false },
            },
            {
              id: CHAPTER_IDS.sysCh1,
              title: "Processes",
              properties: {},
              createdAt: now,
              updatedAt: now,
              chapterDetails: { isImportant: false },
            },
            {
              id: CHAPTER_IDS.mathCh1,
              title: "Eigenvalues",
              properties: {},
              createdAt: now,
              updatedAt: now,
              chapterDetails: { isImportant: false },
            },
          ]
          return rows.filter((row) => requested.has(row.id))
        }

        if (key === "exam-prep.topic") {
          topicBlockFindManyCalls += 1
          const requested = new Set(args.where?.id?.in ?? [])
          const rows = [
            {
              id: TOPIC_IDS.algT1,
              title: "Shortest Paths",
              properties: {
                learningStatus: true,
                revisionCount: 3,
                practiceCount: 3,
                testCount: 1,
              },
              createdAt: now,
              updatedAt: now,
              topicDetails: { isImportant: false },
            },
            {
              id: TOPIC_IDS.sysT1,
              title: "CPU Scheduling",
              properties: {
                learningStatus: true,
                revisionCount: 0,
                practiceCount: 0,
                testCount: 0,
              },
              createdAt: now,
              updatedAt: now,
              topicDetails: { isImportant: false },
            },
            {
              id: TOPIC_IDS.mathT1,
              title: "SVD",
              properties: {
                learningStatus: false,
                revisionCount: 0,
                practiceCount: 0,
                testCount: 0,
              },
              createdAt: now,
              updatedAt: now,
              topicDetails: { isImportant: false },
            },
          ]
          return rows.filter((row) => requested.has(row.id))
        }

        return []
      },
    },
    blockRelation: {
      findMany: async (args: { where?: { relationTypeId?: string } }) => {
        relationFindManyCalls += 1
        const typeId = args.where?.relationTypeId

        if (typeId === REL_TYPE_IDS["exam-prep.exam-has-subject"]) {
          return [
            {
              fromBlockId: EXAM_IDS.inProgress,
              toBlockId: SUBJECT_IDS.sharedAlgorithms,
              position: 0,
              examSubject: { weightage: 75, isRequired: true },
            },
            {
              fromBlockId: EXAM_IDS.inProgress,
              toBlockId: SUBJECT_IDS.systems,
              position: 1,
              examSubject: { weightage: 25, isRequired: true },
            },
            {
              fromBlockId: EXAM_IDS.notStarted,
              toBlockId: SUBJECT_IDS.mathZero,
              position: 0,
              examSubject: { weightage: 0, isRequired: true },
            },
            {
              fromBlockId: EXAM_IDS.completed,
              toBlockId: SUBJECT_IDS.sharedAlgorithms,
              position: 0,
              examSubject: { weightage: 100, isRequired: true },
            },
            {
              fromBlockId: EXAM_IDS.paused,
              toBlockId: SUBJECT_IDS.pausedSubj,
              position: 0,
              examSubject: { weightage: 100, isRequired: true },
            },
          ]
        }

        if (typeId === REL_TYPE_IDS["exam-prep.subject-has-chapter"]) {
          return [
            {
              fromBlockId: SUBJECT_IDS.sharedAlgorithms,
              toBlockId: CHAPTER_IDS.algCh1,
              position: 0,
            },
            {
              fromBlockId: SUBJECT_IDS.systems,
              toBlockId: CHAPTER_IDS.sysCh1,
              position: 0,
            },
            {
              fromBlockId: SUBJECT_IDS.mathZero,
              toBlockId: CHAPTER_IDS.mathCh1,
              position: 0,
            },
          ]
        }

        if (typeId === REL_TYPE_IDS["exam-prep.chapter-has-topic"]) {
          return [
            {
              fromBlockId: CHAPTER_IDS.algCh1,
              toBlockId: TOPIC_IDS.algT1,
              position: 0,
            },
            {
              fromBlockId: CHAPTER_IDS.sysCh1,
              toBlockId: TOPIC_IDS.sysT1,
              position: 0,
            },
            {
              fromBlockId: CHAPTER_IDS.mathCh1,
              toBlockId: TOPIC_IDS.mathT1,
              position: 0,
            },
          ]
        }

        return []
      },
    },
    testRecord: {
      findMany: async () => {
        testRecordFindManyCalls += 1
        const now = new Date("2026-12-15T00:00:00.000Z")
        return [
          {
            id: "tr-1",
            examId: EXAM_IDS.completed,
            subjectId: SUBJECT_IDS.sharedAlgorithms,
            chapterId: CHAPTER_IDS.algCh1,
            scope: "CHAPTER",
            marksObtained: 10,
            totalMarks: 10,
            attemptedAt: now,
            createdAt: now,
            targetChapters: [],
          },
          {
            id: "tr-2",
            examId: EXAM_IDS.completed,
            subjectId: SUBJECT_IDS.sharedAlgorithms,
            chapterId: null,
            scope: "SUBJECT",
            marksObtained: 20,
            totalMarks: 20,
            attemptedAt: now,
            createdAt: now,
            targetChapters: [],
          },
        ]
      },
    },
    toolInstallation: {
      findFirst: async () => null,
    },
  },
}))

const { getExamsOverview } = await import(
  "@/lib/tools/definitions/exam-prep/repository"
)

beforeEach(() => {
  examBlockFindManyCalls = 0
  subjectBlockFindManyCalls = 0
  chapterBlockFindManyCalls = 0
  topicBlockFindManyCalls = 0
  relationFindManyCalls = 0
  testRecordFindManyCalls = 0
})

describe("Exam Prep overview rollup calculations", () => {
  test("handles empty subjects (0%, 0 counts, not_started)", () => {
    const rollup = calculateExamRollup({ subjects: [] })

    expect(rollup).toEqual({
      progressPercent: 0,
      subjectCount: 0,
      topicCount: 0,
      stageProgress: { learning: 0, revision: 0, practice: 0, test: 0 },
      lifecycleStatus: "not_started",
      subjectScores: [],
    })
  })

  test("computes weightage-weighted overall and 4-stage rollups when weightages sum > 0", () => {
    const rollup = calculateExamRollup({
      subjects: [
        {
          subjectId: "s1",
          subjectTitle: "Algorithms",
          weightage: 75,
          topicCount: 10,
          hasActivity: true,
          progress: {
            overall: 100,
            learning: 100,
            revision: 100,
            practice: 100,
            test: 100,
          },
        },
        {
          subjectId: "s2",
          subjectTitle: "Systems",
          weightage: 25,
          topicCount: 4,
          hasActivity: true,
          progress: {
            overall: 20,
            learning: 40,
            revision: 20,
            practice: 0,
            test: 0,
          },
        },
      ],
    })

    // 0.75 * 100 + 0.25 * 20 = 80
    expect(rollup.progressPercent).toBe(80)
    expect(rollup.subjectCount).toBe(2)
    expect(rollup.topicCount).toBe(14)
    expect(rollup.stageProgress).toEqual({
      learning: 85, // 75 + 10
      revision: 80, // 75 + 5
      practice: 75,
      test: 75,
    })
    expect(rollup.lifecycleStatus).toBe("active")
  })

  test("falls back to equal-weighted average when subject weightages sum to 0", () => {
    const rollup = calculateExamRollup({
      subjects: [
        {
          subjectId: "s1",
          subjectTitle: "Subject A",
          weightage: 0,
          topicCount: 3,
          hasActivity: true,
          progress: {
            overall: 100,
            learning: 100,
            revision: 100,
            practice: 100,
            test: 100,
          },
        },
        {
          subjectId: "s2",
          subjectTitle: "Subject B",
          weightage: 0,
          topicCount: 3,
          hasActivity: false,
          progress: {
            overall: 0,
            learning: 0,
            revision: 0,
            practice: 0,
            test: 0,
          },
        },
      ],
    })

    expect(rollup.progressPercent).toBe(50)
    expect(rollup.stageProgress).toEqual({
      learning: 50,
      revision: 50,
      practice: 50,
      test: 50,
    })
    expect(rollup.lifecycleStatus).toBe("active")
  })

  test("derives lifecycle status accurately and preserves paused/archived overrides", () => {
    expect(
      calculateExamRollup({
        subjects: [
          {
            subjectId: "s1",
            subjectTitle: "S1",
            weightage: 10,
            topicCount: 5,
            hasActivity: false,
            progress: {
              overall: 0,
              learning: 0,
              revision: 0,
              practice: 0,
              test: 0,
            },
          },
        ],
        userStateStatus: "ACTIVE",
      }).lifecycleStatus
    ).toBe("not_started")

    // Small topic/test activity that rounds to 0% still counts as active
    expect(
      calculateExamRollup({
        subjects: [
          {
            subjectId: "s1",
            subjectTitle: "S1",
            weightage: 10,
            topicCount: 200,
            hasActivity: true,
            progress: {
              overall: 0.2,
              learning: 0.5,
              revision: 0,
              practice: 0,
              test: 0,
            },
          },
        ],
      }).lifecycleStatus
    ).toBe("active")

    expect(
      calculateExamRollup({
        subjects: [
          {
            subjectId: "s1",
            subjectTitle: "S1",
            weightage: 10,
            topicCount: 2,
            hasActivity: true,
            progress: {
              overall: 100,
              learning: 100,
              revision: 100,
              practice: 100,
              test: 100,
            },
          },
        ],
      }).lifecycleStatus
    ).toBe("completed")

    expect(
      calculateExamRollup({
        subjects: [
          {
            subjectId: "s1",
            subjectTitle: "S1",
            weightage: 10,
            topicCount: 2,
            hasActivity: true,
            progress: {
              overall: 100,
              learning: 100,
              revision: 100,
              practice: 100,
              test: 100,
            },
          },
        ],
        userStateStatus: "PAUSED",
      }).lifecycleStatus
    ).toBe("paused")

    expect(
      calculateExamRollup({
        subjects: [],
        userStateStatus: "ARCHIVED",
      }).lifecycleStatus
    ).toBe("archived")
  })

  test("selects lowest-progress active subject across non-paused unfinished exams", () => {
    const focus = selectQuickFocusSubject([
      {
        id: "paused-exam",
        title: "Paused",
        lifecycleStatus: "paused",
        subjects: [
          { subjectId: "p1", subjectTitle: "Paused Subj", overallProgress: 0 },
        ],
      },
      {
        id: "completed-exam",
        title: "Completed",
        lifecycleStatus: "completed",
        subjects: [
          {
            subjectId: "c1",
            subjectTitle: "Done Subj",
            overallProgress: 100,
          },
        ],
      },
      {
        id: "active-exam",
        title: "GATE CS",
        lifecycleStatus: "active",
        subjects: [
          {
            subjectId: "s-high",
            subjectTitle: "Algorithms",
            overallProgress: 75,
          },
          {
            subjectId: "s-low",
            subjectTitle: "Operating Systems",
            overallProgress: 20,
          },
        ],
      },
    ])

    expect(focus).toEqual({
      examId: "active-exam",
      examTitle: "GATE CS",
      subjectId: "s-low",
      subjectTitle: "Operating Systems",
      overallProgress: 20,
    })

    expect(
      selectQuickFocusSubject([
        {
          id: "empty-exam",
          title: "Empty",
          lifecycleStatus: "not_started",
          subjects: [],
        },
      ])
    ).toBeNull()
  })
})

describe("Exam Prep date and countdown formatting", () => {
  test("formats >30d, <=30d, Today, Past, and missing dates cleanly", () => {
    const opts = { referenceDateIso: "2026-12-17", timeZone: "UTC" }

    // > 30 days (51 days)
    const far = formatExamDateAndCountdown(
      {
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "expected",
      },
      opts
    )
    expect(far.dateLabel).toBe("Feb 6, 2027")
    expect(far.scheduleStatusLabel).toBe("Expected")
    expect(far.countdown).toEqual({
      label: "51d left",
      tone: "upcoming",
      daysRemaining: 51,
    })

    // <= 30 days (exactly 30 days)
    const soon = formatExamDateAndCountdown(
      {
        expectedStartDate: "2027-01-16",
        officialStartAt: null,
        scheduleStatus: "announced",
      },
      opts
    )
    expect(soon.dateLabel).toBe("Jan 16, 2027")
    expect(soon.scheduleStatusLabel).toBe("Announced")
    expect(soon.countdown).toEqual({
      label: "30d left",
      tone: "soon",
      daysRemaining: 30,
    })

    // Today (0 days)
    const today = formatExamDateAndCountdown(
      {
        expectedStartDate: "2026-12-10",
        officialStartAt: "2026-12-17T09:00:00.000Z",
        scheduleStatus: "confirmed",
      },
      opts
    )
    expect(today.dateLabel).toBe("Dec 17, 2026")
    expect(today.scheduleStatusLabel).toBe("Confirmed")
    expect(today.countdown).toEqual({
      label: "Today",
      tone: "today",
      daysRemaining: 0,
    })

    // Past (< 0 days)
    const past = formatExamDateAndCountdown(
      {
        expectedStartDate: "2026-12-01",
        officialStartAt: null,
        scheduleStatus: "expected",
      },
      opts
    )
    expect(past.dateLabel).toBe("Dec 1, 2026")
    expect(past.countdown).toEqual({
      label: "Past",
      tone: "past",
      daysRemaining: -16,
    })

    // Missing date
    const missing = formatExamDateAndCountdown(
      {
        expectedStartDate: null,
        officialStartAt: null,
        scheduleStatus: "expected",
      },
      opts
    )
    expect(missing.dateLabel).toBeNull()
    expect(missing.countdown).toBeNull()
  })

  test("builds 3-card StudyFocusSummary skipping paused exams", () => {
    const exams: ExamOverviewCardData[] = [
      {
        id: "paused",
        title: "Paused Earlier Exam",
        expectedStartDate: "2026-12-20",
        officialStartAt: null,
        scheduleStatus: "expected",
        lifecycleStatus: "paused",
        progressPercent: 10,
        subjectCount: 2,
        topicCount: 10,
      },
      {
        id: "active-1",
        title: "GATE CS 2027",
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "expected",
        lifecycleStatus: "active",
        progressPercent: 60,
        subjectCount: 3,
        topicCount: 15,
      },
      {
        id: "active-2",
        title: "GATE DA 2027",
        expectedStartDate: "2027-02-13",
        officialStartAt: null,
        scheduleStatus: "confirmed",
        lifecycleStatus: "not_started",
        progressPercent: 0,
        subjectCount: 2,
        topicCount: 10,
      },
    ]

    const summary = buildStudyFocusSummary(
      exams,
      {
        examId: "active-1",
        examTitle: "GATE CS 2027",
        subjectId: "subj-1",
        subjectTitle: "Operating Systems",
        overallProgress: 20,
      },
      { referenceDateIso: "2026-12-17", timeZone: "UTC" }
    )

    expect(summary.milestone?.exam.id).toBe("active-1")
    expect(summary.milestone?.dateSummary.countdown?.label).toBe("51d left")
    expect(summary.coverage).toEqual({
      averageProgress: 30,
      subjectCount: 5,
      topicCount: 25,
      activeExamCount: 2,
    })
    expect(summary.quickAction).toEqual({
      kind: "subject",
      target: {
        examId: "active-1",
        examTitle: "GATE CS 2027",
        subjectId: "subj-1",
        subjectTitle: "Operating Systems",
        overallProgress: 20,
      },
    })

    const fallbackSummary = buildStudyFocusSummary(exams, null, {
      referenceDateIso: "2026-12-17",
      timeZone: "UTC",
    })
    expect(fallbackSummary.quickAction).toEqual({
      kind: "exam",
      exam: exams[1],
    })
  })
})

describe("getExamsOverview batched rollup repository", () => {
  test("computes canonical exam progress, stage rollup, lifecycle groups, and quickFocusSubject in a single bounded batch", async () => {
    const overview = await getExamsOverview(
      WORKSPACE_ID,
      "study-prep",
      INSTALLATION_ID
    )

    expect(overview.issue).toBeNull()
    // Archived exam is excluded; 4 exams remain
    expect(overview.exams.map((exam) => exam.id)).toEqual([
      EXAM_IDS.inProgress,
      EXAM_IDS.notStarted,
      EXAM_IDS.completed,
      EXAM_IDS.paused,
    ])

    // Bounded query counts (zero per-exam N+1 waterfalls)
    expect(examBlockFindManyCalls).toBe(1)
    expect(subjectBlockFindManyCalls).toBe(1)
    expect(chapterBlockFindManyCalls).toBe(1)
    expect(topicBlockFindManyCalls).toBe(1)
    expect(relationFindManyCalls).toBe(3)
    expect(testRecordFindManyCalls).toBe(1)

    const [inProgress, notStarted, completed, paused] = overview.exams

    // GATE CS 2027:
    // - sharedAlgorithms (weight 75): learned 100, rev 100, prac 100, test 0 -> overall = 85 (0.25*100 + 0.3*100 + 0.3*100 + 0.15*0)
    // - systems (weight 25): learned 100, rev 0, prac 0, test 0 -> overall = 25
    // Weighted overall = 0.75 * 85 + 0.25 * 25 = 70
    expect(inProgress.lifecycleStatus).toBe("active")
    expect(inProgress.progressPercent).toBe(70)
    expect(inProgress.subjectCount).toBe(2)
    expect(inProgress.topicCount).toBe(2)
    expect(inProgress.stageProgress).toEqual({
      learning: 100,
      revision: 75,
      practice: 75,
      test: 0,
    })

    // GATE DA 2027: stale ACTIVE userState overridden to not_started because 0% + no activity
    expect(notStarted.lifecycleStatus).toBe("not_started")
    expect(notStarted.progressPercent).toBe(0)
    expect(notStarted.subjectCount).toBe(1)
    expect(notStarted.topicCount).toBe(1)

    // Algorithms Sprint: shares sharedAlgorithms, but has exam-scoped test records completing test target -> 100%
    expect(completed.lifecycleStatus).toBe("completed")
    expect(completed.progressPercent).toBe(100)
    expect(completed.stageProgress).toEqual({
      learning: 100,
      revision: 100,
      practice: 100,
      test: 100,
    })

    // Paused Elective: explicit PAUSED override preserved
    expect(paused.lifecycleStatus).toBe("paused")
    expect(paused.progressPercent).toBe(0)

    // Lowest-progress active subject across unfinished non-paused exams:
    // Linear Algebra (0% in GATE DA) vs Operating Systems (25% in GATE CS)
    expect(overview.quickFocusSubject).toEqual({
      examId: EXAM_IDS.notStarted,
      examTitle: "GATE DA 2027",
      subjectId: SUBJECT_IDS.mathZero,
      subjectTitle: "Linear Algebra",
      overallProgress: 0,
    })
  })
})
