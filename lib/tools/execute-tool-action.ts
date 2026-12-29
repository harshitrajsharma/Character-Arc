import "server-only"

import { z } from "zod"
import type { Prisma } from "@/generated/prisma/client"
import { runActionTransaction } from "./action-transaction"

import { requireVerifiedClaims } from "@/lib/auth/session"
import { withAssessmentAdmission } from "./mock-tests/attempt-admission"
import { prisma } from "@/lib/prisma"
import { resolveToolActionStrict, validateActionInput } from "@/lib/tools/action-contract"
import {
  type ToolActionResult,
  type ToolExecutionPrincipal,
  type ToolManifest,
} from "@/lib/tools/contracts"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import { evaluateToolAccess, resolveInstalledRelease, type AccessPrincipal } from "./effective-access"
import {
  evaluateStoredDeveloperKeyPolicy,
  evaluateStoredOAuthPolicy,
} from "@/lib/mcp/credential-policy"
import { getFirstPartyToolManifest, getTrustedToolRelease } from "@/lib/tools/registry"
import { createAgentReadExecutor } from "@/lib/tools/agent-read-handlers"
import {
  assertAgentActionAccess,
  assertAgentResultBlockAccess,
} from "@/lib/tools/agent-action-access"
import { executeLegacyAgentWithReplay } from "@/lib/tools/agent-legacy-replay"
import {
  executeCreateArc,
  createArcUpdateExecutor,
  createArcContentExecutor,
} from "./goals-paths-handlers"
import {
  createExamPrepSyllabusItemExecutor,
  executeExamPrepCreateExam,
  executeExamPrepUpdateExam,
  executeExamPrepExamUpdateSettings,
  executeExamPrepDeleteExam,
  executeExamPrepCreateSubject,
  executeExamPrepUpdateSubject,
  executeExamPrepDeleteSubject,
  createExamPrepExamSubjectExecutor,
  executeExamPrepCreateChapter,
  executeExamPrepCreateTopic,
  executeExamPrepReorderChapters,
  executeExamPrepReorderSubjects,
  executeExamPrepReorderTopics,
  executeExamPrepTopicRecordPractice,
  executeExamPrepTopicRecordRevision,
  executeExamPrepTopicRecordTest,
  executeExamPrepTopicSetProgress,
  executeExamPrepTopicSetLearning,
  executeExamPrepSubjectUpdateSettings,
  executeExamPrepTestRecordCreate,
  executeExamPrepTestRecordUpdate,
  executeExamPrepTestRecordDelete,
  executeExamPrepGetSubjectRecommendations,
  executeExamPrepGetSubjectRecommendationsV2,
  executeExamPrepSyllabusApply,
  executeExamPrepProgressApply,
} from "./exam-prep-handlers"
import {
  executeExamPrepScheduledTestCancel,
  executeExamPrepScheduledTestComplete,
  executeExamPrepScheduledTestCreate,
  executeExamPrepScheduledTestDelete,
  executeExamPrepScheduledTestReopen,
  executeExamPrepScheduledTestRestore,
  executeExamPrepScheduledTestUpdate,
} from "./exam-prep-scheduled-test-handlers"
import {
  executeMockTestsAssessmentAddQuestions,
  executeMockTestsAssessmentApplyPaperChanges,
  executeMockTestsAssessmentClone,
  executeMockTestsAssessmentCreate,
  executeMockTestsAssessmentCreateQuestion,
  executeMockTestsAssessmentCreateV2,
  executeMockTestsAssessmentCreateWithQuestions,
  executeMockTestsAssessmentDelete,
  executeMockTestsAssessmentGetDetail,
  executeMockTestsAssessmentGetLaunchUrl,
  executeMockTestsAssessmentGetQuestions,
  executeMockTestsAssessmentGetWeakTopics,
  executeMockTestsAssessmentPublish,
  executeMockTestsAssessmentPublishPrivate,
  executeMockTestsAssessmentPublishWorkspace,
  executeMockTestsAssessmentRemoveQuestion,
  executeMockTestsAssessmentRename,
  executeMockTestsAssessmentReorderQuestions,
  executeMockTestsAssessmentUpdate,
  executeMockTestsAssessmentUpdateV2,
  executeMockTestsAssessmentValidate,
  executeMockTestsAttemptAbandon,
  executeMockTestsAttemptCreate,
  executeMockTestsAttemptGetAnalysis,
  executeMockTestsAttemptRecordAnswer,
  executeMockTestsAttemptRecordAnswers,
  executeMockTestsAttemptSubmit,
  executeMockTestsPracticeCreateSession,
  executeMockTestsPracticeQuery,
  executeMockTestsQuestionCreate,
  executeMockTestsQuestionCreateBatch,
  executeMockTestsQuestionDelete,
  executeMockTestsQuestionUpdate,
} from "./mock-tests-handlers"

const executeInputSchema = z.object({
  workspaceId: z.uuid(),
  installationId: z.uuid(),
  toolKey: z.string().min(3).max(120),
  actionKey: z.string().min(3).max(120),
  idempotencyKey: z.string().min(1).max(128),
  input: z.unknown(),
  expectedManifestVersion: z.string().optional(),
})

export type ExecuteToolActionInput = z.input<typeof executeInputSchema> & {
  /** Set by the dispatcher after authorization. Never trusted as request input. */
  authorizedReleaseId?: string
  authorizeTransaction?: (tx: Prisma.TransactionClient) => Promise<void>
}

