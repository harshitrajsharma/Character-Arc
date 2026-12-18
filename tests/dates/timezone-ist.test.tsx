// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { formatExamDateAndCountdown } from "@/lib/tools/exam-prep/overview"
import {
  DEFAULT_APP_TIMEZONE,
  parseIsoDateInTimeZone,
} from "@/lib/dates/timezone"
import { formatAsOf } from "@/components/tools/exam-prep/subjects/exam-recommendations/exam-subject-recommendations"
import { RecommendationRail } from "@/components/tools/exam-prep/subjects/exam-recommendations/recommendation-rail"

describe("IST timezone alignment and RecommendationRail edge fades", () => {
  test("resolves 2026-12-18T19:13:00Z to Dec 19, 2026 and 49 days left for 2027-02-06 in Asia/Kolkata", () => {
    const now = new Date("2026-12-18T19:13:00.000Z") // 2026-12-19 00:43 IST

    expect(formatAsOf(now)).toBe("As of Dec 19, 2026")
    expect(formatAsOf(now, DEFAULT_APP_TIMEZONE)).toBe("As of Dec 19, 2026")
    expect(formatAsOf(now, "UTC")).toBe("As of Dec 18, 2026")

    const summary = formatExamDateAndCountdown(
      {
        expectedStartDate: "2027-02-06",
        officialStartAt: null,
        scheduleStatus: "expected",
      },
      { now }
    )
    expect(summary.dateLabel).toBe("Feb 6, 2027")
    expect(summary.countdown).toEqual({
      label: "49d left",
      tone: "upcoming",
      daysRemaining: 49,
    })

    // Countdown target instant is midnight IST on Feb 6, 2027 (48d 23h 17m away).
    const targetInstant = parseIsoDateInTimeZone(
      "2027-02-06",
      DEFAULT_APP_TIMEZONE
    )!
    const diffMs = targetInstant.getTime() - now.getTime()
    const days = Math.floor(diffMs / 86_400_000)
    const hours = Math.floor((diffMs % 86_400_000) / 3_600_000)
    const minutes = Math.floor((diffMs % 3_600_000) / 60_000)
    expect({ days, hours, minutes }).toEqual({ days: 48, hours: 23, minutes: 17 })
  })

  test("RecommendationRail wraps edge chevron controls in semantic background fade overlays", () => {
    const html = renderToStaticMarkup(
      <RecommendationRail labelledBy="exam-recommendations-heading">
        <div role="listitem">Lane 1</div>
      </RecommendationRail>
    )
    expect(html).toContain("bg-gradient-to-r from-background via-background/85 to-transparent")
    expect(html).toContain("bg-gradient-to-l from-background via-background/85 to-transparent")
    expect(html).toContain('aria-label="Previous recommendation group"')
    expect(html).toContain('aria-label="Next recommendation group"')
  })
})
