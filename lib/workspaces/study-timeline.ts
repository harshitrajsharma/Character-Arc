import {
  BlockStatus,
  EvidenceSourceType,
  type Prisma,
} from "@/generated/prisma/client"
import { formatDateInTimeZone } from "@/lib/dates/local-date"
import { resolveAppTimeZone } from "@/lib/dates/timezone"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  buildMonthHeatmapGrid,
  computeStudyStreaks,
  getPaddedMonthRangeUtc,
  isValidDateKey,
  shiftIsoDateKey,
  type StudyActivityKind,
  type StudyTimelineEvent,
  type StudyTimelineMonthData,
} from "./study-timeline-model"

export const EXAM_PREP_TIMELINE_KEYS = [
  "exam-prep.learning",
  "exam-prep.revision",
  "exam-prep.practice",
  "exam-prep.test",
] as const

const KEY_TO_STAGE: Record<string, StudyActivityKind> = {
  "exam-prep.learning": "learning",
  "exam-prep.revision": "revision",
  "exam-prep.practice": "practice",
  "exam-prep.test": "test",
}

const STAGE_LABELS: Record<StudyActivityKind, string> = {
  learning: "Learned",
  revision: "Revised",
  practice: "Practiced",
  test: "Test",
}

type TopicLinkInfo = {
  topicTitle: string
  subjectTitle: string | null
  examId: string | null
  subjectId: string | null
}

async function resolveTopicLinks(
  db: Prisma.TransactionClient,
  workspaceId: string,
  topicIds: Iterable<string>,
  options?: { agentOnly?: boolean }
): Promise<Map<string, TopicLinkInfo>> {
  const uniqueIds = [...new Set(topicIds)].filter(Boolean)
  const result = new Map<string, TopicLinkInfo>()
  if (uniqueIds.length === 0) return result

  const topicBlocks = await db.block.findMany({
    where: {
      workspaceId,
      id: { in: uniqueIds },
      ...(options?.agentOnly ? { allowAgentAccess: true } : {}),
    },
    select: { id: true, title: true },
  })
  const visibleTopicIds = topicBlocks.map((b) => b.id)
  if (visibleTopicIds.length === 0) return result
  const topicTitleById = new Map(topicBlocks.map((b) => [b.id, b.title]))

  const topicToChapterEdges = await db.blockRelation.findMany({
    where: {
      workspaceId,
      toBlockId: { in: visibleTopicIds },
      relationType: { key: "exam-prep.chapter-has-topic" },
    },
    select: { fromBlockId: true, toBlockId: true },
  })
  const chapterIds = [
    ...new Set(topicToChapterEdges.map((e) => e.fromBlockId)),
  ]
  const chapterByTopic = new Map<string, string>()
  for (const edge of topicToChapterEdges) {
    if (!chapterByTopic.has(edge.toBlockId)) {
      chapterByTopic.set(edge.toBlockId, edge.fromBlockId)
    }
  }

  const chapterToSubjectEdges = chapterIds.length
    ? await db.blockRelation.findMany({
        where: {
          workspaceId,
          toBlockId: { in: chapterIds },
          relationType: { key: "exam-prep.subject-has-chapter" },
        },
        select: {
          fromBlockId: true,
          toBlockId: true,
          fromBlock: { select: { id: true, title: true } },
        },
      })
    : []
  const subjectByChapter = new Map<string, { id: string; title: string }>()
  for (const edge of chapterToSubjectEdges) {
    if (!subjectByChapter.has(edge.toBlockId)) {
      subjectByChapter.set(edge.toBlockId, edge.fromBlock)
    }
  }

  const subjectIds = [
    ...new Set(chapterToSubjectEdges.map((e) => e.fromBlockId)),
  ]
  const subjectToExamEdges = subjectIds.length
    ? await db.blockRelation.findMany({
        where: {
          workspaceId,
          toBlockId: { in: subjectIds },
          relationType: { key: "exam-prep.exam-has-subject" },
        },
        select: { fromBlockId: true, toBlockId: true },
      })
    : []
  const examBySubject = new Map<string, string>()
  for (const edge of subjectToExamEdges) {
    if (!examBySubject.has(edge.toBlockId)) {
      examBySubject.set(edge.toBlockId, edge.fromBlockId)
    }
  }

  for (const topicId of visibleTopicIds) {
    const chapterId = chapterByTopic.get(topicId)
    const subject = chapterId ? subjectByChapter.get(chapterId) : undefined
    const examId = subject ? (examBySubject.get(subject.id) ?? null) : null
    result.set(topicId, {
      topicTitle: topicTitleById.get(topicId) ?? "Topic",
      subjectTitle: subject?.title ?? null,
      subjectId: subject?.id ?? null,
      examId,
    })
  }
  return result
}

