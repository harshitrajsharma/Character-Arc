// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import type { SubjectWithRelations } from "@/types/progressapp/domain"
import {
  resolveCoverageHierarchy,
  resolveOwningExamIdFromStudyBlock,
  type CoverageRelationNode,
} from "@/lib/tools/mock-tests/coverage-context"

const WS_ID = "11111111-1111-4111-8111-111111111111"
const OTHER_WS_ID = "99999999-9999-4999-8999-999999999999"
const USER_ID = "22222222-2222-4222-8222-222222222222"
const WORKSPACE_SLUG = "personal-gate-shared"
const MOCK_TESTS_INST_ID = "33333333-3333-4333-8333-333333333333"

const EXAM_DA_ID = "44444444-4444-4444-8444-000000000001"
const EXAM_CSIT_ID = "44444444-4444-4444-8444-000000000002"
const SHARED_SUBJECT_ID = "55555555-5555-4555-8555-000000000001"
const OTHER_SUBJECT_ID = "55555555-5555-4555-8555-000000000002"
const SHARED_CHAPTER_ID = "66666666-6666-4666-8666-000000000001"
const SHARED_TOPIC_ID = "77777777-7777-4777-8777-000000000001"
const OTHER_TOPIC_ID = "77777777-7777-4777-8777-000000000002"

const ASSESS_CSIT_SHARED_ID = "88888888-8888-4888-8888-000000000001"
const ASSESS_SUBJECT_DIRECT_ID = "88888888-8888-4888-8888-000000000002"
const ASSESS_CSIT_UNRELATED_ID = "88888888-8888-4888-8888-000000000003"
const ASSESS_UNLINKED_SHARED_ID = "88888888-8888-4888-8888-000000000004"
const ASSESS_OTHER_WS_ID = "88888888-8888-4888-8888-000000000005"

type BlockRow = {
  id: string
  workspaceId: string
  title: string
  status: "ACTIVE" | "ARCHIVED"
  archivedAt: Date | null
  blockTypeKey: string
}

type RelationRow = {
  id: string
  workspaceId: string
  relationTypeKey: string
  fromBlockId: string
  toBlockId: string
  position: number
}

type AssessmentRow = {
  blockId: string
  workspaceId: string
  examBlockId: string | null
  status: "DRAFT" | "IN_REVIEW" | "PUBLISHED" | "ARCHIVED"
  durationMinutes: number | null
  totalMarks: number | null
  title: string
  revision: number
  updatedAt: Date
  blockStatus: "ACTIVE" | "ARCHIVED"
  archivedAt: Date | null
  originToolInstallationId: string
  questionIds: string[]
}

type QuestionRow = {
  id: string
  workspaceId: string
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED"
  marks: number
  targetBlockIds: string[]
}

const blockRows: BlockRow[] = [
  {
    id: EXAM_DA_ID,
    workspaceId: WS_ID,
    title: "GATE DA",
    status: "ACTIVE",
    archivedAt: null,
    blockTypeKey: "exam-prep.exam",
  },
  {
    id: EXAM_CSIT_ID,
    workspaceId: WS_ID,
    title: "GATE CSIT",
    status: "ACTIVE",
    archivedAt: null,
    blockTypeKey: "exam-prep.exam",
  },
  {
    id: SHARED_SUBJECT_ID,
    workspaceId: WS_ID,
    title: "Linear Algebra",
    status: "ACTIVE",
    archivedAt: null,
    blockTypeKey: "exam-prep.subject",
  },
  {
    id: OTHER_SUBJECT_ID,
    workspaceId: WS_ID,
    title: "Operating Systems",
    status: "ACTIVE",
    archivedAt: null,
    blockTypeKey: "exam-prep.subject",
  },
  {
    id: SHARED_CHAPTER_ID,
    workspaceId: WS_ID,
    title: "Eigenvalues & Eigenvectors",
    status: "ACTIVE",
    archivedAt: null,
    blockTypeKey: "exam-prep.chapter",
  },
  {
    id: SHARED_TOPIC_ID,
    workspaceId: WS_ID,
    title: "Cayley-Hamilton Theorem",
    status: "ACTIVE",
    archivedAt: null,
    blockTypeKey: "exam-prep.topic",
  },
  {
    id: OTHER_TOPIC_ID,
    workspaceId: WS_ID,
    title: "Process Scheduling",
    status: "ACTIVE",
    archivedAt: null,
    blockTypeKey: "exam-prep.topic",
  },
]

