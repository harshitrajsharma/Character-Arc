import "server-only"

import { prisma } from "@/lib/prisma"
import { getWorkspaceIdentity } from "@/lib/workspaces/workspace-access"
import { sharedPaperWhere } from "@/lib/tools/mock-tests/community-access"
import { parseAssessmentSections } from "@/lib/tools/definitions/mock-tests/repository"
import { getMockTestsWriteContext } from "@/lib/tools/definitions/mock-tests/action-context"

export async function getAssessmentEntry({
  workspaceSlug,
  assessmentId,
  community,
}: {
  workspaceSlug: string
  assessmentId: string
  community: boolean
}) {
  const { workspaceId } = await getMockTestsWriteContext(workspaceSlug)
  const { userId, kind } = await getWorkspaceIdentity(workspaceSlug)
  if (community && kind !== "PERSONAL") return null

  const questionSelect = { negativeMarks: true, section: true } as const
  const paper = await prisma.assessment.findFirst({
    where: {
      blockId: assessmentId,
      ...(community
        ? sharedPaperWhere
        : {
            workspaceId,
            status: "PUBLISHED",
            block: { status: "ACTIVE", archivedAt: null },
          }),
    },
    select: {
      block: { select: { title: true } },
      durationMinutes: true,
      instructions: true,
      blueprint: true,
      questions: { select: questionSelect, orderBy: { position: "asc" } },
      versions: {
        orderBy: { revision: "desc" },
        take: 1,
        select: {
          title: true,
          durationMinutes: true,
          instructions: true,
          blueprint: true,
          questions: { select: questionSelect, orderBy: { position: "asc" } },
        },
      },
    },
  })
  if (!paper) return null

  const candidate = await prisma.profile.findUnique({
    where: { id: userId },
    select: { displayName: true },
  })
  const version = paper.versions[0]
  const source = version ?? paper
  const blueprint = source.blueprint as {
    calculatorAllowed?: boolean
    shuffleQuestions?: boolean
  } | null
  return {
    title: version?.title ?? paper.block.title,
    candidateName: candidate?.displayName?.trim() || null,
    durationMinutes: source.durationMinutes,
    totalQuestions: source.questions.length,
    instructionsText: source.instructions,
    calculatorAllowed: blueprint?.calculatorAllowed === true,
    shuffleQuestions: blueprint?.shuffleQuestions !== false,
    hasNegativeMarking: source.questions.some(
      (question) => Number(question.negativeMarks) < 0
    ),
    sections: parseAssessmentSections(
      source.blueprint,
      source.questions.map((question) => question.section)
    ),
  }
}
