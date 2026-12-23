// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"
import {
  buildAttemptMasteryMatrix,
  type AttemptMasteryMatrixModel,
  type MasteryQuestionDefinitionInput,
} from "@/lib/tools/mock-tests/attempt-mastery-matrix"

mock.module("@/lib/tools/mock-tests/actions/targeted-drill-actions", () => ({
  createTargetedDrillAction: async () => ({
    drillAssessmentId: "drill-1",
    launchUrl: "/assessments/start/demo-ws/drill-1",
  }),
}))

const { AttemptMasteryMatrix } = await import(
  "@/components/tools/mock-tests/attempt-mastery-matrix"
)

function buildModel({
  takeCount = 2,
  questionCount = 4,
  revealSolutions = true,
  currentAttemptId = null,
}: {
  takeCount?: number
  questionCount?: number
  revealSolutions?: boolean
  currentAttemptId?: string | null
}): AttemptMasteryMatrixModel {
  const takes = Array.from({ length: takeCount }, (_, idx) => ({
    id: `attempt-${idx + 1}`,
    versionId: "version-1",
    startedAt: new Date(Date.UTC(2026, 11, 1, 10, idx)).toISOString(),
    submittedAt: new Date(Date.UTC(2026, 11, 1, 10, idx, 30)).toISOString(),
    timeSpentSeconds: 90 + idx * 60,
  }))

  const questions: MasteryQuestionDefinitionInput[] = Array.from(
    { length: questionCount },
    (_, idx) => ({
      questionId: `q-${idx + 1}`,
      position: idx,
      kind: idx % 2 === 0 ? "SINGLE_CHOICE" : "NUMERIC",
      marks: idx % 2 === 0 ? 1 : 2,
      options:
        idx % 2 === 0
          ? [
              { id: `opt-${idx}-a`, key: "A", position: 0 },
              { id: `opt-${idx}-b`, key: "B", position: 1 },
            ]
          : [],
      solution:
        idx % 2 === 0
          ? { correctKeys: ["B"], numericAnswer: null, textAnswer: null }
          : { correctKeys: [], numericAnswer: 42, textAnswer: null },
    })
  )

  const verdicts: Array<{
    attemptId: string
    questionId: string
    isCorrect: boolean | null
  }> = []
  const responses: Array<{
    attemptId: string
    questionId: string
    isCorrect: boolean | null
    selectedKeys: string[]
    answerText: string | null
    timeSpentSeconds: number | null
  }> = []

  for (let t = 0; t < takes.length; t++) {
    for (let q = 0; q < questions.length; q++) {
      let isCorrect: boolean | null = true
      if (q === 1) {
        // Persistent gap
        isCorrect = false
      } else if (q === 2) {
        // Regressed if multi-attempt, else correct
        isCorrect = takes.length > 1 && t === takes.length - 1 ? false : true
      } else if (q === 3) {
        // Remediated if multi-attempt, else correct
        isCorrect = takes.length > 1 && t === 0 ? false : true
      }

      verdicts.push({
        attemptId: takes[t].id,
        questionId: questions[q].questionId,
        isCorrect,
      })
      responses.push({
        attemptId: takes[t].id,
        questionId: questions[q].questionId,
        isCorrect,
        selectedKeys: questions[q].kind === "SINGLE_CHOICE" ? ["B"] : [],
        answerText: questions[q].kind === "NUMERIC" ? "42" : null,
        timeSpentSeconds: 35 + t * 10,
      })
    }
  }

  return buildAttemptMasteryMatrix({
    assessmentId: "assessment-1",
    allTakes: takes,
    canonicalQuestions: questions,
    verdicts,
    windowResponses: responses,
    revealSolutions,
    currentAttemptId,
  })!
}