const relationRows: RelationRow[] = [
  // Shared subject attached to Exam DA at lower position (0) and Exam CSIT at higher position (1)
  {
    id: "rel-da-la",
    workspaceId: WS_ID,
    relationTypeKey: "exam-prep.exam-has-subject",
    fromBlockId: EXAM_DA_ID,
    toBlockId: SHARED_SUBJECT_ID,
    position: 0,
  },
  {
    id: "rel-csit-la",
    workspaceId: WS_ID,
    relationTypeKey: "exam-prep.exam-has-subject",
    fromBlockId: EXAM_CSIT_ID,
    toBlockId: SHARED_SUBJECT_ID,
    position: 1,
  },
  {
    id: "rel-csit-os",
    workspaceId: WS_ID,
    relationTypeKey: "exam-prep.exam-has-subject",
    fromBlockId: EXAM_CSIT_ID,
    toBlockId: OTHER_SUBJECT_ID,
    position: 0,
  },
  {
    id: "rel-la-ch",
    workspaceId: WS_ID,
    relationTypeKey: "exam-prep.subject-has-chapter",
    fromBlockId: SHARED_SUBJECT_ID,
    toBlockId: SHARED_CHAPTER_ID,
    position: 0,
  },
  {
    id: "rel-ch-topic",
    workspaceId: WS_ID,
    relationTypeKey: "exam-prep.chapter-has-topic",
    fromBlockId: SHARED_CHAPTER_ID,
    toBlockId: SHARED_TOPIC_ID,
    position: 0,
  },
  {
    id: "rel-os-topic",
    workspaceId: WS_ID,
    relationTypeKey: "exam-prep.subject-has-chapter",
    fromBlockId: OTHER_SUBJECT_ID,
    toBlockId: OTHER_TOPIC_ID,
    position: 0,
  },
]

const questionRows: QuestionRow[] = [
  {
    id: "q-shared-1",
    workspaceId: WS_ID,
    status: "PUBLISHED",
    marks: 2,
    targetBlockIds: [SHARED_TOPIC_ID],
  },
  {
    id: "q-other-1",
    workspaceId: WS_ID,
    status: "PUBLISHED",
    marks: 2,
    targetBlockIds: [OTHER_TOPIC_ID],
  },
  {
    id: "q-other-ws",
    workspaceId: OTHER_WS_ID,
    status: "PUBLISHED",
    marks: 2,
    targetBlockIds: [SHARED_TOPIC_ID],
  },
]

const assessmentRows: AssessmentRow[] = [
  {
    blockId: ASSESS_CSIT_SHARED_ID,
    workspaceId: WS_ID,
    examBlockId: EXAM_CSIT_ID,
    status: "PUBLISHED",
    durationMinutes: 60,
    totalMarks: 2,
    title: "CSIT Shared LA Drill",
    revision: 3,
    updatedAt: new Date("2026-12-17T10:00:00.000Z"),
    blockStatus: "ACTIVE",
    archivedAt: null,
    originToolInstallationId: MOCK_TESTS_INST_ID,
    questionIds: ["q-shared-1"],
  },
  {
    blockId: ASSESS_SUBJECT_DIRECT_ID,
    workspaceId: WS_ID,
    examBlockId: SHARED_SUBJECT_ID,
    status: "DRAFT",
    durationMinutes: 45,
    totalMarks: 20,
    title: "Linear Algebra Context Mock",
    revision: 1,
    updatedAt: new Date("2026-12-17T09:00:00.000Z"),
    blockStatus: "ACTIVE",
    archivedAt: null,
    originToolInstallationId: MOCK_TESTS_INST_ID,
    questionIds: [],
  },
  {
    blockId: ASSESS_CSIT_UNRELATED_ID,
    workspaceId: WS_ID,
    examBlockId: EXAM_CSIT_ID,
    status: "PUBLISHED",
    durationMinutes: 30,
    totalMarks: 2,
    title: "CSIT OS Only Quiz",
    revision: 2,
    updatedAt: new Date("2026-12-17T08:00:00.000Z"),
    blockStatus: "ACTIVE",
    archivedAt: null,
    originToolInstallationId: MOCK_TESTS_INST_ID,
    questionIds: ["q-other-1"],
  },
  {
    blockId: ASSESS_UNLINKED_SHARED_ID,
    workspaceId: WS_ID,
    examBlockId: null,
    status: "PUBLISHED",
    durationMinutes: 30,
    totalMarks: 2,
    title: "Unlinked Shared LA Topic Test",
    revision: 1,
    updatedAt: new Date("2026-12-17T07:00:00.000Z"),
    blockStatus: "ACTIVE",
    archivedAt: null,
    originToolInstallationId: MOCK_TESTS_INST_ID,
    questionIds: ["q-shared-1"],
  },
  {
    blockId: ASSESS_OTHER_WS_ID,
    workspaceId: OTHER_WS_ID,
    examBlockId: EXAM_CSIT_ID,
    status: "PUBLISHED",
    durationMinutes: 30,
    totalMarks: 2,
    title: "Foreign Workspace Assessment",
    revision: 1,
    updatedAt: new Date("2026-12-17T11:00:00.000Z"),
    blockStatus: "ACTIVE",
    archivedAt: null,
    originToolInstallationId: MOCK_TESTS_INST_ID,
    questionIds: ["q-other-ws"],
  },
]

