import type { Prisma, PrismaClient } from "@/generated/prisma/client"
import type { ToolExecutionPrincipal } from "@/lib/tools/contracts"
import { sharedPaperAgentBlockWhere, sharedPaperWhere } from "@/lib/tools/mock-tests/community-access"
import { ToolActionExecutionError } from "@/lib/tools/errors"

type ActionScope = {
  workspaceId: string
  installationId: string
  toolKey: string
  actionKey: string
  input: unknown
}
export type AgentActionAccessDatabase = Pick<
  PrismaClient,
  | "block"
  | "scheduledTest"
  | "testRecord"
  | "attempt"
  | "assessment"
  | "questionTarget"
>
type StudyKind = "exam" | "subject" | "chapter" | "topic"
type ReferenceKind = StudyKind | "study" | "assessment" | "detached-subject"
const studyKinds: StudyKind[] = ["exam", "subject", "chapter", "topic"]
const maxReferences = 1100 // Batch creation (20 x 50 targets) + paper references.
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function denied(): never {
  throw new ToolActionExecutionError(
    "The requested study content is not available to this agent.",
    "FORBIDDEN"
  )
}

function visibleBlock(
  workspaceId: string,
  toolKey: string,
  installationId?: string
): Prisma.BlockWhereInput {
  return {
    workspaceId,
    status: "ACTIVE",
    archivedAt: null,
    allowAgentAccess: true,
    ...(installationId ? { originToolInstallationId: installationId } : {}),
    originToolInstallation: {
      workspaceId,
      status: "ACTIVE",
      toolDefinition: { key: toolKey, enabled: true },
    },
  }
}

/** Existence predicates validate the complete typed path without loading a syllabus tree. */
export function agentStudyBlockWhere(
  workspaceId: string,
  kind: StudyKind,
  installationId?: string,
  requireAncestry = true
): Prisma.BlockWhereInput {
  const details: Prisma.BlockWhereInput =
    kind === "exam"
      ? { examDetails: { isNot: null } }
      : kind === "subject"
        ? { subjectDetails: { isNot: null } }
        : kind === "chapter"
          ? { chapterDetails: { isNot: null } }
          : { topicDetails: { isNot: null } }
  const parent: Partial<Record<StudyKind, [StudyKind, string]>> = {
    subject: ["exam", "exam-prep.exam-has-subject"],
    chapter: ["subject", "exam-prep.subject-has-chapter"],
    topic: ["chapter", "exam-prep.chapter-has-topic"],
  }
  const edge = parent[kind]
  return {
    ...visibleBlock(workspaceId, "core.exam-prep", installationId),
    blockType: { key: `exam-prep.${kind}` },
    ...details,
    ...(requireAncestry && edge
      ? {
          incomingRelations: {
            some: {
              workspaceId,
              relationType: { key: edge[1] },
              fromBlock: agentStudyBlockWhere(
                workspaceId,
                edge[0],
                installationId
              ),
            },
          },
        }
      : {}),
  }
}

function referenceWhere(
  scope: Omit<ActionScope, "input">,
  kind: ReferenceKind
) {
  const installationId =
    scope.toolKey === "core.exam-prep" ? scope.installationId : undefined
  if (kind === "assessment") {
    return {
      ...visibleBlock(
        scope.workspaceId,
        "core.mock-tests",
        scope.installationId
      ),
      blockType: { key: "mock-tests.assessment" },
      assessmentDetails: { isNot: null },
    } satisfies Prisma.BlockWhereInput
  }
  if (kind === "study") {
    return {
      OR: studyKinds.map((type) =>
        agentStudyBlockWhere(scope.workspaceId, type, installationId)
      ),
    } satisfies Prisma.BlockWhereInput
  }
  if (kind === "detached-subject") {
    return agentStudyBlockWhere(
      scope.workspaceId,
      "subject",
      installationId,
      false
    )
  }
  // Attaching a detached shared subject establishes its first exam path.
  return agentStudyBlockWhere(
    scope.workspaceId,
    kind,
    installationId,
    !(scope.actionKey === "exam.attach-subject" && kind === "subject")
  )
}

