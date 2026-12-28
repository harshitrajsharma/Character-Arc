// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { validateToolActionInput } from "@/lib/tools/action-contract"
import {
  mockTestsErgonomicsManifest,
  mockTestsQuestionTagsManifest,
} from "@/lib/tools/definitions/mock-tests/manifest"
import {
  formatQuestionSourceBadge,
  mergeQuestionMetadata,
  normalizeQuestionMetadata,
  parseQuestionTagsInput,
  readQuestionMetadata,
  validateQuestionMetadataFields,
} from "@/lib/tools/mock-tests/question-metadata"
import { readPublishedQuestion } from "@/lib/tools/mock-tests/publication"
import type { AnalysisQuestionRow } from "@/lib/tools/definitions/mock-tests/calculations/analysis"

mock.module("server-only", () => ({}))

const { QuestionSourceTags } = await import(
  "@/components/tools/mock-tests/questions/question-source-tags"
)
const { AnalysisReviewList } = await import(
  "@/components/tools/mock-tests/analysis-review-list"
)

const Q_ID = "11111111-1111-4111-8111-111111111111"
const OPT_ID = "22222222-2222-4222-8222-222222222222"
const BLOCK_ID = "33333333-3333-4333-8333-333333333333"

describe("question metadata contract and pure helpers", () => {
  test("normalizeQuestionMetadata trims, lowercases/deduplicates tags, strips empties, and returns {} when empty", () => {
    expect(normalizeQuestionMetadata(null)).toEqual({})
    expect(normalizeQuestionMetadata(undefined)).toEqual({})
    expect(normalizeQuestionMetadata({})).toEqual({})
    expect(
      normalizeQuestionMetadata({
        source: { isPyq: false, exam: "   ", year: null, shift: "", label: "  " },
        tags: ["   ", ""],
      })
    ).toEqual({})

    expect(
      normalizeQuestionMetadata({
        source: {
          isPyq: true,
          exam: "  GATE CSIT  ",
          year: 2024,
          shift: "  Set 1 ",
          label: "  ",
        },
        tags: ["  DP  ", "Algorithms", "dp", "  graphs", "ALGORITHMS", ""],
      })
    ).toEqual({
      source: {
        isPyq: true,
        exam: "GATE CSIT",
        year: 2024,
        shift: "Set 1",
      },
      tags: ["dp", "algorithms", "graphs"],
    })
  })

  test("readQuestionMetadata safely tolerates legacy {}, null, and malformed rows", () => {
    expect(readQuestionMetadata({})).toEqual({})
    expect(readQuestionMetadata(null)).toEqual({})
    expect(readQuestionMetadata("not-an-object")).toEqual({})
    expect(
      readQuestionMetadata({
        source: { isPyq: "yes", year: 1800, exam: 42 },
        tags: [123, " Valid ", null],
      })
    ).toEqual({ tags: ["valid"] })
  })

  test("validateQuestionMetadataFields rejects invalid ranges, lengths, and unknown keys", () => {
    expect(() =>
      validateQuestionMetadataFields({
        source: { isPyq: true, exam: "GATE CSIT", year: 2024, shift: "Set 1" },
        tags: ["dp", "graphs"],
      })
    ).not.toThrow()

    expect(() =>
      validateQuestionMetadataFields({ source: { year: 1949 } })
    ).toThrow()
    expect(() =>
      validateQuestionMetadataFields({ source: { year: 2101 } })
    ).toThrow()
    expect(() =>
      validateQuestionMetadataFields({ source: { exam: "x".repeat(81) } })
    ).toThrow()
    expect(() =>
      validateQuestionMetadataFields({ source: { shift: "x".repeat(41) } })
    ).toThrow()
    expect(() =>
      validateQuestionMetadataFields({ source: { label: "x".repeat(121) } })
    ).toThrow()
    expect(() =>
      validateQuestionMetadataFields({ source: { extra: true } })
    ).toThrow()
    expect(() =>
      validateQuestionMetadataFields({
        tags: Array.from({ length: 11 }, (_, i) => `t${i}`),
      })
    ).toThrow()
    expect(() =>
      validateQuestionMetadataFields({ tags: ["x".repeat(41)] })
    ).toThrow()
  })

  test("mergeQuestionMetadata preserves omitted fields and clears explicit null/empty updates", () => {
    const existing = {
      customKey: "keep-me",
      source: { isPyq: true, exam: "GATE CSIT", year: 2024 },
      tags: ["os", "scheduling"],
    }
    expect(mergeQuestionMetadata(existing, { tags: ["cpu"] })).toEqual({
      customKey: "keep-me",
      source: { isPyq: true, exam: "GATE CSIT", year: 2024 },
      tags: ["cpu"],
    })
    expect(mergeQuestionMetadata(existing, { source: null, tags: [] })).toEqual(
      { customKey: "keep-me" }
    )
  })

  test("formatQuestionSourceBadge formats PYQ and non-PYQ badges cleanly", () => {
    expect(formatQuestionSourceBadge(null)).toBeNull()
    expect(formatQuestionSourceBadge({})).toBeNull()
    expect(formatQuestionSourceBadge({ isPyq: false })).toBeNull()
    expect(
      formatQuestionSourceBadge({
        isPyq: true,
        exam: "GATE CSIT",
        year: 2024,
        shift: "Set 1",
      })
    ).toBe("PYQ · GATE CSIT 2024 · Set 1")
    expect(
      formatQuestionSourceBadge({ isPyq: true, exam: "GATE DA", year: 2025 })
    ).toBe("PYQ · GATE DA 2025")
    expect(formatQuestionSourceBadge({ isPyq: true })).toBe("PYQ")
    expect(
      formatQuestionSourceBadge({ isPyq: true, label: "Memory-based" })
    ).toBe("PYQ · Memory-based")
    expect(
      formatQuestionSourceBadge({ isPyq: true, label: "PYQ Archive 2019" })
    ).toBe("PYQ Archive 2019")
    expect(
      formatQuestionSourceBadge({ isPyq: false, label: "GO Classes Quiz 4" })
    ).toBe("GO Classes Quiz 4")
    expect(
      formatQuestionSourceBadge({ exam: "GATE DA", year: 2025 })
    ).toBe("GATE DA 2025")
  })

  test("parseQuestionTagsInput parses and deduplicates comma-separated tags", () => {
    expect(parseQuestionTagsInput(" Algorithms, dp, , DP, Graphs ")).toEqual([
      "algorithms",
      "dp",
      "graphs",
    ])
  })

  test("readPublishedQuestion stays backward-compatible with snapshots omitting metadata", () => {
    const legacySnapshot = {
      id: Q_ID,
      kind: "SINGLE_CHOICE",
      stem: "What is 2+2?",
      difficulty: 1,
      options: [{ id: OPT_ID, key: "A", content: "4", position: 0 }],
      solution: {
        numericAnswer: null,
        textAnswer: null,
        explanation: "Add two and two.",
        correctOptions: [{ questionOptionId: OPT_ID }],
        gradingConfig: {},
      },
      targets: [{ blockId: BLOCK_ID, weight: 100 }],
    }
    const parsedLegacy = readPublishedQuestion(legacySnapshot)
    expect(parsedLegacy.metadata).toBeUndefined()
    expect(readQuestionMetadata(parsedLegacy.metadata)).toEqual({})

    const withMeta = readPublishedQuestion({
      ...legacySnapshot,
      metadata: {
        source: { isPyq: true, exam: "GATE CSIT", year: 2023, shift: "Shift 2" },
        tags: ["math"],
      },
    })
    expect(readQuestionMetadata(withMeta.metadata)).toEqual({
      source: { isPyq: true, exam: "GATE CSIT", year: 2023, shift: "Shift 2" },
      tags: ["math"],
    })
  })

  test("core.mock-tests@1.10.0 validates source and tags while leaving 1.9.0 unchanged", () => {
    const validQuestion = {
      stem: "Time complexity of BFS?",
      kind: "SINGLE_CHOICE",
      options: [
        { key: "A", content: "$O(V+E)$" },
        { key: "B", content: "$O(V^2)$" },
      ],
      answerKeys: ["A"],
      source: {
        isPyq: true,
        exam: "GATE CSIT",
        year: 2024,
        shift: "Set 1",
        label: "Official Paper",
      },
      tags: ["graphs", "bfs"],
    }

    expect(
      validateToolActionInput(
        mockTestsQuestionTagsManifest,
        "question.create-batch",
        { items: [validQuestion] }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(mockTestsQuestionTagsManifest, "question.update", {
        questionId: Q_ID,
        ...validQuestion,
        source: null,
        tags: [],
      }).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsQuestionTagsManifest,
        "assessment.create-with-questions",
        {
          title: "PYQ Set",
          items: [{ marks: 2, negativeMarks: -0.67, newQuestion: validQuestion }],
        }
      ).success
    ).toBe(true)

    expect(
      validateToolActionInput(
        mockTestsQuestionTagsManifest,
        "assessment.apply-paper-changes",
        {
          assessmentId: BLOCK_ID,
          expectedRevision: 1,
          operations: [
            { op: "create_and_add", marks: 1, question: validQuestion },
          ],
        }
      ).success
    ).toBe(true)

    // Rejects out-of-range year and >10 tags
    expect(
      validateToolActionInput(
        mockTestsQuestionTagsManifest,
        "question.create-batch",
        { items: [{ ...validQuestion, source: { year: 1800 } }] }
      ).success
    ).toBe(false)
    expect(
      validateToolActionInput(
        mockTestsQuestionTagsManifest,
        "question.create-batch",
        {
          items: [
            {
              ...validQuestion,
              tags: Array.from({ length: 11 }, (_, i) => `tag-${i}`),
            },
          ],
        }
      ).success
    ).toBe(false)

    // Prior immutable 1.9.0 release does not advertise source/tags
    const v190Update = mockTestsErgonomicsManifest.actions.find(
      (a) => a.key === "question.update"
    )!
    expect(
      Object.keys(v190Update.inputSchema.properties ?? {})
    ).not.toContain("source")
    expect(
      Object.keys(v190Update.inputSchema.properties ?? {})
    ).not.toContain("tags")
  })

  test("QuestionSourceTags and AnalysisReviewList render PYQ badge and capped tag pills cleanly", () => {
    expect(
      renderToStaticMarkup(createElement(QuestionSourceTags, { metadata: {} }))
    ).toBe("")

    const badgeHtml = renderToStaticMarkup(
      createElement(QuestionSourceTags, {
        metadata: {
          source: {
            isPyq: true,
            exam: "GATE CSIT",
            year: 2024,
            shift: "Set 1",
          },
          tags: ["algorithms", "dp", "graphs", "extra"],
        },
      })
    )
    expect(badgeHtml).toContain("PYQ · GATE CSIT 2024 · Set 1")
    expect(badgeHtml).toContain("algorithms")
    expect(badgeHtml).toContain("dp")
    expect(badgeHtml).toContain("graphs")
    expect(badgeHtml).not.toContain(">extra<")
    expect(badgeHtml).toContain("+1")
    expect(badgeHtml).toContain("brand-amber-soft")

    const row: AnalysisQuestionRow = {
      questionId: Q_ID,
      position: 0,
      section: "s1",
      sectionTitle: "CS",
      kind: "SINGLE_CHOICE",
      stem: "Sample",
      difficulty: 2,
      metadata: {
        source: { isPyq: true, exam: "GATE CSIT", year: 2024, shift: "Set 1" },
        tags: ["dp"],
      },
      marks: 2,
      negativeMarks: -0.66,
      options: [{ key: "A", content: "Ans" }],
      selectedKeys: ["A"],
      answerText: null,
      timeSpentSeconds: 30,
      isCorrect: true,
      awardedMarks: 2,
      correctKeys: ["A"],
      explanation: null,
    }
    const reviewHtml = renderToStaticMarkup(
      createElement(AnalysisReviewList, { questions: [row] })
    )
    expect(reviewHtml).toContain("PYQ · GATE CSIT 2024 · Set 1")
    expect(reviewHtml).toContain("dp")
  })
})