const capturedParentEdgeTakes: number[] = []
const capturedLinkedQueries: Array<Record<string, unknown>> = []

type RelationSelectTree = {
  fromBlock?: { select?: { incomingRelations?: { take?: number; select?: RelationSelectTree } } }
}

function hydrateIncoming(
  blockId: string,
  workspaceId: string,
  selectSpec?: {
    take?: number
    where?: { relationType?: { key?: { in?: string[] } } }
    select?: RelationSelectTree
  }
): Array<{ fromBlock: CoverageRelationNode }> {
  if (!selectSpec) return []
  if (typeof selectSpec.take === "number") {
    capturedParentEdgeTakes.push(selectSpec.take)
  }
  const allowedRelKeys = selectSpec.where?.relationType?.key?.in
  const edges = relationRows
    .filter((rel) => {
      if (rel.workspaceId !== workspaceId || rel.toBlockId !== blockId) return false
      if (allowedRelKeys && !allowedRelKeys.includes(rel.relationTypeKey)) {
        return false
      }
      const from = blockRows.find((b) => b.id === rel.fromBlockId)
      return Boolean(
        from &&
          from.workspaceId === workspaceId &&
          from.status === "ACTIVE" &&
          from.archivedAt === null
      )
    })
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .slice(0, selectSpec.take ?? 20)

  const nestedSpec = selectSpec.select?.fromBlock?.select?.incomingRelations
  return edges.map((edge) => {
    const from = blockRows.find((b) => b.id === edge.fromBlockId)!
    return {
      fromBlock: {
        id: from.id,
        title: from.title,
        blockType: { key: from.blockTypeKey },
        ...(nestedSpec
          ? { incomingRelations: hydrateIncoming(from.id, workspaceId, nestedSpec) }
          : {}),
      },
    }
  })
}

