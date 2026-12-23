// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import {
  computeLatestDrillOutcomes,
  computeProportionalDurationMinutes,
  formatDrillBadgeLabel,
  formatDrillTitle,
  isDrillAssessment,
  readDrillMeta,
  selectDrillQuestionIds,
} from "@/lib/tools/mock-tests/targeted-drill"

const PARENT_ID = "11111111-1111-4111-8111-111111111111"
const SOURCE_ATTEMPT_ID = "22222222-2222-4222-8222-222222222222"
const DRILL_ID = "33333333-3333-4333-8333-333333333333"
const DRILL_ATTEMPT_OLD = "44444444-4444-4444-8444-444444444444"
const DRILL_ATTEMPT_NEW = "55555555-5555-4555-8555-555555555555"

describe("targeted drill metadata helpers", () => {
  test("readDrillMeta and isDrillAssessment validate blueprint.drill strictly", () => {
    expect(readDrillMeta(null)).toBeNull()
    expect(readDrillMeta({})).toBeNull()
    expect(isDrillAssessment({})).toBe(false)
    expect(
      readDrillMeta({
        drill: {
          parentAssessmentId: "not-a-uuid",
          categories: ["persistent_gap"],
          createdAt: "2026-12-23T10:00:00.000Z",
        },
      })
    ).toBeNull()
    expect(
      readDrillMeta({
        drill: {
          parentAssessmentId: PARENT_ID,
          categories: [],
          createdAt: "2026-12-23T10:00:00.000Z",
        },
      })
    ).toBeNull()

    const meta = readDrillMeta({
      drill: {
        parentAssessmentId: PARENT_ID,
        categories: ["persistent_gap", "unattempted", "persistent_gap"],
        sections: ["quant", "quant", "reasoning"],
        sourceAttemptId: SOURCE_ATTEMPT_ID,
        createdAt: "2026-12-23T10:00:00.000Z",
      },
    })
    expect(meta).toEqual({
      parentAssessmentId: PARENT_ID,
      categories: ["persistent_gap", "unattempted"],
      sections: ["quant", "reasoning"],
      sourceAttemptId: SOURCE_ATTEMPT_ID,
      createdAt: "2026-12-23T10:00:00.000Z",
    })
    expect(isDrillAssessment({ drill: meta })).toBe(true)
  })

  test("formatDrillTitle formats single, multi-category, and overlong titles safely", () => {
    expect(formatDrillTitle("IBPS PO Mock 1", ["persistent_gap"], 6)).toBe(
      "IBPS PO Mock 1 — Persistent Gaps Drill (6 Qs)"
    )
    expect(
      formatDrillTitle("IBPS PO Mock 1", ["persistent_gap", "regression"], 9)
    ).toBe("IBPS PO Mock 1 — Custom Drill (9 Qs)")

    const longParent = "A".repeat(250)
    const truncated = formatDrillTitle(longParent, ["unattempted"], 4)
    expect(truncated.length).toBeLessThanOrEqual(200)
    expect(truncated.endsWith(" — Skipped Drill (4 Qs)")).toBe(true)
    expect(truncated).toContain("…")
  })

  test("formatDrillBadgeLabel formats 1, 2, and 3+ category sets", () => {
    expect(formatDrillBadgeLabel(["persistent_gap"])).toBe("Persistent gaps")
    expect(formatDrillBadgeLabel(["regression"])).toBe("Regressions")
    expect(formatDrillBadgeLabel(["unattempted"])).toBe("Skipped")
    expect(formatDrillBadgeLabel(["persistent_gap", "unattempted"])).toBe(
      "Mixed: Gaps + Skipped"
    )
    expect(
      formatDrillBadgeLabel(["persistent_gap", "regression", "unattempted"])
    ).toBe("Mixed (3 types)")
  })

  test("computeProportionalDurationMinutes rounds safely with 1m floor and null guards", () => {
    expect(computeProportionalDurationMinutes(null, 5, 20)).toBeNull()
    expect(computeProportionalDurationMinutes(60, 0, 20)).toBeNull()
    expect(computeProportionalDurationMinutes(60, 5, 0)).toBeNull()
    expect(computeProportionalDurationMinutes(60, 5, 20)).toBe(15)
    expect(computeProportionalDurationMinutes(10, 1, 100)).toBe(1)
  })

  test("selectDrillQuestionIds mixes multiple categories and optional section filters", () => {
    const rows = [
      { questionId: "q1", section: "quant", mastery: { status: "persistent_gap" as const } },
      { questionId: "q2", section: "reasoning", mastery: { status: "persistent_gap" as const } },
      { questionId: "q3", section: "quant", mastery: { status: "unattempted" as const } },
      { questionId: "q4", section: "english", mastery: { status: "regression" as const } },
      { questionId: "q5", section: "quant", mastery: { status: "flawless" as const } },
    ]

    expect(
      selectDrillQuestionIds(rows, ["persistent_gap", "unattempted"])
    ).toEqual(["q1", "q2", "q3"])
    expect(
      selectDrillQuestionIds(rows, ["persistent_gap", "unattempted"], ["quant"])
    ).toEqual(["q1", "q3"])
    expect(
      selectDrillQuestionIds(rows, ["regression"], ["quant", "reasoning"])
    ).toEqual([])
    expect(
      selectDrillQuestionIds(rows, ["regression"], ["english"])
    ).toEqual(["q4"])
  })

  test("computeLatestDrillOutcomes surfaces remediated vs missed without mutating full-paper status", () => {
    const fullTakeMs = Date.UTC(2026, 11, 20, 10, 0)
    const olderDrillAt = new Date(Date.UTC(2026, 11, 19, 10, 0))
    const newerDrillAt = new Date(Date.UTC(2026, 11, 21, 10, 0))

    const rows = [
      {
        questionId: "q-gap-fixed",
        mastery: { status: "persistent_gap" as const },
        latestFullPaperTakeAtMs: fullTakeMs,
      },
      {
        questionId: "q-reg-missed",
        mastery: { status: "regression" as const },
        latestFullPaperTakeAtMs: fullTakeMs,
      },
      {
        questionId: "q-flawless-old-drill",
        mastery: { status: "flawless" as const },
        latestFullPaperTakeAtMs: fullTakeMs,
      },
      {
        questionId: "q-flawless-new-drill",
        mastery: { status: "flawless" as const },
        latestFullPaperTakeAtMs: fullTakeMs,
      },
    ]

    const outcomes = computeLatestDrillOutcomes({
      rows,
      drillAttempts: [
        {
          drillAssessmentId: DRILL_ID,
          drillAttemptId: DRILL_ATTEMPT_OLD,
          submittedAt: olderDrillAt,
          verdicts: [
            { questionId: "q-gap-fixed", isCorrect: false },
            { questionId: "q-reg-missed", isCorrect: false },
            { questionId: "q-flawless-old-drill", isCorrect: false },
          ],
        },
        {
          drillAssessmentId: DRILL_ID,
          drillAttemptId: DRILL_ATTEMPT_NEW,
          submittedAt: newerDrillAt,
          verdicts: [
            { questionId: "q-gap-fixed", isCorrect: true },
            { questionId: "q-flawless-new-drill", isCorrect: false },
          ],
        },
      ],
    })

    // Primary full-paper statuses remain untouched.
    expect(rows[0].mastery.status).toBe("persistent_gap")
    expect(rows[1].mastery.status).toBe("regression")

    // Newer drill attempt overrides older verdict for q-gap-fixed.
    expect(outcomes.get("q-gap-fixed")).toEqual({
      status: "remediated",
      drillAssessmentId: DRILL_ID,
      drillAttemptId: DRILL_ATTEMPT_NEW,
      submittedAt: newerDrillAt.toISOString(),
    })
    // Persistent gap / regression still surface drill verdict even if older than latest full take.
    expect(outcomes.get("q-reg-missed")).toEqual({
      status: "missed",
      drillAssessmentId: DRILL_ID,
      drillAttemptId: DRILL_ATTEMPT_OLD,
      submittedAt: olderDrillAt.toISOString(),
    })
    // Flawless question ignores older drill verdict, surfaces newer drill verdict.
    expect(outcomes.has("q-flawless-old-drill")).toBe(false)
    expect(outcomes.get("q-flawless-new-drill")).toEqual({
      status: "missed",
      drillAssessmentId: DRILL_ID,
      drillAttemptId: DRILL_ATTEMPT_NEW,
      submittedAt: newerDrillAt.toISOString(),
    })
  })
})
