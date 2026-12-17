// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

mock.module("server-only", () => ({}))
mock.module("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/assessments/attempt-1",
  useSearchParams: () => new URLSearchParams(),
  redirect: () => {
    throw new Error("redirect")
  },
  notFound: () => {
    throw new Error("notFound")
  },
}))
mock.module("@/lib/tools/mock-tests/actions/attempt-actions", () => ({
  abandonAttemptAction: async () => ({}),
  recordAnswersAction: async () => ({ answerRevision: 2 }),
  submitAttemptAction: async () => ({ attemptId: "attempt-1" }),
}))

const { createAttemptAnswerQueue } = await import(
  "@/components/tools/mock-tests/attempt-answer-queue"
)
const {
  applyWorkingOptionToggle,
  buildClearedAnswer,
  buildCommittedAnswerFromWorking,
  countPaletteStatuses,
  createInitialCommittedAnswers,
  createWorkingSelection,
  EMPTY_ANSWER,
  getPaletteStatus,
  hasUnsavedWorkingChange,
  resolveTargetVisitState,
} = await import("@/lib/tools/mock-tests/cbt-player-state")
const { AttemptPlayer } = await import(
  "@/components/tools/mock-tests/attempt-player"
)

import type { PlayerAttempt } from "@/lib/tools/definitions/mock-tests/repository"

function makeAttempt(): PlayerAttempt {
  return {
    attemptId: "attempt-1",
    attemptStatus: "in_progress",
    assessmentId: "assessment-1",
    assessmentTitle: "GATE CS TCS iON Mock",
    durationMinutes: 60,
    instructions: "<p>Follow instructions.</p>",
    startedAt: "2026-12-17T08:00:00.000Z",
    deadlineAt: "2026-12-17T09:00:00.000Z",
    serverNow: "2026-12-17T08:00:00.000Z",
    answerRevision: 1,
    submittedAt: null,
    score: null,
    maxScore: 6,
    candidateName: "Candidate",
    sections: [{ key: "sec-1", title: "Core CS" }],
    calculatorAllowed: true,
    questions: [
      {
        id: "q-mcq",
        kind: "SINGLE_CHOICE",
        difficulty: null,
        section: "sec-1",
        position: 1,
        marks: 2,
        negativeMarks: -0.66,
        stem: "<p>MCQ prompt</p>",
        options: [
          { key: "A", content: "<p>Option A</p>" },
          { key: "B", content: "<p>Option B</p>" },
        ],
        selectedKeys: [],
        answerText: null,
        timeSpentSeconds: 0,
      },
      {
        id: "q-msq",
        kind: "MULTIPLE_CHOICE",
        difficulty: null,
        section: "sec-1",
        position: 2,
        marks: 2,
        negativeMarks: 0,
        stem: "<p>MSQ prompt</p>",
        options: [
          { key: "A", content: "<p>One</p>" },
          { key: "B", content: "<p>Two</p>" },
        ],
        selectedKeys: [],
        answerText: null,
        timeSpentSeconds: 0,
      },
      {
        id: "q-nat",
        kind: "NUMERIC",
        difficulty: null,
        section: "sec-1",
        position: 3,
        marks: 2,
        negativeMarks: 0,
        stem: "<p>NAT prompt</p>",
        options: [],
        selectedKeys: [],
        answerText: null,
        timeSpentSeconds: 0,
      },
    ],
  }
}

