import { stripHtml } from "@/components/tools/mock-tests/editor/html-utils"
import type { QuestionKind } from "@/generated/prisma/enums"
import type {
  AssessmentVisibility,
  SectionDefinition,
} from "@/lib/tools/definitions/mock-tests/repository"
import {
  questionKindLabel,
} from "@/lib/tools/mock-tests/kind-labels"

export type QuestionPreviewSummary = {
  id: string
  kind: QuestionKind
  section: string | null
  position: number
  marks: number
  negativeMarks: number
}

const QUESTION_KIND_ORDER: QuestionKind[] = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "NUMERIC",
  "TRUE_FALSE",
  "SHORT_ANSWER",
]

export const QUESTION_KIND_SHORT_LABELS: Record<QuestionKind, string> = {
  SINGLE_CHOICE: "MCQ",
  MULTIPLE_CHOICE: "MSQ",
  NUMERIC: "NAT",
  TRUE_FALSE: "True/False",
  SHORT_ANSWER: "Short Answer",
}

export type VisibilityPresentation = {
  kind: AssessmentVisibility
  label: string
}

/**
 * Resolves the visibility badge label matching public vs. link-only sharing.
 */
export function resolveVisibilityPresentation(
  visibility: AssessmentVisibility
): VisibilityPresentation {
  if (visibility === "unlisted") {
    return { kind: "unlisted", label: "Link-only Assessment" }
  }
  if (visibility === "public") {
    return { kind: "public", label: "Public Assessment" }
  }
  return { kind: "private", label: "Shared Assessment" }
}

/**
 * Formats author attribution without duplicating identical author and workspace names.
 */
export function formatAuthorAttribution(
  authorName?: string | null,
  workspaceName?: string | null
): string {
  const author = authorName?.trim() ?? ""
  const workspace = workspaceName?.trim() ?? ""
  const primary = author ? `By ${author}` : "Shared assessment"

  if (
    workspace &&
    (!author || workspace.toLowerCase() !== author.toLowerCase())
  ) {
    return `${primary} · ${workspace}`
  }

  return primary
}

export function buildAssessmentMetaDescription(paper: {
  title: string
  summary?: string | null
  questionCount: number
}): string {
  const cleanSummary = paper.summary
    ? stripHtml(paper.summary).replace(/\s+/g, " ").trim()
    : ""
  if (cleanSummary) {
    return cleanSummary.length > 160
      ? `${cleanSummary.slice(0, 157).trimEnd()}…`
      : cleanSummary
  }

  const questionNoun = paper.questionCount === 1 ? "question" : "questions"
  return `Take ${paper.title} (${paper.questionCount} ${questionNoun}) on Character Arc.`
}

export type QuestionKindBreakdownItem = {
  kind: QuestionKind
  shortLabel: string
  fullLabel: string
  count: number
}

export type PaperMetadataSummary = {
  kindBreakdown: QuestionKindBreakdownItem[]
  breakdownText: string | null
  hasNegativeMarking: boolean | null
  negativeMarkingLabel: string | null
  calculatorLabel: string
}

/**
 * Derives concise pre-test metadata chips from the paper's question list and flags.
 */
export function summarizePaperMetadata(
  questionsPreview: QuestionPreviewSummary[],
  calculatorAllowed: boolean
): PaperMetadataSummary {
  const counts = new Map<QuestionKind, number>()
  let hasNegativeMarking = false

  for (const question of questionsPreview) {
    counts.set(question.kind, (counts.get(question.kind) ?? 0) + 1)
    if (question.negativeMarks < 0) {
      hasNegativeMarking = true
    }
  }

  const kindBreakdown: QuestionKindBreakdownItem[] = []
  for (const kind of QUESTION_KIND_ORDER) {
    const count = counts.get(kind) ?? 0
    if (count <= 0) continue
    kindBreakdown.push({
      kind,
      shortLabel: QUESTION_KIND_SHORT_LABELS[kind],
      fullLabel: questionKindLabel(kind),
      count,
    })
  }

  const breakdownText =
    kindBreakdown.length > 0
      ? kindBreakdown.map((item) => `${item.count} ${item.shortLabel}`).join(" · ")
      : null

  const negativeMarkingLabel =
    questionsPreview.length > 0
      ? hasNegativeMarking
        ? "Negative marking"
        : "No negative marking"
      : null

  return {
    kindBreakdown,
    breakdownText,
    hasNegativeMarking: questionsPreview.length > 0 ? hasNegativeMarking : null,
    negativeMarkingLabel,
    calculatorLabel: calculatorAllowed ? "Calculator allowed" : "No calculator",
  }
}

