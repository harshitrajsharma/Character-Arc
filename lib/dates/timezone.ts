export const DEFAULT_APP_TIMEZONE = "Asia/Kolkata"

const ISO_LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Validates an IANA timezone identifier via Intl.DateTimeFormat and falls back
 * to `DEFAULT_APP_TIMEZONE` (`Asia/Kolkata`) when absent, blank, or invalid.
 */
export function resolveAppTimeZone(timeZone?: string | null): string {
  const candidate = timeZone?.trim()
  if (!candidate) return DEFAULT_APP_TIMEZONE
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(
      new Date(0)
    )
    return candidate
  } catch {
    return DEFAULT_APP_TIMEZONE
  }
}

/**
 * Parses a date-only `YYYY-MM-DD` string into the UTC instant representing
 * `00:00:00.000` in the resolved target timezone (DST-safe two-pass offset).
 */
export function parseIsoDateInTimeZone(
  value?: string | null,
  timeZone?: string | null
): Date | null {
  if (!value) return null
  const match = ISO_LOCAL_DATE_PATTERN.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0))

  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }

  const zone = resolveAppTimeZone(timeZone)
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  })

  const offsetAt = (ms: number) => {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(ms))
        .map((part) => [part.type, part.value])
    )
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second)
    )
    return asUtc - ms
  }

  const firstPass = probe.getTime() - offsetAt(probe.getTime())
  const secondPass = probe.getTime() - offsetAt(firstPass)
  return new Date(secondPass)
}
