// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import type { Prisma } from "@/generated/prisma/client"
import { scrambleQuestionsBySection } from "@/lib/tools/mock-tests/attempt-shuffle"
import { pickAuthoringBlueprintFields } from "@/lib/tools/mock-tests/authoring-services"
import { validateToolActionInput } from "@/lib/tools/action-contract"
import { mockTestsQuestionShuffleManifest } from "@/lib/tools/definitions/mock-tests/manifest"
import { getFirstPartyToolManifest } from "@/lib/tools/registry"

const id = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`
const candidate = id(10)
const workspaceId = id(11)
const assessmentId = id(12)
const startedAt = new Date("2026-12-19T00:00:00.000Z")

let currentBlueprint: Record<string, unknown> | null = {}
let currentAttemptId = id(100)

const authoredRows = [
  { key: "s1-q1", section: "sec-1", position: 0 },
  { key: "s1-q2", section: "sec-1", position: 1 },
  { key: "s1-q3", section: "sec-1", position: 2 },
  { key: "s1-q4", section: "sec-1", position: 3 },
  { key: "s1-q5", section: "sec-1", position: 4 },
  { key: "s2-q1", section: "sec-2", position: 5 },
  { key: "s2-q2", section: "sec-2", position: 6 },
  { key: "s2-q3", section: "sec-2", position: 7 },
  { key: "s2-q4", section: "sec-2", position: 8 },
  { key: "s2-q5", section: "sec-2", position: 9 },
].map((row, index) => ({
  id: id(200 + index),
  section: row.section,
  position: row.position,
  marks: 2,
  negativeMarks: 0,
  question: {
    id: id(300 + index),
    kind: "SINGLE_CHOICE",
    stem: `<p>${row.key}</p>`,
    difficulty: 2,
    options: [
      { key: "A", content: "A", position: 0 },
      { key: "B", content: "B", position: 1 },
    ],
  },
}))

mock.module("server-only", () => ({}))
mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({ sub: candidate }),
}))
mock.module("@/lib/prisma", () => ({
  prisma: {
    attempt: {
      findFirst: async (args: Prisma.AttemptFindFirstArgs) => {
        if (args.where?.userId !== candidate) return null
        return {
          id: currentAttemptId,
          workspaceId,
          assessmentId,
          status: "IN_PROGRESS",
          score: null,
          maxScore: 20,
          startedAt,
          deadlineAt: null,
          answerRevision: 0,
          submittedAt: null,
          version: null,
          user: { displayName: "Candidate", avatarUrl: null },
          workspace: { name: "Test Workspace", slug: "test-ws" },
          assessment: {
            workspaceId,
            workspace: { name: "Test Workspace" },
            durationMinutes: 60,
            instructions: "",
            blueprint: currentBlueprint,
            block: { title: "Scramble Paper" },
          },
          responses: [],
        }
      },
    },
    assessmentQuestion: {
      findMany: async () => authoredRows,
    },
  },
}))

const { getAttemptForExamRoom } = await import(
  "@/lib/tools/definitions/mock-tests/repository"
)

describe("scrambleQuestionsBySection", () => {
  const sampleQuestions = [
    { questionId: "a1", section: "sec-a", position: 1 },
    { questionId: "a2", section: "sec-a", position: 2 },
    { questionId: "a3", section: "sec-a", position: 3 },
    { questionId: "a4", section: "sec-a", position: 4 },
    { questionId: "a5", section: "sec-a", position: 5 },
    { questionId: "b1", section: "sec-b", position: 6 },
    { questionId: "b2", section: "sec-b", position: 7 },
    { questionId: "b3", section: "sec-b", position: 8 },
    { questionId: "b4", section: "sec-b", position: 9 },
    { questionId: "b5", section: "sec-b", position: 10 },
    { questionId: "u1", section: null, position: 11 },
  ]

  test("same attemptId always produces the exact same scrambled order across repeated calls", () => {
    const first = scrambleQuestionsBySection(sampleQuestions, "attempt-abc", [
      "sec-a",
      "sec-b",
    ])
    const second = scrambleQuestionsBySection(sampleQuestions, "attempt-abc", [
      "sec-a",
      "sec-b",
    ])

    expect(first).toEqual(second)
    expect(first.map((q) => q.position)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ])
    // Does not mutate input array or objects.
    expect(sampleQuestions[0]?.questionId).toBe("a1")
    expect(sampleQuestions[0]?.position).toBe(1)
  })

  test("different attemptIds produce different orders within each section", () => {
    const orders = Array.from({ length: 10 }, (_, idx) =>
      scrambleQuestionsBySection(sampleQuestions, `attempt-${idx}`, [
        "sec-a",
        "sec-b",
      ])
    )
    const secAOrders = new Set(
      orders.map((list) =>
        list
          .filter((q) => q.section === "sec-a")
          .map((q) => q.questionId)
          .join(",")
      )
    )
    const secBOrders = new Set(
      orders.map((list) =>
        list
          .filter((q) => q.section === "sec-b")
          .map((q) => q.questionId)
          .join(",")
      )
    )

    expect(secAOrders.size).toBeGreaterThan(1)
    expect(secBOrders.size).toBeGreaterThan(1)
  })

  test("section boundaries and explicit section order are strictly preserved", () => {
    const reversedInput = [
      { questionId: "b1", section: "sec-b", position: 1 },
      { questionId: "b2", section: "sec-b", position: 2 },
      { questionId: "b3", section: "sec-b", position: 3 },
      { questionId: "a1", section: "sec-a", position: 4 },
      { questionId: "a2", section: "sec-a", position: 5 },
      { questionId: "a3", section: "sec-a", position: 6 },
      { questionId: "u1", section: null, position: 7 },
    ]
    const scrambled = scrambleQuestionsBySection(
      reversedInput,
      "attempt-order-check",
      ["sec-a", "sec-b"]
    )

    expect(scrambled.map((q) => q.section)).toEqual([
      "sec-a",
      "sec-a",
      "sec-a",
      "sec-b",
      "sec-b",
      "sec-b",
      null,
    ])
    expect(
      scrambled
        .filter((q) => q.section === "sec-a")
        .map((q) => q.questionId)
        .sort()
    ).toEqual(["a1", "a2", "a3"])
    expect(
      scrambled
        .filter((q) => q.section === "sec-b")
        .map((q) => q.questionId)
        .sort()
    ).toEqual(["b1", "b2", "b3"])
    expect(scrambled.at(-1)?.questionId).toBe("u1")
    expect(scrambled.map((q) => q.position)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })
})

describe("getAttemptForExamRoom scrambling integration", () => {
  test("shuffleQuestions: false preserves exact authored position order", async () => {
    currentBlueprint = {
      sections: [
        { key: "sec-1", title: "Section 1" },
        { key: "sec-2", title: "Section 2" },
      ],
      shuffleQuestions: false,
    }
    currentAttemptId = id(101)

    const room = await getAttemptForExamRoom(currentAttemptId, candidate)
    expect(room?.attempt.shuffleQuestions).toBe(false)
    expect(room?.attempt.questions.map((q) => q.id)).toEqual(
      authoredRows.map((r) => r.question.id)
    )
    expect(room?.attempt.questions.map((q) => q.position)).toEqual(
      authoredRows.map((r) => r.position)
    )
  })

  test("omitting shuffleQuestions defaults to enabled with deterministic per-section order", async () => {
    currentBlueprint = {
      sections: [
        { key: "sec-1", title: "Section 1" },
        { key: "sec-2", title: "Section 2" },
      ],
    }
    currentAttemptId = id(102)
    const first = await getAttemptForExamRoom(currentAttemptId, candidate)
    const repeat = await getAttemptForExamRoom(currentAttemptId, candidate)

    expect(first?.attempt.shuffleQuestions).toBe(true)
    expect(first?.attempt.questions.map((q) => q.id)).toEqual(
      repeat?.attempt.questions.map((q) => q.id)
    )
    expect(first?.attempt.questions.map((q) => q.position)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ])
    expect(first?.attempt.questions.map((q) => q.section)).toEqual([
      "sec-1",
      "sec-1",
      "sec-1",
      "sec-1",
      "sec-1",
      "sec-2",
      "sec-2",
      "sec-2",
      "sec-2",
      "sec-2",
    ])
  })
})

describe("shuffleQuestions authoring & MCP parity (core.mock-tests@1.8.0)", () => {
  test("pickAuthoringBlueprintFields accepts boolean shuffleQuestions and rejects non-booleans", () => {
    expect(
      pickAuthoringBlueprintFields({ shuffleQuestions: false }, "mcp")
    ).toEqual({ shuffleQuestions: false })
    expect(
      pickAuthoringBlueprintFields({ shuffleQuestions: true }, "mcp")
    ).toEqual({ shuffleQuestions: true })
    expect(
      pickAuthoringBlueprintFields({ shuffleQuestions: undefined }, "mcp")
    ).toEqual({})
    expect(() =>
      pickAuthoringBlueprintFields({ shuffleQuestions: "yes" }, "mcp")
    ).toThrow("shuffleQuestions must be a boolean.")
  })

  test("default mock-tests release accepts shuffleQuestions in create-with-questions and update schemas", () => {
    expect(getFirstPartyToolManifest("core.mock-tests")?.release.version).toBe(
      "1.11.0"
    )
    expect(
      validateToolActionInput(
        mockTestsQuestionShuffleManifest,
        "assessment.create-with-questions",
        {
          title: "Sequential Passage Test",
          blueprint: { shuffleQuestions: false },
        }
      ).success
    ).toBe(true)
    expect(
      validateToolActionInput(
        mockTestsQuestionShuffleManifest,
        "assessment.update",
        {
          assessmentId,
          expectedRevision: 1,
          title: "Sequential Passage Test",
          blueprint: { shuffleQuestions: false },
        }
      ).success
    ).toBe(true)
    expect(
      validateToolActionInput(
        mockTestsQuestionShuffleManifest,
        "assessment.update",
        {
          assessmentId,
          expectedRevision: 1,
          title: "Bad Flag",
          blueprint: { shuffleQuestions: "nope" },
        }
      ).success
    ).toBe(false)
  })
})
