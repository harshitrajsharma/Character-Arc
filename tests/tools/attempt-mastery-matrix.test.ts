// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"
import {
  buildAttemptMasteryMatrix,
  buildMasteryPageHref,
  classifyQuestionMastery,
  filterMasteryRows,
  formatAnswerDisplay,
  formatOfficialKeyDisplay,
  formatTakeDuration,
  getMasteryCounts,
  resolveTakeWindow,
  sliceMasteryRows,
  type MasteryQuestionDefinitionInput,
  type MasteryTakeInput,
} from "@/lib/tools/mock-tests/attempt-mastery-matrix"

function makeTake(
  index: number,
  overrides: Partial<MasteryTakeInput> = {}
): MasteryTakeInput {
  return {
    id: `attempt-${String(index).padStart(2, "0")}`,
    versionId: "version-1",
    startedAt: new Date(Date.UTC(2026, 11, 1, 10, index)).toISOString(),
    submittedAt: new Date(Date.UTC(2026, 11, 1, 10, index, 45)).toISOString(),
    timeSpentSeconds: 60 + index * 15,
    score: index,
    maxScore: 5,
    ...overrides,
  }
}

const sampleQuestions: MasteryQuestionDefinitionInput[] = [
  {
    questionId: "q-flawless",
    position: 0,
    kind: "SINGLE_CHOICE",
    marks: 1,
    options: [
      { id: "opt-a", key: "A", position: 0 },
      { id: "opt-b", key: "B", position: 1 },
    ],
    solution: {
      correctKeys: ["B"],
      numericAnswer: null,
      textAnswer: null,
    },
  },
  {
    questionId: "q-remediated",
    position: 1,
    kind: "MULTIPLE_CHOICE",
    marks: 2,
    options: [
      { id: "opt-1", key: "A", position: 0 },
      { id: "opt-2", key: "B", position: 1 },
      { id: "opt-3", key: "C", position: 2 },
    ],
    solution: {
      correctKeys: ["C", "A"],
      numericAnswer: null,
      textAnswer: null,
    },
  },
  {
    questionId: "q-regression",
    position: 2,
    kind: "NUMERIC",
    marks: 1.5,
    options: [],
    solution: {
      correctKeys: [],
      numericAnswer: 42.5,
      textAnswer: null,
    },
  },
  {
    questionId: "q-gap",
    position: 3,
    kind: "TRUE_FALSE",
    marks: 1,
    options: [
      { id: "opt-t", key: "TRUE", position: 0 },
      { id: "opt-f", key: "FALSE", position: 1 },
    ],
    solution: {
      correctKeys: ["TRUE"],
      numericAnswer: null,
      textAnswer: null,
    },
  },
  {
    questionId: "q-unattempted",
    position: 4,
    kind: "SHORT_ANSWER",
    marks: 1,
    options: [],
    solution: {
      correctKeys: [],
      numericAnswer: null,
      textAnswer: "Normalized eigenvalue vector",
    },
  },
]