export { ToolActionExecutionError }

type HandlerBinding = Readonly<{
  handlerVersion: string
  execute: (
    input: ExecuteToolActionInput,
    principal: ToolExecutionPrincipal,
    handlerVersion: string
  ) => Promise<ToolActionResult>
}>

const handlers = new Map<string, HandlerBinding>([
  [
    "core.goals-paths@1.0.0:arc.create",
    {
      handlerVersion: "goals-paths.arc.create.v3.1",
      execute: executeCreateArc,
    },
  ],
  [
    "core.goals-paths@1.0.0:arc.check-in",
    {
      handlerVersion: "goals-paths.arc.check-in.v1",
      execute: createArcUpdateExecutor("arc.check-in"),
    },
  ],
  [
    "core.goals-paths@1.0.0:arc.set-status",
    {
      handlerVersion: "goals-paths.arc.set-status.v1",
      execute: createArcUpdateExecutor("arc.set-status"),
    },
  ],
  [
    "core.goals-paths@1.0.0:arc.update",
    {
      handlerVersion: "goals-paths.arc.update.v1",
      execute: createArcContentExecutor("arc.update"),
    },
  ],
  [
    "core.goals-paths@1.0.0:arc.delete",
    {
      handlerVersion: "goals-paths.arc.delete.v1",
      execute: createArcContentExecutor("arc.delete"),
    },
  ],
  [
    "core.exam-prep@1.12.0:exam.create",
    {
      handlerVersion: "exam-prep.exam.create.v2",
      execute: executeExamPrepCreateExam,
    },
  ],
  [
    "core.exam-prep@1.12.0:exam.update",
    {
      handlerVersion: "exam-prep.exam.update.v2",
      execute: executeExamPrepUpdateExam,
    },
  ],
  [
    "core.exam-prep@1.12.0:exam.update-settings",
    {
      handlerVersion: "exam-prep.exam.update-settings.v5",
      execute: executeExamPrepExamUpdateSettings,
    },
  ],
  [
    "core.exam-prep@1.12.0:exam.delete",
    {
      handlerVersion: "exam-prep.exam.delete.v1",
      execute: executeExamPrepDeleteExam,
    },
  ],
  [
    "core.exam-prep@1.12.0:subject.create",
    {
      handlerVersion: "exam-prep.subject.create.v1",
      execute: executeExamPrepCreateSubject,
    },
  ],
  [
    "core.exam-prep@1.12.0:exam.attach-subject",
    {
      handlerVersion: "exam-prep.exam.attach-subject.v1",
      execute: createExamPrepExamSubjectExecutor("attach"),
    },
  ],
  [
    "core.exam-prep@1.12.0:exam.detach-subject",
    {
      handlerVersion: "exam-prep.exam.detach-subject.v1",
      execute: createExamPrepExamSubjectExecutor("detach"),
    },
  ],
  [
    "core.exam-prep@1.12.0:chapter.create",
    {
      handlerVersion: "exam-prep.chapter.create.v1",
      execute: executeExamPrepCreateChapter,
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.create",
    {
      handlerVersion: "exam-prep.topic.create.v1",
      execute: executeExamPrepCreateTopic,
    },
  ],
  [
    "core.exam-prep@1.12.0:chapter.update",
    {
      handlerVersion: "exam-prep.chapter.update.v1",
      execute: createExamPrepSyllabusItemExecutor("chapter", "update"),
    },
  ],
  [
    "core.exam-prep@1.12.0:chapter.delete",
    {
      handlerVersion: "exam-prep.chapter.delete.v1",
      execute: createExamPrepSyllabusItemExecutor("chapter", "delete"),
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.update",
    {
      handlerVersion: "exam-prep.topic.update.v1",
      execute: createExamPrepSyllabusItemExecutor("topic", "update"),
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.delete",
    {
      handlerVersion: "exam-prep.topic.delete.v1",
      execute: createExamPrepSyllabusItemExecutor("topic", "delete"),
    },
  ],
  [
    "core.exam-prep@1.12.0:exam.reorder-subjects",
    {
      handlerVersion: "exam-prep.exam.reorder-subjects.v1",
      execute: executeExamPrepReorderSubjects,
    },
  ],
  [
    "core.exam-prep@1.12.0:chapter.reorder",
    {
      handlerVersion: "exam-prep.chapter.reorder.v1",
      execute: executeExamPrepReorderChapters,
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.reorder",
    {
      handlerVersion: "exam-prep.topic.reorder.v1",
      execute: executeExamPrepReorderTopics,
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.set-learning",
    {
      handlerVersion: "exam-prep.topic.set-learning.v1",
      execute: executeExamPrepTopicSetLearning,
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.set-progress",
    {
      handlerVersion: "exam-prep.topic.set-progress.v1",
      execute: executeExamPrepTopicSetProgress,
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.record-revision",
    {
      handlerVersion: "exam-prep.topic.record-revision.v1",
      execute: executeExamPrepTopicRecordRevision,
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.record-practice",
    {
      handlerVersion: "exam-prep.topic.record-practice.v1",
      execute: executeExamPrepTopicRecordPractice,
    },
  ],
  [
    "core.exam-prep@1.12.0:topic.record-test",
    {
      handlerVersion: "exam-prep.topic.record-test.v1",
      execute: executeExamPrepTopicRecordTest,
    },
  ],
  [
    "core.exam-prep@1.12.0:subject.update-settings",
    {
      handlerVersion: "exam-prep.subject.update-settings.v1",
      execute: executeExamPrepSubjectUpdateSettings,
    },
  ],
  [
    "core.exam-prep@1.12.0:scheduled-test.create",
    {
      handlerVersion: "exam-prep.scheduled-test.create.v1",
      execute: executeExamPrepScheduledTestCreate,
    },
  ],
  [
    "core.exam-prep@1.12.0:scheduled-test.update",
    {
      handlerVersion: "exam-prep.scheduled-test.update.v1",
      execute: executeExamPrepScheduledTestUpdate,
    },
  ],
  [
    "core.exam-prep@1.12.0:scheduled-test.cancel",
    {
      handlerVersion: "exam-prep.scheduled-test.cancel.v1",
      execute: executeExamPrepScheduledTestCancel,
    },
  ],
  [
    "core.exam-prep@1.12.0:scheduled-test.restore",
    {
      handlerVersion: "exam-prep.scheduled-test.restore.v1",
      execute: executeExamPrepScheduledTestRestore,
    },
  ],
  [
    "core.exam-prep@1.12.0:scheduled-test.complete",
    {
      handlerVersion: "exam-prep.scheduled-test.complete.v1",
      execute: executeExamPrepScheduledTestComplete,
    },
  ],
  [
    "core.exam-prep@1.12.0:scheduled-test.reopen",
    {
      handlerVersion: "exam-prep.scheduled-test.reopen.v1",
      execute: executeExamPrepScheduledTestReopen,
    },
  ],
  [
    "core.exam-prep@1.12.0:scheduled-test.delete",
    {
      handlerVersion: "exam-prep.scheduled-test.delete.v1",
      execute: executeExamPrepScheduledTestDelete,
    },
  ],
  [
    "core.exam-prep@1.12.0:test-record.create",
    {
      handlerVersion: "exam-prep.test-record.create.v1",
      execute: executeExamPrepTestRecordCreate,
    },
  ],
  [
    "core.exam-prep@1.12.0:test-record.update",
    {
      handlerVersion: "exam-prep.test-record.update.v1",
      execute: executeExamPrepTestRecordUpdate,
    },
  ],
  [
    "core.exam-prep@1.12.0:test-record.delete",
    {
      handlerVersion: "exam-prep.test-record.delete.v1",
      execute: executeExamPrepTestRecordDelete,
    },
  ],
  [
    "core.exam-prep@1.12.0:exam.get-subject-recommendations",
    {
      handlerVersion: "exam-prep.exam.get-subject-recommendations.v1",
      execute: executeExamPrepGetSubjectRecommendations,
    },
  ],
  [
    "core.mock-tests@1.4.0:question.create",
    {
      handlerVersion: "mock-tests.question.create.v1",
      execute: executeMockTestsQuestionCreate.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:question.update",
    {
      handlerVersion: "mock-tests.question.update.v1",
      execute: executeMockTestsQuestionUpdate.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:question.delete",
    {
      handlerVersion: "mock-tests.question.delete.v1",
      execute: executeMockTestsQuestionDelete.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:assessment.get-questions",
    {
      handlerVersion: "mock-tests.assessment.get-questions.v1",
      execute: executeMockTestsAssessmentGetQuestions.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:assessment.create",
    {
      handlerVersion: "mock-tests.assessment.create.v1",
      execute: executeMockTestsAssessmentCreate.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:assessment.update",
    {
      handlerVersion: "mock-tests.assessment.update.v1",
      execute: executeMockTestsAssessmentUpdate.execute,
    },
  ],
  ["core.mock-tests@1.4.0:assessment.rename", executeMockTestsAssessmentRename],
  ["core.mock-tests@1.4.0:assessment.delete", executeMockTestsAssessmentDelete],
  [
    "core.mock-tests@1.4.0:assessment.create-question",
    executeMockTestsAssessmentCreateQuestion,
  ],
  [
    "core.mock-tests@1.4.0:assessment.add-questions",
    {
      handlerVersion: "mock-tests.assessment.add-questions.v1",
      execute: executeMockTestsAssessmentAddQuestions.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:assessment.remove-question",
    {
      handlerVersion: "mock-tests.assessment.remove-question.v1",
      execute: executeMockTestsAssessmentRemoveQuestion.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:assessment.reorder-questions",
    {
      handlerVersion: "mock-tests.assessment.reorder-questions.v1",
      execute: executeMockTestsAssessmentReorderQuestions.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:assessment.publish",
    {
      handlerVersion: "mock-tests.assessment.publish.v1",
      execute: executeMockTestsAssessmentPublish.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:assessment.clone",
    {
      handlerVersion: "mock-tests.assessment.clone.v1",
      execute: executeMockTestsAssessmentClone.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:attempt.create",
    {
      handlerVersion: "mock-tests.attempt.create.v1",
      execute: executeMockTestsAttemptCreate.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:attempt.record-answer",
    {
      handlerVersion: "mock-tests.attempt.record-answer.v1",
      execute: executeMockTestsAttemptRecordAnswer.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:attempt.record-answers",
    executeMockTestsAttemptRecordAnswers,
  ],
  [
    "core.mock-tests@1.4.0:attempt.submit",
    {
      handlerVersion: "mock-tests.attempt.submit.v1",
      execute: executeMockTestsAttemptSubmit.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:attempt.abandon",
    {
      handlerVersion: "mock-tests.attempt.abandon.v1",
      execute: executeMockTestsAttemptAbandon.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:attempt.get-analysis",
    {
      handlerVersion: "mock-tests.attempt.get-analysis.v1",
      execute: executeMockTestsAttemptGetAnalysis.execute,
    },
  ],
  [
    "core.mock-tests@1.4.0:assessment.get-weak-topics",
    {
      handlerVersion: "mock-tests.assessment.get-weak-topics.v1",
      execute: executeMockTestsAssessmentGetWeakTopics.execute,
    },
  ],
])

for (const actionKey of [
  "exam.list",
  "subject.list",
  "subject.get-context",
  "exam.get-context",
  "exam.get-weak-topics",
  "subject.get-progress",
] as const) {
  handlers.set(`core.exam-prep@1.12.0:${actionKey}`, {
    handlerVersion: `exam-prep.${actionKey}.v1`,
    execute: createAgentReadExecutor(actionKey),
  })
}
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.exam-prep@1.12.0:")) {
    const actionKey = key.slice("core.exam-prep@1.12.0:".length)
    handlers.set(`core.exam-prep@1.13.0:${actionKey}`, binding)
  }
}
handlers.set("core.exam-prep@1.13.0:syllabus.apply", {
  handlerVersion: "exam-prep.syllabus.apply.v1",
  execute: executeExamPrepSyllabusApply,
})
handlers.set("core.exam-prep@1.13.0:progress.apply", {
  handlerVersion: "exam-prep.progress.apply.v1",
  execute: executeExamPrepProgressApply,
})
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.exam-prep@1.13.0:")) {
    const actionKey = key.slice("core.exam-prep@1.13.0:".length)
    handlers.set(`core.exam-prep@1.14.0:${actionKey}`, binding)
  }
}
handlers.set("core.exam-prep@1.14.0:exam.get-subject-recommendations", {
  handlerVersion: "exam-prep.exam.get-subject-recommendations.v2",
  execute: executeExamPrepGetSubjectRecommendationsV2,
})
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.exam-prep@1.14.0:")) {
    const actionKey = key.slice("core.exam-prep@1.14.0:".length)
    handlers.set(`core.exam-prep@1.15.0:${actionKey}`, binding)
  }
}
for (const [actionKey, prefix] of [
  ["study.query", "exam-prep"],
  ["study.create", "exam-prep"],
  ["study.update", "exam-prep"],
  ["scheduled-test.manage", "exam-prep"],
  ["test-record.manage", "exam-prep"],
  ["study.delete", "exam-prep"],
] as const) {
  handlers.set(`core.exam-prep@1.15.0:${actionKey}`, {
    handlerVersion: `${prefix}.${actionKey}.v1`,
    execute: () => {
      throw new ToolActionExecutionError(
        "Consolidated action must execute through dispatch.",
        "HANDLER_MISSING"
      )
    },
  })
}
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.exam-prep@1.15.0:")) {
    const actionKey = key.slice("core.exam-prep@1.15.0:".length)
    handlers.set(`core.exam-prep@1.16.0:${actionKey}`, binding)
  }
}
handlers.set("core.exam-prep@1.16.0:subject.update", {
  handlerVersion: "exam-prep.subject.update.v1",
  execute: executeExamPrepUpdateSubject,
})
handlers.set("core.exam-prep@1.16.0:subject.delete", {
  handlerVersion: "exam-prep.subject.delete.v1",
  execute: executeExamPrepDeleteSubject,
})
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.exam-prep@1.16.0:")) {
    const actionKey = key.slice("core.exam-prep@1.16.0:".length)
    handlers.set(`core.exam-prep@1.17.0:${actionKey}`, binding)
  }
}
for (const actionKey of [
  "assessment.list",
  "question.list",
  "attempt.list",
] as const) {
  handlers.set(`core.mock-tests@1.4.0:${actionKey}`, {
    handlerVersion: `mock-tests.${actionKey}.v1`,
    execute: createAgentReadExecutor(actionKey),
  })
}
for (const actionKey of [
  "question.create",
  "question.update",
  "question.delete",
  "assessment.get-questions",
  "assessment.rename",
  "assessment.delete",
  "assessment.create-question",
  "assessment.add-questions",
  "assessment.remove-question",
  "assessment.reorder-questions",
  "assessment.publish",
  "assessment.clone",
  "attempt.create",
  "attempt.record-answer",
  "attempt.record-answers",
  "attempt.submit",
  "attempt.abandon",
  "attempt.get-analysis",
  "assessment.get-weak-topics",
  "assessment.list",
  "question.list",
  "attempt.list",
] as const) {
  const binding = handlers.get(`core.mock-tests@1.4.0:${actionKey}`)
  if (binding) {
    handlers.set(`core.mock-tests@1.5.0:${actionKey}`, binding)
  }
}
for (const [actionKey, handler] of [
  ["assessment.create", executeMockTestsAssessmentCreateV2],
  ["assessment.update", executeMockTestsAssessmentUpdateV2],
  ["question.create-batch", executeMockTestsQuestionCreateBatch],
  [
    "assessment.create-with-questions",
    executeMockTestsAssessmentCreateWithQuestions,
  ],
  ["assessment.apply-paper-changes", executeMockTestsAssessmentApplyPaperChanges],
  ["assessment.validate", executeMockTestsAssessmentValidate],
] as const) {
  handlers.set(`core.mock-tests@1.5.0:${actionKey}`, {
    handlerVersion: handler.handlerVersion,
    execute: handler.execute,
  })
}
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.mock-tests@1.5.0:")) {
    const actionKey = key.slice("core.mock-tests@1.5.0:".length)
    handlers.set(`core.mock-tests@1.6.0:${actionKey}`, binding)
  }
}
for (const [actionKey, handler] of [
  ["assessment.publish-private", executeMockTestsAssessmentPublishPrivate],
  ["assessment.publish-workspace", executeMockTestsAssessmentPublishWorkspace],
  ["assessment.get-launch-url", executeMockTestsAssessmentGetLaunchUrl],
] as const) {
  handlers.set(`core.mock-tests@1.6.0:${actionKey}`, {
    handlerVersion: handler.handlerVersion,
    execute: handler.execute,
  })
}
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.mock-tests@1.6.0:")) {
    const actionKey = key.slice("core.mock-tests@1.6.0:".length)
    handlers.set(`core.mock-tests@1.7.0:${actionKey}`, binding)
  }
}
for (const actionKey of [
  "assessment.query",
  "attempt.query",
  "assessment.manage-draft",
  "attempt.manage",
  "mock-tests.delete",
] as const) {
  handlers.set(`core.mock-tests@1.7.0:${actionKey}`, {
    handlerVersion: `mock-tests.${actionKey}.v1`,
    execute: () => {
      throw new ToolActionExecutionError(
        "Consolidated action must execute through dispatch.",
        "HANDLER_MISSING"
      )
    },
  })
}
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.mock-tests@1.7.0:")) {
    const actionKey = key.slice("core.mock-tests@1.7.0:".length)
    handlers.set(`core.mock-tests@1.8.0:${actionKey}`, binding)
  }
}
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.mock-tests@1.8.0:")) {
    const actionKey = key.slice("core.mock-tests@1.8.0:".length)
    handlers.set(`core.mock-tests@1.9.0:${actionKey}`, binding)
  }
}
handlers.set("core.mock-tests@1.9.0:assessment.get-detail", {
  handlerVersion: executeMockTestsAssessmentGetDetail.handlerVersion,
  execute: executeMockTestsAssessmentGetDetail.execute,
})
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.mock-tests@1.9.0:")) {
    const actionKey = key.slice("core.mock-tests@1.9.0:".length)
    handlers.set(`core.mock-tests@1.10.0:${actionKey}`, binding)
  }
}
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.mock-tests@1.10.0:")) {
    const actionKey = key.slice("core.mock-tests@1.10.0:".length)
    handlers.set(`core.mock-tests@1.11.0:${actionKey}`, binding)
  }
}
handlers.set("core.mock-tests@1.11.0:practice.create-session", {
  handlerVersion: executeMockTestsPracticeCreateSession.handlerVersion,
  execute: executeMockTestsPracticeCreateSession.execute,
})
handlers.set("core.mock-tests@1.11.0:practice.query", {
  handlerVersion: executeMockTestsPracticeQuery.handlerVersion,
  execute: executeMockTestsPracticeQuery.execute,
})
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.mock-tests@1.11.0:")) {
    const actionKey = key.slice("core.mock-tests@1.11.0:".length)
    handlers.set(`core.mock-tests@1.12.0:${actionKey}`, binding)
  }
}
for (const [key, binding] of [...handlers.entries()]) {
  if (key.startsWith("core.mock-tests@1.12.0:")) {
    const actionKey = key.slice("core.mock-tests@1.12.0:".length)
    handlers.set(`core.mock-tests@1.13.0:${actionKey}`, binding)
  }
}

