import "server-only"

import { BlockStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { getMockTestsActionContext } from "@/lib/tools/definitions/mock-tests/action-context"
import { readQuestionMetadata } from "./question-metadata"
import {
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

const BLOCK_TYPE_SORT_ORDER: Record<
  PracticeFilterBlockOption["blockTypeKey"],
  number
> = {
  "exam-prep.subject": 0,
  "exam-prep.chapter": 1,
  "exam-prep.topic": 2,
}

export async function getPracticeHubData(workspaceSlug: string) {
  const context = await getMockTestsActionContext(workspaceSlug)

  const [sessions, insights, questionMetaRows, blockRows, parentEdges] =
    await Promise.all([
    listPracticeSessions(prisma, {
      workspaceId: context.workspaceId,
      workspaceSlug: context.workspaceSlug,
      userId: context.userId,
      limit: 100,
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
            in: [
              "exam-prep.exam-has-subject",
              "exam-prep.subject-has-chapter",
              "exam-prep.chapter-has-topic",
            ],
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
        fromBlock: {
          select: {
            id: true,
            title: true,
            blockType: { select: { key: true } },
          },
        },
      },
    }),
  ])

  const totalQuestionCount = questionMetaRows.length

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

  const parentByChild = new Map<
    string,
    { id: string; title: string; blockTypeKey: string }
  >()
  for (const edge of parentEdges) {
    if (!parentByChild.has(edge.toBlockId)) {
      parentByChild.set(edge.toBlockId, {
        id: edge.fromBlock.id,
        title: edge.fromBlock.title,
        blockTypeKey: edge.fromBlock.blockType.key,
      })
    }
  }

  const findAncestorExamTitle = (blockId: string): string | null => {
    const visited = new Set<string>([blockId])
    let current = parentByChild.get(blockId)
    while (current && !visited.has(current.id)) {
      visited.add(current.id)
      if (current.blockTypeKey === "exam-prep.exam") return current.title
      current = parentByChild.get(current.id)
    }
    return null
  }

  const rawBlockOptions: PracticeFilterBlockOption[] = blockRows.map((row) => ({
    blockId: row.id,
    title: row.title,
    blockTypeKey: row.blockType.key as PracticeFilterBlockOption["blockTypeKey"],
    parentTitle: parentByChild.get(row.id)?.title ?? null,
  }))

  // Disambiguate colliding (type, title, parentTitle) entries by appending ancestor exam title.
  const collisionCounts = new Map<string, number>()
  for (const opt of rawBlockOptions) {
    const key = `${opt.blockTypeKey}:${opt.title.trim().toLowerCase()}:${(opt.parentTitle ?? "").trim().toLowerCase()}`
    collisionCounts.set(key, (collisionCounts.get(key) ?? 0) + 1)
  }

  const blockOptions = rawBlockOptions
    .map((opt) => {
      const key = `${opt.blockTypeKey}:${opt.title.trim().toLowerCase()}:${(opt.parentTitle ?? "").trim().toLowerCase()}`
      if ((collisionCounts.get(key) ?? 0) <= 1) return opt
      const examTitle = findAncestorExamTitle(opt.blockId)
      if (!examTitle || examTitle === opt.parentTitle) return opt
      return {
        ...opt,
        parentTitle: opt.parentTitle
          ? `${opt.parentTitle} · ${examTitle}`
          : examTitle,
      }
    })
    .sort((a, b) => {
      const typeDiff =
        BLOCK_TYPE_SORT_ORDER[a.blockTypeKey] -
        BLOCK_TYPE_SORT_ORDER[b.blockTypeKey]
      if (typeDiff !== 0) return typeDiff
      const titleDiff = a.title.localeCompare(b.title)
      if (titleDiff !== 0) return titleDiff
      return (a.parentTitle ?? "").localeCompare(b.parentTitle ?? "")
    })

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
    includeAllSolutions: true,
    agentOnly: false,
  })
}
