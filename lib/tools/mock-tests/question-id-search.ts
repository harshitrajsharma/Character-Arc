import type { Prisma } from "@/generated/prisma/client"

export type QuestionIdSearch =
  | { kind: "exact"; uuid: string }
  | { kind: "prefix"; prefix: string; minUuid: string; maxUuid: string }

const FULL_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HEX_PREFIX_PATTERN = /^[0-9a-f]{6,8}$/i
const ID_PREFIX_PATTERN = /^(?:id:|#)\s*/i

function formatUuidFromHex(hex: string): string {
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

/**
 * Returns the first 6 hex characters of a Question UUID in uppercase
 * (e.g. `a3f9c2d1-...` -> `"A3F9C2"`).
 */
export function formatShortQuestionId(id: string): string {
  return id.replace(/-/g, "").slice(0, 6).toUpperCase()
}

/**
 * Parses a user or agent search string as either an exact 36-char UUID
 * or a 6–8 hex char UUID prefix, stripping an optional leading `id:` or `#`.
 */
export function parseQuestionIdSearch(raw: string): QuestionIdSearch | null {
  const cleaned = raw.trim().replace(ID_PREFIX_PATTERN, "").trim()
  if (!cleaned) return null

  if (FULL_UUID_PATTERN.test(cleaned)) {
    return { kind: "exact", uuid: cleaned.toLowerCase() }
  }

  if (HEX_PREFIX_PATTERN.test(cleaned)) {
    const prefix = cleaned.toLowerCase()
    return {
      kind: "prefix",
      prefix,
      minUuid: formatUuidFromHex(prefix.padEnd(32, "0")),
      maxUuid: formatUuidFromHex(prefix.padEnd(32, "f")),
    }
  }

  return null
}

/**
 * Builds a native Prisma `@db.Uuid` filter using the primary key index
 * (exact match or inclusive range scan) with zero raw SQL.
 */
export function buildQuestionIdWhereClause(
  raw: string
): Prisma.QuestionWhereInput | null {
  const parsed = parseQuestionIdSearch(raw)
  if (!parsed) return null

  if (parsed.kind === "exact") {
    return { id: parsed.uuid }
  }

  return {
    id: {
      gte: parsed.minUuid,
      lte: parsed.maxUuid,
    },
  }
}
