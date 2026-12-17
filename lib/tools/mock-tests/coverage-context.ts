export type CoverageRelationNode = {
  id: string
  title: string
  blockType: { key: string }
  incomingRelations?: ReadonlyArray<{ fromBlock: CoverageRelationNode }>
}

/**
 * Resolves a single owning exam ID from an active Exam Prep study-context block
 * (exam, subject, chapter, or topic) when unambiguous. Returns `null` when the
 * block sits beneath a shared subject attached to multiple exams.
 */
export function resolveOwningExamIdFromStudyBlock(
  block: CoverageRelationNode | null | undefined
): string | null {
  if (!block) return null
  if (block.blockType.key === "exam-prep.exam") return block.id

  const visited = new Set<string>([block.id])
  let current: CoverageRelationNode | undefined = block

  for (let depth = 0; depth < 3 && current; depth++) {
    const incoming: ReadonlyArray<{ fromBlock: CoverageRelationNode }> =
      current.incomingRelations ?? []
    if (incoming.length === 0) return null

    const examParents = incoming.filter(
      (edge) => edge.fromBlock.blockType.key === "exam-prep.exam"
    )
    if (examParents.length > 0) {
      return examParents.length === 1 ? examParents[0]!.fromBlock.id : null
    }

    const nextParent: CoverageRelationNode | undefined = incoming[0]?.fromBlock
    if (!nextParent || visited.has(nextParent.id)) return null
    visited.add(nextParent.id)
    current = nextParent
  }

  return null
}

/**
 * Builds the breadcrumb-style study context string and `(subjectId, examId)`
 * link for an assessment coverage target. For shared subjects attached to multiple
 * exams, prefers the exam matching `preferredExamId` before falling back to the
 * first active relation ordered by `position ASC, id ASC`.
 */
export function resolveCoverageHierarchy(
  target: CoverageRelationNode,
  preferredExamId: string | null
): {
  id: string
  title: string
  type: string
  context: string
  subject?: { id: string; examId: string }
} {
  const nodes: CoverageRelationNode[] = [target]
  const visited = new Set<string>([target.id])
  let current: CoverageRelationNode = target

  for (let depth = 0; depth < 3; depth++) {
    const rels = current.incomingRelations ?? []
    if (rels.length === 0) break

    const preferredEdge = preferredExamId
      ? rels.find(
          (edge) =>
            edge.fromBlock.blockType.key === "exam-prep.exam" &&
            edge.fromBlock.id === preferredExamId
        )
      : undefined
    const chosen = preferredEdge ?? rels[0]!
    if (visited.has(chosen.fromBlock.id)) break

    visited.add(chosen.fromBlock.id)
    nodes.push(chosen.fromBlock)
    current = chosen.fromBlock
  }

  const subject = nodes.find(
    (node) => node.blockType.key === "exam-prep.subject"
  )
  const exam = nodes.find((node) => node.blockType.key === "exam-prep.exam")

  return {
    id: target.id,
    title: target.title,
    type: target.blockType.key,
    context: nodes
      .slice(1)
      .reverse()
      .map((node) => node.title)
      .join(" / "),
    ...(subject && exam
      ? { subject: { id: subject.id, examId: exam.id } }
      : {}),
  }
}