describe("attempt mastery classification and formatting", () => {
  test("classifies all five mastery trajectories deterministically", () => {
    expect(
      classifyQuestionMastery([
        { takeNumber: 1, status: "correct" },
        { takeNumber: 2, status: "correct" },
        { takeNumber: 3, status: "correct" },
      ])
    ).toMatchObject({
      status: "flawless",
      correctCount: 3,
      attemptCount: 3,
      detailLabel: "3/3",
    })

    expect(
      classifyQuestionMastery([
        { takeNumber: 1, status: "incorrect" },
        { takeNumber: 2, status: "correct" },
      ])
    ).toMatchObject({
      status: "remediated",
      streakStartTake: 2,
      streakEndTake: 2,
      streakLabel: "Take 2",
      detailLabel: "Take 2",
    })

    expect(
      classifyQuestionMastery([
        { takeNumber: 1, status: "incorrect" },
        { takeNumber: 2, status: "skipped" },
        { takeNumber: 3, status: "correct" },
        { takeNumber: 4, status: "correct" },
        { takeNumber: 5, status: "correct" },
      ])
    ).toMatchObject({
      status: "remediated",
      streakStartTake: 3,
      streakEndTake: 5,
      streakLabel: "Take 3–5",
      detailLabel: "Take 3–5",
    })

    // Relapse in the middle restarts the trailing streak from Take 4
    expect(
      classifyQuestionMastery([
        { takeNumber: 1, status: "incorrect" },
        { takeNumber: 2, status: "correct" },
        { takeNumber: 3, status: "incorrect" },
        { takeNumber: 4, status: "correct" },
        { takeNumber: 5, status: "correct" },
      ])
    ).toMatchObject({
      status: "remediated",
      streakStartTake: 4,
      streakEndTake: 5,
      streakLabel: "Take 4–5",
    })

    expect(
      classifyQuestionMastery([
        { takeNumber: 1, status: "correct" },
        { takeNumber: 2, status: "incorrect" },
      ])
    ).toMatchObject({
      status: "regression",
      correctCount: 1,
      lastCorrectTake: 1,
      detailLabel: "1/2 · Lost after Take 1",
    })

    expect(
      classifyQuestionMastery([
        { takeNumber: 1, status: "correct" },
        { takeNumber: 2, status: "correct" },
        { takeNumber: 3, status: "skipped" },
      ])
    ).toMatchObject({
      status: "regression",
      correctCount: 2,
      lastCorrectTake: 2,
      detailLabel: "2/3 · Lost after Take 2",
    })

    expect(
      classifyQuestionMastery([
        { takeNumber: 1, status: "skipped" },
        { takeNumber: 2, status: "incorrect" },
      ])
    ).toMatchObject({
      status: "persistent_gap",
      correctCount: 0,
      incorrectCount: 1,
      detailLabel: "0/2",
    })

    expect(
      classifyQuestionMastery([{ takeNumber: 1, status: "skipped" }])
    ).toMatchObject({
      status: "unattempted",
      detailLabel: "Skipped",
    })
    expect(
      classifyQuestionMastery([
        { takeNumber: 1, status: "skipped" },
        { takeNumber: 2, status: "skipped" },
      ])
    ).toMatchObject({
      status: "unattempted",
      detailLabel: "2/2 skipped",
    })
  })

  test("formats MCQ, MSQ, NAT, T/F, SAQ answers and official keys safely", () => {
    expect(
      formatAnswerDisplay({
        kind: "MULTIPLE_CHOICE",
        options: sampleQuestions[1].options,
        selectedKeys: ["C", "A"],
        answerText: null,
      }).display
    ).toBe("A, C")

    expect(
      formatAnswerDisplay({
        kind: "NUMERIC",
        options: [],
        selectedKeys: [],
        answerText: " 42.50 ",
      }).display
    ).toBe("42.50")

    expect(
      formatAnswerDisplay({
        kind: "TRUE_FALSE",
        options: sampleQuestions[3].options,
        selectedKeys: ["FALSE"],
        answerText: null,
      }).display
    ).toBe("False")

    // Never leaks keys when revealSolutions is false
    for (const question of sampleQuestions) {
      expect(formatOfficialKeyDisplay(question, false)).toBeNull()
    }

    expect(formatOfficialKeyDisplay(sampleQuestions[0], true)).toBe("B")
    expect(formatOfficialKeyDisplay(sampleQuestions[1], true)).toBe("A, C")
    expect(formatOfficialKeyDisplay(sampleQuestions[2], true)).toBe("42.5")
    expect(formatOfficialKeyDisplay(sampleQuestions[3], true)).toBe("True")
    expect(formatOfficialKeyDisplay(sampleQuestions[4], true)).toBe(
      "Normalized eigenval…"
    )
  })

  test("resolves chronological windows > 8 takes and builds query-preserving hrefs", () => {
    expect(resolveTakeWindow({ totalTakes: 10 })).toEqual({
      page: 1,
      pageSize: 8,
      totalPages: 2,
      startIndex: 2,
      endIndex: 10,
    })

    // Clicking Take 2 (index 1 out of 10) auto-focuses page 2 (Takes 1..2)
    expect(
      resolveTakeWindow({ totalTakes: 10, currentAttemptIndex: 1 })
    ).toEqual({
      page: 2,
      pageSize: 8,
      totalPages: 2,
      startIndex: 0,
      endIndex: 2,
    })

    expect(
      buildMasteryPageHref(
        "/workspace/w/assessments/attempts/attempt-02/analysis",
        { returnTo: "/workspace/w/exam-prep/e/subjects/s" },
        1
      )
    ).toBe(
      "/workspace/w/assessments/attempts/attempt-02/analysis?returnTo=%2Fworkspace%2Fw%2Fexam-prep%2Fe%2Fsubjects%2Fs&masteryPage=1"
    )

    expect(formatTakeDuration(null, "2026-12-01T10:00:00Z", "2026-12-01T10:01:45Z")).toEqual({
      totalSeconds: 105,
      display: "1m 45s",
    })
  })
})