type ConsolidatedDispatchRoute = {
  discriminator: "view" | "entity" | "target" | "operation"
  targets: Readonly<Record<string, string>>
  injectWorkspaceId?: ReadonlySet<string>
}

const CONSOLIDATED_DISPATCH: Readonly<
  Record<string, ConsolidatedDispatchRoute>
> = {
  "core.exam-prep:study.query": {
    discriminator: "view",
    targets: {
      exam_list: "exam.list",
      exam_context: "exam.get-context",
      exam_weak_topics: "exam.get-weak-topics",
      subject_list: "subject.list",
      subject_context: "subject.get-context",
      subject_progress: "subject.get-progress",
    },
  },
  "core.exam-prep:study.create": {
    discriminator: "entity",
    targets: {
      exam: "exam.create",
      subject: "subject.create",
    },
  },
  "core.exam-prep:study.update": {
    discriminator: "target",
    targets: {
      exam: "exam.update",
      exam_settings: "exam.update-settings",
      subject: "subject.update",
      subject_settings: "subject.update-settings",
      detach_subject: "exam.detach-subject",
    },
  },
  "core.exam-prep:scheduled-test.manage": {
    discriminator: "operation",
    targets: {
      create: "scheduled-test.create",
      update: "scheduled-test.update",
      cancel: "scheduled-test.cancel",
      restore: "scheduled-test.restore",
      complete: "scheduled-test.complete",
      reopen: "scheduled-test.reopen",
    },
  },
  "core.exam-prep:test-record.manage": {
    discriminator: "operation",
    targets: {
      create: "test-record.create",
      update: "test-record.update",
    },
    injectWorkspaceId: new Set(["test-record.create", "test-record.update"]),
  },
  "core.exam-prep:study.delete": {
    discriminator: "entity",
    targets: {
      exam: "exam.delete",
      subject: "subject.delete",
      chapter: "chapter.delete",
      topic: "topic.delete",
      scheduled_test: "scheduled-test.delete",
      test_record: "test-record.delete",
    },
    injectWorkspaceId: new Set(["test-record.delete"]),
  },
  "core.mock-tests:assessment.query": {
    discriminator: "view",
    targets: {
      assessment_list: "assessment.list",
      assessment_detail: "assessment.get-detail",
      questions: "assessment.get-questions",
      launch_url: "assessment.get-launch-url",
      question_list: "question.list",
    },
  },
  "core.mock-tests:attempt.query": {
    discriminator: "view",
    targets: {
      attempt_list: "attempt.list",
      analysis: "attempt.get-analysis",
      weak_topics: "assessment.get-weak-topics",
    },
  },
  "core.mock-tests:assessment.manage-draft": {
    discriminator: "operation",
    targets: {
      rename: "assessment.rename",
      clone: "assessment.clone",
    },
  },
  "core.mock-tests:attempt.manage": {
    discriminator: "operation",
    targets: {
      create: "attempt.create",
      record_answers: "attempt.record-answers",
      submit: "attempt.submit",
    },
  },
  "core.mock-tests:mock-tests.delete": {
    discriminator: "entity",
    targets: {
      assessment: "assessment.delete",
      question: "question.delete",
    },
  },
}

