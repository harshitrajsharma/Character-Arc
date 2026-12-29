import { z } from "zod"
import { ToolActionExecutionError } from "@/lib/tools/errors"

export const QUESTION_SOURCE_EXAM_MAX = 80
export const QUESTION_SOURCE_SHIFT_MAX = 40
export const QUESTION_SOURCE_LABEL_MAX = 120
export const QUESTION_SOURCE_YEAR_MIN = 1950
export const QUESTION_SOURCE_YEAR_MAX = 2100
export const QUESTION_SOURCE_MARKS_MIN = 0.25
export const QUESTION_SOURCE_MARKS_MAX = 100
export const QUESTION_TAGS_MAX_COUNT = 10
export const QUESTION_TAG_MAX_LENGTH = 40

export type QuestionSourceMeta = {
  isPyq?: boolean
  exam?: string | null // max 80 chars, e.g. "GATE CSIT", "GATE DA", "IBPS PO"
  year?: number | null // integer 1950..2100
  shift?: string | null // max 40 chars, e.g. "Set 1", "Shift 2"
  label?: string | null // max 120 chars, e.g. "GO Classes Quiz 4", "AI Practice"
  marks?: number | null // original exam weightage 0.25..100, max 2 decimal places
}

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-8
}

function normalizeSourceMarks(value: unknown): number | undefined {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < QUESTION_SOURCE_MARKS_MIN ||
    value > QUESTION_SOURCE_MARKS_MAX ||
    !hasAtMostTwoDecimals(value)
  ) {
    return undefined
  }
  return Math.round(value * 100) / 100
}

export type QuestionMetadata = {
  source?: QuestionSourceMeta | null
  tags?: string[] // max 10 trimmed lowercase-normalized tags, each 1..40 chars
}

export const questionSourceMetaSchema = z
  .object({
    isPyq: z.boolean().optional(),
    exam: z.string().trim().max(QUESTION_SOURCE_EXAM_MAX).nullable().optional(),
    year: z
      .number()
      .int()
      .min(QUESTION_SOURCE_YEAR_MIN)
      .max(QUESTION_SOURCE_YEAR_MAX)
      .nullable()
      .optional(),
    shift: z
      .string()
      .trim()
      .max(QUESTION_SOURCE_SHIFT_MAX)
      .nullable()
      .optional(),
    label: z
      .string()
      .trim()
      .max(QUESTION_SOURCE_LABEL_MAX)
      .nullable()
      .optional(),
    marks: z
      .number()
      .min(QUESTION_SOURCE_MARKS_MIN)
      .max(QUESTION_SOURCE_MARKS_MAX)
      .refine(
        hasAtMostTwoDecimals,
        "Original marks can have at most two decimal places."
      )
      .nullable()
      .optional(),
  })
  .strict()

export const questionTagsSchema = z
  .array(z.string().trim().min(1).max(QUESTION_TAG_MAX_LENGTH))
  .max(QUESTION_TAGS_MAX_COUNT)

export const questionMetadataSchema = z.object({
  source: questionSourceMetaSchema.nullable().optional(),
  tags: questionTagsSchema.optional(),
})

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function cleanString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, maxLength)
}

/** Normalizes a single question tag for storage or filtering. */
export function normalizeQuestionTag(value: string): string {
  return value.trim().toLowerCase().slice(0, QUESTION_TAG_MAX_LENGTH)
}

/** Parses comma-separated tag text into deduplicated lowercase tags. */
export function parseQuestionTagsInput(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(",")) {
    const normalized = part.trim().toLowerCase()
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    out.push(normalized)
  }
  return out
}