describe("buildAttemptMasteryMatrix", () => {
  test("returns null when there are 0 evaluated takes", () => {
    expect(
      buildAttemptMasteryMatrix({
        assessmentId: "assessment-1",
        allTakes: [],
        canonicalQuestions: sampleQuestions,
        verdicts: [],
        windowResponses: [],
        revealSolutions: true,
      })
    ).toBeNull()
  })

  test("builds full chronological matrix, suppresses officialKeyDisplay when hidden, and supports filtering", () => {
    const takes = [makeTake(2), makeTake(1), makeTake(3)] // unsorted input

    const verdicts = [
      // Take 1
      { attemptId: "attempt-01", questionId: "q-flawless", isCorrect: true },
      { attemptId: "attempt-01", questionId: "q-remediated", isCorrect: false },
      { attemptId: "attempt-01", questionId: "q-regression", isCorrect: true },
      { attemptId: "attempt-01", questionId: "q-gap", isCorrect: false },
      { attemptId: "attempt-01", questionId: "q-unattempted", isCorrect: null },
      // Take 2
      { attemptId: "attempt-02", questionId: "q-flawless", isCorrect: true },
      { attemptId: "attempt-02", questionId: "q-remediated", isCorrect: true },
      { attemptId: "attempt-02", questionId: "q-regression", isCorrect: true },
      { attemptId: "attempt-02", questionId: "q-gap", isCorrect: false },
      { attemptId: "attempt-02", questionId: "q-unattempted", isCorrect: null },
      // Take 3
      { attemptId: "attempt-03", questionId: "q-flawless", isCorrect: true },
      { attemptId: "attempt-03", questionId: "q-remediated", isCorrect: true },
      { attemptId: "attempt-03", questionId: "q-regression", isCorrect: false },
      { attemptId: "attempt-03", questionId: "q-gap", isCorrect: false },
      { attemptId: "attempt-03", questionId: "q-unattempted", isCorrect: null },
    ]

    const responses = [
      {
        attemptId: "attempt-01",
        questionId: "q-flawless",
        isCorrect: true,
        selectedKeys: ["B"],
        answerText: null,
        timeSpentSeconds: 30,
      },
      {
        attemptId: "attempt-02",
        questionId: "q-remediated",
        isCorrect: true,
        selectedKeys: ["C", "A"],
        answerText: null,
        timeSpentSeconds: 45,
      },
      {
        attemptId: "attempt-03",
        questionId: "q-regression",
        isCorrect: false,
        selectedKeys: [],
        answerText: "41",
        timeSpentSeconds: 105,
      },
    ]

    const hiddenModel = buildAttemptMasteryMatrix({
      assessmentId: "assessment-1",
      allTakes: takes,
      canonicalQuestions: sampleQuestions,
      verdicts,
      windowResponses: responses,
      revealSolutions: false,
      currentAttemptId: "attempt-02",
    })!

    expect(hiddenModel.revealSolutions).toBe(false)
    expect(hiddenModel.takes.map((t) => t.takeNumber)).toEqual([1, 2, 3])
    expect(hiddenModel.takes.map((t) => t.isCurrentAttempt)).toEqual([
      false,
      true,
      false,
    ])
    expect(hiddenModel.rows.every((r) => r.officialKeyDisplay === null)).toBe(
      true
    )
    expect(hiddenModel.rows.map((r) => r.label)).toEqual([
      "Q01",
      "Q02",
      "Q03",
      "Q04",
      "Q05",
    ])
    expect(hiddenModel.rows.map((r) => r.kindBadge)).toEqual([
      "MCQ",
      "MSQ",
      "NAT",
      "T/F",
      "SAQ",
    ])
    expect(hiddenModel.rows.map((r) => r.marksDisplay)).toEqual([
      "1M",
      "2M",
      "1.5M",
      "1M",
      "1M",
    ])
    expect(hiddenModel.rows[1].mastery).toMatchObject({
      status: "remediated",
      streakLabel: "Take 2–3",
    })
    expect(hiddenModel.rows[1].cells[1].answerDisplay).toBe("A, C")
    expect(hiddenModel.rows[2].cells[2].timeDisplay).toBe("1m 45s")
    expect(hiddenModel.counts).toEqual({
      all: 5,
      flawless: 1,
      remediated: 1,
      regression: 1,
      persistent_gap: 1,
      unattempted: 1,
    })

    expect(filterMasteryRows(hiddenModel.rows, "regression")).toHaveLength(1)
    expect(sliceMasteryRows(hiddenModel.rows, false, 3)).toMatchObject({
      hiddenCount: 2,
    })

    const revealedModel = buildAttemptMasteryMatrix({
      assessmentId: "assessment-1",
      allTakes: takes,
      canonicalQuestions: sampleQuestions,
      verdicts,
      windowResponses: responses,
      revealSolutions: true,
    })!
    expect(revealedModel.revealSolutions).toBe(true)
    expect(revealedModel.rows.map((r) => r.officialKeyDisplay)).toEqual([
      "B",
      "A, C",
      "42.5",
      "True",
      "Normalized eigenval…",
    ])
  })

  test("preserves full take streak across 10 takes while displaying paginated 8-take window", () => {
    const tenTakes = Array.from({ length: 10 }, (_, idx) => makeTake(idx + 1))
    const verdicts = tenTakes.map((take, idx) => ({
      attemptId: take.id,
      questionId: "q-flawless",
      // Wrong on Take 1 & Take 2 (now off-screen on page 1), right on Takes 3..10
      isCorrect: idx >= 2,
    }))
    const model = buildAttemptMasteryMatrix({
      assessmentId: "assessment-1",
      allTakes: tenTakes,
      canonicalQuestions: [sampleQuestions[0]],
      verdicts,
      windowResponses: [],
      revealSolutions: true,
    })!

    expect(model.totalTakes).toBe(10)
    expect(model.totalPages).toBe(2)
    expect(model.windowStartTake).toBe(3)
    expect(model.windowEndTake).toBe(10)
    expect(model.hasEarlierTakes).toBe(true)
    expect(model.hasNewerTakes).toBe(false)
    expect(model.rows[0].cells).toHaveLength(8)
    expect(model.rows[0].mastery).toMatchObject({
      status: "remediated",
      streakLabel: "Take 3–10",
    })
  })
})

