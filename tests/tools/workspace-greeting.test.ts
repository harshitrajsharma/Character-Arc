// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import { getCandidateGreeting } from "@/lib/workspaces/workspace-greeting"

describe("getCandidateGreeting", () => {
  test("covers all 5 IST time-of-day buckets including midnight (00:00 / '24')", () => {
    // 05:30 IST = 00:00 UTC -> Early start (04-07)
    expect(
      getCandidateGreeting({
        name: "Harshit",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T00:00:00.000Z"),
      })
    ).toEqual({
      heading: "Early start, Harshit",
      subtitle:
        "Quiet hours are gold for hard concepts. Lock in one focused block.",
    })

    // 09:30 IST = 04:00 UTC -> Good morning (08-11)
    expect(
      getCandidateGreeting({
        name: "Harshit",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T04:00:00.000Z"),
      })
    ).toEqual({
      heading: "Good morning, Harshit",
      subtitle:
        "Fresh mind, best retention. Tackle your highest-priority topic first.",
    })

    // 14:30 IST = 09:00 UTC -> Good afternoon (12-16)
    expect(
      getCandidateGreeting({
        name: "Harshit",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T09:00:00.000Z"),
      })
    ).toEqual({
      heading: "Good afternoon, Harshit",
      subtitle:
        "Steady momentum beats cramming. Clear a revision or practice set.",
    })

    // 19:00 IST = 13:30 UTC -> Good evening (17-20)
    expect(
      getCandidateGreeting({
        name: "Harshit",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T13:30:00.000Z"),
      })
    ).toEqual({
      heading: "Good evening, Harshit",
      subtitle: "Great window to review weak spots or run a timed drill.",
    })

    // 23:00 IST = 17:30 UTC -> Still at it (21-03)
    expect(
      getCandidateGreeting({
        name: "Harshit",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T17:30:00.000Z"),
      })
    ).toEqual({
      heading: "Still at it, Harshit",
      subtitle:
        "Wrap up a light revision and protect your sleep—memory consolidates overnight.",
    })

    // Midnight 00:00 UTC in UTC timezone (where Intl hour12:false can format "24")
    expect(
      getCandidateGreeting({
        name: "Harshit",
        timeZone: "UTC",
        now: new Date("2026-12-19T00:00:00.000Z"),
      }).heading
    ).toBe("Still at it, Harshit")
  })

  test("extracts capitalized first name token from multi-word names and omits suffix when empty", () => {
    expect(
      getCandidateGreeting({
        name: "Harshit Raj sharma",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T04:00:00.000Z"),
      }).heading
    ).toBe("Good morning, Harshit")

    expect(
      getCandidateGreeting({
        name: "   priya verma",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T04:00:00.000Z"),
      }).heading
    ).toBe("Good morning, Priya")

    expect(
      getCandidateGreeting({
        name: "   ",
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T04:00:00.000Z"),
      })
    ).toEqual({
      heading: "Good morning",
      subtitle:
        "Fresh mind, best retention. Tackle your highest-priority topic first.",
    })

    expect(
      getCandidateGreeting({
        name: null,
        timeZone: "Asia/Kolkata",
        now: new Date("2026-12-19T00:00:00.000Z"),
      }).heading
    ).toBe("Early start")
  })
})