function resolveConsolidatedDispatch(
  manifest: ToolManifest,
  handlerVersion: string,
  input: ExecuteToolActionInput,
  fallbackHandler: HandlerBinding
): {
  actionKey: string
  input: unknown
  handler: HandlerBinding
} {
  const route = CONSOLIDATED_DISPATCH[`${input.toolKey}:${input.actionKey}`]
  if (!route) {
    return {
      actionKey: input.actionKey,
      input: input.input,
      handler: fallbackHandler,
    }
  }
  const raw =
    input.input && typeof input.input === "object" && !Array.isArray(input.input)
      ? (input.input as Record<string, unknown>)
      : {}
  const selector = raw[route.discriminator]
  const targetActionKey =
    typeof selector === "string" ? route.targets[selector] : undefined
  if (!targetActionKey) {
    throw new ToolActionExecutionError(
      `Unsupported ${route.discriminator} for ${input.actionKey}.`,
      "INVALID_INPUT"
    )
  }
  const subInput: Record<string, unknown> = { ...raw }
  delete subInput[route.discriminator]
  if (
    (input.toolKey === "core.exam-prep" &&
      targetActionKey === "subject.get-progress") ||
    (input.toolKey === "core.mock-tests" &&
      targetActionKey === "attempt.get-analysis")
  ) {
    delete subInput.limit
    delete subInput.cursor
  }
  if (
    input.toolKey === "core.exam-prep" &&
    targetActionKey === "exam.get-weak-topics" &&
    (typeof subInput.stage !== "string" || !subInput.stage)
  ) {
    throw new ToolActionExecutionError(
      'stage is required when view is "exam_weak_topics".',
      "INVALID_INPUT"
    )
  }
  if (
    route.injectWorkspaceId?.has(targetActionKey) &&
    subInput.workspaceId === undefined
  ) {
    subInput.workspaceId = input.workspaceId
  }
  const targetAction = resolveToolActionStrict(manifest, targetActionKey)
  const subValidation = validateActionInput(targetAction, subInput)
  if (!subValidation.success) {
    throw new ToolActionExecutionError(
      subValidation.issues[0]?.message ?? "The action input is invalid.",
      "INVALID_INPUT"
    )
  }
  const targetHandler = handlers.get(
    `${input.toolKey}@${handlerVersion}:${targetActionKey}`
  )
  if (!targetHandler) {
    throw new ToolActionExecutionError(
      "This action has no trusted handler in the installed release.",
      "HANDLER_MISSING"
    )
  }
  return {
    actionKey: targetActionKey,
    input: subInput,
    handler: targetHandler,
  }
}

