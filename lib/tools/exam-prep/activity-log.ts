import { EvidenceSourceType, type Prisma } from "@/generated/prisma/client"

export type ExamPrepActivityStage =
  | "learning"
  | "revision"
  | "practice"
  | "test"

export type ExamPrepActivityEntry = {
  topicId: string
  topicTitle: string
  stage: ExamPrepActivityStage
  delta: number
  note?: string | null
}

/**
 * Appends lightweight `STUDY_ACTIVITY` rows (`exam-prep.<stage>`) to
 * `ProgressEvidence` for the Study Timeline. These keys are intentionally
 * excluded from `rebuildTopicProgressForBlocks` so they never skew
 * `TopicProgress` weak-topic accuracy.
 */
export async function appendExamPrepActivityEvidence(
  tx: Prisma.TransactionClient,
  args: {
    workspaceId: string
    userId: string
    occurredAt: Date
    entries: ExamPrepActivityEntry[]
  }
): Promise<void> {
  if (args.entries.length === 0) return
  if (typeof tx.progressEvidence?.createMany !== "function") return

  const data: Prisma.ProgressEvidenceCreateManyInput[] = args.entries
    .filter((entry) => entry.delta > 0)
    .map((entry) => {
      const trimmedNote = entry.note?.trim()
      return {
        workspaceId: args.workspaceId,
        userId: args.userId,
        blockId: entry.topicId,
        attemptId: null,
        sourceType: EvidenceSourceType.STUDY_ACTIVITY,
        evidenceKey: `exam-prep.${entry.stage}`,
        numericValue: entry.delta,
        occurredAt: args.occurredAt,
        properties: {
          topicTitle: entry.topicTitle,
          stage: entry.stage,
          delta: entry.delta,
          ...(trimmedNote ? { note: trimmedNote } : {}),
        },
      }
    })

  if (data.length === 0) return
  await tx.progressEvidence.createMany({ data })
}
