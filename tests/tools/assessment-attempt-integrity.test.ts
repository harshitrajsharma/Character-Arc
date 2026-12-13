// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import type { Prisma } from "@/generated/prisma/client"
import { validateToolActionInput } from "@/lib/tools/action-contract"
import { mockTestsManifest } from "@/lib/tools/definitions/mock-tests/manifest"
import {
  getAttemptDeadline,
  requireAnswerRevision,
  requireOpenAnswerWindow,
} from "@/lib/tools/mock-tests/attempt-state"

const id = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`
const attemptId = id(1)
const candidate = id(2)
const workspaceId = id(3)
const assessmentId = id(4)
const questionId = id(5)
const startedAt = new Date("2026-12-12T09:00:00.000Z")
const ownerRead = mock(async (args: Prisma.AttemptFindFirstArgs) => {
  if (args.where?.userId !== candidate) return null
  return {
    id: attemptId,
    workspaceId,
    assessmentId,
    status: "IN_PROGRESS",
    startedAt,
    deadlineAt: new Date("2026-12-12T10:00:00.000Z"),
    answerRevision: 2,
    workspace: { name: "Fixture", slug: "fixture" },
    assessment: {
      workspaceId,
      durationMinutes: 60,
      instructions: "",
      block: { title: "Paper" },
    },
    responses: [],
  }
})
const questionsRead = mock(
  async (_args: Prisma.AssessmentQuestionFindManyArgs) => []
)

mock.module("server-only", () => ({}))
mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({ sub: candidate }),
}))
mock.module("@/lib/prisma", () => ({
  prisma: {
    attempt: { findFirst: ownerRead },
    assessmentQuestion: { findMany: questionsRead },
  },
}))
const { getAttemptForExamRoom } =
  await import("@/lib/tools/definitions/mock-tests/repository")

describe("exam-room read scope", () => {
  test("scopes reads by signed-in candidate and active workspace membership", async () => {
    const room = await getAttemptForExamRoom(attemptId, candidate)
    expect(room?.attempt.answerRevision).toBe(2)
    expect(room?.attempt.deadlineAt).toBe("2026-12-12T10:00:00.000Z")
    expect(ownerRead.mock.calls.at(-1)?.[0].where).toMatchObject({
      id: attemptId,
      userId: candidate,
      workspace: { archivedAt: null, members: { some: { userId: candidate } } },
    })
    expect(questionsRead.mock.calls.at(-1)?.[0].where).toMatchObject({
      workspaceId,
      assessmentId,
    })
    expect(
      JSON.stringify(questionsRead.mock.calls.at(-1)?.[0].select)
    ).not.toContain("solution")
  })

  test("unavailable attempt stops before loading the paper", async () => {
    questionsRead.mockClear()
    await expect(getAttemptForExamRoom(attemptId, id(9))).resolves.toBeNull()
    expect(questionsRead).not.toHaveBeenCalled()
  })
})

describe("attempt deadline and answer revision", () => {
  test("derives the deadline only for timed attempts", () => {
    expect(getAttemptDeadline(startedAt, 60)?.toISOString()).toBe(
      "2026-12-12T10:00:00.000Z"
    )
    expect(getAttemptDeadline(startedAt, null)).toBeNull()
  })

  test("allows a save immediately before the deadline and rejects it at or after", () => {
    const deadline = new Date("2026-12-12T10:00:00.000Z")
    expect(() =>
      requireOpenAnswerWindow(deadline, new Date("2026-12-12T09:59:59.999Z"))
    ).not.toThrow()
    for (const timestamp of [deadline, new Date("2026-12-12T10:00:00.001Z")]) {
      try {
        requireOpenAnswerWindow(deadline, new Date(timestamp))
        throw new Error("Expected rejection")
      } catch (error) {
        expect(error).toMatchObject({ code: "ATTEMPT_EXPIRED" })
      }
    }
  })

  test("accepts matching revisions and rejects stale edits", () => {
    expect(() => requireAnswerRevision(3, 3)).not.toThrow()
    expect(() => requireAnswerRevision(3, undefined)).toThrow("Confirm the latest")
    expect(() => requireAnswerRevision(3, 2)).toThrow("newer saved changes")
  })
})

test("MCP requires answer revisions and allows receipt recovery without a revision", () => {
  const empty = validateToolActionInput(
    mockTestsManifest,
    "attempt.record-answers",
    {
      attemptId,
      expectedRevision: 0,
      answers: [],
    }
  )
  expect(empty.success).toBe(false)
  const first = validateToolActionInput(
    mockTestsManifest,
    "attempt.record-answers",
    {
      attemptId,
      expectedRevision: 0,
      answers: [{ questionId, answerText: "42" }],
    }
  )
  expect(first.success).toBe(true)
  const single = { attemptId, questionId, answerText: "42" }
  expect(validateToolActionInput(mockTestsManifest, "attempt.record-answer", single).success).toBe(false)
  expect(validateToolActionInput(mockTestsManifest, "attempt.record-answer", { ...single, expectedRevision: 0 }).success).toBe(true)
  const legacy = validateToolActionInput(mockTestsManifest, "attempt.submit", {
    attemptId,
  })
  expect(legacy.success).toBe(true)
  const guarded = validateToolActionInput(mockTestsManifest, "attempt.submit", {
    attemptId,
    expectedAnswerRevision: 1,
  })
  expect(guarded.success).toBe(true)
})
