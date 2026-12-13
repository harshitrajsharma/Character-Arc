import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { sharedPaperWhere } from "./community-access"

/** Only the original workspace's question references may grant access to a file.
 * Otherwise an attacker could paste another workspace's asset URL into their
 * own public paper to bypass the file's access controls.
 */
export async function canReadQuestionImage(
  file: { id: string; workspaceId: string },
  userId: string | null
) {
  if (userId) {
    const member = await prisma.workspaceMember.findFirst({
      where: {
        workspaceId: file.workspaceId,
        userId,
        role: { in: ["OWNER", "EDITOR"] },
        workspace: { archivedAt: null },
      },
      select: { userId: true },
    })
    if (member) return true
  }
  const src = `/api/question-images/${file.id}`
  const publicAssessment: Prisma.AssessmentWhereInput = {
    ...sharedPaperWhere,
    workspaceId: file.workspaceId,
  }
  const ownedAttempt: Prisma.AttemptWhereInput | undefined = userId
    ? {
        userId,
        status: { in: ["IN_PROGRESS", "SUBMITTED", "EVALUATED"] },
        workspace: { archivedAt: null, members: { some: { userId } } },
      }
    : undefined
  const paperAccess: Prisma.AssessmentWhereInput = ownedAttempt
    ? {
        OR: [
          publicAssessment,
          {
            workspaceId: file.workspaceId,
            attempts: { some: { ...ownedAttempt, versionId: null } },
          },
        ],
        versions: { none: {} },
      }
    : { ...publicAssessment, versions: { none: {} } }
  const versionAccess: Prisma.AssessmentVersionWhereInput = ownedAttempt
    ? {
        OR: [
          { assessment: publicAssessment },
          { attempts: { some: ownedAttempt } },
        ],
      }
    : { assessment: publicAssessment }
  const question = await prisma.question.findFirst({
    where: {
      workspaceId: file.workspaceId,
      OR: [
        // Question/option illustrations are visible with the shared paper.
        {
          AND: [
            {
              OR: [
                { stem: { contains: src } },
                { options: { some: { content: { contains: src } } } },
              ],
            },
            {
              OR: [
                { assessments: { some: { assessment: paperAccess } } },
                { publishedVersions: { some: { version: versionAccess } } },
              ],
            },
          ],
        },
        // Solution images never become anonymously available merely because a
        // question appears in a shared paper. Require the reader's own result.
        ...(userId
          ? [
              {
                solution: {
                  is: {
                    OR: [
                      { explanation: { contains: src } },
                      { textAnswer: { contains: src } },
                    ],
                  },
                },
                assessments: {
                  some: {
                    assessment: {
                      ...publicAssessment,
                      attempts: {
                        some: {
                          userId,
                          workspaceId: file.workspaceId,
                          status: "EVALUATED" as const,
                          OR: [
                            { versionId: null },
                            { version: { revealSolutions: true } },
                          ],
                        },
                      },
                    },
                  },
                },
              },
            ]
          : []),
      ],
    },
    select: { id: true },
  })
  return Boolean(question)
}