async function fetchActiveDateKeys(
  db: Prisma.TransactionClient,
  args: { workspaceId: string; userId: string; timeZone: string; now: Date }
): Promise<string[]> {
  const since365 = new Date(args.now.getTime() - 365 * 86_400_000)

  const [evRows, practiceRows, attemptRows, recordRows, topicRows] =
    await Promise.all([
      db.progressEvidence.findMany({
        where: {
          workspaceId: args.workspaceId,
          userId: args.userId,
          sourceType: EvidenceSourceType.STUDY_ACTIVITY,
          evidenceKey: { in: [...EXAM_PREP_TIMELINE_KEYS] },
          occurredAt: { gte: since365 },
        },
        select: { occurredAt: true },
      }),
      db.questionPracticeLog.findMany({
        where: {
          workspaceId: args.workspaceId,
          userId: args.userId,
          occurredAt: { gte: since365 },
        },
        select: { occurredAt: true },
      }),
      db.attempt.findMany({
        where: {
          workspaceId: args.workspaceId,
          userId: args.userId,
          status: { in: ["SUBMITTED", "EVALUATED"] },
          OR: [
            { submittedAt: { gte: since365 } },
            { evaluatedAt: { gte: since365 } },
          ],
        },
        select: { submittedAt: true, evaluatedAt: true },
      }),
      db.testRecord.findMany({
        where: {
          workspaceId: args.workspaceId,
          userId: args.userId,
          OR: [
            { attemptedAt: { gte: since365 } },
            { createdAt: { gte: since365 } },
          ],
        },
        select: { attemptedAt: true, createdAt: true },
      }),
      db.block.findMany({
        where: {
          workspaceId: args.workspaceId,
          status: BlockStatus.ACTIVE,
          archivedAt: null,
          blockType: { key: "exam-prep.topic" },
          updatedAt: { gte: since365 },
        },
        select: { properties: true, updatedAt: true },
      }),
    ])

  const keys = new Set<string>()
  for (const row of evRows) {
    keys.add(formatDateInTimeZone(row.occurredAt, args.timeZone))
  }
  for (const row of practiceRows) {
    keys.add(formatDateInTimeZone(row.occurredAt, args.timeZone))
  }
  for (const row of attemptRows) {
    const at = row.submittedAt ?? row.evaluatedAt
    if (at) keys.add(formatDateInTimeZone(at, args.timeZone))
  }
  for (const row of recordRows) {
    keys.add(
      formatDateInTimeZone(row.attemptedAt ?? row.createdAt, args.timeZone)
    )
  }
  for (const topic of topicRows) {
    const props = asRecord(topic.properties)
    const learned = props.learningStatus === true
    const rev = Number(props.revisionCount ?? 0)
    const prac = Number(props.practiceCount ?? 0)
    const test = Number(props.testCount ?? 0)
    if (!learned && rev <= 0 && prac <= 0 && test <= 0) continue
    keys.add(formatDateInTimeZone(topic.updatedAt, args.timeZone))
  }
  return [...keys].filter(Boolean)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export async function getStudyTimelineData(
  db: Prisma.TransactionClient,
  args: {
    workspaceId: string
    workspaceSlug: string
    userId: string
    timeZone?: string | null
    year: number
    /** 1-indexed month (1..12). */
    month: number
    examDateKeys?: string[]
    now?: Date
  }
): Promise<StudyTimelineMonthData> {
  const now = args.now ?? new Date()
  const timeZone = resolveAppTimeZone(args.timeZone)
  const todayKey = formatDateInTimeZone(now, timeZone)
  const { startUtc, endUtc, monthPrefix } = getPaddedMonthRangeUtc(
    args.year,
    args.month
  )

  const [
    activeDateKeys,
    evidenceRows,
    practiceLogs,
    attempts,
    testRecords,
    examDateKeys,
    fallbackTopics,
  ] = await Promise.all([
    fetchActiveDateKeys(db, {
      workspaceId: args.workspaceId,
      userId: args.userId,
      timeZone,
      now,
    }),
    db.progressEvidence.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        sourceType: EvidenceSourceType.STUDY_ACTIVITY,
        evidenceKey: { in: [...EXAM_PREP_TIMELINE_KEYS] },
        occurredAt: { gte: startUtc, lte: endUtc },
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: 400,
      select: {
        id: true,
        blockId: true,
        evidenceKey: true,
        numericValue: true,
        properties: true,
        occurredAt: true,
      },
    }),
    db.questionPracticeLog.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        occurredAt: { gte: startUtc, lte: endUtc },
      },
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      take: 500,
      select: {
        id: true,
        questionId: true,
        sessionId: true,
        isCorrect: true,
        occurredAt: true,
        session: { select: { title: true } },
        question: {
          select: {
            targets: {
              where: { isPrimary: true },
              take: 1,
              select: { blockId: true },
            },
          },
        },
      },
    }),
    db.attempt.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        status: { in: ["SUBMITTED", "EVALUATED"] },
        OR: [
          { submittedAt: { gte: startUtc, lte: endUtc } },
          { evaluatedAt: { gte: startUtc, lte: endUtc } },
        ],
      },
      orderBy: [{ submittedAt: "desc" }, { evaluatedAt: "desc" }],
      take: 100,
      select: {
        id: true,
        score: true,
        maxScore: true,
        status: true,
        submittedAt: true,
        evaluatedAt: true,
        version: { select: { title: true } },
        assessment: {
          select: {
            block: { select: { title: true } },
          },
        },
      },
    }),
    db.testRecord.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        OR: [
          { attemptedAt: { gte: startUtc, lte: endUtc } },
          { createdAt: { gte: startUtc, lte: endUtc } },
        ],
      },
      orderBy: [{ attemptedAt: "desc" }, { createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        title: true,
        marksObtained: true,
        totalMarks: true,
        examId: true,
        subjectId: true,
        attemptedAt: true,
        createdAt: true,
        subject: { select: { title: true } },
      },
    }),
    args.examDateKeys
      ? Promise.resolve(args.examDateKeys)
      : db.block
          .findMany({
            where: {
              workspaceId: args.workspaceId,
              blockType: { key: "exam-prep.exam" },
              status: BlockStatus.ACTIVE,
              archivedAt: null,
            },
            select: {
              examDetails: {
                select: { expectedStartDate: true, officialStartAt: true },
              },
            },
          })
          .then((rows) => {
            const keys: string[] = []
            for (const row of rows) {
              if (row.examDetails?.officialStartAt) {
                keys.push(
                  formatDateInTimeZone(
                    row.examDetails.officialStartAt,
                    timeZone
                  )
                )
              } else if (row.examDetails?.expectedStartDate) {
                keys.push(
                  row.examDetails.expectedStartDate.toISOString().slice(0, 10)
                )
              }
            }
            return [...new Set(keys)]
          }),
    db.block.findMany({
      where: {
        workspaceId: args.workspaceId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: { key: "exam-prep.topic" },
        updatedAt: { gte: startUtc, lte: endUtc },
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 150,
      select: { id: true, title: true, properties: true, updatedAt: true },
    }),
  ])

  const inMonthEvidence = evidenceRows.filter((row) =>
    formatDateInTimeZone(row.occurredAt, timeZone).startsWith(monthPrefix)
  )
  const evidencedTopicDates = new Set<string>()
  for (const row of inMonthEvidence) {
    if (!row.blockId) continue
    evidencedTopicDates.add(
      `${row.blockId}:${formatDateInTimeZone(row.occurredAt, timeZone)}`
    )
  }

  const allTopicIds = new Set<string>()
  for (const row of inMonthEvidence) {
    if (row.blockId) allTopicIds.add(row.blockId)
  }
  for (const log of practiceLogs) {
    const primaryBlockId = log.question.targets[0]?.blockId
    if (primaryBlockId) allTopicIds.add(primaryBlockId)
  }
  for (const topic of fallbackTopics) {
    allTopicIds.add(topic.id)
  }

  const topicLinks = await resolveTopicLinks(db, args.workspaceId, allTopicIds)

  const eventsByDate: Record<string, StudyTimelineEvent[]> = {}
  const pushEvent = (event: StudyTimelineEvent) => {
    if (!event.dateKey.startsWith(monthPrefix)) return
    const list = eventsByDate[event.dateKey]
    if (list) list.push(event)
    else eventsByDate[event.dateKey] = [event]
  }

  for (const row of inMonthEvidence) {
    const kind = KEY_TO_STAGE[row.evidenceKey]
    if (!kind) continue
    const dateKey = formatDateInTimeZone(row.occurredAt, timeZone)
    const props = asRecord(row.properties)
    const link = row.blockId ? topicLinks.get(row.blockId) : undefined
    const title =
      (typeof props.topicTitle === "string" && props.topicTitle.trim()) ||
      link?.topicTitle ||
      "Topic"
    const delta = Math.max(1, Math.round(Number(row.numericValue ?? 1)))
    const note =
      typeof props.note === "string" && props.note.trim()
        ? props.note.trim()
        : null
    const baseSub =
      kind === "learning"
        ? "Marked as learned"
        : `${STAGE_LABELS[kind]} (+${delta})`
    pushEvent({
      id: `ev-${row.id}`,
      kind,
      dateKey,
      occurredAt: row.occurredAt.toISOString(),
      title,
      subtitle: note ? `${baseSub} · ${note}` : baseSub,
      subjectTitle: link?.subjectTitle ?? null,
      blockId: row.blockId,
      href:
        link?.examId && link?.subjectId
          ? workspaceRoutes.examPrep.subject(
              args.workspaceSlug,
              link.examId,
              link.subjectId
            )
          : null,
    })
  }

  // Fallback entries only for (topic, day) pairs without a ProgressEvidence row.
  const fallbackDateKeys: string[] = []
  for (const topic of fallbackTopics) {
    const props = asRecord(topic.properties)
    const learned = props.learningStatus === true
    const rev = Number(props.revisionCount ?? 0)
    const prac = Number(props.practiceCount ?? 0)
    const test = Number(props.testCount ?? 0)
    if (!learned && rev <= 0 && prac <= 0 && test <= 0) continue

    const kind: StudyActivityKind =
      test > 0
        ? "test"
        : prac > 0
          ? "practice"
          : rev > 0
            ? "revision"
            : "learning"
    const dateKey = formatDateInTimeZone(topic.updatedAt, timeZone)
    if (!dateKey.startsWith(monthPrefix)) continue
    if (evidencedTopicDates.has(`${topic.id}:${dateKey}`)) continue
    fallbackDateKeys.push(dateKey)
    const link = topicLinks.get(topic.id)
    pushEvent({
      id: `fb-${topic.id}`,
      kind,
      dateKey,
      occurredAt: topic.updatedAt.toISOString(),
      title: topic.title,
      subtitle: `${STAGE_LABELS[kind]} · Topic progress updated`,
      subjectTitle: link?.subjectTitle ?? null,
      blockId: topic.id,
      href:
        link?.examId && link?.subjectId
          ? workspaceRoutes.examPrep.subject(
              args.workspaceSlug,
              link.examId,
              link.subjectId
            )
          : null,
    })
  }

  // Group Practice Room logs per (dateKey, sessionId ?? primaryTopicId).
  type PracticeGroup = {
    key: string
    dateKey: string
    sessionId: string | null
    sessionTitle: string | null
    primaryBlockId: string | null
    latestAt: Date
    total: number
    correct: number
  }
  const practiceGroups = new Map<string, PracticeGroup>()
  for (const log of practiceLogs) {
    const dateKey = formatDateInTimeZone(log.occurredAt, timeZone)
    if (!dateKey.startsWith(monthPrefix)) continue
    const primaryBlockId = log.question.targets[0]?.blockId ?? null
    const groupKey = `${dateKey}:${log.sessionId ?? primaryBlockId ?? "quick"}`
    const existing = practiceGroups.get(groupKey)
    if (existing) {
      existing.total += 1
      if (log.isCorrect) existing.correct += 1
      if (log.occurredAt > existing.latestAt) existing.latestAt = log.occurredAt
    } else {
      practiceGroups.set(groupKey, {
        key: groupKey,
        dateKey,
        sessionId: log.sessionId,
        sessionTitle: log.session?.title ?? null,
        primaryBlockId,
        latestAt: log.occurredAt,
        total: 1,
        correct: log.isCorrect ? 1 : 0,
      })
    }
  }

  for (const group of practiceGroups.values()) {
    const link = group.primaryBlockId
      ? topicLinks.get(group.primaryBlockId)
      : undefined
    const title = group.sessionTitle
      ? group.sessionTitle
      : link?.topicTitle
        ? `Practice · ${link.topicTitle}`
        : "Practice Room"
    pushEvent({
      id: `pr-${group.key}`,
      kind: "practice",
      dateKey: group.dateKey,
      occurredAt: group.latestAt.toISOString(),
      title,
      subtitle: `${group.correct}/${group.total} correct`,
      subjectTitle: link?.subjectTitle ?? null,
      blockId: group.primaryBlockId,
      href: group.sessionId
        ? workspaceRoutes.mockTests.practiceSession(
            args.workspaceSlug,
            group.sessionId
          )
        : workspaceRoutes.mockTests.practice(args.workspaceSlug),
    })
  }

  for (const attempt of attempts) {
    const at = attempt.submittedAt ?? attempt.evaluatedAt
    if (!at) continue
    const dateKey = formatDateInTimeZone(at, timeZone)
    if (!dateKey.startsWith(monthPrefix)) continue
    const title = attempt.version?.title ?? attempt.assessment.block.title
    const score = attempt.score !== null ? Number(attempt.score) : null
    const maxScore = attempt.maxScore !== null ? Number(attempt.maxScore) : null
    const subtitle =
      attempt.status === "EVALUATED" && score !== null && maxScore !== null && maxScore > 0
        ? `Mock test · ${score}/${maxScore} (${Math.round((score / maxScore) * 100)}%)`
        : "Mock test submitted"
    pushEvent({
      id: `at-${attempt.id}`,
      kind: "test",
      dateKey,
      occurredAt: at.toISOString(),
      title,
      subtitle,
      subjectTitle: null,
      blockId: null,
      href: workspaceRoutes.mockTests.analysis(args.workspaceSlug, attempt.id),
    })
  }

  for (const record of testRecords) {
    const at = record.attemptedAt ?? record.createdAt
    const dateKey = formatDateInTimeZone(at, timeZone)
    if (!dateKey.startsWith(monthPrefix)) continue
    const marks = Number(record.marksObtained)
    const total = Number(record.totalMarks)
    const pct = total > 0 ? Math.round((marks / total) * 100) : null
    pushEvent({
      id: `tr-${record.id}`,
      kind: "test",
      dateKey,
      occurredAt: at.toISOString(),
      title: record.title,
      subtitle:
        pct !== null
          ? `Logged test · ${marks}/${total} (${pct}%)`
          : `Logged test · ${marks}/${total}`,
      subjectTitle: record.subject?.title ?? null,
      blockId: record.subjectId ?? record.examId,
      href: record.subjectId
        ? workspaceRoutes.examPrep.subject(
            args.workspaceSlug,
            record.examId,
            record.subjectId
          )
        : workspaceRoutes.examPrep.exam(args.workspaceSlug, record.examId),
    })
  }

  // Sort each day's events newest-first.
  const countsByDate: Record<string, number> = {}
  for (const [dateKey, list] of Object.entries(eventsByDate)) {
    list.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    countsByDate[dateKey] = list.length
  }

  const allActiveKeys = [...new Set([...activeDateKeys, ...fallbackDateKeys])]
  const streaks = computeStudyStreaks(allActiveKeys, todayKey)
  const cells = buildMonthHeatmapGrid(
    args.year,
    args.month,
    countsByDate,
    examDateKeys
  )

  return {
    year: args.year,
    month: args.month,
    timeZone,
    todayKey,
    streaks,
    countsByDate,
    examDateKeys,
    cells,
    eventsByDate,
  }
}