export type ComputedSectionBreakdown = {
  key: string
  title: string
  description?: string | null
  questionCount: number
  totalMarks: number
  hasNegativeMarking: boolean
}

export type SectionStructureSummary = {
  sections: ComputedSectionBreakdown[]
  unassigned: {
    questionCount: number
    totalMarks: number
    hasNegativeMarking: boolean
  }
}

/**
 * Summarizes question counts, marks, and negative-marking presence per section.
 */
export function computeSectionStats(
  sections: SectionDefinition[],
  questionsPreview: QuestionPreviewSummary[]
): SectionStructureSummary {
  const sectionKeys = new Set(sections.map((section) => section.key))

  const mappedSections = sections.map((section) => {
    const secQuestions = questionsPreview.filter(
      (question) => question.section === section.key
    )
    return {
      key: section.key,
      title: section.title,
      description: section.description,
      questionCount: secQuestions.length,
      totalMarks: secQuestions.reduce((sum, question) => sum + question.marks, 0),
      hasNegativeMarking: secQuestions.some(
        (question) => question.negativeMarks < 0
      ),
    }
  })

  const unassignedQuestions = questionsPreview.filter(
    (question) => !question.section || !sectionKeys.has(question.section)
  )

  return {
    sections: mappedSections,
    unassigned: {
      questionCount: unassignedQuestions.length,
      totalMarks: unassignedQuestions.reduce(
        (sum, question) => sum + question.marks,
        0
      ),
      hasNegativeMarking: unassignedQuestions.some(
        (question) => question.negativeMarks < 0
      ),
    },
  }
}

export type ShareMembershipCandidate = {
  slug: string
  kind: string
  role: string
  installations: Array<{ toolDefinition: { key: string } }>
}

/**
 * Selects the best signed-in workspace eligible to open, clone, or launch this assessment.
 */
export function resolveShareWorkspace(
  memberships: ShareMembershipCandidate[],
  paperWorkspaceSlug: string
): {
  takeWorkspaceSlug?: string
  cloneWorkspaceSlug?: string
  cloneWorkspaceIsPersonal: boolean
  navigationWorkspaceSlug?: string
  isAuthorOrInSameWorkspace: boolean
} {
  const hasMockTests = (membership: ShareMembershipCandidate) =>
    membership.installations.some(
      ({ toolDefinition }) => toolDefinition.key === "core.mock-tests"
    )

  const authorWorkspace = memberships.find(
    (membership) =>
      membership.slug === paperWorkspaceSlug &&
      membership.role !== "VIEWER" &&
      hasMockTests(membership)
  )

  const personalWorkspace = memberships.find(
    (membership) =>
      membership.kind === "PERSONAL" &&
      membership.role === "OWNER" &&
      hasMockTests(membership)
  )

  const fallbackWorkspace = memberships.find(
    (membership) => membership.role !== "VIEWER" && hasMockTests(membership)
  )

  const cloneWorkspace = personalWorkspace ?? fallbackWorkspace

  return {
    takeWorkspaceSlug: personalWorkspace?.slug,
    cloneWorkspaceSlug: cloneWorkspace?.slug,
    cloneWorkspaceIsPersonal: cloneWorkspace?.kind === "PERSONAL",
    navigationWorkspaceSlug: (
      authorWorkspace ??
      personalWorkspace ??
      fallbackWorkspace
    )?.slug,
    isAuthorOrInSameWorkspace: Boolean(authorWorkspace),
  }
}
