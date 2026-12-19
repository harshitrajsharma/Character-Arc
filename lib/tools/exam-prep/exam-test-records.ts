import "server-only"

import { prisma } from "@/lib/prisma"
import { validateTestRecordMarks } from "@/lib/tools/exam-prep/calculations/test-records"
import type { NormalizedTestRecord } from "@/lib/tools/exam-prep/actions/test-actions"

/**
 * Creates an exam-level manual TestRecord (subjectId: null, chapterId: null,
 * scope: null) inside a single transaction after verifying active exam block
 * ownership. Kept outside test-actions.ts so action wrappers contain no direct
 * prisma.testRecord mutations; deployed core.exam-prep@1.12.0 requires a
 * non-null subjectId in its manifest.
 */
export async function createExamLevelTestRecord(input: {
  workspaceId: string
  installationId: string
  userId: string
  examId: string
  title: string
  marksObtained: number
  totalMarks: number
  summary?: string | null
}): Promise<NormalizedTestRecord> {
  const { marksObtained, totalMarks } = validateTestRecordMarks(
    input.marksObtained,
    input.totalMarks
  )

  const record = await prisma.$transaction(async (tx) => {
    const examBlock = await tx.block.findFirst({
      where: {
        id: input.examId,
        workspaceId: input.workspaceId,
        status: "ACTIVE",
        archivedAt: null,
        originToolInstallationId: input.installationId,
        blockType: { key: "exam-prep.exam" },
        examDetails: { isNot: null },
      },
      select: { id: true },
    })
    if (!examBlock) {
      throw new Error("This exam is not available in this workspace.")
    }
    return tx.testRecord.create({
      data: {
        workspaceId: input.workspaceId,
        userId: input.userId,
        examId: input.examId,
        subjectId: null,
        chapterId: null,
        scope: null,
        attemptedAt: new Date(),
        title: input.title,
        marksObtained,
        totalMarks,
        summary: input.summary ?? null,
      },
    })
  })

  return {
    id: record.id,
    examId: record.examId,
    subjectId: null,
    chapterId: null,
    scheduledTestId: record.scheduledTestId ?? null,
    scope: null,
    targetChapterIds: [],
    attemptedAt: (record.attemptedAt ?? record.createdAt).toISOString(),
    title: record.title,
    marksObtained: Number(record.marksObtained),
    totalMarks: Number(record.totalMarks),
    summary: record.summary,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  }
}
