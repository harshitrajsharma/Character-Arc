// @ts-expect-error Bun supplies this module at test runtime; Bun types are not installed.
import { describe, expect, mock, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"

import type {
  AnalysisDoc,
  AnalysisQuestionRow,
} from "@/lib/tools/definitions/mock-tests/calculations/analysis"

mock.module("server-only", () => ({}))

const { WeakTopicsRemediation } = await import(
  "@/components/tools/mock-tests/weak-topics-remediation"
)
const { AnalysisScorecard } = await import(
  "@/components/tools/mock-tests/analysis-scorecard"
)
const { AnalysisReviewList } = await import(
  "@/components/tools/mock-tests/analysis-review-list"
)

describe("Track C UI challenger probes", () => {
  test("WeakTopicsRemediation clamps negative/NaN/overflow mastery, maps blockTypeKey labels without raw IDs, and handles mixed queued/non-topic rows", () => {
    const html = renderToStaticMarkup(
      <WeakTopicsRemediation
        workspaceSlug="demo-ws"
        attemptId="11111111-1111-4111-8111-111111111111"
        weakTopics={[
          {
            blockId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            title: "Negative Mastery Topic",
            blockTypeKey: "exam-prep.topic",
            proficiency: -33.4,
            confidence: 10,
            evidenceCount: 1,
            revisionCount: 1,
            revisionTarget: 3,
            isQueuedForRevision: false,
          },
          {
            blockId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            title: "Queued Topic",
            blockTypeKey: "exam-prep.topic",
            proficiency: 120,
            confidence: 60,
            evidenceCount: 3,
            revisionCount: 1,
            revisionTarget: 3,
            isQueuedForRevision: true,
          },
          {
            blockId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            title: "Operating Systems Chapter",
            blockTypeKey: "exam-prep.chapter",
            proficiency: Number.NaN,
            confidence: 20,
            evidenceCount: 2,
            isQueuedForRevision: false,
          },
        ]}
      />
    )

    expect(html).not.toContain("-33%")
    expect(html).toContain("0%")
    expect(html).toContain("100%")
    expect(html).not.toContain("exam-prep.topic")
    expect(html).not.toContain("exam-prep.chapter")
    expect(html).not.toContain("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
    expect(html).toContain("Study Topic")
    expect(html).toContain("Chapter")
    expect(html).toContain("Topic queue N/A")
    expect(html).toContain("Add to Queue")
    expect(html).toContain("Queued")
    expect(html).toContain("Add All to Revision (1)")
  })

  test("AnalysisScorecard and AnalysisReviewList render sectionTitle ?? section with null and empty sectionTitle edge cases", () => {
    const questions: AnalysisQuestionRow[] = [
      {
        questionId: "q1",
        position: 0,
        section: "sec_1m",
        sectionTitle: "Section A: General Aptitude",
        kind: "SINGLE_CHOICE",
        stem: "Question 1",
        difficulty: 1,
        marks: 1,
        negativeMarks: 0,
        options: [{ key: "A", content: "Alpha" }],
        selectedKeys: ["A"],
        answerText: null,
        timeSpentSeconds: 10,
        isCorrect: true,
        awardedMarks: 1,
        correctKeys: ["A"],
        explanation: "Exp 1",
      },
      {
        questionId: "q2",
        position: 1,
        section: "sec_2m",
        sectionTitle: null,
        kind: "SINGLE_CHOICE",
        stem: "Question 2",
        difficulty: 2,
        marks: 2,
        negativeMarks: -0.66,
        options: [{ key: "A", content: "Beta" }],
        selectedKeys: [],
        answerText: null,
        timeSpentSeconds: 20,
        isCorrect: false,
        awardedMarks: -0.66,
        correctKeys: ["A"],
        explanation: "Exp 2",
      },
      {
        questionId: "q3",
        position: 2,
        section: "sec_empty_title",
        sectionTitle: "",
        kind: "SINGLE_CHOICE",
        stem: "Question 3",
        difficulty: 2,
        marks: 2,
        negativeMarks: 0,
        options: [{ key: "A", content: "Gamma" }],
        selectedKeys: [],
        answerText: null,
        timeSpentSeconds: 15,
        isCorrect: null,
        awardedMarks: 0,
        correctKeys: ["A"],
        explanation: "Exp 3",
      },
    ]

    const analysisSlice: Pick<
      AnalysisDoc,
      | "status"
      | "score"
      | "maxScore"
      | "percentage"
      | "grossMarksGained"
      | "negativeMarksLost"
      | "accuracy"
      | "totalTimeSpentSeconds"
      | "avgTimePerQuestionSeconds"
      | "correctCount"
      | "incorrectCount"
      | "unansweredCount"
      | "questions"
      | "recommendation"
      | "passingBenchmark"
      | "distinctionBenchmark"
    > = {
      status: "EVALUATED",
      score: 0.34,
      maxScore: 5,
      percentage: 6.8,
      grossMarksGained: 1,
      negativeMarksLost: 0.66,
      accuracy: 50,
      totalTimeSpentSeconds: 45,
      avgTimePerQuestionSeconds: 15,
      correctCount: 1,
      incorrectCount: 1,
      unansweredCount: 1,
      questions,
      recommendation: "Keep practicing",
      passingBenchmark: 33,
      distinctionBenchmark: 70,
    }

    const scorecardHtml = renderToStaticMarkup(
      <AnalysisScorecard analysis={analysisSlice} />
    )
    expect(scorecardHtml).toContain("Section A: General Aptitude")
    expect(scorecardHtml).toContain("sec_2m")

    const reviewHtml = renderToStaticMarkup(
      <AnalysisReviewList questions={questions} />
    )
    expect(reviewHtml).toContain("Section A: General Aptitude")
    expect(reviewHtml).toContain("sec_2m")
  })
})
