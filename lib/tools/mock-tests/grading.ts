import { Prisma } from "@/generated/prisma/client"
import { markResponse } from "@/lib/tools/definitions/mock-tests/calculations/scoring"
import { readPublishedGradingRules, readPublishedQuestion } from "./publication"
import type { QuestionEvidenceInput } from "@/lib/tools/definitions/mock-tests/calculations/evidence"

function num(value: number | Prisma.Decimal | null | undefined) {
  return typeof value === "number" ? value : (value?.toNumber() ?? null)
}

function round2(value: number) {
  return Math.round(value * 100) / 100
}

export async function gradeFrozenAttempt(
  tx: Prisma.TransactionClient,
  attempt: {
    id: string
    assessmentId: string
    workspaceId: string
    paperWorkspaceId: string
    versionId: string | null
    gradingRules: Prisma.JsonValue | undefined
    startedAt: Date
    deadlineAt: Date | null
    submittedAt: Date
  }
): Promise<QuestionEvidenceInput[]> {
  const rules = attempt.versionId
    ? readPublishedGradingRules(attempt.gradingRules)
    : undefined
  const configs = attempt.versionId
    ? (
        await tx.assessmentVersionQuestion.findMany({
          where: { versionId: attempt.versionId },
          orderBy: { position: "asc" },
          select: {
            questionId: true,
            marks: true,
            negativeMarks: true,
            content: true,
          },
        })
      ).map(({ content, ...config }) => ({
        ...config,
        question: readPublishedQuestion(content),
      }))
    : await tx.assessmentQuestion.findMany({
        where: {
          assessmentId: attempt.assessmentId,
          workspaceId: attempt.paperWorkspaceId,
        },
        orderBy: { position: "asc" },
        select: {
          questionId: true,
          marks: true,
          negativeMarks: true,
          question: {
            select: {
              id: true,
              kind: true,
              options: { select: { id: true, key: true } },
              solution: {
                select: {
                  numericAnswer: true,
                  textAnswer: true,
                  correctOptions: { select: { questionOptionId: true } },
                },
              },
              targets: { select: { blockId: true, weight: true } },
            },
          },
        },
      })
  const responses = await tx.attemptResponse.findMany({
    where: { attemptId: attempt.id, workspaceId: attempt.workspaceId },
    select: {
      id: true,
      questionId: true,
      answerText: true,
      timeSpentSeconds: true,
      selectedOptions: {
        select: { questionOption: { select: { key: true } } },
      },
    },
  })
  const responsesByQuestion = new Map(
    responses.map((response) => [response.questionId, response])
  )
  const unansweredRows: Prisma.AttemptResponseCreateManyInput[] = []
  const grades = new Map<
    string,
    { ids: string[]; isCorrect: boolean | null; awardedMarks: number }
  >()

  const evidenceQuestions: QuestionEvidenceInput[] = []
  let totalScore = 0
  let totalMaxScore = 0
  let correctCount = 0
  let incorrectCount = 0
  let unansweredCount = 0

  for (const config of configs) {
    const { question } = config
    const response = responsesByQuestion.get(config.questionId)
    const optionIdToKey = new Map(
      question.options.map((option) => [option.id, option.key])
    )
    const correctKeys = (question.solution?.correctOptions ?? []).map(
      (solutionOption) =>
        optionIdToKey.get(solutionOption.questionOptionId) ??
        solutionOption.questionOptionId
    )

    const marks = num(config.marks) ?? 0
    const negativeMarks = num(config.negativeMarks) ?? 0
    const verdict = markResponse({
      kind: question.kind,
      selectedKeys:
        response?.selectedOptions.map(
          (selected) => selected.questionOption.key
        ) ?? [],
      answerText: response?.answerText ?? null,
      correctKeys,
      numericAnswer: question.solution
        ? num(question.solution.numericAnswer)
        : null,
      textAnswer: question.solution?.textAnswer ?? null,
      marks,
      negativeMarks,
      ...rules,
    })
    totalScore += verdict.awardedMarks
    totalMaxScore += marks
    if (verdict.isCorrect === true) correctCount += 1
    else if (verdict.isCorrect === false) incorrectCount += 1
    else unansweredCount += 1

    if (response) {
      const gradeKey = `${verdict.isCorrect}:${verdict.awardedMarks}`
      const group = grades.get(gradeKey)
      if (group) group.ids.push(response.id)
      else
        grades.set(gradeKey, {
          ids: [response.id],
          isCorrect: verdict.isCorrect,
          awardedMarks: verdict.awardedMarks,
        })
    } else {
      // Analysis also includes questions that were never answered.
      unansweredRows.push({
        id: crypto.randomUUID(),
        workspaceId: attempt.workspaceId,
        attemptId: attempt.id,
        questionId: config.questionId,
        isCorrect: verdict.isCorrect,
        awardedMarks: verdict.awardedMarks,
      })
    }

    evidenceQuestions.push({
      questionId: config.questionId,
      awardedMarks: verdict.awardedMarks,
      marks,
      isCorrect: verdict.isCorrect,
      targets: (attempt.workspaceId === attempt.paperWorkspaceId
        ? question.targets
        : []
      ).map((target) => ({
        blockId: target.blockId,
        weight: num(target.weight) ?? 100,
      })),
    })
  }

  if (unansweredRows.length)
    await tx.attemptResponse.createMany({ data: unansweredRows })
  for (const { ids, isCorrect, awardedMarks } of grades.values()) {
    await tx.attemptResponse.updateMany({
      where: {
        id: { in: ids },
        workspaceId: attempt.workspaceId,
        attemptId: attempt.id,
      },
      data: { isCorrect, awardedMarks },
    })
  }

  await tx.attempt.update({
    where: { id: attempt.id, status: "SUBMITTED" },
    data: {
      status: "EVALUATED",
      score: round2(totalScore),
      maxScore: round2(totalMaxScore),
      correctCount,
      incorrectCount,
      unansweredCount,
      timeSpentSeconds: Math.max(
        1,
        Math.round(
          (Math.min(
            attempt.submittedAt.getTime(),
            attempt.deadlineAt?.getTime() ?? Infinity
          ) -
            attempt.startedAt.getTime()) /
            1000
        )
      ),
      evaluatedAt: new Date(),
    },
  })
  return evidenceQuestions
}