const mockTx = {
  assessment: {
    findFirst: async (args: {
      where: { blockId: string; workspaceId: string }
      select: {
        examBlock?: {
          select?: { incomingRelations?: Parameters<typeof hydrateIncoming>[2] }
        }
      }
    }) => {
      const row = assessmentRows.find(
        (a) =>
          a.blockId === args.where.blockId &&
          a.workspaceId === args.where.workspaceId
      )
      if (!row) return null
      const examBlock = row.examBlockId
        ? blockRows.find((b) => b.id === row.examBlockId) ?? null
        : null
      const examRelSpec = args.select.examBlock?.select?.incomingRelations
      return {
        examBlockId: row.examBlockId,
        status: row.status,
        durationMinutes: row.durationMinutes,
        totalMarks: row.totalMarks,
        instructions: null,
        blueprint: {},
        publishedAt: new Date("2026-12-17T06:00:00.000Z"),
        examBlock: examBlock
          ? {
              id: examBlock.id,
              title: examBlock.title,
              workspaceId: examBlock.workspaceId,
              status: examBlock.status,
              archivedAt: examBlock.archivedAt,
              blockType: { key: examBlock.blockTypeKey },
              incomingRelations: hydrateIncoming(
                examBlock.id,
                row.workspaceId,
                examRelSpec
              ),
            }
          : null,
        block: {
          title: row.title,
          summary: null,
          revision: BigInt(row.revision),
          allowAgentAccess: true,
          properties: {},
          createdAt: row.updatedAt,
          updatedAt: row.updatedAt,
          status: row.blockStatus,
          archivedAt: row.archivedAt,
          createdBy: { displayName: "Alex" },
        },
      }
    },
  },
  assessmentQuestion: {
    groupBy: async (args: { where: { assessmentId: string; workspaceId: string } }) => {
      const paper = assessmentRows.find(
        (a) =>
          a.blockId === args.where.assessmentId &&
          a.workspaceId === args.where.workspaceId
      )
      if (!paper || paper.questionIds.length === 0) return []
      return [
        {
          section: null,
          _count: { _all: paper.questionIds.length },
          _sum: { marks: 2 * paper.questionIds.length },
          _min: { negativeMarks: 0 },
          _max: { negativeMarks: 0 },
        },
      ]
    },
    count: async () => 0,
  },
  block: {
    count: async (args: {
      where: {
        workspaceId: string
        questionTargets: {
          some: { question: { assessments: { some: { assessmentId: string } } } }
        }
      }
    }) => {
      const paper = assessmentRows.find(
        (a) =>
          a.blockId ===
            args.where.questionTargets.some.question.assessments.some.assessmentId &&
          a.workspaceId === args.where.workspaceId
      )
      if (!paper) return 0
      const targetIds = new Set(
        paper.questionIds.flatMap(
          (qid) =>
            questionRows.find((q) => q.id === qid && q.workspaceId === args.where.workspaceId)
              ?.targetBlockIds ?? []
        )
      )
      return targetIds.size
    },
    findMany: async (args: {
      where: {
        workspaceId: string
        questionTargets: {
          some: { question: { assessments: { some: { assessmentId: string } } } }
        }
      }
      select: { incomingRelations?: Parameters<typeof hydrateIncoming>[2] }
    }) => {
      const paper = assessmentRows.find(
        (a) =>
          a.blockId ===
            args.where.questionTargets.some.question.assessments.some.assessmentId &&
          a.workspaceId === args.where.workspaceId
      )
      if (!paper) return []
      const targetIds = [
        ...new Set(
          paper.questionIds.flatMap(
            (qid) =>
              questionRows.find(
                (q) => q.id === qid && q.workspaceId === args.where.workspaceId
              )?.targetBlockIds ?? []
          )
        ),
      ]
      return targetIds.map((id) => {
        const block = blockRows.find((b) => b.id === id)!
        return {
          id: block.id,
          title: block.title,
          blockType: { key: block.blockTypeKey },
          incomingRelations: hydrateIncoming(
            block.id,
            args.where.workspaceId,
            args.select.incomingRelations
          ),
          _count: { questionTargets: 1 },
        }
      })
    },
  },
  attempt: {
    findFirst: async () => null,
    findMany: async () => [],
    count: async () => 0,
  },
}

const mockPrisma = {
  $transaction: async <T>(cb: (tx: typeof mockTx) => Promise<T>) => cb(mockTx),
  toolInstallation: {
    findFirst: async (args: {
      where: { workspaceId: string; status: string; toolDefinition: { key: string } }
    }) =>
      args.where.workspaceId === WS_ID &&
      args.where.toolDefinition.key === "core.mock-tests"
        ? { id: MOCK_TESTS_INST_ID }
        : null,
  },
  assessment: {
    findMany: async (args: {
      where: {
        workspaceId: string
        OR: Array<{
          examBlockId?: { in: string[] }
          questions?: {
            some: {
              workspaceId?: string
              question?: {
                workspaceId?: string
                status?: { not: string }
                targets?: {
                  some?: {
                    workspaceId?: string
                    blockId?: { in: string[] }
                  }
                }
              }
            }
          }
        }>
      }
    }) => {
      capturedLinkedQueries.push(args.where as unknown as Record<string, unknown>)
      const targetIds = new Set(
        args.where.OR[0]?.examBlockId?.in ??
          args.where.OR[1]?.questions?.some?.question?.targets?.some?.blockId?.in ??
          []
      )

      return assessmentRows
        .filter((row) => {
          if (row.workspaceId !== args.where.workspaceId) return false
          if (row.status === "ARCHIVED" || row.blockStatus !== "ACTIVE" || row.archivedAt) {
            return false
          }
          if (row.originToolInstallationId !== MOCK_TESTS_INST_ID) return false

          const directContextMatch =
            row.examBlockId !== null && targetIds.has(row.examBlockId)
          const questionTargetMatch = row.questionIds.some((qid) => {
            const q = questionRows.find(
              (item) =>
                item.id === qid &&
                item.workspaceId === args.where.workspaceId &&
                item.status !== "ARCHIVED"
            )
            return Boolean(
              q?.targetBlockIds.some(
                (bid) =>
                  targetIds.has(bid) &&
                  blockRows.some(
                    (b) =>
                      b.id === bid &&
                      b.workspaceId === args.where.workspaceId &&
                      b.status === "ACTIVE" &&
                      b.archivedAt === null
                  )
              )
            )
          })
          return directContextMatch || questionTargetMatch
        })
        .map((row) => ({
          blockId: row.blockId,
          examBlockId: row.examBlockId,
          status: row.status,
          durationMinutes: row.durationMinutes,
          totalMarks: row.totalMarks,
          block: { title: row.title, revision: BigInt(row.revision) },
          _count: { attempts: 0 },
          questions: row.questionIds.map((qid) => {
            const q = questionRows.find((item) => item.id === qid)!
            return {
              marks: q.marks,
              question: {
                targets: q.targetBlockIds
                  .filter((bid) => targetIds.has(bid))
                  .map((blockId) => ({ blockId })),
              },
            }
          }),
          attempts: [],
        }))
    },
  },
}

