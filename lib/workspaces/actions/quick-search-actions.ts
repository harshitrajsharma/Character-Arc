"use server"

import { z } from "zod"
import {
  AssessmentStatus,
  BlockStatus,
  PracticeSessionStatus,
} from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { getWorkspaceIdentity } from "@/lib/workspaces/workspace-access"
import {
  mapQuickSearchIndexData,
  type WorkspaceQuickSearchIndex,
} from "../quick-search"

const workspaceSlugSchema = z.string().trim().min(1).max(160)

export async function getWorkspaceQuickSearchIndexAction(
  workspaceSlug: string
): Promise<WorkspaceQuickSearchIndex> {
  const slug = workspaceSlugSchema.parse(workspaceSlug)
  const workspace = await getWorkspaceIdentity(slug)

  const installations = await prisma.toolInstallation.findMany({
    where: {
      workspaceId: workspace.id,
      status: "ACTIVE",
      toolDefinition: {
        enabled: true,
        key: { in: ["core.exam-prep", "core.mock-tests"] },
      },
    },
    select: { toolDefinition: { select: { key: true } } },
  })

  const installedKeys = new Set(
    installations.map((item) => item.toolDefinition.key)
  )
  const hasExamPrep = installedKeys.has("core.exam-prep")
  const hasMockTests = installedKeys.has("core.mock-tests")

  const [exams, subjectEdges, practiceSessions, assessments] =
    await Promise.all([
      hasExamPrep
        ? prisma.block.findMany({
            where: {
              workspaceId: workspace.id,
              status: BlockStatus.ACTIVE,
              archivedAt: null,
              blockType: { key: "exam-prep.exam" },
            },
            orderBy: [{ updatedAt: "desc" }, { title: "asc" }],
            take: 20,
            select: { id: true, title: true },
          })
        : [],
      hasExamPrep
        ? prisma.blockRelation.findMany({
            where: {
              workspaceId: workspace.id,
              relationType: { key: "exam-prep.exam-has-subject" },
              fromBlock: {
                workspaceId: workspace.id,
                status: BlockStatus.ACTIVE,
                archivedAt: null,
                blockType: { key: "exam-prep.exam" },
              },
              toBlock: {
                workspaceId: workspace.id,
                status: BlockStatus.ACTIVE,
                archivedAt: null,
                blockType: { key: "exam-prep.subject" },
              },
            },
            orderBy: [
              { fromBlock: { title: "asc" } },
              { toBlock: { title: "asc" } },
            ],
            take: 120,
            select: {
              fromBlock: { select: { id: true, title: true } },
              toBlock: { select: { id: true, title: true } },
            },
          })
        : [],
      hasMockTests
        ? prisma.practiceSession.findMany({
            where: {
              workspaceId: workspace.id,
              userId: workspace.userId,
              status: PracticeSessionStatus.ACTIVE,
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 15,
            select: { id: true, title: true, source: true, note: true },
          })
        : [],
      hasMockTests
        ? prisma.assessment.findMany({
            where: {
              workspaceId: workspace.id,
              status: { not: AssessmentStatus.ARCHIVED },
              block: {
                status: BlockStatus.ACTIVE,
                archivedAt: null,
              },
            },
            orderBy: [{ block: { updatedAt: "desc" } }, { blockId: "asc" }],
            take: 80,
            select: {
              blockId: true,
              status: true,
              blueprint: true,
              block: { select: { title: true } },
            },
          })
        : [],
    ])

  return mapQuickSearchIndexData({
    exams,
    subjectEdges,
    practiceSessions,
    assessments,
  })
}