/** Discovery must never advertise a manifest action without a trusted runtime binding. */
export function hasTrustedToolActionHandler(
  toolKey: string,
  actionKey: string,
  version = getFirstPartyToolManifest(toolKey)?.release.version
) {
  const release = version && getTrustedToolRelease(toolKey, version)
  return !!release && handlers.has(`${toolKey}@${release.handlerVersion}:${actionKey}`)
}

type AccessCredentialResolution = Pick<
  AccessPrincipal,
  | "credential"
  | "capabilityGrants"
  | "credentialGrantModel"
  | "credentialRuntimeFloor"
>

async function readCredential(
  db: Prisma.TransactionClient,
  principal: ToolExecutionPrincipal
): Promise<AccessCredentialResolution> {
  if (!principal.credential) return { credential: "member" }
  if (principal.credential.source === "developer-key") {
    const token = await db.mcpToken.findFirst({
      where: {
        id: principal.credential.id,
        workspaceId: principal.workspaceId,
        createdById: principal.actorId,
        revokedAt: null,
      },
      select: {
        id: true,
        grantModel: true,
        capabilityGrants: true,
        minRuntimeFloor: true,
        expiresAt: true,
      },
    })
    if (!token) return { credential: "invalid" }
    const policy = evaluateStoredDeveloperKeyPolicy(token)
    if (!policy.valid) return { credential: "invalid" }
    return {
      credential: policy.credential,
      ...(policy.capabilityGrants !== undefined
        ? { capabilityGrants: policy.capabilityGrants }
        : {}),
      ...(token.grantModel !== undefined
        ? { credentialGrantModel: policy.grantModel }
        : {}),
      ...(token.minRuntimeFloor !== undefined
        ? { credentialRuntimeFloor: policy.runtimeFloor }
        : {}),
    }
  }
  if (!principal.oauthGrantVersion) return { credential: "invalid" }
  const connection = await db.mcpConnection.findFirst({
    where: {
      id: principal.credential.id,
      workspaceId: principal.workspaceId,
      userId: principal.actorId,
      grantVersion: principal.oauthGrantVersion,
      approvedAt: { not: null },
      revokedAt: null,
      providerRevokedAt: null,
    },
    select: {
      canWrite: true,
      approvedAt: true,
      revokedAt: true,
      providerRevokedAt: true,
      grantModel: true,
      capabilityGrants: true,
      minRuntimeFloor: true,
      expiresAt: true,
    },
  })
  if (!connection) return { credential: "invalid" }
  const policy = evaluateStoredOAuthPolicy(connection, {
    requireApprovedAt: true,
  })
  if (!policy.valid) return { credential: "invalid" }
  return {
    credential: policy.credential,
    ...(policy.capabilityGrants !== undefined
      ? { capabilityGrants: policy.capabilityGrants }
      : {}),
    ...(connection.grantModel !== undefined
      ? { credentialGrantModel: policy.grantModel }
      : {}),
    ...(connection.minRuntimeFloor !== undefined
      ? { credentialRuntimeFloor: policy.runtimeFloor }
      : {}),
  }
}