export type RecentActivityKindFilter = "all" | StudyActivityKind

export type RecentStudyActivityEvent = {
  id: string
  kind: StudyActivityKind
  date: string
  occurredAt: string
  title: string
  subtitle: string
  subjectTitle: string | null
  blockId: string | null
}

export type RecentStudyActivityResult = {
  range: {
    fromDate: string
    toDate: string
    totalDays: number
    timeZone: string
  }
  streak: {
    currentStreak: number
    maxStreak: number
    totalActiveDays: number
    activeDaysInRange: number
  }
  totals: {
    learning: number
    revision: number
    practice: number
    test: number
    total: number
  }
  dailyBreakdown: Array<{
    date: string
    learning: number
    revision: number
    practice: number
    test: number
    total: number
  }>
  events: RecentStudyActivityEvent[]
  totalEvents: number
  hasMore: boolean
  recentTopics: Array<{
    blockId: string
    title: string
    subjectTitle: string | null
    stages: StudyActivityKind[]
    lastActivityAt: string
    practiceChecks: number
    practiceAccuracy: number | null
  }>
  recentAttempts: Array<{
    attemptId: string
    assessmentTitle: string
    percentage: number | null
    submittedAt: string
  }>
  staleTopics: Array<{
    blockId: string
    title: string
    subjectTitle: string | null
    lastPracticedAt: string | null
    proficiency: number | null
  }>
}

