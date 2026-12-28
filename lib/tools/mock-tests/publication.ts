import { z } from "zod"
import type { Prisma } from "@/generated/prisma/client"
import {
  NUMERIC_ABSOLUTE_TOLERANCE,
  NUMERIC_RELATIVE_TOLERANCE,
} from "@/lib/tools/definitions/mock-tests/calculations/scoring"
import { readQuestionMetadata } from "./question-metadata"

const versionQuestionSchema = z.object({
  id: z.uuid(),
  kind: z.enum([
    "SINGLE_CHOICE",
    "MULTIPLE_CHOICE",
    "TRUE_FALSE",
    "NUMERIC",
    "SHORT_ANSWER",
  ]),
  stem: z.string(),
  difficulty: z.number().nullable(),
  metadata: z.unknown().optional(),
  options: z.array(
    z.object({
      id: z.uuid(),
      key: z.string(),
      content: z.string(),
      position: z.number(),
    })
  ),
  solution: z
    .object({
      numericAnswer: z.number().nullable(),
      textAnswer: z.string().nullable(),
      explanation: z.string().nullable(),
      correctOptions: z.array(z.object({ questionOptionId: z.uuid() })),
      gradingConfig: z.json(),
    })
    .nullable(),
  targets: z.array(z.object({ blockId: z.uuid(), weight: z.number() })),
})
const gradingRulesSchema = z.object({
  algorithm: z.literal(1),
  numericAbsoluteTolerance: z.number().nonnegative(),
  numericRelativeTolerance: z.number().nonnegative(),
})

export function readPublishedQuestion(content: unknown) {
  return versionQuestionSchema.parse(content)
}

export function readPublishedGradingRules(rules: unknown) {
  return gradingRulesSchema.parse(rules)
}

export async function publishAssessmentVersion(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  assessmentId: string,
  revision: number,
  policy: { resultReleaseAt: Date | null; revealSolutions: boolean } = {
    resultReleaseAt: null,
    revealSolutions: true,
  }
) {
  const paper = await tx.assessment.findFirstOrThrow({
    where: { blockId: assessmentId, workspaceId },
    select: {
      durationMinutes: true,
      instructions: true,
      blueprint: true,
      block: { select: { title: true, properties: true } },
      questions: {
        where: { workspaceId, question: { workspaceId } },
        orderBy: { position: "asc" },
        select: {
          position: true,
          section: true,
          marks: true,
          negativeMarks: true,
          isRequired: true,
          question: {
            select: {
              id: true,
              kind: true,
              stem: true,
              difficulty: true,
              metadata: true,
              options: {
                orderBy: { position: "asc" },
                select: { id: true, key: true, content: true, position: true },
              },
              solution: {
                select: {
                  numericAnswer: true,
                  textAnswer: true,
                  explanation: true,
                  gradingConfig: true,
                  correctOptions: { select: { questionOptionId: true } },
                },
              },
              targets: {
                where: { workspaceId, block: { workspaceId } },
                select: { blockId: true, weight: true },
              },
            },
          },
        },
      },
    },
  })
  const blueprint = paper.blueprint as Prisma.InputJsonObject
  const properties = paper.block.properties as Prisma.InputJsonObject
  const version = await tx.assessmentVersion.create({
    data: {
      assessmentId,
      revision: BigInt(revision),
      ...policy,
      title: paper.block.title,
      durationMinutes: paper.durationMinutes,
      instructions: paper.instructions,
      blueprint: {
        sections: blueprint?.sections ?? [],
        calculatorAllowed: blueprint?.calculatorAllowed ?? false,
        shuffleQuestions: blueprint?.shuffleQuestions !== false,
      },
      benchmarks: {
        passingBenchmark: properties?.passingBenchmark ?? 33,
        distinctionBenchmark: properties?.distinctionBenchmark ?? 70,
      },
      gradingRules: {
        algorithm: 1,
        numericAbsoluteTolerance: NUMERIC_ABSOLUTE_TOLERANCE,
        numericRelativeTolerance: NUMERIC_RELATIVE_TOLERANCE,
      },
    },
    select: { id: true },
  })
  await tx.assessmentVersionQuestion.createMany({
    data: paper.questions.map(({ question, ...allocation }) => ({
      ...allocation,
      versionId: version.id,
      questionId: question.id,
      kind: question.kind,
      content: readPublishedQuestion({
        ...question,
        metadata: readQuestionMetadata(question.metadata),
        solution: question.solution && {
          ...question.solution,
          numericAnswer: question.solution.numericAnswer?.toNumber() ?? null,
        },
        targets: question.targets.map(({ blockId, weight }) => ({
          blockId,
          weight: weight.toNumber(),
        })),
      }) as Prisma.InputJsonValue,
    })),
  })
  return version.id
}

export function publicationAllowsCloning(version?: {
  revealSolutions: boolean
  resultReleaseAt: Date | null
}) {
  return (
    !version ||
    (version.revealSolutions &&
      (!version.resultReleaseAt || version.resultReleaseAt <= new Date()))
  )
}