/** Validates incoming authoring `source` and `tags` strictly before persisting. */
export function validateQuestionMetadataFields(input: {
  source?: unknown
  tags?: unknown
}): void {
  if (input.source !== undefined && input.source !== null) {
    if (!isPlainObject(input.source)) {
      throw new ToolActionExecutionError(
        "source must be an object or null.",
        "INVALID_INPUT"
      )
    }
    const { isPyq, exam, year, shift, label, marks } = input.source
    const allowedKeys = new Set([
      "isPyq",
      "exam",
      "year",
      "shift",
      "label",
      "marks",
    ])
    for (const key of Object.keys(input.source)) {
      if (!allowedKeys.has(key)) {
        throw new ToolActionExecutionError(
          `Unknown source field "${key}".`,
          "INVALID_INPUT"
        )
      }
    }
    if (isPyq !== undefined && typeof isPyq !== "boolean") {
      throw new ToolActionExecutionError(
        "source.isPyq must be a boolean.",
        "INVALID_INPUT"
      )
    }
    if (exam !== undefined && exam !== null) {
      if (typeof exam !== "string") {
        throw new ToolActionExecutionError(
          "source.exam must be a string or null.",
          "INVALID_INPUT"
        )
      }
      if (exam.trim().length > QUESTION_SOURCE_EXAM_MAX) {
        throw new ToolActionExecutionError(
          `source.exam must be at most ${QUESTION_SOURCE_EXAM_MAX} characters.`,
          "INVALID_INPUT"
        )
      }
    }
    if (year !== undefined && year !== null) {
      if (
        typeof year !== "number" ||
        !Number.isInteger(year) ||
        year < QUESTION_SOURCE_YEAR_MIN ||
        year > QUESTION_SOURCE_YEAR_MAX
      ) {
        throw new ToolActionExecutionError(
          `source.year must be an integer between ${QUESTION_SOURCE_YEAR_MIN} and ${QUESTION_SOURCE_YEAR_MAX}.`,
          "INVALID_INPUT"
        )
      }
    }
    if (shift !== undefined && shift !== null) {
      if (typeof shift !== "string") {
        throw new ToolActionExecutionError(
          "source.shift must be a string or null.",
          "INVALID_INPUT"
        )
      }
      if (shift.trim().length > QUESTION_SOURCE_SHIFT_MAX) {
        throw new ToolActionExecutionError(
          `source.shift must be at most ${QUESTION_SOURCE_SHIFT_MAX} characters.`,
          "INVALID_INPUT"
        )
      }
    }
    if (label !== undefined && label !== null) {
      if (typeof label !== "string") {
        throw new ToolActionExecutionError(
          "source.label must be a string or null.",
          "INVALID_INPUT"
        )
      }
      if (label.trim().length > QUESTION_SOURCE_LABEL_MAX) {
        throw new ToolActionExecutionError(
          `source.label must be at most ${QUESTION_SOURCE_LABEL_MAX} characters.`,
          "INVALID_INPUT"
        )
      }
    }
    if (marks !== undefined && marks !== null) {
      if (
        typeof marks !== "number" ||
        !Number.isFinite(marks) ||
        marks < QUESTION_SOURCE_MARKS_MIN ||
        marks > QUESTION_SOURCE_MARKS_MAX
      ) {
        throw new ToolActionExecutionError(
          `source.marks must be a number between ${QUESTION_SOURCE_MARKS_MIN} and ${QUESTION_SOURCE_MARKS_MAX}.`,
          "INVALID_INPUT"
        )
      }
      if (!hasAtMostTwoDecimals(marks)) {
        throw new ToolActionExecutionError(
          "source.marks can have at most 2 decimal places.",
          "INVALID_INPUT"
        )
      }
    }
  }

  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags)) {
      throw new ToolActionExecutionError(
        "tags must be an array of strings.",
        "INVALID_INPUT"
      )
    }
    if (input.tags.length > QUESTION_TAGS_MAX_COUNT) {
      throw new ToolActionExecutionError(
        `A question can have at most ${QUESTION_TAGS_MAX_COUNT} tags.`,
        "INVALID_INPUT"
      )
    }
    for (const tag of input.tags) {
      if (typeof tag !== "string") {
        throw new ToolActionExecutionError(
          "Each tag must be a string.",
          "INVALID_INPUT"
        )
      }
      const trimmed = tag.trim()
      if (!trimmed || trimmed.length > QUESTION_TAG_MAX_LENGTH) {
        throw new ToolActionExecutionError(
          `Each tag must be between 1 and ${QUESTION_TAG_MAX_LENGTH} characters.`,
          "INVALID_INPUT"
        )
      }
    }
  }
}

/**
 * Normalizes question provenance and tags:
 * - trims strings
 * - lowercases and deduplicates tags (max 10, 1..40 chars)
 * - strips empty/null/false-only fields
 * - returns `{}` when nothing is set
 */
