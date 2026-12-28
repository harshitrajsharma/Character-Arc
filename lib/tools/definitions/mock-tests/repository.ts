import "server-only"

import { cache } from "react"
import { z } from "zod"

import { requireVerifiedClaims } from "@/lib/auth/session"
import { prisma } from "@/lib/prisma"
import { isCommunityDiscoveryEnabled } from "@/lib/tools/availability"
import {
  selectBestComparableAttempt,
  type EvaluableAttemptRecord,
  type QuestionScoringSpec,
} from "@/lib/tools/mock-tests/assessment-card-metrics"
import { sharedPaperWhere } from "@/lib/tools/mock-tests/community-access"
import {
  LEADERBOARD_PAGE_SIZE,
  buildCommunityLeaderboardWhere,
  leaderboardPageBounds,
  mapCommunityLeaderboardEntries,
  type CommunityLeaderboardPage,
  type MappedLeaderboardEntry,
} from "@/lib/tools/mock-tests/community-leaderboard-query"
import { Prisma } from "@/generated/prisma/client"
import { requireMockTestsAuthoringAccess } from "./action-context"
import {
  publicationAllowsCloning,
  readPublishedQuestion,
} from "@/lib/tools/mock-tests/publication"
import {
  readQuestionMetadata,
  type QuestionMetadata,
} from "@/lib/tools/mock-tests/question-metadata"
import { scrambleQuestionsBySection } from "@/lib/tools/mock-tests/attempt-shuffle"
import {
  isDrillAssessment,
  readDrillMeta,
  type AssessmentDrillMeta,
} from "@/lib/tools/mock-tests/targeted-drill"
import { buildAnalysis, type AnalysisDoc } from "./calculations/analysis"
import type { QuestionKind } from "./calculations/scoring"
import {
  normalizeSubjectProgressPolicy,
  type SubjectProgressPolicyInput,
} from "@/lib/tools/exam-prep/progress/policy"

export type MockTestStatus = "draft" | "published" | "archived"

export type AssessmentTaxonomy = {
  paperType?:
    "full_length" | "multi_subject" | "subject_wise" | "topic_wise" | "pyq"
  subjectScope?: "single_subject" | "multi_subject"
  subjects?: string[]
  examTag?: string | null
}

export type AssessmentVisibility = "private" | "unlisted" | "public"

export type MockTestListItem = {
  revision: number
  id: string
  title: string
  status: MockTestStatus
  questionCount: number
  durationMinutes: number | null
  totalMarks: number | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  attemptsCount: number
  myAttemptsCount: number
  myBestScore: number | null
  myBestPercentage: number | null
  calculatorAllowed?: boolean
  taxonomy?: AssessmentTaxonomy
  visibility?: AssessmentVisibility
  allowCloning?: boolean
  allowAgentAccess?: boolean
  authorName?: string | null
  authorAvatarUrl?: string | null
}

export type CommunityMockTestItem = {
  id: string
  title: string
  summary: string | null
  questionCount: number
  durationMinutes: number | null
  totalMarks: number | null
  publishedAt: string | null
  attemptsCount: number
  authorName: string
  authorAvatarUrl: string | null
  workspaceName: string
  workspaceSlug: string
  taxonomy?: AssessmentTaxonomy
  visibility: AssessmentVisibility
  allowCloning: boolean
  calculatorAllowed: boolean
  avgScorePercentage: number | null
}

export type CommunityLeaderboardEntry = MappedLeaderboardEntry
export type { CommunityLeaderboardPage }

export type RecentAttemptItem = {
  id: string
  assessmentId: string
  assessmentTitle: string
  isShared?: boolean
  status: "in_progress" | "submitted" | "evaluated" | "abandoned"
  score: number | null
  maxScore: number | null
  percentage: number | null
  startedAt: string
  submittedAt: string | null
}

export type PublicQuestion = {
  id: string
  kind: QuestionKind
  stem: string
  difficulty: number | null
  options: Array<{ key: string; content: string }>
}

export type AssessmentQuestionView = PublicQuestion & {
  position: number
  section: string | null
  marks: number
  negativeMarks: number
  answerKeys?: string[]
  numericAnswer?: number | null
  textAnswer?: string | null
  explanation?: string | null
  targets?: Array<{
    blockId: string
    title: string
    blockTypeKey: string
    paths?: Array<{
      subjectId: string
      subjectTitle: string
      chapterTitle?: string
      examId?: string
    }>
  }>
  targetTitles?: string[]
}

export type QuestionBankItem = {
  id: string
  kind: QuestionKind
  stem: string
  difficulty: number | null
  status: "draft" | "published" | "archived"
  metadata?: QuestionMetadata
  options: Array<{ key: string; content: string }>
  answerKeys: string[]
  numericAnswer: number | null
  textAnswer: string | null
  explanation: string | null
  targetTitles: string[]
  targetsCount: number
  assessmentsCount: number
  createdAt: string
  updatedAt: string
}

export type WeakTopic = {
  blockId: string
  title: string | null
  blockTypeKey: string | null
  proficiency: number
  confidence: number
  evidenceCount: number
  revisionCount?: number
  revisionTarget?: number
  isQueuedForRevision?: boolean
}

export type MockTestsOverview = {
  assessments: MockTestListItem[]
  communityAssessments: CommunityMockTestItem[]
  recentAttempts: RecentAttemptItem[]
  issue: "catalog_unavailable" | "data_unavailable" | null
}

export type SectionDefinition = {
  key: string
  title: string
  description?: string | null
}

export type AssessmentDetail = {
  id: string
  title: string
  summary: string | null
  status: MockTestStatus
  revision: number
  resultReleaseAt?: string | null
  revealSolutions?: boolean
  durationMinutes: number | null
  totalMarks: number | null
  instructions: string | null
  passingBenchmark: number
  distinctionBenchmark: number
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  questionCount: number
  sections: SectionDefinition[]
  calculatorAllowed?: boolean
  shuffleQuestions?: boolean
  taxonomy?: AssessmentTaxonomy
  visibility?: AssessmentVisibility
  allowCloning?: boolean
  allowAgentAccess?: boolean
  authorName?: string | null
  authorAvatarUrl?: string | null
  questions: AssessmentQuestionView[]
  isPublishable: boolean
}

export type PlayerAttempt = {
  attemptId: string
  isShared?: boolean
  attemptStatus: "in_progress" | "submitted" | "evaluated" | "abandoned"
  assessmentId: string
  assessmentTitle: string
  durationMinutes: number | null
  instructions: string | null
  startedAt: string
  deadlineAt: string | null
  serverNow: string
  answerRevision: number
  submittedAt: string | null
  score: number | null
  maxScore: number | null
  candidateName?: string | null
  candidateAvatarUrl?: string | null
  organizerName?: string | null
  sections: SectionDefinition[]
  calculatorAllowed?: boolean
  shuffleQuestions?: boolean
  questions: Array<
    AssessmentQuestionView & {
      selectedKeys: string[]
      answerText: string | null
      timeSpentSeconds: number | null
    }
  >
}

function toNumber(
  value: { toString(): string } | number | null
): number | null {
  if (value === null || value === undefined) return null
  const parsed = Number(value.toString())
  return Number.isFinite(parsed) ? parsed : null
}

function statusOf(value: string): MockTestStatus {
  if (value === "PUBLISHED") return "published"
  if (value === "ARCHIVED") return "archived"
  return "draft"
}