mock.module("server-only", () => ({}))
mock.module("@/lib/prisma", () => ({ prisma: mockPrisma }))
mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({ sub: USER_ID }),
}))
mock.module("@/lib/workspaces/workspace-access", () => ({
  getWorkspaceIdentity: async () => ({
    id: WS_ID,
    userId: USER_ID,
    name: "Personal GATE",
    slug: WORKSPACE_SLUG,
    kind: "PERSONAL",
    role: "OWNER",
    timezone: "Asia/Kolkata",
  }),
  getActiveToolInstallation: async () => ({ id: MOCK_TESTS_INST_ID }),
  requireActiveToolInstallation: async () => ({ id: MOCK_TESTS_INST_ID }),
}))

const { getAssessmentOverviewAction } = await import(
  "@/lib/tools/mock-tests/actions/assessment-overview-actions"
)
const { getSubjectAssessmentData } = await import(
  "@/lib/tools/exam-prep/linked-assessments"
)

const sharedSubjectBase = {
  id: SHARED_SUBJECT_ID,
  name: "Linear Algebra",
  weightage: 15,
  expectedMarks: 15,
  foundationLevel: "Moderate" as const,
  overallProgress: 40,
  learningProgress: 40,
  revisionProgress: 0,
  practiceProgress: 0,
  testProgress: 0,
  position: 0,
  userId: USER_ID,
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  updatedAt: new Date("2026-12-17T00:00:00.000Z"),
}

const sharedSubjectFixture: SubjectWithRelations = {
  ...sharedSubjectBase,
  chapters: [
    {
      id: SHARED_CHAPTER_ID,
      name: "Eigenvalues & Eigenvectors",
      important: false,
      overallProgress: 40,
      learningProgress: 40,
      revisionProgress: 0,
      practiceProgress: 0,
      testProgress: 0,
      position: 0,
      subjectId: SHARED_SUBJECT_ID,
      subject: sharedSubjectBase,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      updatedAt: new Date("2026-12-17T00:00:00.000Z"),
      topics: [
        {
          id: SHARED_TOPIC_ID,
          name: "Cayley-Hamilton Theorem",
          important: false,
          learningStatus: true,
          revisionCount: 0,
          practiceCount: 0,
          testCount: 0,
          position: 0,
          lastRevised: null,
          nextRevision: null,
          chapterId: SHARED_CHAPTER_ID,
          createdAt: new Date("2026-12-01T00:00:00.000Z"),
          updatedAt: new Date("2026-12-17T00:00:00.000Z"),
        },
      ],
    },
  ],
  tests: [],
  mockTests: [],
}

