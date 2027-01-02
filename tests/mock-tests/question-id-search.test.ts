// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, test } from "bun:test"

import {
  buildQuestionIdWhereClause,
  formatShortQuestionId,
  parseQuestionIdSearch,
} from "@/lib/tools/mock-tests/question-id-search"

describe("question-id-search helpers", () => {
  const sampleUuid = "a3f9c2d1-4b5e-4c6d-8e9f-0123456789ab"

  test("formatShortQuestionId returns first 6 hex chars in uppercase", () => {
    expect(formatShortQuestionId(sampleUuid)).toBe("A3F9C2")
    expect(formatShortQuestionId("0f1e2d3c-0000-0000-0000-000000000000")).toBe(
      "0F1E2D"
    )
    expect(formatShortQuestionId("a3f9-c2d1")).toBe("A3F9C2")
  })

  test("parseQuestionIdSearch matches exact 36-char UUIDs with optional id: or # prefix", () => {
    expect(parseQuestionIdSearch(sampleUuid)).toEqual({
      kind: "exact",
      uuid: sampleUuid,
    })
    expect(parseQuestionIdSearch(`  ${sampleUuid.toUpperCase()}  `)).toEqual({
      kind: "exact",
      uuid: sampleUuid,
    })
    expect(parseQuestionIdSearch(`ID: ${sampleUuid}`)).toEqual({
      kind: "exact",
      uuid: sampleUuid,
    })
    expect(parseQuestionIdSearch(`id:${sampleUuid}`)).toEqual({
      kind: "exact",
      uuid: sampleUuid,
    })
    expect(parseQuestionIdSearch(`#${sampleUuid}`)).toEqual({
      kind: "exact",
      uuid: sampleUuid,
    })
  })

  test("parseQuestionIdSearch matches 6 to 8 hex char prefixes with optional id: or # prefix", () => {
    expect(parseQuestionIdSearch("A3F9C2")).toEqual({
      kind: "prefix",
      prefix: "a3f9c2",
      minUuid: "a3f9c200-0000-0000-0000-000000000000",
      maxUuid: "a3f9c2ff-ffff-ffff-ffff-ffffffffffff",
    })
    expect(parseQuestionIdSearch("  #a3f9c2  ")).toEqual({
      kind: "prefix",
      prefix: "a3f9c2",
      minUuid: "a3f9c200-0000-0000-0000-000000000000",
      maxUuid: "a3f9c2ff-ffff-ffff-ffff-ffffffffffff",
    })
    expect(parseQuestionIdSearch("ID: A3F9C2D1")).toEqual({
      kind: "prefix",
      prefix: "a3f9c2d1",
      minUuid: "a3f9c2d1-0000-0000-0000-000000000000",
      maxUuid: "a3f9c2d1-ffff-ffff-ffff-ffffffffffff",
    })
    expect(parseQuestionIdSearch("id:a3f9c2d")).toEqual({
      kind: "prefix",
      prefix: "a3f9c2d",
      minUuid: "a3f9c2d0-0000-0000-0000-000000000000",
      maxUuid: "a3f9c2df-ffff-ffff-ffff-ffffffffffff",
    })
  })

  test("parseQuestionIdSearch returns null for normal text, short hex, or malformed UUIDs", () => {
    expect(parseQuestionIdSearch("")).toBeNull()
    expect(parseQuestionIdSearch("   ")).toBeNull()
    expect(parseQuestionIdSearch("A3F9C")).toBeNull()
    expect(parseQuestionIdSearch("a3f9c2d1e")).toBeNull()
    expect(parseQuestionIdSearch("circuit diagram")).toBeNull()
    expect(parseQuestionIdSearch("deadbeefg")).toBeNull()
    expect(parseQuestionIdSearch("ID: paging")).toBeNull()
    expect(parseQuestionIdSearch("id:")).toBeNull()
    expect(parseQuestionIdSearch("#")).toBeNull()
    expect(parseQuestionIdSearch("a3f9c2d1-4b5e-4c6d-8e9f-0123456789")).toBeNull()
  })

  test("buildQuestionIdWhereClause emits native Prisma exact or range clauses", () => {
    expect(buildQuestionIdWhereClause(sampleUuid)).toEqual({
      id: sampleUuid,
    })
    expect(buildQuestionIdWhereClause("ID: A3F9C2")).toEqual({
      id: {
        gte: "a3f9c200-0000-0000-0000-000000000000",
        lte: "a3f9c2ff-ffff-ffff-ffff-ffffffffffff",
      },
    })
    expect(buildQuestionIdWhereClause("compound interest")).toBeNull()
  })
})
