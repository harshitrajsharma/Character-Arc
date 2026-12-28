import "server-only"

import { BlockStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { getMockTestsActionContext } from "@/lib/tools/definitions/mock-tests/action-context"
import { readQuestionMetadata } from "./question-metadata"
import {
  countAllMatchingPracticeQuestions,
  getPracticeInsights,
  getPracticeSessionDetail,
  listPracticeSessions,
} from "./practice-service"

export type PracticeFilterBlockOption = {
  blockId: string
  title: string
  blockTypeKey: "exam-prep.subject" | "exam-prep.chapter" | "exam-prep.topic"
  parentTitle: string | null
}

export async function getPracticeHubData(workspaceSlug: string) {
  const context = await getMockTestsActionContext(workspaceSlug)

  const [
    sessions,
    insights,
    questionMetaRows,
    blockRows,
    parentEdges,
    totalQuestionCount,
  ] = await Promise.all([
    listPracticeSessions(prisma, {
      workspaceId: context.workspaceId,
      workspaceSlug: context.workspaceSlug,
      userId: context.userId,
      limit: 40,
    }),
    getPracticeInsights(prisma, {
      workspaceId: context.workspaceId,
      userId: context.userId,
      days: 30,
      limit: 15,
    }),
    prisma.question.findMany({
      where: {
        workspaceId: context.workspaceId,
        status: { in: ["DRAFT", "PUBLISHED"] },
      },
      select: { metadata: true },
    }),
    prisma.block.findMany({
      where: {
        workspaceId: context.workspaceId,
        status: BlockStatus.ACTIVE,
        archivedAt: null,
        blockType: {
          key: {
            in: ["exam-prep.subject", "exam-prep.chapter", "exam-prep.topic"],
          },
        },
      },
      orderBy: [{ blockType: { key: "asc" } }, { title: "asc" }],
      select: {
        id: true,
        title: true,
        blockType: { select: { key: true } },
      },
    }),
    prisma.blockRelation.findMany({
      where: {
        workspaceId: context.workspaceId,
        relationType: {
          key: {
            in: ["exam-prep.subject-has-chapter", "exam-prep.chapter-has-topic"],
          },
        },
        fromBlock: {
          workspaceId: context.workspaceId,
          status: BlockStatus.ACTIVE,
          archivedAt: null,
        },
      },
      select: {
        toBlockId: true,
        fromBlock: { select: { title: true } },
      },
    }),
    countAllMatchingPracticeQuestions(prisma, {
      workspaceId: context.workspaceId,
      userId: context.userId,
      filters: {},
    }),
  ])

  const tagCounts = new Map<string, number>()
  let pyqCount = 0
  for (const row of questionMetaRows) {
    const meta = readQuestionMetadata(row.metadata)
    if (meta.source?.isPyq) pyqCount += 1
    for (const tag of meta.tags ?? []) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
    }
  }
  const availableTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 40)
    .map(([tag, count]) => ({ tag, count }))

  const parentTitleByChild = new Map<string, string>()
  for (const edge of parentEdges) {
    if (!parentTitleByChild.has(edge.toBlockId)) {
      parentTitleByChild.set(edge.toBlockId, edge.fromBlock.title)
    }
  }

  const blockOptions: PracticeFilterBlockOption[] = blockRows.map((row) => ({
    blockId: row.id,
    title: row.title,
    blockTypeKey: row.blockType.key as PracticeFilterBlockOption["blockTypeKey"],
    parentTitle: parentTitleByChild.get(row.id) ?? null,
  }))

  return {
    workspaceSlug: context.workspaceSlug,
    activeSessions: sessions.filter((s) => s.status === "active"),
    completedSessions: sessions.filter((s) => s.status === "completed"),
    insights,
    availableTags,
    pyqCount,
    totalQuestionCount,
    blockOptions,
  }
}

export async function getPracticeRunnerData(
  workspaceSlug: string,
  sessionId: string
) {
  const context = await getMockTestsActionContext(workspaceSlug)
  return getPracticeSessionDetail(prisma, {
    workspaceId: context.workspaceId,
    workspaceSlug: context.workspaceSlug,
    userId: context.userId,
    sessionId,
    includeSolutionsForChecked: true,
    agentOnly: false,
  })
}
