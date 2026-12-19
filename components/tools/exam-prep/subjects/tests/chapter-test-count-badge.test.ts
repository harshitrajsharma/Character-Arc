import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  getChapterTestCounts,
  type ChapterTestRecordInput,
} from "./chapter-test-count-badge"
import type {
  ScheduledTest,
  SubjectLinkedAssessment,
} from "@/types/progressapp/domain"

const CHAPTER_ID = "ch-1"
const OTHER_CHAPTER_ID = "ch-2"

function mockAssessment(
  id: string,
  attemptStatuses: Array<
    SubjectLinkedAssessment["attempts"][number]["status"]
  >,
  targetChapterIds: string[] = [CHAPTER_ID]
): SubjectLinkedAssessment {
  return {
    assessmentId: id,
    title: `Mock ${id}`,
    status: "PUBLISHED",
    durationMinutes: 60,
    linkage: "context",
    targetsWholeSubject: false,
    targetChapterIds,
    attempts: attemptStatuses.map((status, index) => ({
      id: `${id}-att-${index}`,
      status,
      score: status === "EVALUATED" ? 10 : null,
      maxScore: 20,
      startedAt: "2026-12-01T10:00:00.000Z",
      submittedAt:
        status === "EVALUATED" || status === "SUBMITTED"
          ? "2026-12-01T11:00:00.000Z"
          : null,
    })),
  }
}

function manualRecord(
  id: string,
  overrides: Partial<ChapterTestRecordInput> = {}
): ChapterTestRecordInput {
  return {
    id,
    examId: "exam-1",
    subjectId: "subj-1",
    chapterId: CHAPTER_ID,
    targetChapterIds: [CHAPTER_ID],
    title: `Manual ${id}`,
    marksObtained: 15,
    totalMarks: 20,
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  }
}

function scheduledPlan(
  id: string,
  overrides: Partial<ScheduledTest> = {}
): ScheduledTest {
  return {
    id,
    examId: "exam-1",
    subjectId: "subj-1",
    title: `Plan ${id}`,
    scope: "chapter",
    status: "scheduled",
    scheduledFor: "2026-12-20",
    durationMinutes: 45,
    totalMarks: 20,
    notes: null,
    revision: 1,
    rescheduleCount: 0,
    completedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    targetChapterIds: [CHAPTER_ID],
    testRecordId: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  }
}

describe("getChapterTestCounts", () => {
  it("returns 0/0 and not completed when no chapter tests exist", () => {
    const counts = getChapterTestCounts({
      assessments: [
        mockAssessment("other-ch", ["EVALUATED"], [OTHER_CHAPTER_ID]),
      ],
      scheduledTests: [
        scheduledPlan("other-plan", { targetChapterIds: [OTHER_CHAPTER_ID] }),
      ],
      testRecords: [
        manualRecord("other-rec", {
          chapterId: OTHER_CHAPTER_ID,
          targetChapterIds: [OTHER_CHAPTER_ID],
        }),
      ],
      chapterId: CHAPTER_ID,
    })

    assert.equal(counts.attempted, 0)
    assert.equal(counts.available, 0)
    assert.equal(counts.isComplete, false)
  })

  it("counts 1 evaluated out of 3 linked mock tests as 1/3", () => {
    const counts = getChapterTestCounts({
      assessments: [
        mockAssessment("m1", ["EVALUATED"]),
        mockAssessment("m2", []),
        mockAssessment("m3", ["SUBMITTED"]),
      ],
      scheduledTests: [],
      testRecords: [],
      chapterId: CHAPTER_ID,
    })

    assert.equal(counts.attempted, 1)
    assert.equal(counts.available, 3)
    assert.equal(counts.isComplete, false)
  })

  it("does not count in-progress mock tests as attempted (0/2)", () => {
    const counts = getChapterTestCounts({
      assessments: [
        mockAssessment("m1", ["IN_PROGRESS"]),
        mockAssessment("m2", []),
      ],
      scheduledTests: [],
      testRecords: [],
      chapterId: CHAPTER_ID,
    })

    assert.equal(counts.attempted, 0)
    assert.equal(counts.available, 2)
    assert.equal(counts.isComplete, false)
  })

  it("marks 2 evaluated out of 2 linked mock tests as completed (2/2)", () => {
    const counts = getChapterTestCounts({
      assessments: [
        mockAssessment("m1", ["EVALUATED", "IN_PROGRESS"]),
        mockAssessment("m2", ["EVALUATED"]),
      ],
      scheduledTests: [],
      testRecords: [],
      chapterId: CHAPTER_ID,
    })

    assert.equal(counts.attempted, 2)
    assert.equal(counts.available, 2)
    assert.equal(counts.isComplete, true)
  })

  it("combines mock tests, non-cancelled plans, and manual records without double-counting source='mock-test'", () => {
    const counts = getChapterTestCounts({
      assessments: [
        mockAssessment("m1", ["EVALUATED"]),
        mockAssessment("m2", []),
      ],
      scheduledTests: [
        scheduledPlan("p-open"),
        scheduledPlan("p-done", { status: "completed", testRecordId: "r-linked" }),
        scheduledPlan("p-cancelled", { status: "cancelled" }),
      ],
      testRecords: [
        manualRecord("r-linked", { scheduledTestId: "p-done" }),
        manualRecord("r-standalone"),
        manualRecord("r-mirrored-mock", { source: "mock-test" }),
      ],
      chapterId: CHAPTER_ID,
    })

    assert.equal(counts.attemptedMockTests, 1)
    assert.equal(counts.availableMockTests, 2)
    assert.equal(counts.completedManualTests, 2)
    assert.equal(counts.availableManualTests, 3)
    assert.equal(counts.attempted, 3)
    assert.equal(counts.available, 5)
    assert.equal(counts.isComplete, false)
  })
})
