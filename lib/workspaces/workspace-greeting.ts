import { resolveAppTimeZone } from "@/lib/dates/timezone"

export type CandidateGreeting = {
  heading: string
  subtitle: string
}

function extractFirstName(name: string | null | undefined): string {
  if (!name) return ""
  const firstToken = name.trim().split(/\s+/)[0] ?? ""
  if (!firstToken) return ""
  return firstToken[0].toLocaleUpperCase() + firstToken.slice(1)
}

function getLocalHour(now: Date, timeZone: string): number {
  const safeZone = resolveAppTimeZone(timeZone)
  const raw = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    hour12: false,
    timeZone: safeZone,
  }).format(now)
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return 0
  return parsed === 24 ? 0 : parsed % 24
}

export function getCandidateGreeting({
  name,
  timeZone,
  now = new Date(),
}: {
  name?: string | null
  timeZone?: string | null
  now?: Date
}): CandidateGreeting {
  const firstName = extractFirstName(name)
  const suffix = firstName ? `, ${firstName}` : ""
  const hour = getLocalHour(now, resolveAppTimeZone(timeZone))

  if (hour >= 4 && hour <= 7) {
    return {
      heading: `Early start${suffix}`,
      subtitle:
        "Quiet hours are gold for hard concepts. Lock in one focused block.",
    }
  }
  if (hour >= 8 && hour <= 11) {
    return {
      heading: `Good morning${suffix}`,
      subtitle:
        "Fresh mind, best retention. Tackle your highest-priority topic first.",
    }
  }
  if (hour >= 12 && hour <= 16) {
    return {
      heading: `Good afternoon${suffix}`,
      subtitle:
        "Steady momentum beats cramming. Clear a revision or practice set.",
    }
  }
  if (hour >= 17 && hour <= 20) {
    return {
      heading: `Good evening${suffix}`,
      subtitle: "Great window to review weak spots or run a timed drill.",
    }
  }
  return {
    heading: `Still at it${suffix}`,
    subtitle:
      "Wrap up a light revision and protect your sleep—memory consolidates overnight.",
  }
}
