// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { readFileSync } from "node:fs"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  buildMonthHeatmapGrid,
  computeDayIntensity,
  computeStudyStreaks,
  shiftIsoDateKey,
  shiftYearMonth,
  type StudyTimelineMonthData,
} from "@/lib/workspaces/study-timeline-model"

mock.module("server-only", () => ({}))
const { StudyTimelineCard } = await import(
  "@/components/workspace/study-timeline-card"
)

describe("study timeline pure helpers", () => {
  test("computeStudyStreaks handles today, yesterday, broken streaks, duplicates, and max streak", () => {
    expect(computeStudyStreaks([], "2026-12-28")).toEqual({
      totalActiveDays: 0,
      currentStreak: 0,
      maxStreak: 0,
    })

    // Streak ending on todayKey (with duplicate date)
    expect(
      computeStudyStreaks(
        ["2026-12-28", "2026-12-28", "2026-12-27", "2026-12-26", "2026-12-10"],
        "2026-12-28"
      )
    ).toEqual({
      totalActiveDays: 4,
      currentStreak: 3,
      maxStreak: 3,
    })

    // Streak ending on yesterday (morning before first activity today)
    expect(
      computeStudyStreaks(
        ["2026-12-27", "2026-12-26", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"],
        "2026-12-28"
      )
    ).toEqual({
      totalActiveDays: 6,
      currentStreak: 2,
      maxStreak: 4,
    })

    // Broken streak (gap >= 2 days before today)
    expect(
      computeStudyStreaks(["2026-12-25", "2026-12-24", "2026-12-23"], "2026-12-28")
    ).toEqual({
      totalActiveDays: 3,
      currentStreak: 0,
      maxStreak: 3,
    })
  })

  test("computeDayIntensity maps counts to tiers 0..3", () => {
    expect(computeDayIntensity(0)).toBe(0)
    expect(computeDayIntensity(-2)).toBe(0)
    expect(computeDayIntensity(1)).toBe(1)
    expect(computeDayIntensity(2)).toBe(1)
    expect(computeDayIntensity(3)).toBe(2)
    expect(computeDayIntensity(6)).toBe(2)
    expect(computeDayIntensity(7)).toBe(3)
    expect(computeDayIntensity(25)).toBe(3)
  })

  test("buildMonthHeatmapGrid builds 35/42 cell grids with intensity tiers and exam day markers", () => {
    // Dec 2026 starts on Tuesday (dow=2), 31 days -> 33 <= 35 cells
    const decCells = buildMonthHeatmapGrid(
      2026,
      12,
      {
        "2026-12-01": 1,
        "2026-12-10": 4,
        "2026-12-28": 8,
      },
      ["2026-12-20"]
    )
    expect(decCells).toHaveLength(35)
    expect(decCells.find((c) => c.dateKey === "2026-12-01")?.intensity).toBe(1)
    expect(decCells.find((c) => c.dateKey === "2026-12-10")?.intensity).toBe(2)
    expect(decCells.find((c) => c.dateKey === "2026-12-28")?.intensity).toBe(3)
    expect(decCells.find((c) => c.dateKey === "2026-12-20")?.isExamDay).toBe(true)
    expect(decCells.find((c) => c.dateKey === "2026-11-30")?.inCurrentMonth).toBe(false)

    // Aug 2026 starts on Saturday (dow=6), 31 days -> 37 > 35 -> 42 cells
    expect(buildMonthHeatmapGrid(2026, 8, {}, [])).toHaveLength(42)

    expect(shiftIsoDateKey("2026-01-01", -1)).toBe("2025-12-31")
    expect(shiftYearMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 })
    expect(shiftYearMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 })
  })

  test("StudyTimelineCard renders semantic tokens cleanly with zero hardcoded hex", () => {
    const sampleData: StudyTimelineMonthData = {
      year: 2026,
      month: 12,
      timeZone: "Asia/Kolkata",
      todayKey: "2026-12-28",
      streaks: { totalActiveDays: 12, currentStreak: 4, maxStreak: 7 },
      countsByDate: { "2026-12-28": 2 },
      examDateKeys: ["2026-12-30"],
      cells: buildMonthHeatmapGrid(
        2026,
        12,
        { "2026-12-28": 2 },
        ["2026-12-30"]
      ),
      eventsByDate: {
        "2026-12-28": [
          {
            id: "ev-1",
            kind: "revision",
            dateKey: "2026-12-28",
            occurredAt: "2026-12-28T01:23:00.000Z",
            title: "CPU Scheduling",
            subtitle: "Revised (+1)",
            subjectTitle: "Operating Systems",
            blockId: "topic-1",
            href: "/workspace/demo-ws/exam-prep/exam-1/subjects/subj-1",
          },
          {
            id: "pr-1",
            kind: "practice",
            dateKey: "2026-12-28",
            occurredAt: "2026-12-28T03:00:00.000Z",
            title: "Daily Warm-Up",
            subtitle: "12/15 correct",
            subjectTitle: "Algorithms",
            href: "/workspace/demo-ws/assessments/practice/sess-1",
          },
        ],
      },
    }

    const html = renderToStaticMarkup(
      React.createElement(StudyTimelineCard, {
        workspaceSlug: "demo-ws",
        initialData: sampleData,
      })
    )
    expect(html).toContain("Study Timeline")
    expect(html).toContain("1 / 28 days")
    expect(html).toContain("4% consistency · 12 active this year")
    expect(html).toContain("Active today")
    expect(html).toContain("December 2026")
    expect(html).toContain("December 28, 2026")
    expect(html).toContain("Current Streak")
    expect(html).toContain("Max Streak")
    expect(html).toContain("CPU Scheduling")
    expect(html).toContain("Operating Systems")
    expect(html).toContain("Daily Warm-Up")
    expect(html).toContain("12/15 correct")
    expect(html).toContain("Exam Day")
    expect(html).toContain("bg-success-soft")

    // Empty today shows "Log today" cue and hides redundant "0 activities" pill.
    const emptyTodayHtml = renderToStaticMarkup(
      React.createElement(StudyTimelineCard, {
        workspaceSlug: "demo-ws",
        initialData: {
          ...sampleData,
          countsByDate: {},
          cells: buildMonthHeatmapGrid(2026, 12, {}, []),
          eventsByDate: {},
        },
      })
    )
    expect(emptyTodayHtml).toContain("0 / 28 days")
    expect(emptyTodayHtml).toContain("Log today")
    expect(emptyTodayHtml).not.toContain(">0 activities<")

    const source = readFileSync("components/workspace/study-timeline-card.tsx", "utf8")
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })
})