export async function executeToolAction(input: ExecuteToolActionInput) {
  const parsed = executeInputSchema.safeParse(input)

  if (!parsed.success) {
    throw new ToolActionExecutionError(
      "The tool action request is invalid.",
      "INVALID_INPUT"
    )
  }

  const claims = await requireVerifiedClaims("/tools")

  const principal: ToolExecutionPrincipal = {
    actorId: claims.sub,
    workspaceId: parsed.data.workspaceId,
    invocationSource: "web",
  }

  return executeToolActionForPrincipal(parsed.data, principal)
}

const assessmentMutations = new Set([
  "attempt.create",
  "attempt.record-answer",
  "attempt.record-answers",
  "attempt.submit",
  "attempt.abandon",
  "attempt.manage",
])

export async function executeToolActionForPrincipal(
  input: ExecuteToolActionInput,
  principal: ToolExecutionPrincipal
) {
  const parsed = executeInputSchema.safeParse(input)

  if (!parsed.success) {
    throw new ToolActionExecutionError(
      "The tool action request is invalid.",
      "INVALID_INPUT"
    )
  }

  if (parsed.data.workspaceId !== principal.workspaceId) {
    throw new ToolActionExecutionError(
      "The principal workspace does not match the action workspace.",
      "FORBIDDEN"
    )
  }

  const execute = () => executeAuthorizedToolAction(parsed.data, principal)
  return parsed.data.toolKey === "core.mock-tests" &&
    assessmentMutations.has(parsed.data.actionKey)
    ? withAssessmentAdmission(execute)
    : execute()
}

