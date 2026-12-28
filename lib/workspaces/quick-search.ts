import { isDrillAssessment } from "@/lib/tools/mock-tests/targeted-drill"

export type QuickSearchExam = {
  id: string
  title: string
}

export type QuickSearchSubject = {
  id: string
  title: string
  examId: string
  examTitle: string
}

export type QuickSearchPracticeSession = {
  id: string
  title: string
  source: "user" | "agent"
  note: string | null
}

export type QuickSearchAssessment = {
  id: string
  title: string
  status: "draft" | "in_review" | "published"
}

export type WorkspaceQuickSearchIndex = {
  exams: QuickSearchExam[]
  subjects: QuickSearchSubject[]
  practiceSessions: QuickSearchPracticeSession[]
  assessments: QuickSearchAssessment[]
}

export const EMPTY_QUICK_SEARCH_INDEX: WorkspaceQuickSearchIndex = {
  exams: [],
  subjects: [],
  practiceSessions: [],
  assessments: [],
}

export type RawQuickSearchSubjectEdge = {
  fromBlock: { id: string; title: string }
  toBlock: { id: string; title: string }
}

export type RawQuickSearchPracticeRow = {
  id: string
  title: string
  source: "USER" | "AGENT"
  note: string | null
}

export type RawQuickSearchAssessmentRow = {
  blockId: string
  status: "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED"
  blueprint: unknown
  block: { title: string }
}

export function mapQuickSearchIndexData(input: {
  exams: QuickSearchExam[]
  subjectEdges: RawQuickSearchSubjectEdge[]
  practiceSessions: RawQuickSearchPracticeRow[]
  assessments: RawQuickSearchAssessmentRow[]
}): WorkspaceQuickSearchIndex {
  const exams = input.exams.slice(0, 20).map((exam) => ({
    id: exam.id,
    title: exam.title,
  }))

  const seenSubjectKeys = new Set<string>()
  const subjects: QuickSearchSubject[] = []
  for (const edge of input.subjectEdges) {
    const key = `${edge.fromBlock.id}:${edge.toBlock.id}`
    if (seenSubjectKeys.has(key)) continue
    seenSubjectKeys.add(key)
    subjects.push({
      id: edge.toBlock.id,
      title: edge.toBlock.title,
      examId: edge.fromBlock.id,
      examTitle: edge.fromBlock.title,
    })
    if (subjects.length >= 80) break
  }

  const practiceSessions = input.practiceSessions
    .slice(0, 15)
    .map((session) => ({
      id: session.id,
      title: session.title,
      source: (session.source === "AGENT" ? "agent" : "user") as
        | "user"
        | "agent",
      note: session.note?.trim() ? session.note.trim() : null,
    }))

  const assessments: QuickSearchAssessment[] = []
  for (const row of input.assessments) {
    if (row.status === "ARCHIVED") continue
    if (isDrillAssessment(row.blueprint)) continue
    assessments.push({
      id: row.blockId,
      title: row.block.title,
      status:
        row.status === "PUBLISHED"
          ? "published"
          : row.status === "IN_REVIEW"
            ? "in_review"
            : "draft",
    })
    if (assessments.length >= 40) break
  }

  return { exams, subjects, practiceSessions, assessments }
}

export function formatQuickSearchAssessmentStatus(
  status: QuickSearchAssessment["status"]
): string {
  if (status === "published") return "Published assessment"
  if (status === "in_review") return "In review assessment"
  return "Draft assessment"
}

/**
 * Case-insensitive multi-token substring match across item fields.
 * Every whitespace-separated token must appear in at least one field.
 */
export function matchesQuickSearch(
  fields: Array<string | null | undefined>,
  query: string
): boolean {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)
  if (tokens.length === 0) return true

  const haystack = fields
    .filter((value): value is string => Boolean(value))
    .join(" ")
    .toLowerCase()

  return tokens.every((token) => haystack.includes(token))
}