export function normalizeQuestionMetadata(input: unknown): QuestionMetadata {
  if (!isPlainObject(input)) return {}

  const out: QuestionMetadata = {}

  if (isPlainObject(input.source)) {
    const rawSource = input.source
    const source: QuestionSourceMeta = {}
    if (rawSource.isPyq === true) {
      source.isPyq = true
    }
    const exam = cleanString(rawSource.exam, QUESTION_SOURCE_EXAM_MAX)
    if (exam) source.exam = exam
    if (
      typeof rawSource.year === "number" &&
      Number.isInteger(rawSource.year) &&
      rawSource.year >= QUESTION_SOURCE_YEAR_MIN &&
      rawSource.year <= QUESTION_SOURCE_YEAR_MAX
    ) {
      source.year = rawSource.year
    }
    const shift = cleanString(rawSource.shift, QUESTION_SOURCE_SHIFT_MAX)
    if (shift) source.shift = shift
    const label = cleanString(rawSource.label, QUESTION_SOURCE_LABEL_MAX)
    if (label) source.label = label
    const marks = normalizeSourceMarks(rawSource.marks)
    if (marks !== undefined) source.marks = marks
    if (Object.keys(source).length > 0) {
      out.source = source
    }
  }

  if (Array.isArray(input.tags)) {
    const seen = new Set<string>()
    const tags: string[] = []
    for (const rawTag of input.tags) {
      if (typeof rawTag !== "string") continue
      const normalized = normalizeQuestionTag(rawTag)
      if (!normalized || seen.has(normalized)) continue
      seen.add(normalized)
      tags.push(normalized)
      if (tags.length >= QUESTION_TAGS_MAX_COUNT) break
    }
    if (tags.length > 0) {
      out.tags = tags
    }
  }

  return out
}

/** Safe, tolerant reader for existing `{}` / legacy / malformed `Question.metadata` JSON. */
export function readQuestionMetadata(raw: unknown): QuestionMetadata {
  return normalizeQuestionMetadata(raw)
}

/** Merges updated `source` / `tags` onto existing `Question.metadata`, preserving unrelated keys. */
export function mergeQuestionMetadata(
  existing: unknown,
  patch: { source?: QuestionSourceMeta | null; tags?: string[] }
): Record<string, unknown> {
  const base = isPlainObject(existing) ? { ...existing } : {}
  const current = readQuestionMetadata(existing)
  const normalized = normalizeQuestionMetadata({
    source: patch.source !== undefined ? patch.source : current.source,
    tags: patch.tags !== undefined ? patch.tags : current.tags,
  })
  if (normalized.source) {
    base.source = normalized.source
  } else {
    delete base.source
  }
  if (normalized.tags) {
    base.tags = normalized.tags
  } else {
    delete base.tags
  }
  return base
}

/**
 * Formats a compact source badge label for question bank and review headers.
 * - PYQ with parts: `"PYQ · GATE CSIT 2024 · Set 1 · 2M"` (when `marks` is set)
 * - PYQ with label only: `"PYQ · GATE Overflow"` (or label if already starting with PYQ)
 * - PYQ with no details: `"PYQ"` (or `"PYQ · 2M"`)
 * - Non-PYQ: `source.label`, or `"GATE DA 2025"` / `"GATE DA 2025 · Set 1"`, plus `" · {marks}M"`
 * - Empty: `null`
 */
export function formatQuestionSourceBadge(
  source?: QuestionSourceMeta | null
): string | null {
  if (!source) return null
  const exam = cleanString(source.exam, QUESTION_SOURCE_EXAM_MAX)
  const year =
    typeof source.year === "number" &&
    Number.isInteger(source.year) &&
    source.year >= QUESTION_SOURCE_YEAR_MIN &&
    source.year <= QUESTION_SOURCE_YEAR_MAX
      ? String(source.year)
      : undefined
  const shift = cleanString(source.shift, QUESTION_SOURCE_SHIFT_MAX)
  const label = cleanString(source.label, QUESTION_SOURCE_LABEL_MAX)
  const normalizedMarks = normalizeSourceMarks(source.marks)
  const marks = normalizedMarks !== undefined ? `${normalizedMarks}M` : undefined
  const examYear = [exam, year].filter(Boolean).join(" ")

  if (source.isPyq) {
    if (examYear || shift) {
      return ["PYQ", examYear, shift, marks].filter(Boolean).join(" · ")
    }
    if (label) {
      const base = /^pyq\b/i.test(label) ? label : `PYQ · ${label}`
      return marks ? `${base} · ${marks}` : base
    }
    return marks ? `PYQ · ${marks}` : "PYQ"
  }

  if (label) return marks ? `${label} · ${marks}` : label
  if (examYear || shift) {
    return [examYear, shift, marks].filter(Boolean).join(" · ")
  }
  return marks ?? null
}