describe("Shared-subject exam context resolution", () => {
  test("resolveOwningExamIdFromStudyBlock and resolveCoverageHierarchy disambiguate shared subjects by preferredExamId and fall back deterministically", () => {
    const sharedSubjectNode: CoverageRelationNode = {
      id: SHARED_SUBJECT_ID,
      title: "Linear Algebra",
      blockType: { key: "exam-prep.subject" },
      incomingRelations: [
        {
          fromBlock: {
            id: EXAM_DA_ID,
            title: "GATE DA",
            blockType: { key: "exam-prep.exam" },
          },
        },
        {
          fromBlock: {
            id: EXAM_CSIT_ID,
            title: "GATE CSIT",
            blockType: { key: "exam-prep.exam" },
          },
        },
      ],
    }
    const chapterNode: CoverageRelationNode = {
      id: SHARED_CHAPTER_ID,
      title: "Eigenvalues & Eigenvectors",
      blockType: { key: "exam-prep.chapter" },
      incomingRelations: [{ fromBlock: sharedSubjectNode }],
    }
    const topicNode: CoverageRelationNode = {
      id: SHARED_TOPIC_ID,
      title: "Cayley-Hamilton Theorem",
      blockType: { key: "exam-prep.topic" },
      incomingRelations: [{ fromBlock: chapterNode }],
    }

    // Ambiguous shared subject/chapter/topic does not guess between sibling exams.
    expect(resolveOwningExamIdFromStudyBlock(sharedSubjectNode)).toBeNull()
    expect(resolveOwningExamIdFromStudyBlock(chapterNode)).toBeNull()
    expect(resolveOwningExamIdFromStudyBlock(topicNode)).toBeNull()
    expect(
      resolveOwningExamIdFromStudyBlock({
        id: EXAM_CSIT_ID,
        title: "GATE CSIT",
        blockType: { key: "exam-prep.exam" },
      })
    ).toBe(EXAM_CSIT_ID)

    // Unshared subject resolves its unique owning exam.
    expect(
      resolveOwningExamIdFromStudyBlock({
        id: OTHER_SUBJECT_ID,
        title: "Operating Systems",
        blockType: { key: "exam-prep.subject" },
        incomingRelations: [
          {
            fromBlock: {
              id: EXAM_CSIT_ID,
              title: "GATE CSIT",
              blockType: { key: "exam-prep.exam" },
            },
          },
        ],
      })
    ).toBe(EXAM_CSIT_ID)

    // Topic, chapter, and subject coverage all prefer GATE CSIT when preferredExamId = EXAM_CSIT_ID.
    expect(resolveCoverageHierarchy(topicNode, EXAM_CSIT_ID)).toEqual({
      id: SHARED_TOPIC_ID,
      title: "Cayley-Hamilton Theorem",
      type: "exam-prep.topic",
      context: "GATE CSIT / Linear Algebra / Eigenvalues & Eigenvectors",
      subject: { id: SHARED_SUBJECT_ID, examId: EXAM_CSIT_ID },
    })
    expect(resolveCoverageHierarchy(chapterNode, EXAM_CSIT_ID)).toEqual({
      id: SHARED_CHAPTER_ID,
      title: "Eigenvalues & Eigenvectors",
      type: "exam-prep.chapter",
      context: "GATE CSIT / Linear Algebra",
      subject: { id: SHARED_SUBJECT_ID, examId: EXAM_CSIT_ID },
    })
    expect(resolveCoverageHierarchy(sharedSubjectNode, EXAM_CSIT_ID)).toEqual({
      id: SHARED_SUBJECT_ID,
      title: "Linear Algebra",
      type: "exam-prep.subject",
      context: "GATE CSIT",
      subject: { id: SHARED_SUBJECT_ID, examId: EXAM_CSIT_ID },
    })

    // Without preferredExamId (or for an unrelated exam), fallback picks first active position ASC (GATE DA).
    expect(resolveCoverageHierarchy(topicNode, null)).toEqual({
      id: SHARED_TOPIC_ID,
      title: "Cayley-Hamilton Theorem",
      type: "exam-prep.topic",
      context: "GATE DA / Linear Algebra / Eigenvalues & Eigenvectors",
      subject: { id: SHARED_SUBJECT_ID, examId: EXAM_DA_ID },
    })
  })

  test("getAssessmentOverviewAction resolves shared-subject syllabus coverage and link to the assessment's scoped exam instead of sibling position-0 exam", async () => {
    capturedParentEdgeTakes.length = 0

    const csitOverview = await getAssessmentOverviewAction({
      workspaceSlug: WORKSPACE_SLUG,
      assessmentId: ASSESS_CSIT_SHARED_ID,
    })
    expect(csitOverview).not.toBeNull()
    expect(csitOverview!.assessment.coverage.items).toEqual([
      {
        id: SHARED_TOPIC_ID,
        title: "Cayley-Hamilton Theorem",
        type: "exam-prep.topic",
        questionCount: 1,
        context: "GATE CSIT / Linear Algebra / Eigenvalues & Eigenvectors",
        subject: { id: SHARED_SUBJECT_ID, examId: EXAM_CSIT_ID },
      },
    ])
    // Confirms bounded `take: 20` on incomingRelations instead of blind `take: 1`.
    expect(capturedParentEdgeTakes.some((take) => take === 20)).toBe(true)
    expect(capturedParentEdgeTakes.some((take) => take === 1)).toBe(false)

    // Unlinked assessment falls back deterministically to GATE DA (position 0).
    const unlinkedOverview = await getAssessmentOverviewAction({
      workspaceSlug: WORKSPACE_SLUG,
      assessmentId: ASSESS_UNLINKED_SHARED_ID,
    })
    expect(unlinkedOverview?.assessment.coverage.items).toEqual([
      {
        id: SHARED_TOPIC_ID,
        title: "Cayley-Hamilton Theorem",
        type: "exam-prep.topic",
        questionCount: 1,
        context: "GATE DA / Linear Algebra / Eigenvalues & Eigenvectors",
        subject: { id: SHARED_SUBJECT_ID, examId: EXAM_DA_ID },
      },
    ])
  })

  test("getSubjectAssessmentData surfaces sibling-exam question-target matches across both exams with accurate linkage while excluding untargeted and foreign-workspace papers", async () => {
    capturedLinkedQueries.length = 0

    const [daData, csitData] = await Promise.all([
      getSubjectAssessmentData(WORKSPACE_SLUG, EXAM_DA_ID, sharedSubjectFixture),
      getSubjectAssessmentData(WORKSPACE_SLUG, EXAM_CSIT_ID, sharedSubjectFixture),
    ])

    // Both queries strictly enforce workspaceId on subqueries and allow sibling examBlockId question matches.
    expect(capturedLinkedQueries).toHaveLength(2)
    for (const where of capturedLinkedQueries) {
      expect(where.workspaceId).toBe(WS_ID)
      expect(JSON.stringify(where)).not.toContain(`"examBlockId":"${EXAM_DA_ID}"`)
      expect(JSON.stringify(where)).not.toContain(`"examBlockId":"${EXAM_CSIT_ID}"`)
    }

    const daById = new Map(daData.assessments.map((a) => [a.assessmentId, a]))
    const csitById = new Map(csitData.assessments.map((a) => [a.assessmentId, a]))

    // On Exam B (GATE CSIT): CSIT-scoped paper with shared LA topic shows as linkage "exam".
    expect(csitById.get(ASSESS_CSIT_SHARED_ID)?.linkage).toBe("exam")
    expect(csitById.get(ASSESS_CSIT_SHARED_ID)?.targetChapterIds).toEqual([
      SHARED_CHAPTER_ID,
    ])
    expect(csitById.get(ASSESS_SUBJECT_DIRECT_ID)?.linkage).toBe("context")
    expect(csitById.get(ASSESS_SUBJECT_DIRECT_ID)?.targetsWholeSubject).toBe(true)
    expect(csitById.get(ASSESS_UNLINKED_SHARED_ID)?.linkage).toBe("syllabus")

    // On Exam A (GATE DA): same CSIT-scoped paper now appears with linkage "syllabus".
    expect(daById.get(ASSESS_CSIT_SHARED_ID)?.linkage).toBe("syllabus")
    expect(daById.get(ASSESS_CSIT_SHARED_ID)?.targetChapterIds).toEqual([
      SHARED_CHAPTER_ID,
    ])
    expect(daById.get(ASSESS_SUBJECT_DIRECT_ID)?.linkage).toBe("context")
    expect(daById.get(ASSESS_UNLINKED_SHARED_ID)?.linkage).toBe("syllabus")

    // Unrelated Exam B assessment (zero question targets in Linear Algebra) must NOT appear on Exam A or Exam B's LA tab.
    expect(daById.has(ASSESS_CSIT_UNRELATED_ID)).toBe(false)
    expect(csitById.has(ASSESS_CSIT_UNRELATED_ID)).toBe(false)

    // Cross-workspace assessment must never leak into workspace reads.
    expect(daById.has(ASSESS_OTHER_WS_ID)).toBe(false)
    expect(csitById.has(ASSESS_OTHER_WS_ID)).toBe(false)
  })
})