async function authorizeToolAction(
  db: Prisma.TransactionClient,
  input: ExecuteToolActionInput,
  principal: ToolExecutionPrincipal
) {
  const membership = await db.workspaceMember.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: principal.workspaceId,
        userId: principal.actorId,
      },
      workspace: { archivedAt: null },
    },
    select: { role: true },
  })
  if (!membership) {
    throw new ToolActionExecutionError(
      "Workspace access is required.",
      "FORBIDDEN"
    )
  }

  const [installed, credential] = await Promise.all([
    db.toolInstallation.findUnique({
      where: { id: input.installationId, workspaceId: input.workspaceId },
      select: {
        id: true, toolDefinitionId: true, toolReleaseId: true, status: true,
        toolDefinition: { select: { key: true, enabled: true } },
        toolRelease: { select: { toolDefinitionId: true, version: true, status: true, manifest: true } },
        grants: {
          where: { workspaceId: input.workspaceId },
          select: { permissionKey: true, effect: true, constraints: true },
        },
      },
    }),
    readCredential(db, principal),
  ])
  const resolved = resolveInstalledRelease(input.toolKey, installed ? {
    id: installed.id, toolKey: installed.toolDefinition.key, status: installed.status,
    definitionEnabled: installed.toolDefinition.enabled,
    releaseStatus: installed.toolDefinitionId === installed.toolRelease.toolDefinitionId ? installed.toolRelease.status : "INVALID",
    version: installed.toolRelease.version, manifest: installed.toolRelease.manifest,
    grants: installed.grants,
  } : undefined)
  const decision = evaluateToolAccess(resolved, input.actionKey, {
    role: membership.role,
    surface: principal.invocationSource,
    ...credential,
  }, hasTrustedToolActionHandler)
  if (resolved.reason === "installed_release_version_mismatch" || resolved.reason === "stored_manifest_mismatch") {
    throw new ToolActionExecutionError("The installed release does not match this action request.", "RELEASE_MISMATCH")
  }
  if (!installed || resolved.reason !== null) {
    throw new ToolActionExecutionError("The active tool installation is unavailable.", "NOT_AVAILABLE")
  }
  if ((input.expectedManifestVersion && installed.toolRelease.version !== input.expectedManifestVersion) ||
      (input.authorizedReleaseId && installed.toolReleaseId !== input.authorizedReleaseId)) {
    throw new ToolActionExecutionError("The installed release does not match this action request.", "RELEASE_MISMATCH")
  }
  if (decision.reason === "trusted_handler_missing")
    throw new ToolActionExecutionError("This action has no trusted handler in the installed release.", "HANDLER_MISSING")
  if (decision.reason !== null)
    throw new ToolActionExecutionError(decision.reason === "membership_role_read_only"
      ? "Workspace write access is required."
      : "This action is not permitted for the current workspace and credential.", "FORBIDDEN")
  return {
    installation: installed,
    release: resolved.release,
    action: decision.action,
    handler: handlers.get(`${input.toolKey}@${resolved.release.handlerVersion}:${input.actionKey}`)!,
  }
}