export function parseAssessmentSections(
  blueprintRaw: unknown,
  questionSections: Array<string | null | undefined>
): SectionDefinition[] {
  if (
    blueprintRaw &&
    typeof blueprintRaw === "object" &&
    !Array.isArray(blueprintRaw)
  ) {
    const bp = blueprintRaw as Record<string, unknown>
    if (Array.isArray(bp.sections)) {
      const parsedSections: SectionDefinition[] = []
      const seenKeys = new Set<string>()

      for (const item of bp.sections) {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const s = item as {
            key?: unknown
            title?: unknown
            description?: unknown
          }
          if (
            typeof s.key === "string" &&
            s.key.trim().length > 0 &&
            typeof s.title === "string" &&
            s.title.trim().length > 0
          ) {
            const key = s.key.trim()
            if (!seenKeys.has(key)) {
              seenKeys.add(key)
              parsedSections.push({
                key,
                title: s.title.trim(),
                ...(typeof s.description === "string"
                  ? { description: s.description }
                  : s.description === null
                    ? { description: null }
                    : {}),
              })
            }
          }
        }
      }

      if (parsedSections.length > 0) {
        return parsedSections
      }
    }
  }

  const seen = new Set<string>()
  const fallbackSections: SectionDefinition[] = []
  for (const rawSec of questionSections) {
    const sec = typeof rawSec === "string" ? rawSec.trim() : ""
    if (sec.length > 0 && !seen.has(sec)) {
      seen.add(sec)
      fallbackSections.push({
        key: sec,
        title: sec,
      })
    }
  }

  return fallbackSections
}

export async function getMockTestsOverview(
  workspaceId: string,
  workspaceSlug: string,
  installationId: string,
  options: { includeCommunity?: boolean; includeWorkspacePapers?: boolean } = {}
): Promise<MockTestsOverview> {
  const { includeCommunity = true, includeWorkspacePapers = true } = options
  const shouldIncludeCommunity =
    Boolean(includeCommunity) && isCommunityDiscoveryEnabled()
  const claims = await requireVerifiedClaims(
    `/workspace/${encodeURIComponent(workspaceSlug)}`
  )

  const [rawBlocks, recentAttemptsData, communityAssessments] = await Promise.all([
    includeWorkspacePapers
      ? prisma.block.findMany({
          where: {
            workspaceId,
            blockType: { key: "mock-tests.assessment" },
            originToolInstallationId: installationId,
            status: "ACTIVE",
            archivedAt: null,
          },
          select: {
            id: true,
            title: true,
            revision: true,
            allowAgentAccess: true,
            createdAt: true,
            updatedAt: true,
            createdBy: {
              select: { displayName: true, avatarUrl: true },
            },
            assessmentDetails: {
              select: {
                status: true,
                durationMinutes: true,
                totalMarks: true,
                publishedAt: true,
                blueprint: true,
                _count: { select: { questions: true, attempts: true } },
                questions: {
                  select: {
                    questionId: true,
                    marks: true,
                    negativeMarks: true,
                  },
                },
                versions: {
                  take: 1,
                  orderBy: { revision: "desc" },
                  select: {
                    id: true,
                    gradingRules: true,
                    questions: {
                      select: {
                        questionId: true,
                        marks: true,
                        negativeMarks: true,
                      },
                    },
                  },
                },
              },
            },
          },
          orderBy: { updatedAt: "desc" },
          take: 100,
        })
      : [],
    prisma.attempt.findMany({
      where: { workspaceId, userId: claims.sub },
      select: {
        id: true,
        assessmentId: true,
        status: true,
        score: true,
        maxScore: true,
        startedAt: true,
        submittedAt: true,
        assessment: {
          select: { workspaceId: true, block: { select: { title: true } } },
        },
      },
      orderBy: { startedAt: "desc" },
      take: 5,
    }),
    shouldIncludeCommunity ? getCommunityMockTests() : Promise.resolve([]),
  ])

  const blocks = rawBlocks
    .filter((block) => !isDrillAssessment(block.assessmentDetails?.blueprint))
    .slice(0, 50)

  const assessmentIds = blocks.map((block) => block.id)
  const [attemptCountsData, evaluatedAttemptsData] = assessmentIds.length
    ? await Promise.all([
        prisma.attempt.groupBy({
          by: ["assessmentId"],
          where: {
            workspaceId,
            userId: claims.sub,
            assessmentId: { in: assessmentIds },
          },
          _count: { _all: true },
        }),
        prisma.attempt.findMany({
          where: {
            workspaceId,
            userId: claims.sub,
            assessmentId: { in: assessmentIds },
            status: "EVALUATED",
          },
          select: {
            assessmentId: true,
            score: true,
            maxScore: true,
            versionId: true,
            version: {
              select: {
                id: true,
                resultReleaseAt: true,
                gradingRules: true,
              },
            },
          },
        }),
      ])
    : [[], []]

  const attemptCountsByAssessment = new Map<string, number>()
  for (const row of attemptCountsData) {
    attemptCountsByAssessment.set(row.assessmentId, row._count._all)
  }

  const latestVersionIdByAssessment = new Map<string, string>()
  for (const block of blocks) {
    const latestId = block.assessmentDetails?.versions?.[0]?.id
    if (latestId) latestVersionIdByAssessment.set(block.id, latestId)
  }

  const historicalVersionIds = [
    ...new Set(
      evaluatedAttemptsData.flatMap((attempt) => {
        if (!attempt.versionId) return []
        const latestId = latestVersionIdByAssessment.get(attempt.assessmentId)
        return attempt.versionId !== latestId ? [attempt.versionId] : []
      })
    ),
  ]

  const historicalVersionQuestions = new Map<string, QuestionScoringSpec[]>()
  if (historicalVersionIds.length > 0) {
    const versionRows = await prisma.assessmentVersion.findMany({
      where: { id: { in: historicalVersionIds } },
      select: {
        id: true,
        questions: {
          select: { questionId: true, marks: true, negativeMarks: true },
        },
      },
    })
    for (const version of versionRows) {
      historicalVersionQuestions.set(
        version.id,
        version.questions.map((question) => ({
          questionId: question.questionId,
          marks: toNumber(question.marks) ?? 0,
          negativeMarks: toNumber(question.negativeMarks) ?? 0,
        }))
      )
    }
  }

  const evaluatedByAssessment = new Map<string, EvaluableAttemptRecord[]>()
  for (const attempt of evaluatedAttemptsData) {
    const list = evaluatedByAssessment.get(attempt.assessmentId) ?? []
    list.push({
      score: toNumber(attempt.score),
      maxScore: toNumber(attempt.maxScore),
      versionId: attempt.versionId,
      resultReleaseAt: attempt.version?.resultReleaseAt ?? null,
      versionGradingRules: attempt.version?.gradingRules,
      versionQuestions: attempt.versionId
        ? (historicalVersionQuestions.get(attempt.versionId) ?? null)
        : null,
    })
    evaluatedByAssessment.set(attempt.assessmentId, list)
  }

  const now = new Date()

  const assessments: MockTestListItem[] = blocks.map((block) => {
    const blueprintObj =
      block.assessmentDetails?.blueprint &&
      typeof block.assessmentDetails.blueprint === "object" &&
      !Array.isArray(block.assessmentDetails.blueprint)
        ? (block.assessmentDetails.blueprint as Record<string, unknown>)
        : null
    const calculatorAllowed =
      typeof blueprintObj?.calculatorAllowed === "boolean"
        ? blueprintObj.calculatorAllowed
        : true
    const taxonomy = blueprintObj?.taxonomy as AssessmentTaxonomy | undefined
    const visibility =
      (blueprintObj?.visibility as AssessmentVisibility) ?? "private"
    const allowCloning =
      typeof blueprintObj?.allowCloning === "boolean"
        ? blueprintObj.allowCloning
        : true
    const totalMarks = toNumber(block.assessmentDetails?.totalMarks ?? null)
    const latestVersionRaw = block.assessmentDetails?.versions?.[0] ?? null
    const best = selectBestComparableAttempt({
      configuredTotalMarks: totalMarks,
      currentQuestions: (block.assessmentDetails?.questions ?? []).map(
        (question) => ({
          questionId: question.questionId,
          marks: toNumber(question.marks) ?? 0,
          negativeMarks: toNumber(question.negativeMarks) ?? 0,
        })
      ),
      latestVersion: latestVersionRaw
        ? {
            id: latestVersionRaw.id,
            gradingRules: latestVersionRaw.gradingRules,
            questions: latestVersionRaw.questions.map((question) => ({
              questionId: question.questionId,
              marks: toNumber(question.marks) ?? 0,
              negativeMarks: toNumber(question.negativeMarks) ?? 0,
            })),
          }
        : null,
      attempts: evaluatedByAssessment.get(block.id) ?? [],
      now,
    })

    return {
      id: block.id,
      title: block.title,
      revision: Number(block.revision),
      status: statusOf(block.assessmentDetails?.status ?? "DRAFT"),
      questionCount: block.assessmentDetails?._count.questions ?? 0,
      durationMinutes: block.assessmentDetails?.durationMinutes ?? null,
      totalMarks,
      publishedAt: block.assessmentDetails?.publishedAt?.toISOString() ?? null,
      createdAt: block.createdAt.toISOString(),
      updatedAt: block.updatedAt.toISOString(),
      attemptsCount: block.assessmentDetails?._count.attempts ?? 0,
      myAttemptsCount: attemptCountsByAssessment.get(block.id) ?? 0,
      myBestScore: best.myBestScore,
      myBestPercentage: best.myBestPercentage,
      calculatorAllowed,
      taxonomy,
      visibility,
      allowCloning,
      allowAgentAccess: block.allowAgentAccess,
      authorName: block.createdBy?.displayName ?? null,
      authorAvatarUrl: block.createdBy?.avatarUrl ?? null,
    }
  })

  const recentAttempts: RecentAttemptItem[] = recentAttemptsData.map(
    (attempt) => {
      const score = toNumber(attempt.score)
      const maxScore = toNumber(attempt.maxScore)
      return {
        id: attempt.id,
        assessmentId: attempt.assessmentId,
        assessmentTitle: attempt.assessment.block.title,
        isShared: attempt.assessment.workspaceId !== workspaceId,
        status: attempt.status.toLowerCase() as RecentAttemptItem["status"],
        score,
        maxScore,
        percentage:
          score !== null && maxScore !== null && maxScore > 0
            ? Math.round((score / maxScore) * 10000) / 100
            : null,
        startedAt: attempt.startedAt.toISOString(),
        submittedAt: attempt.submittedAt?.toISOString() ?? null,
      }
    }
  )

  return { assessments, communityAssessments, recentAttempts, issue: null }
}