describe("TCS iON 5-state palette & explicit Save & Next state machine", () => {
  test("selecting MCQ/MSQ options or typing NAT keeps status Red and does not enqueue until Save & Next", () => {
    const attempt = makeAttempt()
    const [mcq, msq, nat] = attempt.questions

    const committed = createInitialCommittedAnswers(
      attempt.questions,
      new Map(),
      new Set(),
      new Set(),
      0
    )

    const queue = createAttemptAnswerQueue({
      answerRevision: 1,
      initialAnswers: [],
      createKey: () => "k1",
      save: async () => ({ answerRevision: 2 }),
    })

    // Visiting Q1 marks only Q1 visited (Red); Q2 & Q3 remain Not Visited (Grey)
    expect(getPaletteStatus(mcq!, committed.get(mcq!.id)!)).toBe("notAnswered")
    expect(getPaletteStatus(msq!, committed.get(msq!.id)!)).toBe("notVisited")
    expect(getPaletteStatus(nat!, committed.get(nat!.id)!)).toBe("notVisited")

    // Selecting option on MCQ updates only working selection; committed stays Red, queue untouched
    let workingMcq = createWorkingSelection(mcq!.id, committed.get(mcq!.id))
    workingMcq = applyWorkingOptionToggle(mcq!, workingMcq, "A")
    expect(workingMcq.selectedKeys).toEqual(["A"])
    expect(
      hasUnsavedWorkingChange(mcq!, committed.get(mcq!.id), workingMcq)
    ).toBe(true)
    expect(getPaletteStatus(mcq!, committed.get(mcq!.id)!)).toBe("notAnswered")
    expect(queue.getSnapshot().pendingCount).toBe(0)

    // Navigating away to Q2 discards unsaved Q1 selection
    const visitMsq = resolveTargetVisitState(msq!, committed.get(msq!.id))
    committed.set(msq!.id, visitMsq.committed)
    expect(getPaletteStatus(mcq!, committed.get(mcq!.id)!)).toBe("notAnswered")
    expect(getPaletteStatus(msq!, committed.get(msq!.id)!)).toBe("notAnswered")

    // Returning to Q1 rehydrates empty committed selection (discards earlier unsaved "A")
    const backToMcq = resolveTargetVisitState(mcq!, committed.get(mcq!.id))
    expect(backToMcq.working.selectedKeys).toEqual([])
    expect(queue.getSnapshot().pendingCount).toBe(0)

    // Selecting "B" and clicking Save & Next commits, enqueues, and turns Q1 Green
    const workingB = applyWorkingOptionToggle(mcq!, backToMcq.working, "B")
    const committedMcq = buildCommittedAnswerFromWorking(mcq!, workingB, false)
    committed.set(mcq!.id, committedMcq)
    queue.enqueue({
      questionId: mcq!.id,
      selectedOptionKeys: committedMcq.selectedKeys,
      answerText: committedMcq.answerText,
      timeSpentSeconds: 5,
    })
    expect(getPaletteStatus(mcq!, committed.get(mcq!.id)!)).toBe("answered")
    expect(queue.getSnapshot().pendingCount).toBe(1)

    // MSQ working selection + Mark for Review & Next -> Purple+Green
    let workingMsq = createWorkingSelection(msq!.id, committed.get(msq!.id))
    workingMsq = applyWorkingOptionToggle(msq!, workingMsq, "A")
    workingMsq = applyWorkingOptionToggle(msq!, workingMsq, "B")
    expect(getPaletteStatus(msq!, committed.get(msq!.id)!)).toBe("notAnswered")
    const markedMsq = buildCommittedAnswerFromWorking(msq!, workingMsq, true)
    committed.set(msq!.id, markedMsq)
    expect(getPaletteStatus(msq!, committed.get(msq!.id)!)).toBe(
      "answeredAndMarked"
    )

    // Mark empty Q3 -> Purple (markedForReview)
    const visitNat = resolveTargetVisitState(nat!, committed.get(nat!.id))
    const emptyMarkedNat = buildCommittedAnswerFromWorking(
      nat!,
      visitNat.working,
      true
    )
    committed.set(nat!.id, emptyMarkedNat)
    expect(getPaletteStatus(nat!, committed.get(nat!.id)!)).toBe(
      "markedForReview"
    )

    // Typing NAT keeps status markedForReview (NOT answeredAndMarked) until committed
    const typedNat = { ...visitNat.working, answerText: "42.5" }
    expect(
      hasUnsavedWorkingChange(nat!, committed.get(nat!.id), typedNat)
    ).toBe(true)
    expect(getPaletteStatus(nat!, committed.get(nat!.id)!)).toBe(
      "markedForReview"
    )

    // Save & Next on NAT turns it Green (clears mark)
    const savedNat = buildCommittedAnswerFromWorking(nat!, typedNat, false)
    committed.set(nat!.id, savedNat)
    expect(getPaletteStatus(nat!, committed.get(nat!.id)!)).toBe("answered")

    // Editing a saved answer keeps it Green until Save & Next or Clear Response
    const editedNat = { ...typedNat, answerText: "99" }
    expect(hasUnsavedWorkingChange(nat!, committed.get(nat!.id), editedNat)).toBe(
      true
    )
    expect(getPaletteStatus(nat!, committed.get(nat!.id)!)).toBe("answered")

    // Clear Response reverts Q3 to Red and prepares cleared server payload
    const cleared = buildClearedAnswer(nat!.id)
    committed.set(nat!.id, cleared.committed)
    expect(getPaletteStatus(nat!, committed.get(nat!.id)!)).toBe("notAnswered")
    expect(cleared.working.answerText).toBe("")
    expect(cleared.committed.selectedKeys).toEqual([])
    expect(cleared.committed.answerText).toBeNull()
    expect(
      hasUnsavedWorkingChange(nat!, cleared.committed, cleared.working)
    ).toBe(false)

    // Count all statuses cleanly
    const summary = countPaletteStatuses(attempt.questions, {
      [mcq!.id]: getPaletteStatus(mcq!, committed.get(mcq!.id) ?? EMPTY_ANSWER),
      [msq!.id]: getPaletteStatus(msq!, committed.get(msq!.id) ?? EMPTY_ANSWER),
      [nat!.id]: getPaletteStatus(nat!, committed.get(nat!.id) ?? EMPTY_ANSWER),
    })
    expect(summary).toEqual({
      answered: 1,
      answeredAndMarked: 1,
      markedForReview: 0,
      notAnswered: 1,
      notVisited: 0,
    })
  })
})

describe("AttemptPlayer & AttemptSubmissionDialog TCS iON UI", () => {
  test("AttemptPlayer renders initial Red/Grey palette and TCS iON 5-state legend", () => {
    const attempt = makeAttempt()
    const html = renderToStaticMarkup(
      <AttemptPlayer
        workspaceSlug="ws"
        attempt={attempt}
        draftSession={{ kind: "unavailable" }}
        displayAllowed
      />
    )

    expect(html).toContain('data-status="notAnswered"')
    expect(html).toContain('data-status="notVisited"')
    expect(html).toContain(
      "Answered and Marked for Review (will be considered for evaluation)"
    )
    expect(html).not.toContain("data-unsaved-selection-cue")
  })
})
