import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { requireVerifiedClaims } from "@/lib/auth/session"
import {
  MASTERY_MATRIX_HISTORY_CAP,
  buildAttemptMasteryMatrix,
  resolveTakeWindow,
  type AttemptMasteryMatrixModel,
  type MasteryQuestionDefinitionInput,
  type MasteryResponseInput,
  type MasteryTakeInput,
  type MasteryVerdictInput,
} from "./attempt-mastery-matrix"
import { readPublishedQuestion } from "./publication"
import {
  computeLatestDrillOutcomes,
  isDrillAssessment,
  readDrillMeta,
  type DrillAttemptVerdictSource,
  type TargetedDrillSummary,
} from "./targeted-drill"

function toNum(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value === "string") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (
    typeof value === "object" &&
    value !== null &&
    "toNumber" in value &&
    typeof (value as { toNumber: unknown }).toNumber === "function"
  ) {
    const parsed = (value as { toNumber: () => number }).toNumber()
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function mapSolutionFromPublished(
  question: ReturnType<typeof readPublishedQuestion>,
  revealSolutions: boolean
): MasteryQuestionDefinitionInput["solution"] {
  if (!revealSolutions || !question.solution) return null
  const optionIdToKey = new Map(
    question.options.map((option) => [option.id, option.key])
  )
  const correctKeys = question.solution.correctOptions.map(
    (item) => optionIdToKey.get(item.questionOptionId) ?? item.questionOptionId
  )
  return {
    correctKeys,
    numericAnswer: question.solution.numericAnswer,
    textAnswer: question.solution.textAnswer,
  }
}

export type LoadAttemptMasteryMatrixInput = {
  workspaceId: string
  userId: string
  assessmentId: string
  currentAttemptId?: string | null
  takePage?: number | null
  routeHint?: string
}

export async function loadAttemptMasteryMatrix(
  input: LoadAttemptMasteryMatrixInput
): Promise<AttemptMasteryMatrixModel | null> {
  const claims = await requireVerifiedClaims(input.routeHint)
  if (claims.sub !== input.userId) {
    return null
  }

  return prisma.$transaction(
    async (tx) => {
      const now = new Date()
      const attemptWhere: Prisma.AttemptWhereInput = {
        workspaceId: input.workspaceId,
        userId: input.userId,
        assessmentId: input.assessmentId,
        status: "EVALUATED",
        OR: [
          { versionId: null },
          { version: { resultReleaseAt: null } },
          { version: { resultReleaseAt: { lte: now } } },
        ],
      }

      const totalCount = await tx.attempt.count({ where: attemptWhere })
      if (totalCount === 0) {
        return null
      }

      const recentDesc = await tx.attempt.findMany({
        where: attemptWhere,
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        take: MASTERY_MATRIX_HISTORY_CAP,
        select: {
          id: true,
          versionId: true,
          startedAt: true,
          submittedAt: true,
          timeSpentSeconds: true,
          score: true,
          maxScore: true,
          assessment: {
            select: {
              workspaceId: true,
              durationMinutes: true,
              blueprint: true,
              block: { select: { title: true } },
            },
          },
          version: {
            select: {
              revealSolutions: true,
            },
          },
        },
      })

      if (recentDesc.length === 0) {
        return null
      }

      const chronological = [...recentDesc].reverse()
      const takeNumberOffset = Math.max(0, totalCount - chronological.length)

      const latestAttempt = chronological[chronological.length - 1]
      const currentAttempt = input.currentAttemptId
        ? chronological.find((item) => item.id === input.currentAttemptId) ??
          null
        : null

      const assessmentWorkspaceId = latestAttempt.assessment.workspaceId
      const parentBlueprint = latestAttempt.assessment.blueprint
      const parentDurationMinutes =
        latestAttempt.assessment.durationMinutes ?? null
      const parentTitle = latestAttempt.assessment.block?.title ?? ""
      const isShared = assessmentWorkspaceId !== input.workspaceId
      const canCreateDrill = !isShared && !isDrillAssessment(parentBlueprint)
      const blockedByCurrent =
        currentAttempt?.version?.revealSolutions === false
      const blockedByLatest = latestAttempt.version?.revealSolutions === false
      const revealSolutions = !isShared && !blockedByCurrent && !blockedByLatest

      const allTakes: MasteryTakeInput[] = chronological.map((attempt) => ({
        id: attempt.id,
        versionId: attempt.versionId,
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        timeSpentSeconds: attempt.timeSpentSeconds,
        score: toNum(attempt.score),
        maxScore: toNum(attempt.maxScore),
      }))

      // Determine visible take window early so we fetch rich response data only
      // for the displayed slice (<= 8 takes).
      const currentAttemptIndex = input.currentAttemptId
        ? chronological.findIndex((item) => item.id === input.currentAttemptId)
        : -1
      const window = resolveTakeWindow({
        totalTakes: chronological.length,
        requestedPage: input.takePage,
        currentAttemptIndex,
      })
      const visibleAttempts = chronological.slice(
        window.startIndex,
        window.endIndex
      )

      const allAttemptIds = chronological.map((attempt) => attempt.id)
      const visibleAttemptIds = visibleAttempts.map((attempt) => attempt.id)
      const versionIdsNeeded = Array.from(
        new Set(
          [
            latestAttempt.versionId,
            ...visibleAttempts.map((attempt) => attempt.versionId),
          ].filter((id): id is string => Boolean(id))
        )
      )
      const needsLivePaperFallback =
        latestAttempt.versionId === null ||
        visibleAttempts.some((attempt) => attempt.versionId === null)

      const [verdictRows, windowResponseRows, versionQuestionRows, liveQuestionRows] =
        await Promise.all([
          tx.attemptResponse.findMany({
            where: {
              workspaceId: input.workspaceId,
              attemptId: { in: allAttemptIds },
            },
            select: {
              attemptId: true,
              questionId: true,
              isCorrect: true,
            },
          }),
          tx.attemptResponse.findMany({
            where: {
              workspaceId: input.workspaceId,
              attemptId: { in: visibleAttemptIds },
            },
            select: {
              attemptId: true,
              questionId: true,
              isCorrect: true,
              answerText: true,
              timeSpentSeconds: true,
              awardedMarks: true,
              selectedOptions: {
                select: {
                  questionOption: {
                    select: {
                      key: true,
                    },
                  },
                },
              },
            },
          }),
          versionIdsNeeded.length > 0
            ? tx.assessmentVersionQuestion.findMany({
                where: { versionId: { in: versionIdsNeeded } },
                orderBy: [{ position: "asc" }],
                select: {
                  versionId: true,
                  questionId: true,
                  position: true,
                  section: true,
                  marks: true,
                  content: true,
                },
              })
            : Promise.resolve([]),
          needsLivePaperFallback
            ? tx.assessmentQuestion.findMany({
                where: {
                  assessmentId: input.assessmentId,
                  workspaceId: assessmentWorkspaceId,
                },
                orderBy: [{ position: "asc" }],
                select: {
                  questionId: true,
                  position: true,
                  section: true,
                  marks: true,
                  question: {
                    select: {
                      id: true,
                      kind: true,
                      options: {
                        orderBy: [{ position: "asc" }],
                        select: { id: true, key: true, position: true },
                      },
                      ...(revealSolutions
                        ? {
                            solution: {
                              select: {
                                numericAnswer: true,
                                textAnswer: true,
                                correctOptions: {
                                  select: { questionOptionId: true },
                                },
                              },
                            },
                          }
                        : {}),
                    },
                  },
                },
              })
            : Promise.resolve([]),
        ])

      const questionsByVersion = new Map<
        string,
        Map<string, MasteryQuestionDefinitionInput>
      >()

      for (const row of versionQuestionRows) {
        const parsed = readPublishedQuestion(row.content)
        const def: MasteryQuestionDefinitionInput = {
          questionId: row.questionId,
          position: row.position,
          kind: parsed.kind,
          marks: toNum(row.marks) ?? 0,
          section: row.section ?? null,
          options: parsed.options.map((option) => ({
            id: option.id,
            key: option.key,
            position: option.position,
          })),
          solution: mapSolutionFromPublished(parsed, revealSolutions),
        }
        let versionMap = questionsByVersion.get(row.versionId)
        if (!versionMap) {
          versionMap = new Map()
          questionsByVersion.set(row.versionId, versionMap)
        }
        versionMap.set(row.questionId, def)
      }

      const liveQuestions: MasteryQuestionDefinitionInput[] = liveQuestionRows.map(
        (row) => {
          const optionIdToKey = new Map(
            row.question.options.map((option) => [option.id, option.key])
          )
          const rawSolution =
            revealSolutions && "solution" in row.question
              ? (row.question.solution as {
                  numericAnswer: unknown
                  textAnswer: string | null
                  correctOptions: { questionOptionId: string }[]
                } | null)
              : null
          return {
            questionId: row.questionId,
            position: row.position,
            kind: row.question.kind,
            marks: toNum(row.marks) ?? 0,
            section: row.section ?? null,
            options: row.question.options.map((option) => ({
              id: option.id,
              key: option.key,
              position: option.position,
            })),
            solution:
              revealSolutions && rawSolution
                ? {
                    correctKeys: rawSolution.correctOptions.map(
                      (item) =>
                        optionIdToKey.get(item.questionOptionId) ??
                        item.questionOptionId
                    ),
                    numericAnswer: toNum(rawSolution.numericAnswer),
                    textAnswer: rawSolution.textAnswer ?? null,
                  }
                : null,
          }
        }
      )

      const latestVersionRoster =
        latestAttempt.versionId &&
        questionsByVersion.has(latestAttempt.versionId)
          ? Array.from(
              questionsByVersion.get(latestAttempt.versionId)!.values()
            ).sort((left, right) => left.position - right.position)
          : []

      const canonicalQuestions =
        latestVersionRoster.length > 0 ? latestVersionRoster : liveQuestions

      const verdicts: MasteryVerdictInput[] = verdictRows.map((row) => ({
        attemptId: row.attemptId,
        questionId: row.questionId,
        isCorrect: row.isCorrect,
      }))

      const windowResponses: MasteryResponseInput[] = windowResponseRows.map(
        (row) => ({
          attemptId: row.attemptId,
          questionId: row.questionId,
          isCorrect: row.isCorrect,
          selectedKeys: row.selectedOptions.map(
            (selected) => selected.questionOption.key
          ),
          answerText: row.answerText,
          timeSpentSeconds: row.timeSpentSeconds,
          awardedMarks: toNum(row.awardedMarks),
        })
      )

      const matrix = buildAttemptMasteryMatrix({
        assessmentId: input.assessmentId,
        allTakes,
        takeNumberOffset,
        canonicalQuestions,
        questionsByVersion,
        verdicts,
        windowResponses,
        revealSolutions,
        currentAttemptId: input.currentAttemptId ?? null,
        requestedPage: input.takePage ?? null,
      })

      if (!matrix) return null

      let targetedDrills: TargetedDrillSummary[] = []
      const latestDrillOutcomeByQuestion = new Map<
        string,
        NonNullable<(typeof matrix.rows)[number]["latestDrillOutcome"]>
      >()

      // Guard optional delegate so mocked-tx security unit tests remain unaffected.
      if (canCreateDrill && typeof tx.assessment?.findMany === "function") {
        const childAssessments = await tx.assessment.findMany({
          where: {
            workspaceId: input.workspaceId,
            status: { not: "ARCHIVED" },
            block: {
              workspaceId: input.workspaceId,
              status: "ACTIVE",
              archivedAt: null,
            },
            blueprint: {
              path: ["drill", "parentAssessmentId"],
              equals: input.assessmentId,
            },
          },
          orderBy: [{ block: { createdAt: "desc" } }],
          select: {
            blockId: true,
            durationMinutes: true,
            blueprint: true,
            block: { select: { title: true, createdAt: true } },
            _count: { select: { questions: true } },
            attempts: {
              where: {
                workspaceId: input.workspaceId,
                userId: input.userId,
                status: "EVALUATED",
              },
              orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
              take: 1,
              select: {
                id: true,
                score: true,
                maxScore: true,
                submittedAt: true,
                startedAt: true,
                responses: {
                  select: { questionId: true, isCorrect: true },
                },
              },
            },
          },
        })

        const drillVerdictSources: DrillAttemptVerdictSource[] = []
        targetedDrills = childAssessments
          .flatMap((child) => {
            const meta = readDrillMeta(child.blueprint)
            if (!meta || meta.parentAssessmentId !== input.assessmentId) {
              return []
            }
            const latestAttemptRow = child.attempts[0] ?? null
            const submittedAt =
              latestAttemptRow?.submittedAt ?? latestAttemptRow?.startedAt
            if (latestAttemptRow && submittedAt) {
              drillVerdictSources.push({
                drillAssessmentId: child.blockId,
                drillAttemptId: latestAttemptRow.id,
                submittedAt,
                verdicts: latestAttemptRow.responses.map((response) => ({
                  questionId: response.questionId,
                  isCorrect: response.isCorrect,
                })),
              })
            }
            return [
              {
                id: child.blockId,
                title: child.block.title,
                categories: meta.categories,
                sections: meta.sections ?? [],
                questionCount: child._count.questions,
                durationMinutes: child.durationMinutes,
                createdAt: meta.createdAt || child.block.createdAt.toISOString(),
                latestAttempt:
                  latestAttemptRow && submittedAt
                    ? {
                        attemptId: latestAttemptRow.id,
                        score: toNum(latestAttemptRow.score),
                        maxScore: toNum(latestAttemptRow.maxScore),
                        submittedAt: submittedAt.toISOString(),
                      }
                    : null,
              } satisfies TargetedDrillSummary,
            ]
          })
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt))

        if (drillVerdictSources.length > 0) {
          const verdictKeySet = new Set(
            verdicts.map((v) => `${v.attemptId}:${v.questionId}`)
          )
          const rowsWithFullPaperTime = matrix.rows.map((row) => {
            let latestFullPaperTakeAtMs = 0
            for (const take of chronological) {
              const inVersion = take.versionId
                ? questionsByVersion.get(take.versionId)?.has(row.questionId) ??
                  false
                : true
              const hasVerdict = verdictKeySet.has(
                `${take.id}:${row.questionId}`
              )
              if (!inVersion && !hasVerdict) continue
              const ms = (take.submittedAt ?? take.startedAt).getTime()
              if (ms > latestFullPaperTakeAtMs) {
                latestFullPaperTakeAtMs = ms
              }
            }
            return {
              questionId: row.questionId,
              mastery: row.mastery,
              latestFullPaperTakeAtMs,
            }
          })

          const computed = computeLatestDrillOutcomes({
            rows: rowsWithFullPaperTime,
            drillAttempts: drillVerdictSources,
          })
          for (const [qId, outcome] of computed) {
            latestDrillOutcomeByQuestion.set(qId, outcome)
          }
        }
      }

      return {
        ...matrix,
        canCreateDrill,
        parentTitle,
        parentDurationMinutes,
        targetedDrills,
        rows: matrix.rows.map((row) => ({
          ...row,
          latestDrillOutcome:
            latestDrillOutcomeByQuestion.get(row.questionId) ?? null,
        })),
      }
    },
    { isolationLevel: "ReadCommitted" }
  )
}