/**
 * Close the check/effect gap against changes to existing policy rows. A change
 * that wins the row lock is observed on the next Serializable attempt. A tool
 * that wins holds shared locks through commit. Missing predicates and resource
 * visibility are evaluated at the same Serializable snapshot.
 */
async function lockToolAuthority(
  tx: Prisma.TransactionClient,
  input: ExecuteToolActionInput,
  principal: ToolExecutionPrincipal
) {
  await tx.$queryRaw`
    SELECT i.id FROM tool_installations i
    JOIN workspaces w ON w.id = i.workspace_id
    JOIN workspace_members m ON m.workspace_id = w.id
    JOIN tool_definitions d ON d.id = i.tool_definition_id
    JOIN tool_releases r ON r.id = i.tool_release_id
    WHERE i.id = ${input.installationId}::uuid
      AND w.id = ${input.workspaceId}::uuid AND m.user_id = ${principal.actorId}::uuid
    FOR SHARE OF i, w, m, d, r
  `
  await tx.$queryRaw`
    SELECT id FROM tool_grants WHERE installation_id = ${input.installationId}::uuid
    ORDER BY id FOR SHARE
  `
  if (principal.credential?.source === "developer-key")
    await tx.$queryRaw`SELECT id FROM mcp_tokens WHERE id = ${principal.credential.id}::uuid FOR SHARE`
  else if (principal.credential)
    await tx.$queryRaw`SELECT id FROM mcp_connections WHERE id = ${principal.credential.id}::uuid FOR SHARE`
}

async function executeAuthorizedToolAction(
  input: ExecuteToolActionInput,
  principal: ToolExecutionPrincipal
) {
  const { action, handler, installation, release } = await authorizeToolAction(
    prisma,
    input,
    principal
  )
  const inputValidation = validateActionInput(action, input.input)
  if (!inputValidation.success)
    throw new ToolActionExecutionError(
      inputValidation.issues[0]?.message ?? "The action input is invalid.",
      "INVALID_INPUT"
    )

  const dispatch = resolveConsolidatedDispatch(
    release.manifest,
    release.handlerVersion,
    input,
    handler
  )

  const policyInput: ExecuteToolActionInput = {
    ...input,
    authorizedReleaseId: installation.toolReleaseId,
  }
  const executionInput: ExecuteToolActionInput = {
    ...policyInput,
    actionKey: dispatch.actionKey,
    input: dispatch.input,
    authorizeTransaction: async (tx) => {
      await lockToolAuthority(tx, policyInput, principal)
      await authorizeToolAction(tx, policyInput, principal)
      await assertAgentActionAccess(tx, executionInput, principal)
    },
  }
  const authorizeResult = (
    db: Prisma.TransactionClient,
    result: ToolActionResult
  ) =>
    assertAgentResultBlockAccess(db, executionInput, [
      ...(result.rootBlockId ? [result.rootBlockId] : []),
      ...result.createdBlockIds,
    ])
  return executeLegacyAgentWithReplay(
    executionInput,
    principal,
    dispatch.handler.handlerVersion,
    {
      releaseId: installation.toolReleaseId,
      authorize: () => assertAgentActionAccess(prisma, executionInput, principal),
      readReplay: (operation) =>
        runActionTransaction(
          prisma,
          {
            ...executionInput,
            // A destructive replay may return a receipt with no resource data
            // after its original target is gone. The replay adapter checks that case.
            authorizeTransaction: async (tx) => {
              await lockToolAuthority(tx, policyInput, principal)
              await authorizeToolAction(tx, policyInput, principal)
            },
          },
          operation
        ),
      authorizeReplay: (db) =>
        assertAgentActionAccess(db, executionInput, principal),
      authorizeResult,
      execute: async () => {
        const result = await dispatch.handler.execute(
          executionInput,
          principal,
          dispatch.handler.handlerVersion
        )
        if (
          principal.invocationSource !== "web" &&
          [
            "exam.create",
            "assessment.create",
            "assessment.clone",
            "assessment.create-with-questions",
          ].includes(executionInput.actionKey)
        ) {
          await runActionTransaction(prisma, executionInput, (tx) =>
            authorizeResult(tx, result)
          )
        }
        return result
      },
    }
  )
}
