// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import {
  formatQuickSearchAssessmentStatus,
  mapQuickSearchIndexData,
  matchesQuickSearch,
} from "@/lib/workspaces/quick-search"

describe("workspace quick search helpers", () => {
  test("matchesQuickSearch checks label, description, and badge with multi-token substring matching", () => {
    const fields = ["Operating Systems", "GATE CSIT 2027", "Subject"]
    expect(matchesQuickSearch(fields, "")).toBe(true)
    expect(matchesQuickSearch(fields, "   ")).toBe(true)
    expect(matchesQuickSearch(fields, "gate operating")).toBe(true)
    expect(matchesQuickSearch(fields, "subject 2027")).toBe(true)
    expect(matchesQuickSearch(fields, "gate systems")).toBe(true)
    expect(matchesQuickSearch(fields, "gate linear")).toBe(false)
    expect(matchesQuickSearch(["Daily Warm-Up", "Active practice session", "Agent"], "agent warm")).toBe(true)
  })

  test("mapQuickSearchIndexData keeps multi-exam subject entries, deduplicates identical pairs, and excludes drills and archived papers", () => {
    const index = mapQuickSearchIndexData({
      exams: [
        { id: "exam-1", title: "GATE CSIT 2027" },
        { id: "exam-2", title: "GATE DA 2027" },
      ],
      subjectEdges: [
        {
          fromBlock: { id: "exam-1", title: "GATE CSIT 2027" },
          toBlock: { id: "subj-la", title: "Linear Algebra" },
        },
        {
          fromBlock: { id: "exam-1", title: "GATE CSIT 2027" },
          toBlock: { id: "subj-la", title: "Linear Algebra" },
        },
        {
          fromBlock: { id: "exam-2", title: "GATE DA 2027" },
          toBlock: { id: "subj-la", title: "Linear Algebra" },
        },
      ],
      practiceSessions: [
        {
          id: "sess-1",
          title: "Morning Weak-Area Warm-Up",
          source: "AGENT",
          note: "  Focus on DP  ",
        },
        {
          id: "sess-2",
          title: "PYQ Sprint",
          source: "USER",
          note: "   ",
        },
      ],
      assessments: [
        {
          blockId: "paper-1",
          status: "PUBLISHED",
          blueprint: {},
          block: { title: "Full Mock 1" },
        },
        {
          blockId: "drill-1",
          status: "PUBLISHED",
          blueprint: {
            drill: {
              parentAssessmentId: "11111111-1111-4111-8111-111111111111",
              categories: ["persistent_gap"],
              createdAt: "2026-12-28T06:00:00.000Z",
            },
          },
          block: { title: "Targeted Drill" },
        },
        {
          blockId: "archived-1",
          status: "ARCHIVED",
          blueprint: {},
          block: { title: "Old Paper" },
        },
        {
          blockId: "review-1",
          status: "IN_REVIEW",
          blueprint: {},
          block: { title: "Subject Test 2" },
        },
        {
          blockId: "draft-1",
          status: "DRAFT",
          blueprint: {},
          block: { title: "Draft Paper" },
        },
      ],
    })

    expect(index.exams).toHaveLength(2)
    expect(index.subjects).toEqual([
      {
        id: "subj-la",
        title: "Linear Algebra",
        examId: "exam-1",
        examTitle: "GATE CSIT 2027",
      },
      {
        id: "subj-la",
        title: "Linear Algebra",
        examId: "exam-2",
        examTitle: "GATE DA 2027",
      },
    ])
    expect(index.practiceSessions).toEqual([
      {
        id: "sess-1",
        title: "Morning Weak-Area Warm-Up",
        source: "agent",
        note: "Focus on DP",
      },
      {
        id: "sess-2",
        title: "PYQ Sprint",
        source: "user",
        note: null,
      },
    ])
    expect(index.assessments).toEqual([
      { id: "paper-1", title: "Full Mock 1", status: "published" },
      { id: "review-1", title: "Subject Test 2", status: "in_review" },
      { id: "draft-1", title: "Draft Paper", status: "draft" },
    ])
    expect(formatQuickSearchAssessmentStatus("published")).toBe(
      "Published assessment"
    )
    expect(formatQuickSearchAssessmentStatus("in_review")).toBe(
      "In review assessment"
    )
    expect(formatQuickSearchAssessmentStatus("draft")).toBe("Draft assessment")
  })

  test("mapQuickSearchIndexData enforces caps of 20 exams, 80 subjects, 15 sessions, and 40 assessments", () => {
    const index = mapQuickSearchIndexData({
      exams: Array.from({ length: 25 }, (_, i) => ({
        id: `exam-${i}`,
        title: `Exam ${i}`,
      })),
      subjectEdges: Array.from({ length: 95 }, (_, i) => ({
        fromBlock: { id: "exam-0", title: "Exam 0" },
        toBlock: { id: `subj-${i}`, title: `Subject ${i}` },
      })),
      practiceSessions: Array.from({ length: 20 }, (_, i) => ({
        id: `sess-${i}`,
        title: `Session ${i}`,
        source: "USER" as const,
        note: null,
      })),
      assessments: Array.from({ length: 50 }, (_, i) => ({
        blockId: `paper-${i}`,
        status: "DRAFT" as const,
        blueprint: {},
        block: { title: `Paper ${i}` },
      })),
    })

    expect(index.exams).toHaveLength(20)
    expect(index.subjects).toHaveLength(80)
    expect(index.practiceSessions).toHaveLength(15)
    expect(index.assessments).toHaveLength(40)
  })

  test("navbar-search.tsx contains zero hardcoded hex colors", () => {
    const source = readFileSync("components/navigation/navbar-search.tsx", "utf8")
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
  })
})