const MONTH_KEY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/

function dayNumberFromKey(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number)
  return Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000)
}

export function resolveRecentActivityWindow(args: {
  todayKey: string
  days?: number | null
  date?: string | null
  month?: string | null
  fromDate?: string | null
  toDate?: string | null
}): { startKey: string; endKey: string; windowDays: number } {
  const exactDate = args.date?.trim() || null
  if (exactDate) {
    if (!isValidDateKey(exactDate)) {
      throw new Error(
        'Invalid "date". Expected a valid YYYY-MM-DD calendar date.'
      )
    }
    return { startKey: exactDate, endKey: exactDate, windowDays: 1 }
  }

  const exactMonth = args.month?.trim() || null
  if (exactMonth) {
    const match = MONTH_KEY_PATTERN.exec(exactMonth)
    if (!match) {
      throw new Error('Invalid "month". Expected YYYY-MM (01–12).')
    }
    const year = Number(match[1])
    const month = Number(match[2])
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const prefix = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`
    return {
      startKey: `${prefix}-01`,
      endKey: `${prefix}-${String(daysInMonth).padStart(2, "0")}`,
      windowDays: daysInMonth,
    }
  }

  const rawFrom = args.fromDate?.trim() || null
  const rawTo = args.toDate?.trim() || null
  if (rawFrom || rawTo) {
    const endKey = rawTo ?? args.todayKey
    const startKey = rawFrom ?? shiftIsoDateKey(endKey, -13)
    if (!isValidDateKey(startKey)) {
      throw new Error(
        'Invalid "fromDate". Expected a valid YYYY-MM-DD calendar date.'
      )
    }
    if (!isValidDateKey(endKey)) {
      throw new Error(
        'Invalid "toDate". Expected a valid YYYY-MM-DD calendar date.'
      )
    }
    if (startKey > endKey) {
      throw new Error('"fromDate" must be on or before "toDate".')
    }
    const span = dayNumberFromKey(endKey) - dayNumberFromKey(startKey) + 1
    if (span > 366) {
      throw new Error("Custom date range cannot exceed 366 days.")
    }
    return { startKey, endKey, windowDays: span }
  }

  const windowDays = Math.max(1, Math.min(366, Math.trunc(args.days ?? 14)))
  return {
    startKey: shiftIsoDateKey(args.todayKey, -(windowDays - 1)),
    endKey: args.todayKey,
    windowDays,
  }
}

export async function getRecentStudyActivity(
  db: Prisma.TransactionClient,
  args: {
    workspaceId: string
    workspaceSlug: string
    userId: string
    timeZone?: string | null
    days?: number
    date?: string | null
    month?: string | null
    fromDate?: string | null
    toDate?: string | null
    kind?: RecentActivityKindFilter | null
    limit?: number
    agentOnly?: boolean
    now?: Date
  }
): Promise<RecentStudyActivityResult> {
  const now = args.now ?? new Date()
  const limit = Math.max(1, Math.min(200, Math.trunc(args.limit ?? 50)))
  const kindFilter: RecentActivityKindFilter = args.kind ?? "all"
  const matchesKind = (kind: StudyActivityKind) =>
    kindFilter === "all" || kindFilter === kind
  const timeZone = resolveAppTimeZone(args.timeZone)
  const todayKey = formatDateInTimeZone(now, timeZone)
  const {
    startKey: windowStartKey,
    endKey: windowEndKey,
    windowDays,
  } = resolveRecentActivityWindow({
    todayKey,
    days: args.days,
    date: args.date,
    month: args.month,
    fromDate: args.fromDate,
    toDate: args.toDate,
  })
  const [sy, sm, sd] = windowStartKey.split("-").map(Number)
  const [ey, em, ed] = windowEndKey.split("-").map(Number)
  const sinceUtc = new Date(Date.UTC(sy!, sm! - 1, sd! - 1, 0, 0, 0, 0))
  const untilUtc = new Date(Date.UTC(ey!, em! - 1, ed! + 2, 23, 59, 59, 999))

  const [
    activeDateKeys,
    evRows,
    practiceLogs,
    attempts,
    testRecords,
    topicProgressRows,
  ] = await Promise.all([
    fetchActiveDateKeys(db, {
      workspaceId: args.workspaceId,
      userId: args.userId,
      timeZone,
      now,
    }),
    db.progressEvidence.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        sourceType: EvidenceSourceType.STUDY_ACTIVITY,
        evidenceKey: { in: [...EXAM_PREP_TIMELINE_KEYS] },
        occurredAt: { gte: sinceUtc, lte: untilUtc },
        ...(args.agentOnly ? { block: { allowAgentAccess: true } } : {}),
      },
      orderBy: [{ occurredAt: "desc" }],
      take: 2000,
      select: {
        id: true,
        blockId: true,
        evidenceKey: true,
        numericValue: true,
        properties: true,
        occurredAt: true,
      },
    }),
    db.questionPracticeLog.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        occurredAt: { gte: sinceUtc, lte: untilUtc },
      },
      orderBy: [{ occurredAt: "desc" }],
      take: 2000,
      select: {
        id: true,
        sessionId: true,
        isCorrect: true,
        occurredAt: true,
        session: { select: { title: true } },
        question: {
          select: {
            targets: {
              where: { isPrimary: true },
              take: 1,
              select: { blockId: true },
            },
          },
        },
      },
    }),
    db.attempt.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        status: { in: ["SUBMITTED", "EVALUATED"] },
        ...(args.agentOnly
          ? { assessment: { block: { allowAgentAccess: true } } }
          : {}),
        OR: [
          { submittedAt: { gte: sinceUtc, lte: untilUtc } },
          { evaluatedAt: { gte: sinceUtc, lte: untilUtc } },
        ],
      },
      orderBy: [{ submittedAt: "desc" }, { evaluatedAt: "desc" }],
      take: 200,
      select: {
        id: true,
        score: true,
        maxScore: true,
        status: true,
        submittedAt: true,
        evaluatedAt: true,
        version: { select: { title: true } },
        assessment: { select: { block: { select: { title: true } } } },
      },
    }),
    db.testRecord.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        ...(args.agentOnly ? { exam: { allowAgentAccess: true } } : {}),
        OR: [
          { attemptedAt: { gte: sinceUtc, lte: untilUtc } },
          { createdAt: { gte: sinceUtc, lte: untilUtc } },
        ],
      },
      orderBy: [{ attemptedAt: "desc" }, { createdAt: "desc" }],
      take: 200,
      select: {
        id: true,
        title: true,
        marksObtained: true,
        totalMarks: true,
        examId: true,
        subjectId: true,
        attemptedAt: true,
        createdAt: true,
        subject: { select: { title: true } },
      },
    }),
    db.topicProgress.findMany({
      where: {
        workspaceId: args.workspaceId,
        userId: args.userId,
        block: {
          status: BlockStatus.ACTIVE,
          archivedAt: null,
          ...(args.agentOnly ? { allowAgentAccess: true } : {}),
        },
      },
      orderBy: [
        { lastPracticedAt: { sort: "asc", nulls: "first" } },
        { proficiency: "asc" },
      ],
      take: 15,
      select: {
        blockId: true,
        proficiency: true,
        lastPracticedAt: true,
      },
    }),
  ])

  const dailyMap = new Map<
    string,
    { learning: number; revision: number; practice: number; test: number }
  >()
  const totals = { learning: 0, revision: 0, practice: 0, test: 0, total: 0 }
  const bumpDaily = (dateKey: string, kind: StudyActivityKind) => {
    if (dateKey < windowStartKey || dateKey > windowEndKey) return
    if (!matchesKind(kind)) return
    let entry = dailyMap.get(dateKey)
    if (!entry) {
      entry = { learning: 0, revision: 0, practice: 0, test: 0 }
      dailyMap.set(dateKey, entry)
    }
    entry[kind] += 1
    totals[kind] += 1
    totals.total += 1
  }

  type TopicRollup = {
    blockId: string
    stages: Set<StudyActivityKind>
    lastActivityAt: Date
    practiceChecks: number
    practiceCorrect: number
  }
  const topicRollups = new Map<string, TopicRollup>()
  const touchTopic = (
    blockId: string,
    kind: StudyActivityKind,
    at: Date
  ): TopicRollup => {
    let item = topicRollups.get(blockId)
    if (!item) {
      item = {
        blockId,
        stages: new Set<StudyActivityKind>(),
        lastActivityAt: at,
        practiceChecks: 0,
        practiceCorrect: 0,
      }
      topicRollups.set(blockId, item)
    }
    item.stages.add(kind)
    if (at > item.lastActivityAt) item.lastActivityAt = at
    return item
  }

  type PracticeGroup = {
    key: string
    dateKey: string
    sessionId: string | null
    sessionTitle: string | null
    primaryBlockId: string | null
    latestAt: Date
    total: number
    correct: number
  }
  const practiceGroups = new Map<string, PracticeGroup>()

  for (const row of evRows) {
    const kind = KEY_TO_STAGE[row.evidenceKey]
    if (!kind || !matchesKind(kind)) continue
    const dateKey = formatDateInTimeZone(row.occurredAt, timeZone)
    if (dateKey < windowStartKey || dateKey > windowEndKey) continue
    bumpDaily(dateKey, kind)
    if (row.blockId) touchTopic(row.blockId, kind, row.occurredAt)
  }

  if (matchesKind("practice")) {
    for (const log of practiceLogs) {
      const dateKey = formatDateInTimeZone(log.occurredAt, timeZone)
      if (dateKey < windowStartKey || dateKey > windowEndKey) continue
      bumpDaily(dateKey, "practice")
      const blockId = log.question.targets[0]?.blockId ?? null
      if (blockId) {
        const rollup = touchTopic(blockId, "practice", log.occurredAt)
        rollup.practiceChecks += 1
        if (log.isCorrect) rollup.practiceCorrect += 1
      }
      const groupKey = `${dateKey}:${log.sessionId ?? blockId ?? "quick"}`
      const existing = practiceGroups.get(groupKey)
      if (existing) {
        existing.total += 1
        if (log.isCorrect) existing.correct += 1
        if (log.occurredAt > existing.latestAt) existing.latestAt = log.occurredAt
      } else {
        practiceGroups.set(groupKey, {
          key: groupKey,
          dateKey,
          sessionId: log.sessionId ?? null,
          sessionTitle: log.session?.title ?? null,
          primaryBlockId: blockId,
          latestAt: log.occurredAt,
          total: 1,
          correct: log.isCorrect ? 1 : 0,
        })
      }
    }
  }

  const inWindowAttempts = attempts.filter((attempt) => {
    const at = attempt.submittedAt ?? attempt.evaluatedAt
    if (!at) return false
    const dateKey = formatDateInTimeZone(at, timeZone)
    return dateKey >= windowStartKey && dateKey <= windowEndKey
  })
  if (matchesKind("test")) {
    for (const attempt of inWindowAttempts) {
      const at = attempt.submittedAt ?? attempt.evaluatedAt
      if (at) bumpDaily(formatDateInTimeZone(at, timeZone), "test")
    }
  }

  const inWindowRecords = testRecords.filter((record) => {
    const dateKey = formatDateInTimeZone(
      record.attemptedAt ?? record.createdAt,
      timeZone
    )
    return dateKey >= windowStartKey && dateKey <= windowEndKey
  })
  if (matchesKind("test")) {
    for (const record of inWindowRecords) {
      bumpDaily(
        formatDateInTimeZone(record.attemptedAt ?? record.createdAt, timeZone),
        "test"
      )
    }
  }

  const linkIds = [
    ...topicRollups.keys(),
    ...topicProgressRows.map((row) => row.blockId),
  ]
  const topicLinks = await resolveTopicLinks(db, args.workspaceId, linkIds, {
    agentOnly: args.agentOnly,
  })

  const rawEvents: RecentStudyActivityEvent[] = []
  for (const row of evRows) {
    const kind = KEY_TO_STAGE[row.evidenceKey]
    if (!kind || !matchesKind(kind)) continue
    const dateKey = formatDateInTimeZone(row.occurredAt, timeZone)
    if (dateKey < windowStartKey || dateKey > windowEndKey) continue
    if (args.agentOnly && row.blockId && !topicLinks.has(row.blockId)) continue
    const props = asRecord(row.properties)
    const link = row.blockId ? topicLinks.get(row.blockId) : undefined
    const title =
      (typeof props.topicTitle === "string" && props.topicTitle.trim()) ||
      link?.topicTitle ||
      "Topic"
    const delta = Math.max(1, Math.round(Number(row.numericValue ?? 1)))
    const note =
      typeof props.note === "string" && props.note.trim()
        ? props.note.trim()
        : null
    const baseSub =
      kind === "learning"
        ? "Marked as learned"
        : `${STAGE_LABELS[kind]} (+${delta})`
    rawEvents.push({
      id: `ev-${row.id}`,
      kind,
      date: dateKey,
      occurredAt: row.occurredAt.toISOString(),
      title,
      subtitle: note ? `${baseSub} · ${note}` : baseSub,
      subjectTitle: link?.subjectTitle ?? null,
      blockId: row.blockId,
    })
  }

  for (const group of practiceGroups.values()) {
    if (
      args.agentOnly &&
      group.primaryBlockId &&
      !topicLinks.has(group.primaryBlockId)
    ) {
      continue
    }
    const link = group.primaryBlockId
      ? topicLinks.get(group.primaryBlockId)
      : undefined
    rawEvents.push({
      id: `pr-${group.key}`,
      kind: "practice",
      date: group.dateKey,
      occurredAt: group.latestAt.toISOString(),
      title: group.sessionTitle
        ? group.sessionTitle
        : link?.topicTitle
          ? `Practice · ${link.topicTitle}`
          : "Practice Room",
      subtitle: `${group.correct}/${group.total} correct`,
      subjectTitle: link?.subjectTitle ?? null,
      blockId: group.primaryBlockId,
    })
  }

  if (matchesKind("test")) {
    for (const attempt of inWindowAttempts) {
      const at = attempt.submittedAt ?? attempt.evaluatedAt
      if (!at) continue
      const score = attempt.score !== null ? Number(attempt.score) : null
      const maxScore = attempt.maxScore !== null ? Number(attempt.maxScore) : null
      const subtitle =
        score !== null && maxScore !== null && maxScore > 0
          ? `Mock test · ${score}/${maxScore} (${Math.round((score / maxScore) * 100)}%)`
          : "Mock test submitted"
      rawEvents.push({
        id: `at-${attempt.id}`,
        kind: "test",
        date: formatDateInTimeZone(at, timeZone),
        occurredAt: at.toISOString(),
        title: attempt.version?.title ?? attempt.assessment.block.title,
        subtitle,
        subjectTitle: null,
        blockId: null,
      })
    }

    for (const record of inWindowRecords) {
      const at = record.attemptedAt ?? record.createdAt
      const marks = Number(record.marksObtained)
      const total = Number(record.totalMarks)
      const pct = total > 0 ? Math.round((marks / total) * 100) : null
      rawEvents.push({
        id: `tr-${record.id}`,
        kind: "test",
        date: formatDateInTimeZone(at, timeZone),
        occurredAt: at.toISOString(),
        title: record.title,
        subtitle:
          pct !== null
            ? `Logged test · ${marks}/${total} (${pct}%)`
            : `Logged test · ${marks}/${total}`,
        subjectTitle: record.subject?.title ?? null,
        blockId: record.subjectId ?? record.examId,
      })
    }
  }

  const sortedEvents = rawEvents.sort((a, b) =>
    b.occurredAt.localeCompare(a.occurredAt)
  )
  const totalEvents = sortedEvents.length
  const events = sortedEvents.slice(0, limit)
  const hasMore = totalEvents > events.length

  const dailyBreakdown = [...dailyMap.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, counts]) => ({
      date,
      ...counts,
      total: counts.learning + counts.revision + counts.practice + counts.test,
    }))

  const recentTopics = [...topicRollups.values()]
    .filter((item) => !args.agentOnly || topicLinks.has(item.blockId))
    .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime())
    .slice(0, Math.min(limit, 50))
    .map((item) => {
      const link = topicLinks.get(item.blockId)
      return {
        blockId: item.blockId,
        title: link?.topicTitle ?? "Topic",
        subjectTitle: link?.subjectTitle ?? null,
        stages: [...item.stages],
        lastActivityAt: item.lastActivityAt.toISOString(),
        practiceChecks: item.practiceChecks,
        practiceAccuracy:
          item.practiceChecks > 0
            ? Math.round((item.practiceCorrect / item.practiceChecks) * 100)
            : null,
      }
    })

  const recentAttempts = inWindowAttempts.slice(0, 10).map((attempt) => {
    const score = attempt.score !== null ? Number(attempt.score) : null
    const maxScore = attempt.maxScore !== null ? Number(attempt.maxScore) : null
    return {
      attemptId: attempt.id,
      assessmentTitle: attempt.version?.title ?? attempt.assessment.block.title,
      percentage:
        score !== null && maxScore !== null && maxScore > 0
          ? Math.round((score / maxScore) * 1000) / 10
          : null,
      submittedAt: (
        attempt.submittedAt ??
        attempt.evaluatedAt ??
        now
      ).toISOString(),
    }
  })

  const staleTopics = topicProgressRows
    .filter((row) => !args.agentOnly || topicLinks.has(row.blockId))
    .map((row) => {
      const link = topicLinks.get(row.blockId)
      return {
        blockId: row.blockId,
        title: link?.topicTitle ?? "Topic",
        subjectTitle: link?.subjectTitle ?? null,
        lastPracticedAt: row.lastPracticedAt?.toISOString() ?? null,
        proficiency: row.proficiency !== null ? Number(row.proficiency) : null,
      }
    })

  const streaks = computeStudyStreaks(activeDateKeys, todayKey)

  return {
    range: {
      fromDate: windowStartKey,
      toDate: windowEndKey,
      totalDays: windowDays,
      timeZone,
    },
    streak: {
      ...streaks,
      activeDaysInRange: dailyBreakdown.length,
    },
    totals,
    dailyBreakdown,
    events,
    totalEvents,
    hasMore,
    recentTopics,
    recentAttempts,
    staleTopics,
  }
}