export const getAssessmentDetail = cache(
  async (
    workspaceSlug: string,
    assessmentId: string
  ): Promise<AssessmentDetail | null> => {
    const parsed = z.uuid().safeParse(assessmentId)
    if (!parsed.success) return null

    const { id: workspaceId } =
      await requireMockTestsAuthoringAccess(workspaceSlug)
    const assessment = await prisma.assessment.findFirst({
      where: { blockId: assessmentId, workspaceId },
      select: {
        blockId: true,
        status: true,
        durationMinutes: true,
        totalMarks: true,
        instructions: true,
        blueprint: true,
        publishedAt: true,
        versions: {
          select: {
            revision: true,
            resultReleaseAt: true,
            revealSolutions: true,
          },
          take: 1,
          orderBy: { revision: "desc" },
        },
        block: {
          select: {
            title: true,
            summary: true,
            properties: true,
            revision: true,
            allowAgentAccess: true,
            createdAt: true,
            updatedAt: true,
            createdBy: {
              select: { displayName: true, avatarUrl: true },
            },
          },
        },
        questions: {
          orderBy: { position: "asc" },
          select: {
            id: true,
            section: true,
            position: true,
            marks: true,
            negativeMarks: true,
            question: {
              select: {
                id: true,
                kind: true,
                stem: true,
                difficulty: true,
                status: true,
                options: {
                  orderBy: { position: "asc" },
                  select: { key: true, content: true, position: true },
                },
                solution: {
                  select: {
                    explanation: true,
                    numericAnswer: true,
                    textAnswer: true,
                    correctOptions: {
                      select: { questionOption: { select: { key: true } } },
                    },
                  },
                },
                targets: {
                  where: {
                    workspaceId,
                    block: { workspaceId, status: "ACTIVE", archivedAt: null },
                  },
                  select: {
                    blockId: true,
                    block: {
                      select: {
                        title: true,
                        blockType: { select: { key: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    })
    if (!assessment) return null

    const blockProps = (assessment.block.properties ?? {}) as Record<
      string,
      unknown
    >
    const passingBenchmark =
      typeof blockProps.passingBenchmark === "number"
        ? blockProps.passingBenchmark
        : 33
    const distinctionBenchmark =
      typeof blockProps.distinctionBenchmark === "number"
        ? blockProps.distinctionBenchmark
        : 70

    const sections = parseAssessmentSections(
      assessment.blueprint,
      assessment.questions.map((row) => row.section)
    )

    const blueprintObj =
      assessment.blueprint &&
      typeof assessment.blueprint === "object" &&
      !Array.isArray(assessment.blueprint)
        ? (assessment.blueprint as Record<string, unknown>)
        : {}
    const calculatorAllowed = Boolean(blueprintObj.calculatorAllowed)
    const shuffleQuestions = blueprintObj.shuffleQuestions !== false

    const coverageEdges: Array<{
      fromBlockId: string
      toBlockId: string
      fromBlock: { title: string; blockType: { key: string } }
    }> = []
    let frontier = [
      ...new Set(
        assessment.questions.flatMap((q) =>
          q.question.targets.map((t) => t.blockId)
        )
      ),
    ]
    for (let depth = 0; depth < 3 && frontier.length > 0; depth++) {
      const edges = await prisma.blockRelation.findMany({
        where: {
          workspaceId,
          toBlockId: { in: frontier },
          relationType: {
            key: {
              in: [
                "exam-prep.chapter-has-topic",
                "exam-prep.subject-has-chapter",
                "exam-prep.exam-has-subject",
              ],
            },
          },
          fromBlock: { workspaceId, status: "ACTIVE", archivedAt: null },
          toBlock: { workspaceId, status: "ACTIVE", archivedAt: null },
        },
        select: {
          fromBlockId: true,
          toBlockId: true,
          fromBlock: {
            select: { title: true, blockType: { select: { key: true } } },
          },
        },
      })
      coverageEdges.push(...edges)
      frontier = [...new Set(edges.map((e) => e.fromBlockId))]
    }
    function coveragePaths(id: string, title: string, kind: string) {
      const chapters =
        kind === "exam-prep.topic"
          ? coverageEdges.filter(
              (e) =>
                e.toBlockId === id &&
                e.fromBlock.blockType.key === "exam-prep.chapter"
            )
          : []
      const subjects =
        kind === "exam-prep.subject"
          ? [
              {
                subjectId: id,
                subjectTitle: title,
                chapterTitle: undefined as string | undefined,
              },
            ]
          : coverageEdges
              .filter(
                (e) =>
                  e.fromBlock.blockType.key === "exam-prep.subject" &&
                  (e.toBlockId === id ||
                    chapters.some((c) => c.fromBlockId === e.toBlockId))
              )
              .map((e) => ({
                subjectId: e.fromBlockId,
                subjectTitle: e.fromBlock.title,
                chapterTitle:
                  kind === "exam-prep.chapter"
                    ? title
                    : chapters.find((c) => c.fromBlockId === e.toBlockId)
                        ?.fromBlock.title,
              }))
      return [
        ...new Map(
          subjects.map((subject) => [
            subject.subjectId,
            {
              ...subject,
              examId: coverageEdges.find(
                (e) =>
                  e.toBlockId === subject.subjectId &&
                  e.fromBlock.blockType.key === "exam-prep.exam"
              )?.fromBlockId,
            },
          ])
        ).values(),
      ]
    }

    return {
      id: assessment.blockId,
      title: assessment.block.title,
      summary: assessment.block.summary,
      status: statusOf(assessment.status),
      revision: Number(assessment.block.revision),
      resultReleaseAt:
        assessment.versions[0]?.resultReleaseAt?.toISOString() ?? null,
      revealSolutions: assessment.versions[0]?.revealSolutions ?? true,
      durationMinutes: assessment.durationMinutes,
      totalMarks: toNumber(assessment.totalMarks),
      instructions: assessment.instructions,
      passingBenchmark,
      distinctionBenchmark,
      publishedAt: assessment.publishedAt?.toISOString() ?? null,
      createdAt: assessment.block.createdAt.toISOString(),
      updatedAt: assessment.block.updatedAt.toISOString(),
      questionCount: assessment.questions.length,
      sections,
      calculatorAllowed,
      shuffleQuestions,
      taxonomy: (blueprintObj.taxonomy as AssessmentTaxonomy) ?? undefined,
      visibility:
        (blueprintObj.visibility as AssessmentVisibility) ?? "private",
      allowCloning:
        typeof blueprintObj.allowCloning === "boolean"
          ? blueprintObj.allowCloning
          : true,
      allowAgentAccess: assessment.block.allowAgentAccess,
      authorName: assessment.block.createdBy?.displayName ?? null,
      authorAvatarUrl: assessment.block.createdBy?.avatarUrl ?? null,
      questions: assessment.questions.map((row) => ({
        id: row.question.id,
        kind: row.question.kind as QuestionKind,
        stem: row.question.stem,
        difficulty: row.question.difficulty,
        options: row.question.options.map((option) => ({
          key: option.key,
          content: option.content,
        })),
        answerKeys: (row.question.solution?.correctOptions ?? [])
          .map((c) => c.questionOption?.key)
          .filter((k): k is string => typeof k === "string"),
        numericAnswer: row.question.solution?.numericAnswer
          ? Number(row.question.solution.numericAnswer)
          : null,
        textAnswer: row.question.solution?.textAnswer ?? null,
        explanation: row.question.solution?.explanation ?? null,
        targets: row.question.targets.map((t) => ({
          blockId: t.blockId,
          title: t.block.title,
          blockTypeKey: t.block.blockType.key,
          paths: coveragePaths(t.blockId, t.block.title, t.block.blockType.key),
        })),
        targetTitles: row.question.targets
          .map((t) => t.block?.title)
          .filter(
            (title): title is string =>
              typeof title === "string" && title.length > 0
          ),
        position: row.position,
        section: row.section,
        marks: toNumber(row.marks) ?? 0,
        negativeMarks: toNumber(row.negativeMarks) ?? 0,
      })),
      isPublishable: assessment.questions.length > 0,
    }
  }
)

export const getAttemptForExamRoom = cache(
  async (
    attemptId: string,
    userId: string
  ): Promise<{ attempt: PlayerAttempt; workspaceSlug: string } | null> => {
    const parsed = z.uuid().safeParse(attemptId)
    if (!parsed.success) return null

    const attempt = await prisma.attempt.findFirst({
      where: {
        id: attemptId,
        userId,
        workspace: {
          archivedAt: null,
          members: { some: { userId } },
          toolInstallations: {
            some: {
              status: "ACTIVE",
              toolDefinition: { key: "core.mock-tests" },
            },
          },
        },
      },
      select: {
        id: true,
        workspaceId: true,
        assessmentId: true,
        status: true,
        score: true,
        maxScore: true,
        startedAt: true,
        deadlineAt: true,
        answerRevision: true,
        version: {
          select: {
            id: true,
            title: true,
            durationMinutes: true,
            instructions: true,
            blueprint: true,
          },
        },
        submittedAt: true,
        user: {
          select: {
            displayName: true,
            avatarUrl: true,
          },
        },
        workspace: {
          select: {
            name: true,
            slug: true,
          },
        },
        assessment: {
          select: {
            workspaceId: true,
            workspace: { select: { name: true } },
            durationMinutes: true,
            instructions: true,
            blueprint: true,
            block: { select: { title: true } },
          },
        },
        responses: {
          select: {
            questionId: true,
            answerText: true,
            timeSpentSeconds: true,
            selectedOptions: {
              select: { questionOption: { select: { key: true } } },
            },
          },
        },
      },
    })
    if (!attempt) return null

    const questionsData =
      attempt.status !== "IN_PROGRESS"
        ? []
        : attempt.version
          ? (
              await prisma.assessmentVersionQuestion.findMany({
                where: { versionId: attempt.version.id },
                orderBy: { position: "asc" },
                select: {
                  section: true,
                  position: true,
                  marks: true,
                  negativeMarks: true,
                  content: true,
                },
              })
            ).map(({ content, ...row }) => ({
              ...row,
              question: readPublishedQuestion(content),
            }))
          : await prisma.assessmentQuestion.findMany({
              where: {
                assessmentId: attempt.assessmentId,
                workspaceId: attempt.assessment.workspaceId,
              },
              orderBy: { position: "asc" },
              select: {
                id: true,
                section: true,
                position: true,
                marks: true,
                negativeMarks: true,
                question: {
                  select: {
                    id: true,
                    kind: true,
                    stem: true,
                    difficulty: true,
                    options: {
                      orderBy: { position: "asc" },
                      select: { key: true, content: true, position: true },
                    },
                  },
                },
              },
            })

    const responsesByQuestion = new Map(
      attempt.responses.map((response) => [
        response.questionId,
        {
          answerText: response.answerText,
          timeSpentSeconds: response.timeSpentSeconds,
          selectedKeys: response.selectedOptions.map(
            (option) => option.questionOption.key
          ),
        },
      ])
    )

    const paper = attempt.version ?? attempt.assessment
    const sections = parseAssessmentSections(
      paper.blueprint,
      questionsData.map((row) => row.section)
    )

    const blueprintObj =
      paper.blueprint &&
      typeof paper.blueprint === "object" &&
      !Array.isArray(paper.blueprint)
        ? (paper.blueprint as Record<string, unknown>)
        : {}
    const calculatorAllowed = Boolean(blueprintObj.calculatorAllowed)
    const shuffleQuestions = blueprintObj.shuffleQuestions !== false
    type ExamRoomQuestionRow = {
      section: string | null
      position: number
      marks: { toString(): string } | number | null
      negativeMarks: { toString(): string } | number | null
      question: {
        id: string
        kind: string
        stem: string
        difficulty: number | null
        options: Array<{ key: string; content: string; position: number }>
      }
    }
    const orderedQuestions: readonly ExamRoomQuestionRow[] =
      shuffleQuestions && questionsData.length > 1
        ? scrambleQuestionsBySection<ExamRoomQuestionRow>(
            questionsData,
            attempt.id,
            sections.map((section) => section.key)
          )
        : questionsData

    return {
      workspaceSlug: attempt.workspace.slug,
      attempt: {
        attemptId: attempt.id,
        attemptStatus:
          attempt.status.toLowerCase() as PlayerAttempt["attemptStatus"],
        assessmentId: attempt.assessmentId,
        isShared: attempt.workspaceId !== attempt.assessment.workspaceId,
        assessmentTitle:
          attempt.version?.title ?? attempt.assessment.block.title,
        durationMinutes: paper.durationMinutes,
        instructions: paper.instructions,
        startedAt: attempt.startedAt.toISOString(),
        deadlineAt: attempt.deadlineAt?.toISOString() ?? null,
        serverNow: new Date().toISOString(),
        answerRevision: attempt.answerRevision,
        submittedAt: attempt.submittedAt?.toISOString() ?? null,
        score: toNumber(attempt.score),
        maxScore: toNumber(attempt.maxScore),
        candidateName: attempt.user?.displayName ?? null,
        candidateAvatarUrl: attempt.user?.avatarUrl ?? null,
        organizerName:
          attempt.assessment.workspace?.name ?? attempt.workspace.name,
        sections,
        calculatorAllowed,
        shuffleQuestions,
        questions: orderedQuestions.map((row) => {
          const saved = responsesByQuestion.get(row.question.id)
          return {
            id: row.question.id,
            kind: row.question.kind as QuestionKind,
            stem: row.question.stem,
            difficulty: row.question.difficulty,
            options: row.question.options.map((option) => ({
              key: option.key,
              content: option.content,
            })),
            position: row.position,
            section: row.section,
            marks: toNumber(row.marks) ?? 0,
            negativeMarks: toNumber(row.negativeMarks) ?? 0,
            selectedKeys: saved?.selectedKeys ?? [],
            answerText: saved?.answerText ?? null,
            timeSpentSeconds: saved?.timeSpentSeconds ?? null,
          }
        }),
      },
    }
  }
)

export const getAttemptAnalysis = cache(
  async (
    workspaceId: string,
    attemptId: string,
    userId: string
  ): Promise<
    | (AnalysisDoc & {
        isShared: boolean
        drillMeta?: AssessmentDrillMeta | null
        drillParent?: { id: string; title: string } | null
      })
    | null
  > => {
    const parsed = z.uuid().safeParse(attemptId)
    if (!parsed.success) return null

    const attempt = await prisma.attempt.findFirst({
      where: { id: attemptId, workspaceId, userId, status: "EVALUATED" },
      select: {
        id: true,
        assessmentId: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        version: {
          select: {
            id: true,
            title: true,
            durationMinutes: true,
            blueprint: true,
            benchmarks: true,
            revealSolutions: true,
          },
        },
        assessment: {
          select: {
            blockId: true,
            workspaceId: true,
            durationMinutes: true,
            blueprint: true,
            block: { select: { title: true, properties: true } },
          },
        },
        responses: {
          select: {
            questionId: true,
            answerText: true,
            isCorrect: true,
            awardedMarks: true,
            timeSpentSeconds: true,
            selectedOptions: {
              select: { questionOption: { select: { key: true } } },
            },
            question: {
              select: {
                id: true,
                kind: true,
                stem: true,
                difficulty: true,
                metadata: true,
                options: {
                  orderBy: { position: "asc" },
                  select: { id: true, key: true, content: true },
                },
                solution: {
                  select: {
                    explanation: true,
                    numericAnswer: true,
                    textAnswer: true,
                    correctOptions: { select: { questionOptionId: true } },
                  },
                },
                targets: {
                  where: { workspaceId },
                  select: { blockId: true },
                },
              },
            },
          },
        },
      },
    })
    if (!attempt) return null

    const isShared = attempt.assessment.workspaceId !== workspaceId
    const hideSolutions = isShared || attempt.version?.revealSolutions === false
    const versionQuestions = attempt.version
      ? await prisma.assessmentVersionQuestion.findMany({
          where: { versionId: attempt.version.id },
          select: {
            questionId: true,
            section: true,
            position: true,
            marks: true,
            negativeMarks: true,
            content: true,
          },
        })
      : null
    const published = new Map(
      (versionQuestions ?? []).map(({ questionId, content }) => [
        questionId,
        readPublishedQuestion(content),
      ])
    )
    const questionConfigs =
      versionQuestions ??
      (await prisma.assessmentQuestion.findMany({
        where: {
          assessmentId: attempt.assessmentId,
          workspaceId: attempt.assessment.workspaceId,
        },
        select: {
          questionId: true,
          section: true,
          position: true,
          marks: true,
          negativeMarks: true,
        },
      }))
    const configByQuestion = new Map(
      questionConfigs.map((config) => [config.questionId, config])
    )
    const blueprintRaw =
      attempt.version?.blueprint ?? attempt.assessment.blueprint
    const sectionDefs = parseAssessmentSections(
      blueprintRaw,
      questionConfigs.map((config) => config.section)
    )
    const sectionTitleByKey = new Map(
      sectionDefs.map((section) => [section.key, section.title])
    )

    const linkedBlockIdSet = new Set<string>()
    const missedBlockIdSet = new Set<string>()

    const questions = attempt.responses.map((response) => {
      const config = configByQuestion.get(response.questionId)
      const pub = published.get(response.questionId)
      const question = pub ?? response.question
      const targets =
        pub?.targets ??
        (response.question as { targets?: Array<{ blockId: string }> })
          .targets ??
        []
      const isMissedOrSkipped =
        response.isCorrect === false || response.isCorrect === null
      for (const target of targets) {
        if (typeof target.blockId === "string" && target.blockId.length > 0) {
          linkedBlockIdSet.add(target.blockId)
          if (isMissedOrSkipped) {
            missedBlockIdSet.add(target.blockId)
          }
        }
      }
      const optionIdToKey = new Map(
        question.options.map((option) => [option.id, option.key])
      )
      const correctKeys = (
        hideSolutions ? [] : (question.solution?.correctOptions ?? [])
      ).map(
        (solutionOption) =>
          optionIdToKey.get(solutionOption.questionOptionId) ??
          solutionOption.questionOptionId
      )
      const sectionKey = config?.section ?? null
      const sectionTitle = sectionKey
        ? (sectionTitleByKey.get(sectionKey) ?? sectionKey)
        : null
      const metadata =
        pub?.metadata !== undefined
          ? readQuestionMetadata(pub.metadata)
          : readQuestionMetadata(
              (response.question as { metadata?: unknown }).metadata
            )

      return {
        questionId: question.id,
        position: config?.position ?? 0,
        section: sectionKey,
        sectionTitle,
        kind: question.kind as QuestionKind,
        stem: question.stem,
        difficulty: question.difficulty,
        metadata,
        marks: toNumber(config?.marks ?? null) ?? 0,
        negativeMarks: toNumber(config?.negativeMarks ?? null) ?? 0,
        options: question.options.map((option) => ({
          key: option.key,
          content: option.content,
        })),
        selectedKeys: response.selectedOptions.map(
          (selected) => selected.questionOption.key
        ),
        answerText: response.answerText,
        timeSpentSeconds: response.timeSpentSeconds,
        isCorrect: response.isCorrect,
        awardedMarks: toNumber(response.awardedMarks) ?? 0,
        correctKeys,
        explanation: hideSolutions
          ? null
          : (question.solution?.explanation ?? null),
        numericAnswer: hideSolutions
          ? null
          : toNumber(question.solution?.numericAnswer ?? null),
        modelAnswer: hideSolutions
          ? null
          : (question.solution?.textAnswer ?? null),
      }
    })
    questions.sort(
      (a, b) => a.position - b.position || a.questionId.localeCompare(b.questionId)
    )

    const weakTopics = await getWeakTopics(
      workspaceId,
      userId,
      10,
      false,
      prisma,
      {
        blockIds: [...linkedBlockIdSet],
        missedBlockIds: [...missedBlockIdSet],
      }
    )

    const attemptBlockProps = (attempt.version?.benchmarks ??
      attempt.assessment.block.properties ??
      {}) as Record<string, unknown>
    const passingBenchmark =
      typeof attemptBlockProps.passingBenchmark === "number"
        ? attemptBlockProps.passingBenchmark
        : 33
    const distinctionBenchmark =
      typeof attemptBlockProps.distinctionBenchmark === "number"
        ? attemptBlockProps.distinctionBenchmark
        : 70

    const drillMeta = isShared
      ? null
      : readDrillMeta(attempt.assessment.blueprint)
    const drillParentRow = drillMeta
      ? await prisma.block.findFirst({
          where: {
            id: drillMeta.parentAssessmentId,
            workspaceId,
            archivedAt: null,
          },
          select: { id: true, title: true },
        })
      : null

    return {
      ...buildAnalysis({
        attemptId: attempt.id,
        assessmentId: attempt.assessmentId,
        assessmentTitle:
          attempt.version?.title ?? attempt.assessment.block.title,
        status: attempt.status,
        startedAt: attempt.startedAt.toISOString(),
        submittedAt: attempt.submittedAt?.toISOString() ?? null,
        durationMinutes: attempt.version
          ? attempt.version.durationMinutes
          : attempt.assessment.durationMinutes,
        questions,
        weakTopics,
        passingBenchmark,
        distinctionBenchmark,
      }),
      isShared,
      drillMeta,
      drillParent: drillParentRow
        ? { id: drillParentRow.id, title: drillParentRow.title }
        : null,
    }
  }
)

export const getQuestionBankCount = cache(
  async (workspaceId: string): Promise<number> => {
    return prisma.question.count({
      where: { workspaceId, status: { in: ["DRAFT", "PUBLISHED"] } },
    })
  }
)

export type QuestionDetail = {
  id: string
  kind: QuestionKind
  stem: string
  difficulty: number | null
  status: "draft" | "published" | "archived"
  metadata?: QuestionMetadata
  options: Array<{ key: string; content: string; position: number }>
  answerKeys: string[]
  numericAnswer: number | null
  textAnswer: string | null
  explanation: string | null
  targets: Array<{
    blockId: string
    title: string | null
    blockTypeKey: string | null
    weight: number
    isPrimary: boolean
  }>
  createdAt: string
  updatedAt: string
}

export const getQuestionDetail = cache(
  async (
    workspaceSlug: string,
    questionId: string
  ): Promise<QuestionDetail | null> => {
    const parsed = z.uuid().safeParse(questionId)
    if (!parsed.success) return null

    const { id: workspaceId } =
      await requireMockTestsAuthoringAccess(workspaceSlug)
    const question = await prisma.question.findFirst({
      where: {
        id: questionId,
        workspaceId,
        status: { in: ["DRAFT", "PUBLISHED"] },
      },
      select: {
        id: true,
        kind: true,
        stem: true,
        difficulty: true,
        metadata: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        options: {
          orderBy: { position: "asc" },
          select: { key: true, content: true, position: true },
        },
        solution: {
          select: {
            explanation: true,
            numericAnswer: true,
            textAnswer: true,
            correctOptions: {
              select: { questionOption: { select: { key: true } } },
            },
          },
        },
        targets: {
          select: {
            blockId: true,
            weight: true,
            isPrimary: true,
            block: {
              select: { title: true, blockType: { select: { key: true } } },
            },
          },
        },
      },
    })
    if (!question) return null

    return {
      id: question.id,
      kind: question.kind as QuestionKind,
      stem: question.stem,
      difficulty: question.difficulty,
      metadata: readQuestionMetadata(question.metadata),
      status: question.status.toLowerCase() as QuestionDetail["status"],
      options: question.options.map((option) => ({
        key: option.key,
        content: option.content,
        position: option.position,
      })),
      answerKeys: (question.solution?.correctOptions ?? []).map(
        (option) => option.questionOption.key
      ),
      numericAnswer: toNumber(question.solution?.numericAnswer ?? null),
      textAnswer: question.solution?.textAnswer ?? null,
      explanation: question.solution?.explanation ?? null,
      targets: question.targets.map((target) => ({
        blockId: target.blockId,
        title: target.block.title,
        blockTypeKey: target.block.blockType.key,
        weight: toNumber(target.weight) ?? 100,
        isPrimary: target.isPrimary,
      })),
      createdAt: question.createdAt.toISOString(),
      updatedAt: question.updatedAt.toISOString(),
    }
  }
)

function toPlainObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

async function resolveTopicSubjectPolicies(
  db: Prisma.TransactionClient,
  workspaceId: string,
  topicIds: string[]
) {
  const policyByTopicId = new Map<
    string,
    ReturnType<typeof normalizeSubjectProgressPolicy>
  >()
  if (
    topicIds.length === 0 ||
    typeof db.blockRelation?.findMany !== "function" ||
    typeof db.block?.findMany !== "function"
  ) {
    return policyByTopicId
  }

  const chapterEdges = await db.blockRelation.findMany({
    where: {
      workspaceId,
      toBlockId: { in: topicIds },
      relationType: { key: "exam-prep.chapter-has-topic" },
      fromBlock: { workspaceId, status: "ACTIVE", archivedAt: null },
    },
    select: { fromBlockId: true, toBlockId: true },
  })
  if (chapterEdges.length === 0) return policyByTopicId

  const chapterByTopicId = new Map<string, string>()
  for (const edge of chapterEdges) {
    if (!chapterByTopicId.has(edge.toBlockId)) {
      chapterByTopicId.set(edge.toBlockId, edge.fromBlockId)
    }
  }

  const chapterIds = [...new Set(chapterByTopicId.values())]
  const subjectEdges = await db.blockRelation.findMany({
    where: {
      workspaceId,
      toBlockId: { in: chapterIds },
      relationType: { key: "exam-prep.subject-has-chapter" },
      fromBlock: { workspaceId, status: "ACTIVE", archivedAt: null },
    },
    select: { fromBlockId: true, toBlockId: true },
  })
  if (subjectEdges.length === 0) return policyByTopicId

  const subjectByChapterId = new Map<string, string>()
  for (const edge of subjectEdges) {
    if (!subjectByChapterId.has(edge.toBlockId)) {
      subjectByChapterId.set(edge.toBlockId, edge.fromBlockId)
    }
  }

  const subjectIds = [...new Set(subjectByChapterId.values())]
  const subjects = await db.block.findMany({
    where: {
      id: { in: subjectIds },
      workspaceId,
      status: "ACTIVE",
      archivedAt: null,
    },
    select: { id: true, properties: true },
  })
  const policyBySubjectId = new Map(
    subjects.map((subject) => [
      subject.id,
      normalizeSubjectProgressPolicy(
        toPlainObject(subject.properties) as Partial<SubjectProgressPolicyInput>
      ),
    ])
  )

  for (const [topicId, chapterId] of chapterByTopicId) {
    const subjectId = subjectByChapterId.get(chapterId)
    if (!subjectId) continue
    const policy = policyBySubjectId.get(subjectId)
    if (policy) policyByTopicId.set(topicId, policy)
  }

  return policyByTopicId
}

export async function getWeakTopics(
  workspaceId: string,
  userId: string,
  limit = 20,
  agentOnly = false,
  db: Prisma.TransactionClient = prisma,
  options?: {
    blockIds?: string[]
    missedBlockIds?: string[]
  }
): Promise<WeakTopic[]> {
  if (options?.blockIds !== undefined && options.blockIds.length === 0) {
    return []
  }

  const clampedLimit = Math.min(50, Math.max(1, limit))
  const isScoped = options?.blockIds !== undefined
  const take = isScoped
    ? Math.min(100, Math.max(clampedLimit, options!.blockIds!.length))
    : clampedLimit

  const rows = await db.topicProgress.findMany({
    where: {
      workspaceId,
      userId,
      ...(options?.blockIds ? { blockId: { in: options.blockIds } } : {}),
      ...(agentOnly
        ? {
            block: {
              workspaceId,
              allowAgentAccess: true,
              status: "ACTIVE" as const,
              archivedAt: null,
              originToolInstallation: {
                workspaceId,
                status: "ACTIVE" as const,
              },
            },
          }
        : {}),
    },
    orderBy: [{ proficiency: "asc" }, { confidence: "asc" }],
    take,
    select: {
      blockId: true,
      proficiency: true,
      confidence: true,
      evidenceCount: true,
      block: {
        select: {
          title: true,
          properties: true,
          blockType: { select: { key: true } },
          topicDetails: { select: { isImportant: true } },
        },
      },
    },
  })

  if (rows.length === 0) return []

  const topicIds = rows
    .filter((row) => row.block.blockType.key === "exam-prep.topic")
    .map((row) => row.blockId)
  const subjectPolicyByTopic = await resolveTopicSubjectPolicies(
    db,
    workspaceId,
    topicIds
  )

  const now = new Date()
  const missedSet = new Set(options?.missedBlockIds ?? [])

  const mapped: WeakTopic[] = rows.map((row) => {
    const props = toPlainObject(row.block.properties)
    const revisionCount =
      typeof props.revisionCount === "number" &&
      Number.isFinite(props.revisionCount)
        ? props.revisionCount
        : 0
    const important = Boolean(
      row.block.topicDetails?.isImportant ?? props.important
    )
    const explicitTarget =
      typeof props.revisionTarget === "number" &&
      Number.isInteger(props.revisionTarget) &&
      props.revisionTarget >= 1
        ? props.revisionTarget
        : null
    const policy = subjectPolicyByTopic.get(row.blockId)
    const effectiveTarget =
      explicitTarget ??
      (policy
        ? important
          ? policy.highYieldRevisionTarget
          : policy.revisionTarget
        : important
          ? 5
          : 3)
    const nextRevisionDate =
      typeof props.nextRevision === "string"
        ? new Date(props.nextRevision)
        : null
    const isQueuedForRevision = Boolean(
      nextRevisionDate &&
        !Number.isNaN(nextRevisionDate.getTime()) &&
        nextRevisionDate.getTime() <= now.getTime() &&
        revisionCount < effectiveTarget
    )
    const proficiency = Math.max(
      0,
      Math.min(100, Math.round(toNumber(row.proficiency) ?? 0))
    )
    const confidence = toNumber(row.confidence) ?? 0

    return {
      blockId: row.blockId,
      title: row.block.title,
      blockTypeKey: row.block.blockType.key,
      proficiency,
      confidence,
      evidenceCount: row.evidenceCount,
      revisionCount,
      revisionTarget: effectiveTarget,
      isQueuedForRevision,
    }
  })

  if (!isScoped) {
    return mapped
  }

  return mapped
    .filter(
      (item) =>
        item.proficiency < 100 &&
        (missedSet.has(item.blockId) || item.proficiency < 80)
    )
    .sort((left, right) => {
      const leftMissed = missedSet.has(left.blockId) ? 0 : 1
      const rightMissed = missedSet.has(right.blockId) ? 0 : 1
      if (leftMissed !== rightMissed) return leftMissed - rightMissed
      if (left.proficiency !== right.proficiency) {
        return left.proficiency - right.proficiency
      }
      return left.confidence - right.confidence
    })
    .slice(0, clampedLimit)
}

/** Scores stay in PostgreSQL. Community navigation only needs one aggregate per paper. */
async function getPublicScoreAverages(assessmentIds: string[]) {
  if (!assessmentIds.length) return new Map<string, number>()
  const rows = await prisma.$queryRaw<
    Array<{ assessmentId: string; percentage: number }>
  >`
    SELECT attempts.assessment_id AS "assessmentId", floor(avg(attempts.score / attempts.max_score * 100) + 0.5)::integer AS percentage
    FROM attempts
    LEFT JOIN assessment_versions v ON v.id = attempts.version_id
    WHERE attempts.assessment_id IN (${Prisma.join(assessmentIds.map((id) => Prisma.sql`${id}::uuid`))})
      AND attempts.status = 'evaluated' AND attempts.show_on_leaderboard AND attempts.score IS NOT NULL AND attempts.max_score > 0
      AND (attempts.version_id IS NULL OR v.result_release_at IS NULL OR v.result_release_at <= NOW())
    GROUP BY attempts.assessment_id
  `
  return new Map(
    rows.map(({ assessmentId, percentage }) => [assessmentId, percentage])
  )
}

export const getCommunityMockTests = cache(
  async (): Promise<CommunityMockTestItem[]> => {
    const rows = await prisma.assessment.findMany({
      where: {
        status: "PUBLISHED",
        blueprint: { path: ["visibility"], equals: "public" },
        block: {
          blockType: { key: "mock-tests.assessment" },
          status: "ACTIVE",
          archivedAt: null,
        },
      },
      select: {
        blockId: true,
        durationMinutes: true,
        totalMarks: true,
        publishedAt: true,
        blueprint: true,
        workspace: {
          select: { name: true, slug: true },
        },
        block: {
          select: {
            id: true,
            title: true,
            summary: true,
            createdAt: true,
            updatedAt: true,
            createdBy: {
              select: { displayName: true, avatarUrl: true },
            },
          },
        },
        _count: {
          select: { questions: true, attempts: true },
        },
      },
      orderBy: { publishedAt: "desc" },
      take: 100,
    })

    const averages = await getPublicScoreAverages(
      rows.map(({ blockId }) => blockId)
    )
    const items: CommunityMockTestItem[] = []

    for (const row of rows) {
      if (isDrillAssessment(row.blueprint)) continue
      const blueprintObj =
        row.blueprint &&
        typeof row.blueprint === "object" &&
        !Array.isArray(row.blueprint)
          ? (row.blueprint as Record<string, unknown>)
          : {}

      const visibility =
        (blueprintObj.visibility as AssessmentVisibility) ?? "private"
      if (visibility !== "public") continue

      const taxonomy = blueprintObj.taxonomy as AssessmentTaxonomy | undefined
      const allowCloning =
        typeof blueprintObj.allowCloning === "boolean"
          ? blueprintObj.allowCloning
          : true
      const calculatorAllowed =
        typeof blueprintObj.calculatorAllowed === "boolean"
          ? blueprintObj.calculatorAllowed
          : true

      const avgScorePercentage = averages.get(row.blockId) ?? null

      items.push({
        id: row.blockId,
        title: row.block.title,
        summary: row.block.summary,
        questionCount: row._count.questions,
        durationMinutes: row.durationMinutes,
        totalMarks: toNumber(row.totalMarks),
        publishedAt: row.publishedAt?.toISOString() ?? null,
        attemptsCount: row._count.attempts,
        authorName:
          row.block.createdBy?.displayName ?? row.workspace.name ?? "Anonymous",
        authorAvatarUrl: row.block.createdBy?.avatarUrl ?? null,
        workspaceName: row.workspace.name,
        workspaceSlug: row.workspace.slug,
        taxonomy,
        visibility,
        allowCloning,
        calculatorAllowed,
        avgScorePercentage,
      })
    }

    return items
  }
)

export type CommunityPaperDetailView = CommunityMockTestItem & {
  instructions: string | null
  sections: SectionDefinition[]
  questionsPreview: Array<{
    id: string
    kind: QuestionKind
    section: string | null
    position: number
    marks: number
    negativeMarks: number
  }>
}

export const getCommunityPaperDetail = cache(
  async (assessmentId: string): Promise<CommunityPaperDetailView | null> => {
    const parsed = z.string().uuid().safeParse(assessmentId)
    if (!parsed.success) return null

    const row = await prisma.assessment.findFirst({
      where: {
        blockId: assessmentId,
        ...sharedPaperWhere,
      },
      select: {
        blockId: true,
        durationMinutes: true,
        totalMarks: true,
        instructions: true,
        publishedAt: true,
        versions: {
          take: 1,
          orderBy: { revision: "desc" },
          select: {
            title: true,
            revealSolutions: true,
            resultReleaseAt: true,
            durationMinutes: true,
            instructions: true,
            blueprint: true,
            publishedAt: true,
            questions: {
              orderBy: { position: "asc" },
              select: {
                questionId: true,
                kind: true,
                section: true,
                position: true,
                marks: true,
                negativeMarks: true,
              },
            },
          },
        },
        blueprint: true,
        workspace: {
          select: { name: true, slug: true },
        },
        block: {
          select: {
            id: true,
            title: true,
            summary: true,
            createdAt: true,
            updatedAt: true,
            createdBy: {
              select: { displayName: true, avatarUrl: true },
            },
          },
        },
        _count: {
          select: { questions: true, attempts: true },
        },
        questions: {
          orderBy: { position: "asc" },
          select: {
            id: true,
            section: true,
            position: true,
            marks: true,
            negativeMarks: true,
            question: {
              select: { id: true, kind: true },
            },
          },
        },
      },
    })

    if (!row) return null

    const blueprintObj =
      row.blueprint &&
      typeof row.blueprint === "object" &&
      !Array.isArray(row.blueprint)
        ? (row.blueprint as Record<string, unknown>)
        : {}

    const visibility =
      (blueprintObj.visibility as AssessmentVisibility) ?? "private"
    if (visibility === "private") return null

    const taxonomy = blueprintObj.taxonomy as AssessmentTaxonomy | undefined
    const allowCloning =
      typeof blueprintObj.allowCloning === "boolean"
        ? blueprintObj.allowCloning
        : true
    const version = row.versions[0]
    const versionBlueprint = version?.blueprint as
      Record<string, unknown> | undefined
    const paperQuestions =
      version?.questions.map(({ questionId, kind, ...allocation }) => ({
        id: questionId,
        question: { kind },
        ...allocation,
      })) ?? row.questions
    const calculatorAllowed =
      typeof (versionBlueprint ?? blueprintObj).calculatorAllowed === "boolean"
        ? Boolean((versionBlueprint ?? blueprintObj).calculatorAllowed)
        : true

    const sections = parseAssessmentSections(
      version?.blueprint ?? row.blueprint,
      paperQuestions.map((q) => q.section)
    )

    const avgScorePercentage =
      (await getPublicScoreAverages([row.blockId])).get(row.blockId) ?? null

    return {
      id: row.blockId,
      title: version?.title ?? row.block.title,
      summary: row.block.summary,
      questionCount: version?.questions.length ?? row._count.questions,
      durationMinutes: version ? version.durationMinutes : row.durationMinutes,
      totalMarks: version
        ? version.questions.reduce(
            (total, question) => total + question.marks.toNumber(),
            0
          )
        : toNumber(row.totalMarks),
      instructions: version ? version.instructions : row.instructions,
      publishedAt:
        (version?.publishedAt ?? row.publishedAt)?.toISOString() ?? null,
      attemptsCount: row._count.attempts,
      authorName:
        row.block.createdBy?.displayName ?? row.workspace.name ?? "Anonymous",
      authorAvatarUrl: row.block.createdBy?.avatarUrl ?? null,
      workspaceName: row.workspace.name,
      workspaceSlug: row.workspace.slug,
      taxonomy,
      visibility,
      allowCloning: allowCloning && publicationAllowsCloning(version),
      calculatorAllowed,
      avgScorePercentage,
      sections,
      questionsPreview: paperQuestions.map((q) => ({
        id: q.id,
        kind: q.question.kind as QuestionKind,
        section: q.section,
        position: q.position,
        marks: toNumber(q.marks) ?? 1,
        negativeMarks: toNumber(q.negativeMarks) ?? 0,
      })),
    }
  }
)

export const getCommunityPaperLeaderboard = cache(
  async (
    assessmentId: string,
    viewerUserId?: string,
    requestedPage?: unknown
  ): Promise<CommunityLeaderboardPage> => {
    const parsed = z.string().uuid().safeParse(assessmentId)
    if (!parsed.success) {
      return {
        items: [],
        total: 0,
        page: 1,
        pageSize: LEADERBOARD_PAGE_SIZE,
        totalPages: 1,
      }
    }

    const now = new Date()
    const where = buildCommunityLeaderboardWhere(assessmentId, now)

    const total = await prisma.attempt.count({ where })
    const { page, pageSize, totalPages, skip } = leaderboardPageBounds(
      requestedPage,
      total
    )
    if (!total) {
      return { items: [], total: 0, page: 1, pageSize, totalPages: 1 }
    }

    const attempts = await prisma.attempt.findMany({
      where,
      select: {
        id: true,
        userId: true,
        score: true,
        maxScore: true,
        timeSpentSeconds: true,
        submittedAt: true,
        version: {
          select: {
            resultReleaseAt: true,
          },
        },
        user: {
          select: {
            displayName: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: [
        { score: "desc" },
        { timeSpentSeconds: "asc" },
        { submittedAt: "asc" },
        { id: "asc" },
      ],
      skip,
      take: pageSize,
    })

    return {
      items: mapCommunityLeaderboardEntries(attempts, viewerUserId, now, skip),
      total,
      page,
      pageSize,
      totalPages,
    }
  }
)