async function assertReferences(
  db: Pick<PrismaClient, "block">,
  scope: Omit<ActionScope, "input">,
  references: Map<string, ReferenceKind>
) {
  if (!references.size) return
  if (references.size > maxReferences) denied()
  const grouped = new Map<ReferenceKind, string[]>()
  for (const [id, kind] of references) {
    const ids = grouped.get(kind) ?? []
    ids.push(id)
    grouped.set(kind, ids)
  }
  const rows = await db.block.findMany({
    where: {
      OR: [...grouped].map(([kind, ids]) => ({
        id: { in: ids },
        ...referenceWhere(scope, kind),
      })),
    },
    take: references.size,
    select: { id: true },
  })
  const found = new Set(rows.map((row) => row.id))
  if ([...references.keys()].some((id) => !found.has(id))) denied()
}

/** Used before returning cached creation/update output after current authorization. */
export async function assertAgentResultBlockAccess(
  db: Pick<PrismaClient, "block">,
  scope: Omit<ActionScope, "input">,
  blockIds: readonly string[]
) {
  const kind = scope.toolKey === "core.exam-prep" ? "study" : "assessment"
  await assertReferences(db, scope, new Map(blockIds.map((id) => [id, kind])))
}

/** Authenticated grants are necessary but do not override a block's agent privacy flag. */
export async function assertAgentActionAccess(
  db: AgentActionAccessDatabase,
  scope: ActionScope,
  principal: ToolExecutionPrincipal
) {
  const actionInput = scope.input as Record<string, unknown> | null
  const communityStart =
    scope.toolKey === "core.mock-tests" &&
    scope.actionKey === "attempt.create" &&
    actionInput?.community === true
  if (communityStart) {
    const source = typeof actionInput.assessmentId === "string" &&
      await db.assessment.findFirst({
        where: {
          ...sharedPaperWhere,
          blockId: actionInput.assessmentId,
          ...(principal.invocationSource !== "web" ? { block: sharedPaperAgentBlockWhere } : {}),
        },
        select: { blockId: true },
      })
    if (!source) {
      if (principal.invocationSource !== "web") denied()
      throw new ToolActionExecutionError(
        "This assessment is not available to take.",
        "NOT_AVAILABLE"
      )
    }
  }
  if (
    principal.invocationSource === "web" ||
    !["core.exam-prep", "core.mock-tests"].includes(scope.toolKey)
  )
    return
  if (
    !scope.input ||
    typeof scope.input !== "object" ||
    Array.isArray(scope.input)
  )
    denied()
  const values = scope.input as Record<string, unknown>
  const references = new Map<string, ReferenceKind>()
  const add = (id: unknown, kind: ReferenceKind) => {
    if (typeof id !== "string") return
    const previous = references.get(id)
    if (!previous || previous === kind) {
      references.set(id, kind)
      return
    }
    if (
      previous === "detached-subject" &&
      (kind === "subject" || kind === "study")
    ) {
      references.set(id, kind)
      return
    }
    if (
      (previous === "subject" || previous === "study") &&
      kind === "detached-subject"
    ) {
      return
    }
    if (previous === "study" && kind !== "assessment") {
      references.set(id, kind)
      return
    }
    if (kind === "study" && previous !== "assessment") {
      return
    }
    denied()
  }
  const fields: Record<string, ReferenceKind> = {
    examId: "exam",
    subjectId: "subject",
    chapterId: "chapter",
    topicId: "topic",
    examBlockId: "study",
    contextBlockId: "study",
    assessmentId: "assessment",
  }
  for (const [key, kind] of Object.entries(fields)) {
    if (
      key !== "assessmentId" ||
      (!communityStart && scope.actionKey !== "attempt.list")
    )
      add(values[key], kind)
  }
  for (const [key, kind] of Object.entries({
    subjectIds: "subject",
    chapterIds: "chapter",
    targetChapterIds: "chapter",
    topicIds: "topic",
    blockIds: "study",
  } as const)) {
    if (Array.isArray(values[key]))
      for (const id of values[key]) add(id, kind)
  }
  if (values.filters && typeof values.filters === "object" && !Array.isArray(values.filters)) {
    const filterBlockIds = (values.filters as Record<string, unknown>).blockIds
    if (Array.isArray(filterBlockIds)) {
      for (const id of filterBlockIds) add(id, "study")
    }
  }
  if (Array.isArray(values.targets)) {
    for (const target of values.targets) {
      if (target && typeof target === "object") add(target.blockId, "study")
    }
  }
  if (Array.isArray(values.items)) {
    for (const item of values.items) {
      if (!item || typeof item !== "object") continue
      const record = item as Record<string, unknown>
      if (Array.isArray(record.targets)) {
        for (const target of record.targets) {
          if (target && typeof target === "object") {
            add((target as Record<string, unknown>).blockId, "study")
          }
        }
      }
      if (record.newQuestion && typeof record.newQuestion === "object") {
        const nestedTargets = (record.newQuestion as Record<string, unknown>)
          .targets
        if (Array.isArray(nestedTargets)) {
          for (const target of nestedTargets) {
            if (target && typeof target === "object") {
              add((target as Record<string, unknown>).blockId, "study")
            }
          }
        }
      }
    }
  }
  if (
    scope.toolKey === "core.mock-tests" &&
    Array.isArray(values.operations)
  ) {
    for (const op of values.operations) {
      if (!op || typeof op !== "object") continue
      const question = (op as Record<string, unknown>).question
      if (question && typeof question === "object") {
        const nestedTargets = (question as Record<string, unknown>).targets
        if (Array.isArray(nestedTargets)) {
          for (const target of nestedTargets) {
            if (target && typeof target === "object") {
              add((target as Record<string, unknown>).blockId, "study")
            }
          }
        }
      }
    }
  }
  let hasInvalidSyllabusRef = false
  if (
    scope.toolKey === "core.exam-prep" &&
    scope.actionKey === "syllabus.apply"
  ) {
    if (Array.isArray(values.expectedRevisions)) {
      for (const entry of values.expectedRevisions) {
        if (entry && typeof entry === "object" && !Array.isArray(entry)) {
          add((entry as Record<string, unknown>).blockId, "study")
        }
      }
    }
    if (Array.isArray(values.operations)) {
      const attachedInBatch = new Set<string>()
      const createdChapterKeys = new Set<string>()
      const createdTopicKeys = new Set<string>()
      for (const rawOp of values.operations) {
        if (!rawOp || typeof rawOp !== "object" || Array.isArray(rawOp)) {
          continue
        }
        const op = rawOp as Record<string, unknown>
        switch (op.op) {
          case "attach-subject": {
            if (typeof op.subjectId === "string") {
              add(op.subjectId, "detached-subject")
              attachedInBatch.add(op.subjectId)
            }
            break
          }
          case "create-chapter": {
            if (typeof op.subjectId === "string") {
              add(
                op.subjectId,
                attachedInBatch.has(op.subjectId)
                  ? "detached-subject"
                  : "subject"
              )
            }
            if (
              typeof op.clientKey === "string" &&
              !UUID_REGEX.test(op.clientKey)
            ) {
              createdChapterKeys.add(op.clientKey)
            }
            break
          }
          case "update-chapter": {
            add(op.chapterId, "chapter")
            break
          }
          case "create-topic": {
            add(op.chapterId, "chapter")
            if (
              typeof op.chapterKey === "string" &&
              !createdChapterKeys.has(op.chapterKey)
            ) {
              hasInvalidSyllabusRef = true
            }
            if (
              typeof op.clientKey === "string" &&
              !UUID_REGEX.test(op.clientKey)
            ) {
              createdTopicKeys.add(op.clientKey)
            }
            break
          }
          case "update-topic": {
            add(op.topicId, "topic")
            break
          }
          case "reorder-chapters": {
            if (typeof op.subjectId === "string") {
              add(
                op.subjectId,
                attachedInBatch.has(op.subjectId)
                  ? "detached-subject"
                  : "subject"
              )
            }
            if (Array.isArray(op.chapterRefs)) {
              for (const ref of op.chapterRefs) {
                if (typeof ref === "string" && !createdChapterKeys.has(ref)) {
                  if (UUID_REGEX.test(ref)) {
                    add(ref, "chapter")
                  } else {
                    hasInvalidSyllabusRef = true
                  }
                }
              }
            }
            break
          }
          case "reorder-topics": {
            add(op.chapterId, "chapter")
            if (
              typeof op.chapterKey === "string" &&
              !createdChapterKeys.has(op.chapterKey)
            ) {
              hasInvalidSyllabusRef = true
            }
            if (Array.isArray(op.topicRefs)) {
              for (const ref of op.topicRefs) {
                if (typeof ref === "string" && !createdTopicKeys.has(ref)) {
                  if (UUID_REGEX.test(ref)) {
                    add(ref, "topic")
                  } else {
                    hasInvalidSyllabusRef = true
                  }
                }
              }
            }
            break
          }
          case "reorder-subjects": {
            if (Array.isArray(op.subjectIds)) {
              for (const id of op.subjectIds) {
                if (typeof id === "string") {
                  add(
                    id,
                    attachedInBatch.has(id) ? "detached-subject" : "subject"
                  )
                }
              }
            }
            break
          }
        }
      }
    }
  }
  if (
    scope.toolKey === "core.exam-prep" &&
    scope.actionKey === "progress.apply" &&
    Array.isArray(values.updates)
  ) {
    for (const item of values.updates) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        add((item as Record<string, unknown>).topicId, "topic")
      }
    }
  }

  const { workspaceId, installationId } = scope
  const userId = principal.actorId
  const [scheduled, record, attempt] = await Promise.all([
    typeof values.scheduledTestId === "string"
      ? db.scheduledTest.findFirst({
          where: {
            id: values.scheduledTestId,
            workspaceId,
            installationId,
            userId,
          },
          select: {
            examId: true,
            subjectId: true,
            chapters: { take: 101, select: { chapterId: true } },
          },
        })
      : null,
    typeof values.testRecordId === "string"
      ? db.testRecord.findFirst({
          where: { id: values.testRecordId, workspaceId, userId },
          select: {
            examId: true,
            subjectId: true,
            chapterId: true,
            targetChapters: { take: 101, select: { chapterId: true } },
          },
        })
      : null,
    typeof values.attemptId === "string"
      ? db.attempt.findFirst({
          where: { id: values.attemptId, workspaceId, userId },
          select: {
            assessmentId: true,
            assessment: { select: { workspaceId: true } },
          },
        })
      : null,
  ])
  if (
    (values.scheduledTestId && !scheduled) ||
    (values.testRecordId && !record) ||
    (values.attemptId && !attempt)
  )
    denied()
  if (scheduled) {
    if (scheduled.chapters.length > 100) denied()
    add(scheduled.examId, "exam")
    add(scheduled.subjectId, "subject")
    for (const chapter of scheduled.chapters) add(chapter.chapterId, "chapter")
  }
  if (record) {
    if (record.targetChapters.length > 100) denied()
    add(record.examId, "exam")
    add(record.subjectId, "subject")
    add(record.chapterId, "chapter")
    for (const chapter of record.targetChapters)
      add(chapter.chapterId, "chapter")
  }
  const sharedAttempt =
    attempt?.assessment && attempt.assessment.workspaceId !== workspaceId
  if (attempt && sharedAttempt) {
    const source = await db.assessment.findFirst({
      where: {
        blockId: attempt.assessmentId,
        workspace: { archivedAt: null },
        block: sharedPaperAgentBlockWhere,
      },
      select: { blockId: true },
    })
    if (!source) denied()
  } else if (attempt) add(attempt.assessmentId, "assessment")
  await assertReferences(db, scope, references)
  if (hasInvalidSyllabusRef) {
    throw new ToolActionExecutionError(
      "Invalid or unknown temporary reference key in syllabus.apply.",
      "INVALID_INPUT"
    )
  }

  if (
    scope.toolKey === "core.exam-prep" &&
    ((scope.actionKey === "test-record.create" &&
      (typeof values.examId !== "string" ||
        typeof values.subjectId !== "string")) ||
      (scope.actionKey === "test-record.update" &&
        typeof values.testRecordId !== "string"))
  ) {
    denied()
  }

  if (
    scope.toolKey === "core.mock-tests" &&
    (scope.actionKey === "assessment.publish-private" ||
      scope.actionKey === "assessment.publish-workspace" ||
      scope.actionKey === "assessment.get-launch-url") &&
    typeof values.assessmentId !== "string"
  ) {
    denied()
  }

  // Cascading syllabus removal must not be a way around a descendant's flag.
  if (
    scope.actionKey === "exam.delete" ||
    scope.actionKey === "subject.delete" ||
    scope.actionKey === "chapter.delete"
  ) {
    const parentEdge = (
      relation: string,
      fromBlock: Prisma.BlockWhereInput
    ): Prisma.BlockWhereInput => ({
      incomingRelations: {
        some: { workspaceId, relationType: { key: relation }, fromBlock },
      },
    })
    const subject = parentEdge("exam-prep.exam-has-subject", {
      id: String(values.examId),
      workspaceId,
    })
    const chapter = parentEdge("exam-prep.subject-has-chapter", {
      workspaceId,
      ...subject,
    })
    const topic = parentEdge("exam-prep.chapter-has-topic", {
      workspaceId,
      ...chapter,
    })
    const subjectChapter = parentEdge("exam-prep.subject-has-chapter", {
      id: String(values.subjectId),
      workspaceId,
    })
    const subjectTopic = parentEdge("exam-prep.chapter-has-topic", {
      workspaceId,
      ...subjectChapter,
    })
    const descendant =
      scope.actionKey === "exam.delete"
        ? { OR: [subject, chapter, topic] }
        : scope.actionKey === "subject.delete"
          ? { OR: [subjectChapter, subjectTopic] }
          : parentEdge("exam-prep.chapter-has-topic", {
              id: String(values.chapterId),
              workspaceId,
            })
    const hiddenDescendant = await db.block.findFirst({
      where: { workspaceId, allowAgentAccess: false, ...descendant },
      select: { id: true },
    })
    if (hiddenDescendant) denied()
  }

  if (
    scope.actionKey === "assessment.clone" &&
    typeof values.sourceAssessmentId === "string"
  ) {
    const source = await db.assessment.findFirst({
      where: {
        blockId: values.sourceAssessmentId,
        workspace: { archivedAt: null },
        block: {
          status: "ACTIVE",
          archivedAt: null,
          allowAgentAccess: true,
          originToolInstallation: {
            status: "ACTIVE",
            toolDefinition: { key: "core.mock-tests", enabled: true },
          },
        },
      },
      select: {
        workspaceId: true,
        status: true,
        blueprint: true,
        examBlockId: true,
      },
    })
    if (!source) denied()
    const blueprint = source.blueprint as Record<string, unknown> | null
    if (source.workspaceId !== workspaceId) {
      if (
        source.status !== "PUBLISHED" ||
        !["public", "unlisted"].includes(String(blueprint?.visibility)) ||
        blueprint?.allowCloning === false
      )
        denied()
    } else if (source.examBlockId) {
      await assertReferences(
        db,
        scope,
        new Map([[source.examBlockId, "study"]])
      )
    }
  }

  // Agent submission writes study evidence as well as grading the attempt.
  if (scope.actionKey === "attempt.submit" && attempt && !sharedAttempt) {
    const hiddenTarget = await db.questionTarget.findFirst({
      where: {
        question: {
          assessments: {
            some: { assessmentId: attempt.assessmentId, workspaceId },
          },
        },
        NOT: { block: referenceWhere(scope, "study") },
      },
      select: { blockId: true },
    })
    if (hiddenTarget) denied()
  }
}
