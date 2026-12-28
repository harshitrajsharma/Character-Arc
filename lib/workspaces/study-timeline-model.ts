export type StudyActivityKind = "learning" | "revision" | "practice" | "test"

export type StudyTimelineEvent = {
  id: string
  kind: StudyActivityKind
  dateKey: string
  occurredAt: string
  title: string
  subtitle: string
  subjectTitle?: string | null
  blockId?: string | null
  href?: string | null
}

export type StudyTimelineStreaks = {
  totalActiveDays: number
  currentStreak: number
  maxStreak: number
}

export type StudyTimelineDayCell = {
  dateKey: string
  dayOfMonth: number
  inCurrentMonth: boolean
  count: number
  intensity: 0 | 1 | 2 | 3
  isExamDay: boolean
}

export type StudyTimelineMonthData = {
  year: number
  /** 1-indexed month (1 = January, 12 = December). */
  month: number
  timeZone: string
  todayKey: string
  streaks: StudyTimelineStreaks
  countsByDate: Record<string, number>
  examDateKeys: string[]
  cells: StudyTimelineDayCell[]
  eventsByDate: Record<string, StudyTimelineEvent[]>
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export function isValidDateKey(value: string): boolean {
  const match = DATE_KEY_PATTERN.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  )
}

function toUtcDayNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number)
  return Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000)
}

export function shiftIsoDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number)
  const shifted = new Date(Date.UTC(y!, m! - 1, d! + deltaDays))
  return shifted.toISOString().slice(0, 10)
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const shifted = new Date(Date.UTC(year, month - 1 + deltaMonths, 1))
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
  }
}

export function computeDayIntensity(count: number): 0 | 1 | 2 | 3 {
  if (count <= 0) return 0
  if (count <= 2) return 1
  if (count <= 6) return 2
  return 3
}

/**
 * Computes study streaks from unique `YYYY-MM-DD` active dates.
 * Current streak counts consecutive days ending on `todayKey` or yesterday so
 * mornings do not prematurely display 0 before the first activity of the day.
 */
export function computeStudyStreaks(
  activeDateKeys: string[],
  todayKey: string
): StudyTimelineStreaks {
  const validSet = new Set(activeDateKeys.filter(isValidDateKey))
  const sorted = [...validSet].sort()
  if (sorted.length === 0) {
    return { totalActiveDays: 0, currentStreak: 0, maxStreak: 0 }
  }

  let maxStreak = 1
  let run = 1
  for (let i = 1; i < sorted.length; i += 1) {
    const diff = toUtcDayNumber(sorted[i]!) - toUtcDayNumber(sorted[i - 1]!)
    if (diff === 1) {
      run += 1
      if (run > maxStreak) maxStreak = run
    } else if (diff > 1) {
      run = 1
    }
  }

  let currentStreak = 0
  const yesterdayKey = isValidDateKey(todayKey)
    ? shiftIsoDateKey(todayKey, -1)
    : ""
  let cursor = validSet.has(todayKey)
    ? todayKey
    : yesterdayKey && validSet.has(yesterdayKey)
      ? yesterdayKey
      : ""

  while (cursor && validSet.has(cursor)) {
    currentStreak += 1
    cursor = shiftIsoDateKey(cursor, -1)
  }

  return {
    totalActiveDays: sorted.length,
    currentStreak,
    maxStreak,
  }
}

/**
 * Builds a 35- or 42-cell Sunday–Saturday calendar grid for a 1-indexed month.
 */
export function buildMonthHeatmapGrid(
  year: number,
  month: number,
  countsByDate: Readonly<Record<string, number>>,
  examDateKeys: ReadonlySet<string> | string[]
): StudyTimelineDayCell[] {
  const examSet =
    examDateKeys instanceof Set ? examDateKeys : new Set(examDateKeys)
  const firstDay = new Date(Date.UTC(year, month - 1, 1))
  const startDow = firstDay.getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const totalCells = startDow + daysInMonth > 35 ? 42 : 35

  const cells: StudyTimelineDayCell[] = []
  for (let i = 0; i < totalCells; i += 1) {
    const d = new Date(Date.UTC(year, month - 1, 1 - startDow + i))
    const dateKey = d.toISOString().slice(0, 10)
    const count = Math.max(0, countsByDate[dateKey] ?? 0)
    cells.push({
      dateKey,
      dayOfMonth: d.getUTCDate(),
      inCurrentMonth:
        d.getUTCFullYear() === year && d.getUTCMonth() === month - 1,
      count,
      intensity: computeDayIntensity(count),
      isExamDay: examSet.has(dateKey),
    })
  }
  return cells
}

/**
 * Returns a padded UTC query range covering a full local calendar month across
 * any IANA timezone offset ([-12h, +14h]). Callers bucket strictly by
 * `formatDateInTimeZone(timestamp, timeZone)`.
 */
export function getPaddedMonthRangeUtc(
  year: number,
  month: number
): { startUtc: Date; endUtc: Date; monthPrefix: string } {
  const startUtc = new Date(Date.UTC(year, month - 1, 0, 0, 0, 0, 0))
  const endUtc = new Date(Date.UTC(year, month, 2, 23, 59, 59, 999))
  const monthPrefix = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`
  return { startUtc, endUtc, monthPrefix }
}