describe("AttemptMasteryMatrix component", () => {
  test("renders single-attempt matrix cleanly with answer, timing, and official key", () => {
    const model = buildModel({ takeCount: 1, questionCount: 2 })
    const html = renderToStaticMarkup(
      <AttemptMasteryMatrix model={model} workspaceSlug="demo-ws" />
    )

    expect(html).toContain("Attempt Mastery Matrix")
    expect(html).toContain("Question-by-question outcomes across your evaluated attempt.")
    expect(html).toContain("Take 1")
    expect(html).toContain("1m 30s")
    expect(html).toContain("Official Key")
    expect(html).toContain("Flawless")
    expect(html).toContain("Persistent gap")
    expect(html).toContain("Q01")
    expect(html).toContain("MCQ · 1M")
    expect(html).toContain("NAT · 2M")
  })

  test("highlights active attempt, preserves subject return query on take links, and omits official keys when hidden", () => {
    const model = buildModel({
      takeCount: 3,
      questionCount: 4,
      revealSolutions: false,
      currentAttemptId: "attempt-2",
    })
    const html = renderToStaticMarkup(
      <AttemptMasteryMatrix
        model={model}
        workspaceSlug="demo-ws"
        subjectReturnHref="/workspace/demo-ws/exam-prep/exam-1/subjects/sub-1"
        enableQuestionJump
      />
    )

    expect(html).not.toContain("Official Key")
    expect(html).toContain('aria-current="page"')
    expect(html).toContain("Current")
    expect(html).toContain(
      "/workspace/demo-ws/assessments/attempts/attempt-2/analysis?returnTo=%2Fworkspace%2Fdemo-ws%2Fexam-prep%2Fexam-1%2Fsubjects%2Fsub-1"
    )
    expect(html).toContain("Remediated")
    expect(html).toContain("Regression")
    expect(html).toContain("Take 2–3")
    expect(html).toContain('aria-label="Jump to Q01 in solution review"')
    expect(html).toContain(
      'aria-label="Jump to Q01 (correct) in solution review"'
    )
    expect(html).toContain("group-hover/q:text-brand-violet-ink")
    expect(html).toContain("hover:bg-brand-violet-soft/45")
  })

  test("supports filter chip views, empty filter state, pagination controls, and collapsible rows", () => {
    const largeModel = buildModel({
      takeCount: 10,
      questionCount: 15,
      revealSolutions: true,
      currentAttemptId: "attempt-9",
    })

    const collapsedHtml = renderToStaticMarkup(
      <AttemptMasteryMatrix
        model={largeModel}
        workspaceSlug="demo-ws"
        earlierPageHref="/workspace/demo-ws/assessments/assessment-1?masteryPage=2"
        newerPageHref={null}
      />
    )
    expect(collapsedHtml).toContain("Showing Takes 3–10 of 10 evaluated attempts.")
    expect(collapsedHtml).toContain("Show all 15 questions (+3)")
    expect(collapsedHtml).not.toContain("Q13")

    const expandedHtml = renderToStaticMarkup(
      <AttemptMasteryMatrix
        model={largeModel}
        workspaceSlug="demo-ws"
        initialShowAll
      />
    )
    expect(expandedHtml).toContain("Q15")
    expect(expandedHtml).toContain("Show fewer")

    const regressionFilteredHtml = renderToStaticMarkup(
      <AttemptMasteryMatrix
        model={largeModel}
        workspaceSlug="demo-ws"
        initialFilter="regression"
      />
    )
    expect(regressionFilteredHtml).toContain("Q03")
    expect(regressionFilteredHtml).not.toContain("Q02")

    // With 1 attempt and no regressions, filtering by regressions shows recovery message
    const singleAttemptModel = buildModel({ takeCount: 1, questionCount: 2 })
    const emptyFilterHtml = renderToStaticMarkup(
      <AttemptMasteryMatrix
        model={singleAttemptModel}
        workspaceSlug="demo-ws"
        initialFilter="regression"
      />
    )
    expect(emptyFilterHtml).toContain(
      "No questions match the selected mastery filter."
    )
    expect(emptyFilterHtml).toContain("Show all questions")
  })

  test("renders header segmented toggle, New drill trigger visibility, and drill-outcome sub-labels", () => {
    const baseModel = buildModel({ takeCount: 2, questionCount: 4 })

    // Hidden when canCreateDrill is false and there are no drills.
    const hiddenHtml = renderToStaticMarkup(
      <AttemptMasteryMatrix model={baseModel} workspaceSlug="demo-ws" />
    )
    expect(hiddenHtml).not.toContain('role="tablist"')
    expect(hiddenHtml).not.toContain("New drill")

    const modelWithDrills: AttemptMasteryMatrixModel = {
      ...baseModel,
      canCreateDrill: true,
      parentDurationMinutes: 20,
      targetedDrills: [
        {
          id: "drill-1",
          title: "IBPS Mock — Custom Drill (2 Qs)",
          categories: ["persistent_gap", "unattempted"],
          sections: ["quant"],
          questionCount: 2,
          durationMinutes: 10,
          createdAt: "2026-12-23T10:00:00.000Z",
          latestAttempt: {
            attemptId: "drill-attempt-1",
            score: 1,
            maxScore: 2,
            submittedAt: "2026-12-23T10:15:00.000Z",
          },
        },
      ],
      rows: baseModel.rows.map((row, idx) =>
        idx === 1
          ? {
              ...row,
              latestDrillOutcome: {
                status: "remediated" as const,
                drillAssessmentId: "drill-1",
                drillAttemptId: "drill-attempt-1",
                submittedAt: "2026-12-23T10:15:00.000Z",
              },
            }
          : idx === 2
            ? {
                ...row,
                latestDrillOutcome: {
                  status: "missed" as const,
                  drillAssessmentId: "drill-1",
                  drillAttemptId: "drill-attempt-1",
                  submittedAt: "2026-12-23T10:15:00.000Z",
                },
              }
            : row
      ),
    }

    const fullTabHtml = renderToStaticMarkup(
      <AttemptMasteryMatrix model={modelWithDrills} workspaceSlug="demo-ws" />
    )
    expect(fullTabHtml).toContain('role="tablist"')
    expect(fullTabHtml).toContain("Full attempts")
    expect(fullTabHtml).toContain("Targeted drills")
    expect(fullTabHtml).toContain("New drill")
    expect(fullTabHtml).toContain("Remediated in drill")
    expect(fullTabHtml).toContain("text-brand-cyan-ink")
    expect(fullTabHtml).toContain("Missed in drill")
    expect(fullTabHtml).toContain("text-destructive")
    expect(fullTabHtml).toContain(
      "/workspace/demo-ws/assessments/attempts/drill-attempt-1/analysis"
    )
    // Primary full-paper status remains intact alongside sub-label.
    expect(fullTabHtml).toContain("Persistent gap")
    expect(fullTabHtml).toContain("Regression")

    // Targeted drills tab shows drill table and hides take-window pagination.
    const drillsTabHtml = renderToStaticMarkup(
      <AttemptMasteryMatrix
        model={{ ...modelWithDrills, totalPages: 2, hasEarlierTakes: true }}
        workspaceSlug="demo-ws"
        earlierPageHref="/workspace/demo-ws/assessments/assessment-1?masteryPage=2"
        initialTab="drills"
      />
    )
    expect(drillsTabHtml).not.toContain("Attempt take window pagination")
    expect(drillsTabHtml).toContain("md:table-fixed")
    expect(drillsTabHtml).toContain("whitespace-normal")
    expect(drillsTabHtml).toContain("line-clamp-2")
    expect(drillsTabHtml).toContain(
      'title="IBPS Mock — Custom Drill (2 Qs)"'
    )
    expect(drillsTabHtml).toContain("IBPS Mock — Custom Drill (2 Qs)")
    expect(drillsTabHtml).toContain("Mixed: Gaps + Skipped")
    expect(drillsTabHtml).toContain("1 / 2")
    expect(drillsTabHtml).toContain("Retake")
    expect(drillsTabHtml).toContain("Analysis")
    expect(drillsTabHtml).toContain("/assessments/start/demo-ws/drill-1")

    // Empty state on Targeted drills tab when no drills exist yet.
    const emptyDrillsHtml = renderToStaticMarkup(
      <AttemptMasteryMatrix
        model={{ ...baseModel, canCreateDrill: true, targetedDrills: [] }}
        workspaceSlug="demo-ws"
        initialTab="drills"
      />
    )
    expect(emptyDrillsHtml).toContain(
      "No targeted drills created from this assessment yet."
    )
    expect(emptyDrillsHtml).toContain("New drill")
  })
})