describe("loadAttemptMasteryMatrix security and authorization boundaries", () => {
  let claimsSub = "user-1"
  let solutionReads = 0
  let storedPaperWorkspace = "workspace-1"
  let storedRevealSolutions = true
  let storedResultReleaseAt: Date | null = null
  let toolRunCreated = 0
  let liveSelectSawSolution = false

  const dbState = {
    attempts: [
      {
        id: "attempt-1",
        versionId: null as string | null,
        startedAt: new Date("2026-12-01T10:00:00Z"),
        submittedAt: new Date("2026-12-01T10:15:00Z"),
        timeSpentSeconds: 900,
        score: 1,
        maxScore: 1,
        get assessment() {
          return { workspaceId: storedPaperWorkspace }
        },
        get version() {
          return storedResultReleaseAt || storedRevealSolutions === false
            ? {
                revealSolutions: storedRevealSolutions,
                resultReleaseAt: storedResultReleaseAt,
              }
            : null
        },
      },
    ],
  }

  const fakeTx = {
    attempt: {
      count: mock(
        async (args: {
          where: {
            workspaceId?: string
            userId?: string
            status?: string
          }
        }) => {
          if (
            args.where.workspaceId !== "workspace-1" ||
            args.where.userId !== "user-1" ||
            args.where.status !== "EVALUATED"
          ) {
            return 0
          }
          if (
            storedResultReleaseAt &&
            storedResultReleaseAt.getTime() > Date.now()
          ) {
            return 0
          }
          return dbState.attempts.length
        }
      ),
      findMany: mock(async () => dbState.attempts),
    },
    attemptResponse: {
      findMany: mock(async () => [
        {
          attemptId: "attempt-1",
          questionId: "question-1",
          isCorrect: true,
          answerText: null,
          timeSpentSeconds: 40,
          awardedMarks: 1,
          selectedOptions: [{ questionOption: { key: "A" } }],
        },
      ]),
    },
    assessmentVersionQuestion: {
      findMany: mock(async () => []),
    },
    assessmentQuestion: {
      findMany: mock(
        async (args: {
          select?: { question?: { select?: { solution?: unknown } } }
        }) => {
          liveSelectSawSolution = Boolean(
            args.select?.question?.select?.solution
          )
        return [
          {
            questionId: "question-1",
            position: 0,
            section: null,
            marks: 1,
            question: {
              id: "question-1",
              kind: "SINGLE_CHOICE",
              options: [
                { id: "opt-a", key: "A", position: 0 },
                { id: "opt-b", key: "B", position: 1 },
              ],
              ...(liveSelectSawSolution
                ? {
                    get solution() {
                      solutionReads += 1
                      return {
                        numericAnswer: null,
                        textAnswer: null,
                        correctOptions: [{ questionOptionId: "opt-a" }],
                      }
                    },
                  }
                : {}),
            },
          },
        ]
      }),
    },
    toolRun: {
      create: mock(async () => {
        toolRunCreated += 1
        return {}
      }),
    },
  }

  mock.module("server-only", () => ({}))
  mock.module("@/lib/auth/session", () => ({
    requireVerifiedClaims: async () => ({ sub: claimsSub }),
  }))
  mock.module("@/lib/prisma", () => ({
    prisma: {
      $transaction: async (fn: (tx: typeof fakeTx) => unknown) => fn(fakeTx),
    },
  }))

  beforeEach(() => {
    claimsSub = "user-1"
    solutionReads = 0
    storedPaperWorkspace = "workspace-1"
    storedRevealSolutions = true
    storedResultReleaseAt = null
    toolRunCreated = 0
    liveSelectSawSolution = false
    dbState.attempts[0].versionId = null
  })

  test("rejects mismatched session claims and foreign users without reading solutions", async () => {
    const { loadAttemptMasteryMatrix } = await import(
      "@/lib/tools/mock-tests/attempt-mastery-loader"
    )
    claimsSub = "intruder"
    expect(
      await loadAttemptMasteryMatrix({
        workspaceId: "workspace-1",
        userId: "user-1",
        assessmentId: "assessment-1",
      })
    ).toBeNull()
    expect(solutionReads).toBe(0)

    claimsSub = "user-1"
    expect(
      await loadAttemptMasteryMatrix({
        workspaceId: "other-workspace",
        userId: "user-1",
        assessmentId: "assessment-1",
      })
    ).toBeNull()
    expect(solutionReads).toBe(0)
  })

  test("omits solution query and official keys when revealSolutions=false or attempt is shared", async () => {
    const { loadAttemptMasteryMatrix } = await import(
      "@/lib/tools/mock-tests/attempt-mastery-loader"
    )

    storedRevealSolutions = false
    const hiddenByPolicy = await loadAttemptMasteryMatrix({
      workspaceId: "workspace-1",
      userId: "user-1",
      assessmentId: "assessment-1",
    })
    expect(hiddenByPolicy?.revealSolutions).toBe(false)
    expect(hiddenByPolicy?.rows[0].officialKeyDisplay).toBeNull()
    expect(liveSelectSawSolution).toBe(false)
    expect(solutionReads).toBe(0)

    storedRevealSolutions = true
    storedPaperWorkspace = "author-workspace"
    const hiddenByShare = await loadAttemptMasteryMatrix({
      workspaceId: "workspace-1",
      userId: "user-1",
      assessmentId: "assessment-1",
    })
    expect(hiddenByShare?.revealSolutions).toBe(false)
    expect(hiddenByShare?.rows[0].officialKeyDisplay).toBeNull()
    expect(liveSelectSawSolution).toBe(false)
    expect(solutionReads).toBe(0)
  })

  test("blocks unreleased future versions and never writes ToolRun on read", async () => {
    const { loadAttemptMasteryMatrix } = await import(
      "@/lib/tools/mock-tests/attempt-mastery-loader"
    )

    storedResultReleaseAt = new Date(Date.now() + 3_600_000)
    expect(
      await loadAttemptMasteryMatrix({
        workspaceId: "workspace-1",
        userId: "user-1",
        assessmentId: "assessment-1",
      })
    ).toBeNull()
    expect(solutionReads).toBe(0)

    storedResultReleaseAt = null
    const ownerView = await loadAttemptMasteryMatrix({
      workspaceId: "workspace-1",
      userId: "user-1",
      assessmentId: "assessment-1",
    })
    expect(ownerView?.revealSolutions).toBe(true)
    expect(ownerView?.rows[0].officialKeyDisplay).toBe("A")
    expect(solutionReads).toBeGreaterThan(0)
    expect(toolRunCreated).toBe(0)
  })
})
