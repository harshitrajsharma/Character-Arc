import { parseToolManifest } from "@/lib/tools/contracts"
import { agentReadPageProperties } from "@/lib/tools/agent-read-contract"

// ─── Shared input property helpers ──────────────────────────────────────────

const markdown = (minLength: number, maxLength: number) => ({
  type: "string",
  minLength,
  maxLength,
  contentMediaType: "text/markdown",
})

const optionalMarkdown = (maxLength: number) => ({
  type: ["string", "null"] as const,
  maxLength,
  contentMediaType: "text/markdown",
})

const assessmentIdInput = { assessmentId: { type: "string", format: "uuid" } }
const attemptIdInput = { attemptId: { type: "string", format: "uuid" } }
const questionIdInput = { questionId: { type: "string", format: "uuid" } }

// ─── Block property schemas ────────────────────────────────────────────────

/** Documented metadata for the assessment block. Domain data lives in the
 *  `assessments` table (status, durationMinutes, totalMarks, instructions,
 *  blueprint, publishedAt); block.properties stays `{}`. */
const assessmentPropertiesSchema = {
  type: "object",
  additionalProperties: false,
  required: [],
  properties: {
    instructions: optionalMarkdown(8000),
    durationMinutes: { type: ["integer", "null"], minimum: 1, maximum: 1440 },
    totalMarks: { type: ["number", "null"], minimum: 0.01, maximum: 999999.99 },
    /** Optional link to an exam-prep block (exam/subject/chapter/topic) that
     *  gives this test its study context. */
    examBlockId: { type: ["string", "null"], format: "uuid" },
    /** Passing benchmark percentage (default 33%). */
    passingBenchmark: { type: ["number", "null"], minimum: 1, maximum: 100 },
    /** Distinction benchmark percentage (default 70%). */
    distinctionBenchmark: {
      type: ["number", "null"],
      minimum: 1,
      maximum: 100,
    },
    /** Section blueprint. Sections map to `AssessmentQuestion.section`. */
    blueprint: {
      type: "object",
      additionalProperties: false,
      properties: {
        sections: {
          type: "array",
          maxItems: 20,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["key", "title"],
            properties: {
              key: { type: "string", minLength: 1, maxLength: 40 },
              title: { type: "string", minLength: 1, maxLength: 120 },
              description: optionalMarkdown(1000),
            },
          },
        },
      },
    },
  },
}

/** Documented metadata for the question block type. Question rows are
 *  standalone (not Block-backed); this schema documents the question payload. */
const questionPropertiesSchema = {
  type: "object",
  additionalProperties: false,
  required: [],
  properties: {
    kind: {
      type: "string",
      enum: ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "NUMERIC"],
    },
    difficulty: { type: ["integer", "null"], minimum: 1, maximum: 5 },
  },
}

// ─── Action input schemas ──────────────────────────────────────────────────

const blueprintSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    sections: {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["key", "title"],
        properties: {
          key: { type: "string", minLength: 1, maxLength: 40 },
          title: { type: "string", minLength: 1, maxLength: 120 },
          description: optionalMarkdown(1000),
        },
      },
    },
    calculatorAllowed: {
      type: "boolean",
    },
    taxonomy: {
      type: "object",
      additionalProperties: false,
      properties: {
        paperType: {
          type: "string",
          enum: [
            "full_length",
            "multi_subject",
            "subject_wise",
            "topic_wise",
            "pyq",
          ],
        },
        subjectScope: {
          type: "string",
          enum: ["single_subject", "multi_subject"],
        },
        subjects: {
          type: "array",
          maxItems: 30,
          items: { type: "string", minLength: 1, maxLength: 60 },
        },
        examTag: {
          type: ["string", "null"],
          maxLength: 60,
        },
      },
    },
    visibility: {
      type: "string",
      enum: ["private", "unlisted", "public"],
    },
    allowCloning: {
      type: "boolean",
    },
  },
}

const questionPayloadProperties = {
  /** Question stem, in markdown (rich HTML may be stored by the UI editor). */
  stem: markdown(1, 50000),
  kind: {
    type: "string",
    enum: ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "NUMERIC"],
  },
  /** 1 (easiest) to 5 (hardest). */
  difficulty: { type: ["integer", "null"], minimum: 1, maximum: 5 },
  /** Options for choice questions (empty for NUMERIC / SHORT_ANSWER). */
  options: {
    type: "array",
    maxItems: 26,
    items: {
      type: "object",
      additionalProperties: false,
      required: ["key", "content", "position"],
      properties: {
        key: { type: "string", minLength: 1, maxLength: 2 },
        content: markdown(1, 10000),
        position: { type: "integer", minimum: 0, maximum: 25 },
      },
    },
  },
  /** Option keys that form the answer for choice questions. Exactly one for
   *  SINGLE_CHOICE / TRUE_FALSE, one or more for MULTIPLE_CHOICE. */
  answerKeys: {
    type: "array",
    maxItems: 26,
    uniqueItems: true,
    items: { type: "string", minLength: 1, maxLength: 2 },
  },
  /** Expected numeric answer for NUMERIC questions. */
  numericAnswer: { type: ["number", "null"] },
  /** Expected text answer for SHORT_ANSWER questions. */
  textAnswer: { type: ["string", "null"], maxLength: 8000 },
  /** Optional explanation shown in the analysis after submission. */
  explanation: optionalMarkdown(40000),
  /** Links this question to study blocks (e.g. exam-prep chapters/topics) so
   *  attempt results can feed back into progress tracking. */
  targets: {
    type: "array",
    maxItems: 50,
    items: {
      type: "object",
      additionalProperties: false,
      required: ["blockId", "weight"],
      properties: {
        blockId: { type: "string", format: "uuid" },
        weight: { type: "number", minimum: 0, maximum: 100 },
        isPrimary: { type: "boolean" },
      },
    },
  },
}

const questionCreateInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["stem", "kind"],
  properties: questionPayloadProperties,
}

const questionUpdateInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["questionId", "stem", "kind"],
  properties: {
    ...questionIdInput,
    ...questionPayloadProperties,
  },
}

const assessmentCreateInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title"],
  properties: {
    title: { type: "string", minLength: 1, maxLength: 200 },
    instructions: optionalMarkdown(20000),
    durationMinutes: { type: ["integer", "null"], minimum: 1, maximum: 1440 },
    totalMarks: { type: ["number", "null"], minimum: 0.01, maximum: 999999.99 },
    examBlockId: {
      type: ["string", "null"],
      format: "uuid",
      description:
        "Active Exam Prep exam, subject, chapter or topic in this workspace; links the assessment directly to that study area.",
    },
    blueprint: blueprintSchema,
    passingBenchmark: { type: ["number", "null"], minimum: 1, maximum: 100 },
    distinctionBenchmark: {
      type: ["number", "null"],
      minimum: 1,
      maximum: 100,
    },
  },
}

const assessmentUpdateInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId", "expectedRevision", "title"],
  properties: {
    ...assessmentIdInput,
    expectedRevision: { type: "integer", minimum: 1 },
    title: { type: "string", minLength: 1, maxLength: 200 },
    instructions: optionalMarkdown(20000),
    durationMinutes: { type: ["integer", "null"], minimum: 1, maximum: 1440 },
    totalMarks: { type: ["number", "null"], minimum: 0.01, maximum: 999999.99 },
    examBlockId: {
      type: ["string", "null"],
      format: "uuid",
      description:
        "Study context: active Exam Prep exam, subject, chapter or topic. Omit to preserve the current context; null explicitly unlinks it.",
    },
    blueprint: blueprintSchema,
    passingBenchmark: { type: ["number", "null"], minimum: 1, maximum: 100 },
    distinctionBenchmark: {
      type: ["number", "null"],
      minimum: 1,
      maximum: 100,
    },
  },
}

const addQuestionsInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId", "expectedRevision", "questions"],
  properties: {
    ...assessmentIdInput,
    expectedRevision: { type: "integer", minimum: 1 },
    questions: {
      type: "array",
      maxItems: 200,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["questionId", "position", "marks"],
        properties: {
          questionId: { type: "string", format: "uuid" },
          section: { type: ["string", "null"], maxLength: 40 },
          position: { type: "integer", minimum: 0, maximum: 9999 },
          marks: { type: "number", minimum: 0, maximum: 999999.99 },
          negativeMarks: {
            type: "number",
            minimum: -999999.99,
            maximum: 0,
          },
        },
      },
    },
  },
}

const reorderQuestionsInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId", "expectedRevision", "questionIds"],
  properties: {
    ...assessmentIdInput,
    expectedRevision: { type: "integer", minimum: 1 },
    questionIds: {
      type: "array",
      uniqueItems: true,
      maxItems: 500,
      items: { type: "string", format: "uuid" },
    },
  },
}

const answerProperties = {
  ...questionIdInput,
  selectedOptionKeys: {
    type: "array",
    maxItems: 26,
    uniqueItems: true,
    items: { type: "string", minLength: 1, maxLength: 2 },
  },
  answerText: { type: ["string", "null"], maxLength: 8000 },
  timeSpentSeconds: { type: ["integer", "null"], minimum: 0, maximum: 86400 },
}

const recordAnswerInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["attemptId", "questionId", "expectedRevision"],
  properties: {
    ...attemptIdInput,
    ...answerProperties,
    expectedRevision: { type: "integer", minimum: 0 },
  },
}

const weakTopicsInputSchema = {
  type: "object",
  additionalProperties: false,
  required: [],
  properties: {
    limit: { type: ["integer", "null"], minimum: 1, maximum: 50 },
  },
}

const cloneAssessmentInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["sourceAssessmentId"],
  properties: {
    sourceAssessmentId: { type: "string", format: "uuid" },
    targetTitle: { type: ["string", "null"], minLength: 1, maxLength: 120 },
  },
}

export const mockTestsManifest = parseToolManifest({
  manifestVersion: 1,
  tool: {
    key: "core.mock-tests",
    name: "Mock Tests",
    description:
      "Create, attempt, and analyze mock tests in any competitive pattern — with scoring rules, sections, and progress feedback.",
    icon: "list-checks",
    category: "practice",
  },
  release: {
    version: "1.4.0",
    schemaVersion: 1,
  },
  routes: {
    home: "/tools/mock-tests",
    create: "/tools/mock-tests/new",
  },
  defaultGrants: [
    {
      permissionKey: "blocks.read.owned",
      effect: "allow",
      constraints: {
        origin: "installation",
        blockTypeKeys: [
          "mock-tests.assessment",
          "mock-tests.question",
          "mock-tests.attempt",
        ],
      },
    },
    {
      permissionKey: "blocks.write.owned",
      effect: "allow",
      constraints: {
        origin: "installation",
        blockTypeKeys: [
          "mock-tests.assessment",
          "mock-tests.question",
          "mock-tests.attempt",
        ],
      },
    },
    {
      permissionKey: "ai.generate",
      effect: "deny",
      constraints: { requiresEntitlement: "in_app_ai" },
    },
  ],

  // ─── Block types ─────────────────────────────────────────────────────────
  // Assessment is Block-backed (assessments.blockId). Questions and attempts
  // are standalone rows; their block types exist as permission scopes so
  // grants and actions can address them cleanly.
  blockTypes: [
    {
      key: "mock-tests.assessment",
      name: "Mock test",
      description:
        "A test blueprint with sections, duration, scoring rules, and a set of questions. Backed by the assessments table.",
      kind: "container",
      schemaVersion: 1,
      propertiesSchema: assessmentPropertiesSchema,
    },
    {
      key: "mock-tests.question",
      name: "Question",
      description:
        "A reusable question in the bank (choice, true/false, numeric, or short answer) with a server-only answer key.",
      kind: "entity",
      schemaVersion: 1,
      propertiesSchema: questionPropertiesSchema,
    },
    {
      key: "mock-tests.attempt",
      name: "Attempt",
      description:
        "One user's in-progress or evaluated attempt of a mock test.",
      kind: "entity",
      schemaVersion: 1,
      propertiesSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
    },
  ],

  // No relation types: AssessmentQuestion is the actual question→assessment
  // link, and questions/attempts are not Block-backed.
  relationTypes: [],

  // ─── Agent-callable actions ───────────────────────────────────────────────
  actions: [
    {
      key: "assessment.create-question",
      name: "Create and add question",
      description:
        "Atomically creates a reusable bank question and adds it to an assessment section with marks and penalty. Requires the current revision and no existing attempts.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "stem",
          "kind",
          "assessmentId",
          "expectedRevision",
          "marks",
          "negativeMarks",
        ],
        properties: {
          ...questionPayloadProperties,
          ...assessmentIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
          section: { type: ["string", "null"], minLength: 1, maxLength: 40 },
          marks: {
            type: "number",
            minimum: 0.01,
            maximum: 999999.99,
          },
          negativeMarks: {
            type: "number",
            minimum: -999999.99,
            maximum: 0,
          },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: ["mock-tests.question"],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    // ── Question bank ──────────────────────────────────────────────────────
    {
      key: "question.create",
      name: "Create question",
      description:
        "Creates a question in the workspace question bank with a server-only answer key.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: questionCreateInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.question",
        createsBlockTypeKeys: ["mock-tests.question"],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "question.update",
      name: "Update question",
      description:
        "Replaces a question's stem, options, answer key, and targets.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: questionUpdateInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.question",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.question"],
      },
    },
    {
      key: "question.delete",
      name: "Archive question",
      description:
        "Archives a question so it is no longer available for new tests (existing tests keep their copy of the question).",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["questionId"],
        properties: questionIdInput,
      },
      output: {
        rootBlockTypeKey: "mock-tests.question",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.question"],
      },
    },
    {
      key: "assessment.get-questions",
      name: "Get test questions",
      description:
        "Returns the public view of a test's questions (stem, options, kind, marks) without any answer keys.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["assessmentId"],
        properties: assessmentIdInput,
      },
      output: {
        rootBlockTypeKey: "mock-tests.question",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },

    // ── Test builder ───────────────────────────────────────────────────────
    {
      key: "assessment.create",
      name: "Create mock test",
      description:
        "Creates a mock test blueprint with title, duration, total marks, instructions, and optional sections.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: assessmentCreateInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: ["mock-tests.assessment"],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "assessment.update",
      name: "Update mock test",
      description: "Updates the metadata of a mock test blueprint.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: assessmentUpdateInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    ...(["rename", "delete"] as const).map((operation) => ({
      key: `assessment.${operation}`,
      name: operation === "rename" ? "Rename assessment" : "Delete assessment",
      description:
        operation === "rename"
          ? "Renames an assessment without changing its paper configuration."
          : "Removes an assessment from active use while retaining questions and attempt history. Active attempts must be finished or abandoned first.",
      execution: "deterministic" as const,
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "assessmentId",
          "expectedRevision",
          ...(operation === "rename" ? ["title"] : []),
        ],
        properties: {
          ...assessmentIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
          ...(operation === "rename"
            ? { title: { type: "string", minLength: 1, maxLength: 200 } }
            : {}),
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    })),
    {
      key: "assessment.add-questions",
      name: "Add questions to test",
      description:
        "Adds questions to a test (upsert by assessmentId + questionId) with per-question section, position, marks, and negative marks.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: addQuestionsInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "assessment.remove-question",
      name: "Remove question from test",
      description: "Removes one question from a test blueprint.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["assessmentId", "expectedRevision", "questionId"],
        properties: {
          ...assessmentIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
          ...questionIdInput,
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "assessment.reorder-questions",
      name: "Reorder test questions",
      description:
        "Reorders the questions in a test. Positions are reassigned from the given order.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: reorderQuestionsInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "assessment.publish",
      name: "Publish mock test",
      description:
        "Publishes an immutable version. Set resultReleaseAt to a UTC ISO timestamp to hold scores until release. Set revealSolutions to false to omit worked solutions from review.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["assessmentId", "expectedRevision"],
        properties: {
          ...assessmentIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
          resultReleaseAt: { type: ["string", "null"], maxLength: 40 },
          revealSolutions: { type: "boolean" },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "assessment.clone",
      name: "Clone mock test",
      description:
        "Duplicates a community or shared mock test along with its question blueprint into the current workspace.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: cloneAssessmentInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: ["mock-tests.assessment"],
        writesBlockTypeKeys: [],
      },
    },

    // ── Attempt player ─────────────────────────────────────────────────────
    {
      key: "attempt.create",
      name: "Start attempt",
      description:
        "Starts a published assessment. Set community=true to take a shared practice paper in your own personal workspace. An existing open shared attempt is resumed.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["assessmentId"],
        properties: { ...assessmentIdInput, community: { type: "boolean" } },
      },
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: ["mock-tests.attempt"],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "attempt.record-answer",
      name: "Record answer",
      description:
        "Records or updates an answer to one question when the supplied expectedRevision matches the saved attempt revision. For multiple edits, use attempt.record-answers.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: recordAnswerInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.attempt"],
      },
    },
    {
      key: "attempt.record-answers",
      name: "Record answers",
      description:
        "Saves a batch of answers atomically for the acting user's attempt if its answer revision still matches.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["attemptId", "expectedRevision", "answers"],
        properties: {
          ...attemptIdInput,
          expectedRevision: { type: "integer", minimum: 0 },
          answers: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["questionId"],
              properties: answerProperties,
            },
          },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.attempt"],
      },
    },
    {
      key: "attempt.submit",
      name: "Submit attempt",
      description:
        "Returns a durable receipt for saved answers. Supply expectedAnswerRevision for open attempts. Omit it only after expiry or finalization. Use attempt.list for revision and grading status.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["attemptId"],
        properties: {
          ...attemptIdInput,
          expectedAnswerRevision: { type: "integer", minimum: 0 },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.attempt"],
      },
    },
    {
      key: "attempt.abandon",
      name: "Abandon attempt",
      description: "Abandons an in-progress attempt without grading it.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["attemptId"],
        properties: attemptIdInput,
      },
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.attempt"],
      },
    },

    // ── Analysis / agent reads ─────────────────────────────────────────────
    {
      key: "attempt.get-analysis",
      name: "Get attempt analysis",
      description:
        "Returns the full graded analysis of an attempt: score, section breakdown, per-question verdicts with correct answers and explanations, and weak topics.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["attemptId"],
        properties: attemptIdInput,
      },
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "assessment.get-weak-topics",
      name: "Get weak topics",
      description:
        "Returns the weakest study blocks in the workspace for the acting user, ordered by proficiency, based on past attempt evidence.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: weakTopicsInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "assessment.list",
      name: "List assessments",
      description:
        "Find agent-visible assessments and their study-context IDs with bounded cursor pagination. Does not return answer keys.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [],
        properties: {
          ...agentReadPageProperties,
          contextBlockId: { type: "string", format: "uuid" },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "attempt.list",
      name: "List your assessment attempts",
      description:
        "Find your own attempts and grading status on agent-visible assessments. Results include scores once evaluated, without responses or solutions.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [],
        properties: {
          ...agentReadPageProperties,
          assessmentId: { type: "string", format: "uuid" },
          status: {
            type: "string",
            enum: ["IN_PROGRESS", "SUBMITTED", "EVALUATED", "ABANDONED"],
          },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "question.list",
      name: "List reusable question summaries",
      description:
        "Find your authored workspace question summaries for reuse in assessments. Bounded pages omit solutions and correct answers.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [],
        properties: agentReadPageProperties,
      },
      output: {
        rootBlockTypeKey: "mock-tests.question",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
  ],
})

// ─── Phase 2B Staged Authoring Manifest (1.5.0) ─────────────────────────────

const blueprintSectionsSchema = blueprintSchema.properties.sections

export const blueprintAuthoringSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    sections: blueprintSectionsSchema,
    calculatorAllowed: blueprintSchema.properties.calculatorAllowed,
    taxonomy: blueprintSchema.properties.taxonomy,
  },
}

const assessmentAuthoringConfigProperties = {
  title: { type: "string", minLength: 1, maxLength: 200 },
  instructions: optionalMarkdown(20000),
  durationMinutes: { type: ["integer", "null"], minimum: 1, maximum: 1440 },
  totalMarks: { type: ["number", "null"], minimum: 0.01, maximum: 999999.99 },
  examBlockId: {
    type: ["string", "null"],
    format: "uuid",
    description:
      "Study context: active Exam Prep exam, subject, chapter or topic in this workspace.",
  },
  blueprint: blueprintAuthoringSchema,
  passingBenchmark: { type: ["number", "null"], minimum: 1, maximum: 100 },
  distinctionBenchmark: {
    type: ["number", "null"],
    minimum: 1,
    maximum: 100,
  },
}

export const assessmentAuthoringCreateInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title"],
  properties: assessmentAuthoringConfigProperties,
}

export const assessmentAuthoringUpdateInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId", "expectedRevision", "title"],
  properties: {
    ...assessmentIdInput,
    expectedRevision: { type: "integer", minimum: 1 },
    ...assessmentAuthoringConfigProperties,
    examBlockId: {
      type: ["string", "null"],
      format: "uuid",
      description:
        "Study context: active Exam Prep exam, subject, chapter or topic. Omit to preserve the current context; null explicitly unlinks it.",
    },
  },
}

export const questionBatchItemSchema = {
  type: "object",
  additionalProperties: false,
  required: ["stem", "kind"],
  properties: {
    clientItemKey: {
      type: "string",
      minLength: 1,
      maxLength: 80,
      description:
        "Optional caller-defined key unique within this call, returned in idMap alongside the created question UUID.",
    },
    ...questionPayloadProperties,
  },
}

export const questionCreateBatchInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      items: questionBatchItemSchema,
    },
  },
}

export const assessmentCreateWithQuestionsInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["title"],
  properties: {
    ...assessmentAuthoringConfigProperties,
    items: {
      type: "array",
      maxItems: 40,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["marks"],
        properties: {
          questionId: { type: "string", format: "uuid" },
          newQuestion: questionBatchItemSchema,
          section: { type: ["string", "null"], minLength: 1, maxLength: 40 },
          position: { type: "integer", minimum: 0, maximum: 9999 },
          marks: { type: "number", minimum: 0, maximum: 999999.99 },
          negativeMarks: {
            type: "number",
            minimum: -999999.99,
            maximum: 0,
          },
        },
      },
    },
  },
}

export const assessmentApplyPaperChangesInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId", "expectedRevision", "operations"],
  properties: {
    ...assessmentIdInput,
    expectedRevision: { type: "integer", minimum: 1 },
    sections: blueprintSectionsSchema,
    operations: {
      type: "array",
      minItems: 1,
      maxItems: 40,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["op"],
        properties: {
          op: {
            type: "string",
            enum: [
              "add_existing",
              "create_and_add",
              "update_allocation",
              "remove_from_paper",
              "reorder",
            ],
          },
          questionId: { type: "string", format: "uuid" },
          question: questionBatchItemSchema,
          section: { type: ["string", "null"], minLength: 1, maxLength: 40 },
          position: { type: "integer", minimum: 0, maximum: 9999 },
          marks: { type: "number", minimum: 0, maximum: 999999.99 },
          negativeMarks: {
            type: "number",
            minimum: -999999.99,
            maximum: 0,
          },
          questionIds: {
            type: "array",
            uniqueItems: true,
            maxItems: 200,
            items: { type: "string", format: "uuid" },
          },
        },
      },
    },
  },
}

export const assessmentValidateInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId"],
  properties: {
    ...assessmentIdInput,
    expectedRevision: { type: "integer", minimum: 1 },
  },
}

export const mockTestsAuthoringManifest = parseToolManifest({
  ...mockTestsManifest,
  release: {
    version: "1.5.0",
    schemaVersion: 1,
  },
  actions: [
    ...mockTestsManifest.actions.map((action) => {
      if (action.key === "assessment.create") {
        return {
          ...action,
          inputSchema: assessmentAuthoringCreateInputSchema,
        }
      }
      if (action.key === "assessment.update") {
        return {
          ...action,
          description:
            "Updates draft configuration (title, instructions, timing, marks, sections, benchmarks) without altering visibility, cloning, agent access, or publication state.",
          inputSchema: assessmentAuthoringUpdateInputSchema,
        }
      }
      return action
    }),
    {
      key: "question.create-batch",
      name: "Create questions batch",
      description:
        "Atomically creates up to 20 validated questions in the workspace question bank and returns their IDs and optional idMap.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: questionCreateBatchInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.question",
        createsBlockTypeKeys: ["mock-tests.question"],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "assessment.create-with-questions",
      name: "Create assessment with questions",
      description:
        "Atomically creates a draft mock test together with up to 40 paper allocations referencing existing bank questions or up to 20 inline new questions.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: assessmentCreateWithQuestionsInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: ["mock-tests.assessment", "mock-tests.question"],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "assessment.apply-paper-changes",
      name: "Apply paper changes",
      description:
        "Atomically applies up to 40 ordered operations (add existing, create-and-add up to 20 items, update allocation, unlink from draft paper, reorder, update sections) with expectedRevision optimistic locking.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: assessmentApplyPaperChangesInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: ["mock-tests.question"],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "assessment.validate",
      name: "Validate assessment readiness",
      description:
        "Runs server-authoritative publish readiness checks on an accessible assessment without exposing solutions or changing state.",
      execution: "deterministic",
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: assessmentValidateInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
  ],
})

export const assessmentPublishSafeInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId", "expectedRevision"],
  properties: {
    ...assessmentIdInput,
    expectedRevision: { type: "integer", minimum: 0 },
    resultReleaseAt: { type: ["string", "null"], maxLength: 40 },
    revealSolutions: { type: "boolean" },
  },
}

export const assessmentGetLaunchUrlInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["assessmentId"],
  properties: {
    ...assessmentIdInput,
  },
}

export const mockTestsCompleteLoopManifest = parseToolManifest({
  ...mockTestsAuthoringManifest,
  release: {
    version: "1.6.0",
    schemaVersion: 1,
  },
  actions: [
    ...mockTestsAuthoringManifest.actions,
    {
      key: "assessment.publish-private",
      name: "Publish private mock test",
      description:
        "Publishes an immutable private test version in a personal workspace without changing visibility or cloning settings, and returns its direct playable CBT start URL.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: assessmentPublishSafeInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "assessment.publish-workspace",
      name: "Publish workspace mock test",
      description:
        "Publishes an immutable workspace-scoped test version within an already private or shared workspace audience without expanding sharing or cloning, and returns its direct playable CBT start URL.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: assessmentPublishSafeInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "assessment.get-launch-url",
      name: "Get assessment launch URL",
      description:
        "Returns the canonical playable CBT start URL for a published test or detail and edit URLs for a draft test without modifying state or returning public share links.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: assessmentGetLaunchUrlInputSchema,
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
  ],
})

export const mockTestsConsolidatedManifest = parseToolManifest({
  ...mockTestsCompleteLoopManifest,
  release: {
    version: "1.7.0",
    schemaVersion: 1,
  },
  actions: [
    ...mockTestsCompleteLoopManifest.actions,
    {
      key: "assessment.query",
      name: "Query mock tests and questions",
      description:
        "List assessments or question bank summaries, inspect public test questions without answers, or fetch launch URLs using view.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["view"],
        properties: {
          view: {
            type: "string",
            enum: [
              "assessment_list",
              "questions",
              "launch_url",
              "question_list",
            ],
          },
          ...agentReadPageProperties,
          contextBlockId: { type: "string", format: "uuid" },
          assessmentId: { type: "string", format: "uuid" },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "attempt.query",
      name: "Query attempts and analysis",
      description:
        "List assessment attempts, inspect graded attempt analysis with explanations, or read weak study blocks using view.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["view"],
        properties: {
          view: {
            type: "string",
            enum: ["attempt_list", "analysis", "weak_topics"],
          },
          search: agentReadPageProperties.search,
          limit: { type: ["integer", "null"], minimum: 1, maximum: 50 },
          cursor: agentReadPageProperties.cursor,
          assessmentId: { type: "string", format: "uuid" },
          status: {
            type: "string",
            enum: ["IN_PROGRESS", "SUBMITTED", "EVALUATED", "ABANDONED"],
          },
          attemptId: { type: "string", format: "uuid" },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "assessment.manage-draft",
      name: "Rename or clone mock test",
      description:
        "Rename an existing assessment draft or clone an accessible shared mock test into the workspace using operation.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["operation"],
        properties: {
          operation: { type: "string", enum: ["rename", "clone"] },
          ...assessmentIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
          title: { type: "string", minLength: 1, maxLength: 200 },
          sourceAssessmentId: { type: "string", format: "uuid" },
          targetTitle: {
            type: ["string", "null"],
            minLength: 1,
            maxLength: 120,
          },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: ["mock-tests.assessment"],
        writesBlockTypeKeys: ["mock-tests.assessment"],
      },
    },
    {
      key: "attempt.manage",
      name: "Run mock test attempt",
      description:
        "Start or resume an attempt, save a batch of answers atomically, or submit an attempt for evaluation using operation.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["operation"],
        properties: {
          operation: {
            type: "string",
            enum: ["create", "record_answers", "submit"],
          },
          ...assessmentIdInput,
          community: { type: "boolean" },
          ...attemptIdInput,
          expectedRevision: { type: "integer", minimum: 0 },
          expectedAnswerRevision: { type: "integer", minimum: 0 },
          answers: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["questionId"],
              properties: answerProperties,
            },
          },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.attempt",
        createsBlockTypeKeys: ["mock-tests.attempt"],
        writesBlockTypeKeys: ["mock-tests.assessment", "mock-tests.attempt"],
      },
    },
    {
      key: "mock-tests.delete",
      name: "Archive assessment or question",
      description:
        "Archive an inactive assessment draft or question bank item from active use without deleting history using entity.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["entity"],
        properties: {
          entity: { type: "string", enum: ["assessment", "question"] },
          ...assessmentIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
          ...questionIdInput,
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [
          "mock-tests.assessment",
          "mock-tests.question",
        ],
      },
    },
  ],
})

// ─── Question Scrambling Blueprint Schema (1.8.0) ───────────────────────────

export const blueprintAuthoringSchemaV180 = {
  type: "object",
  additionalProperties: false,
  properties: {
    ...blueprintAuthoringSchema.properties,
    shuffleQuestions: {
      type: "boolean",
    },
  },
}

const assessmentAuthoringConfigPropertiesV180 = {
  ...assessmentAuthoringConfigProperties,
  blueprint: blueprintAuthoringSchemaV180,
}

export const mockTestsQuestionShuffleManifest = parseToolManifest({
  ...mockTestsConsolidatedManifest,
  release: {
    version: "1.8.0",
    schemaVersion: 1,
  },
  actions: mockTestsConsolidatedManifest.actions.map((action) => {
    if (action.key === "assessment.create") {
      return {
        ...action,
        inputSchema: {
          ...assessmentAuthoringCreateInputSchema,
          properties: assessmentAuthoringConfigPropertiesV180,
        },
      }
    }
    if (action.key === "assessment.update") {
      return {
        ...action,
        inputSchema: {
          ...assessmentAuthoringUpdateInputSchema,
          properties: {
            ...assessmentAuthoringUpdateInputSchema.properties,
            blueprint: blueprintAuthoringSchemaV180,
          },
        },
      }
    }
    if (action.key === "assessment.create-with-questions") {
      return {
        ...action,
        inputSchema: {
          ...assessmentCreateWithQuestionsInputSchema,
          properties: {
            ...assessmentCreateWithQuestionsInputSchema.properties,
            blueprint: blueprintAuthoringSchemaV180,
          },
        },
      }
    }
    return action
  }),
})

// ─── Ergonomics, Partial Update & Full Readback Schema (1.9.0) ───────────────

const withDesc = (
  schema: unknown,
  description: string
): Record<string, unknown> => ({
  ...(schema as Record<string, unknown>),
  description,
})

const marksSchemaV190 = {
  type: "number",
  minimum: 0,
  maximum: 999999.99,
  description:
    "Marks awarded for a correct answer (non-negative, max 2 decimal places).",
}

const negativeMarksSchemaV190 = {
  type: "number",
  minimum: -999999.99,
  maximum: 0,
  description:
    "Penalty for an incorrect answer: must be 0 or negative (e.g. -0.33 for -1/3, max 2 decimal places — never positive).",
}

const sectionsSchemaV190 = {
  type: "array",
  maxItems: 20,
  description:
    "Optional ordered test sections referenced by item/question section keys (max 20).",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["key", "title"],
    properties: {
      key: {
        type: "string",
        minLength: 1,
        maxLength: 40,
        description: "Unique section identifier key (1–40 chars).",
      },
      title: {
        type: "string",
        minLength: 1,
        maxLength: 120,
        description: "Display title for the section (1–120 chars).",
      },
      description: withDesc(
        optionalMarkdown(1000),
        "Optional Markdown/LaTeX section description (max 1000 chars)."
      ),
    },
  },
}

const blueprintAuthoringSchemaV190 = {
  type: "object",
  additionalProperties: false,
  description:
    "Paper blueprint configuration (sections, calculator access, per-section shuffling, and taxonomy tags).",
  properties: {
    sections: sectionsSchemaV190,
    calculatorAllowed: {
      type: "boolean",
      description: "Whether candidates may use the built-in CBT calculator.",
    },
    shuffleQuestions: {
      type: "boolean",
      description:
        "Whether to deterministically scramble question order within each section per attempt (defaults to true unless false).",
    },
    taxonomy: {
      type: "object",
      additionalProperties: false,
      description: "Optional paper classification metadata.",
      properties: {
        paperType: {
          type: "string",
          enum: [
            "full_length",
            "multi_subject",
            "subject_wise",
            "topic_wise",
            "pyq",
          ],
          description:
            "Paper format classification (full_length, multi_subject, subject_wise, topic_wise, or pyq).",
        },
        subjectScope: {
          type: "string",
          enum: ["single_subject", "multi_subject"],
          description: "Whether the paper covers one or multiple subjects.",
        },
        subjects: {
          type: "array",
          maxItems: 30,
          items: { type: "string", minLength: 1, maxLength: 60 },
          description: "Optional subject names/labels covered by this paper.",
        },
        examTag: {
          type: ["string", "null"],
          maxLength: 60,
          description: "Optional exam label/tag (pass null to clear).",
        },
      },
    },
  },
}

const questionPayloadPropertiesV190 = {
  stem: withDesc(
    markdown(1, 50000),
    "Question prompt in Markdown with optional LaTeX math."
  ),
  kind: {
    type: "string",
    enum: ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "NUMERIC"],
    description:
      "Question type: SINGLE_CHOICE (1 answerKey), MULTIPLE_CHOICE (1+ answerKeys), TRUE_FALSE (2 options + 1 answerKey), NUMERIC (no options/answerKeys; numericAnswer required).",
  },
  difficulty: {
    type: ["integer", "null"],
    minimum: 1,
    maximum: 5,
    description: "Optional difficulty rating from 1 (easiest) to 5 (hardest).",
  },
  options: {
    type: "array",
    maxItems: 26,
    description:
      "Answer choices for SINGLE_CHOICE, MULTIPLE_CHOICE, or TRUE_FALSE (omit or empty for NUMERIC).",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["key", "content"],
      properties: {
        key: {
          type: "string",
          minLength: 1,
          maxLength: 2,
          description: "Unique short choice key (e.g. 'A', 'B', 'C', 'D').",
        },
        content: withDesc(
          markdown(1, 10000),
          "Choice content in Markdown/LaTeX."
        ),
        position: {
          type: "integer",
          minimum: 0,
          maximum: 25,
          description:
            "Optional display order (0–25); defaults to array index when omitted.",
        },
      },
    },
  },
  answerKeys: {
    type: "array",
    maxItems: 26,
    uniqueItems: true,
    items: { type: "string", minLength: 1, maxLength: 2 },
    description:
      "Correct option key(s): 1 for SINGLE_CHOICE/TRUE_FALSE, 1+ for MULTIPLE_CHOICE, omit/empty for NUMERIC.",
  },
  numericAnswer: {
    type: ["number", "null"],
    description:
      "Required finite numeric answer for NUMERIC questions; omit or null for choice questions.",
  },
  explanation: withDesc(
    optionalMarkdown(40000),
    "Optional worked solution in Markdown/LaTeX shown during post-submission review."
  ),
  targets: {
    type: "array",
    maxItems: 50,
    description:
      "Exam Prep exam/subject/chapter/topic UUID links with weight (0–100) and optional isPrimary so attempts feed Exam Prep progress & weak-topic tracking.",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["blockId", "weight"],
      properties: {
        blockId: {
          type: "string",
          format: "uuid",
          description:
            "Active Exam Prep exam, subject, chapter, or topic block UUID.",
        },
        weight: {
          type: "number",
          minimum: 0,
          maximum: 100,
          description: "Target weight from 0 to 100.",
        },
        isPrimary: {
          type: "boolean",
          description: "Optional flag marking the primary linked study block.",
        },
      },
    },
  },
}

const questionBatchItemSchemaV190 = {
  type: "object",
  additionalProperties: false,
  required: ["stem", "kind"],
  properties: {
    clientItemKey: {
      type: "string",
      minLength: 1,
      maxLength: 80,
      description:
        "Optional caller-defined key unique within this call, returned in idMap alongside the created question UUID.",
    },
    ...questionPayloadPropertiesV190,
  },
}

const assessmentAuthoringConfigPropertiesV190 = {
  title: {
    type: "string",
    minLength: 1,
    maxLength: 200,
    description: "Display title for the mock test (1–200 non-whitespace chars).",
  },
  instructions: withDesc(
    optionalMarkdown(20000),
    "Optional Markdown instructions shown before the test begins (max 20,000 chars)."
  ),
  durationMinutes: {
    type: ["integer", "null"],
    minimum: 1,
    maximum: 1440,
    description: "Optional timed duration in minutes (1–1440).",
  },
  totalMarks: {
    type: ["number", "null"],
    minimum: 0.01,
    maximum: 999999.99,
    description:
      "Optional configured total marks (0.01–999999.99, max 2 decimal places).",
  },
  examBlockId: {
    type: ["string", "null"],
    format: "uuid",
    description:
      "Active Exam Prep exam, subject, chapter, or topic UUID linking this assessment to that study area.",
  },
  blueprint: blueprintAuthoringSchemaV190,
  passingBenchmark: {
    type: ["number", "null"],
    minimum: 1,
    maximum: 100,
    description: "Optional passing threshold percentage (1–100; default 33).",
  },
  distinctionBenchmark: {
    type: ["number", "null"],
    minimum: 1,
    maximum: 100,
    description:
      "Optional distinction threshold percentage (1–100, must exceed passingBenchmark; default 70).",
  },
}

export const mockTestsErgonomicsManifest = parseToolManifest({
  ...mockTestsQuestionShuffleManifest,
  release: {
    version: "1.9.0",
    schemaVersion: 1,
  },
  actions: [
    ...mockTestsQuestionShuffleManifest.actions.map((action) => {
      if (action.key === "assessment.query") {
        return {
          ...action,
          description:
            "Query assessments/questions by view: assessment_list (opt search/limit/cursor/contextBlockId); assessment_detail, questions (with targets, no keys), launch_url (req assessmentId); question_list (opt search/limit/cursor).",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["view"],
            properties: {
              view: {
                type: "string",
                enum: [
                  "assessment_list",
                  "assessment_detail",
                  "questions",
                  "launch_url",
                  "question_list",
                ],
                description:
                  "Selects read mode: assessment_list (opt search, limit, cursor, contextBlockId); assessment_detail (req assessmentId; full config without answer keys); questions (req assessmentId; questions + targets, no answer keys); launch_url (req assessmentId); question_list (opt search, limit, cursor).",
              },
              search: withDesc(
                agentReadPageProperties.search,
                "Optional title/stem filter for assessment_list and question_list."
              ),
              limit: withDesc(
                agentReadPageProperties.limit,
                "Optional page size (1–50, default 25) for assessment_list and question_list."
              ),
              cursor: withDesc(
                agentReadPageProperties.cursor,
                "Optional pagination cursor from prior nextCursor for assessment_list and question_list."
              ),
              contextBlockId: {
                type: "string",
                format: "uuid",
                description:
                  "Optional Exam Prep block UUID filter for assessment_list.",
              },
              assessmentId: {
                type: "string",
                format: "uuid",
                description:
                  "Assessment UUID. Required for assessment_detail, questions, and launch_url.",
              },
            },
          },
        }
      }
      if (action.key === "attempt.query") {
        return {
          ...action,
          description:
            "Query attempts by view: attempt_list (opt assessmentId, status, search, limit, cursor); analysis (req attemptId); weak_topics (opt limit).",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["view"],
            properties: {
              view: {
                type: "string",
                enum: ["attempt_list", "analysis", "weak_topics"],
                description:
                  "Selects read mode: attempt_list (opt assessmentId, status, search, limit, cursor); analysis (req attemptId; full graded review); weak_topics (opt limit).",
              },
              search: withDesc(
                agentReadPageProperties.search,
                "Optional assessment title filter for attempt_list."
              ),
              limit: {
                type: ["integer", "null"],
                minimum: 1,
                maximum: 50,
                description:
                  "Optional max rows (1–50) for attempt_list and weak_topics (ignored for analysis).",
              },
              cursor: withDesc(
                agentReadPageProperties.cursor,
                "Optional pagination cursor from prior nextCursor for attempt_list (ignored for analysis)."
              ),
              assessmentId: {
                type: "string",
                format: "uuid",
                description:
                  "Optional assessment UUID filter for attempt_list.",
              },
              status: {
                type: "string",
                enum: ["IN_PROGRESS", "SUBMITTED", "EVALUATED", "ABANDONED"],
                description: "Optional attempt status filter for attempt_list.",
              },
              attemptId: {
                type: "string",
                format: "uuid",
                description: "Attempt UUID. Required for analysis.",
              },
            },
          },
        }
      }
      if (action.key === "assessment.create") {
        return {
          ...action,
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["title"],
            properties: assessmentAuthoringConfigPropertiesV190,
          },
        }
      }
      if (action.key === "assessment.update") {
        return {
          ...action,
          description:
            "Partially updates draft config (omit fields to preserve existing values; pass null to clear nullable fields). Echoes updated config without altering governance or publication state.",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["assessmentId", "expectedRevision"],
            properties: {
              assessmentId: {
                type: "string",
                format: "uuid",
                description: "UUID of the assessment to update.",
              },
              expectedRevision: {
                type: "integer",
                minimum: 1,
                description:
                  "Current integer revision from prior read/write output for optimistic locking.",
              },
              title: {
                type: "string",
                minLength: 1,
                maxLength: 200,
                description:
                  "Optional new title (1–200 non-whitespace chars). Omit to keep current title.",
              },
              instructions: withDesc(
                optionalMarkdown(20000),
                "Optional Markdown instructions (max 20,000 chars). Omit to keep current value; pass null to clear."
              ),
              durationMinutes: {
                type: ["integer", "null"],
                minimum: 1,
                maximum: 1440,
                description:
                  "Optional duration in minutes (1–1440). Omit to keep current value; pass null to clear.",
              },
              totalMarks: {
                type: ["number", "null"],
                minimum: 0.01,
                maximum: 999999.99,
                description:
                  "Optional configured total marks (0.01–999999.99). Omit to keep current value; pass null to clear.",
              },
              examBlockId: {
                type: ["string", "null"],
                format: "uuid",
                description:
                  "Study context: active Exam Prep exam, subject, chapter, or topic UUID. Omit to keep current value; pass null to unlink.",
              },
              blueprint: withDesc(
                blueprintAuthoringSchemaV190,
                "Partial blueprint update: provided keys merge into the existing blueprint; omitted keys are preserved."
              ),
              passingBenchmark: {
                type: ["number", "null"],
                minimum: 1,
                maximum: 100,
                description:
                  "Optional passing benchmark % (1–100). Omit to keep current value; pass null to reset to 33.",
              },
              distinctionBenchmark: {
                type: ["number", "null"],
                minimum: 1,
                maximum: 100,
                description:
                  "Optional distinction benchmark % (1–100). Omit to keep current value; pass null to reset to 70.",
              },
            },
          },
        }
      }
      if (action.key === "question.create-batch") {
        return {
          ...action,
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["items"],
            properties: {
              items: {
                type: "array",
                minItems: 1,
                maxItems: 20,
                description:
                  "Batch of 1–20 validated bank questions to create atomically.",
                items: questionBatchItemSchemaV190,
              },
            },
          },
        }
      }
      if (action.key === "question.update") {
        return {
          ...action,
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["questionId", "stem", "kind"],
            properties: {
              questionId: {
                type: "string",
                format: "uuid",
                description: "UUID of the question to update.",
              },
              ...questionPayloadPropertiesV190,
            },
          },
        }
      }
      if (action.key === "assessment.create-with-questions") {
        return {
          ...action,
          description:
            "Atomically creates a draft mock test with up to 40 allocations (existing questionId or up to 20 inline newQuestion items). Pass examBlockId and targets to link Exam Prep progress.",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["title"],
            properties: {
              ...assessmentAuthoringConfigPropertiesV190,
              items: {
                type: "array",
                maxItems: 40,
                description:
                  "Up to 40 paper allocations total (at most 20 inline newQuestion items per call). Each item must supply either questionId or newQuestion, never both.",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["marks"],
                  properties: {
                    questionId: {
                      type: "string",
                      format: "uuid",
                      description:
                        "Existing workspace bank question UUID (mutually exclusive with newQuestion).",
                    },
                    newQuestion: withDesc(
                      questionBatchItemSchemaV190,
                      "Inline new question to create and attach (mutually exclusive with questionId; max 20 inline per call)."
                    ),
                    section: {
                      type: ["string", "null"],
                      minLength: 1,
                      maxLength: 40,
                      description:
                        "Optional section key matching an entry in blueprint.sections.",
                    },
                    position: {
                      type: "integer",
                      minimum: 0,
                      maximum: 9999,
                      description:
                        "Optional zero-based position on the paper; defaults to array index.",
                    },
                    marks: marksSchemaV190,
                    negativeMarks: negativeMarksSchemaV190,
                  },
                },
              },
            },
          },
        }
      }
      if (action.key === "assessment.apply-paper-changes") {
        return {
          ...action,
          description:
            "Atomically applies up to 40 paper edits (add_existing, create_and_add up to 20 inline, update_allocation, remove_from_paper, reorder) plus optional sections with expectedRevision locking.",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["assessmentId", "expectedRevision", "operations"],
            properties: {
              assessmentId: {
                type: "string",
                format: "uuid",
                description: "UUID of the draft assessment to edit.",
              },
              expectedRevision: {
                type: "integer",
                minimum: 1,
                description:
                  "Current integer revision from prior read/write output for optimistic locking.",
              },
              sections: sectionsSchemaV190,
              operations: {
                type: "array",
                minItems: 1,
                maxItems: 40,
                description:
                  "Ordered batch of 1–40 paper operations executed atomically.",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["op"],
                  properties: {
                    op: {
                      type: "string",
                      enum: [
                        "add_existing",
                        "create_and_add",
                        "update_allocation",
                        "remove_from_paper",
                        "reorder",
                      ],
                      description:
                        "Operation type: add_existing (questionId + opt section/position/marks/negativeMarks); create_and_add (question + opt section/position/marks/negativeMarks); update_allocation (questionId + opt section/marks/negativeMarks); remove_from_paper (questionId); reorder (questionIds).",
                    },
                    questionId: {
                      type: "string",
                      format: "uuid",
                      description:
                        "Required for add_existing, update_allocation, and remove_from_paper.",
                    },
                    question: withDesc(
                      questionBatchItemSchemaV190,
                      "Required for create_and_add (max 20 inline new questions per call)."
                    ),
                    section: {
                      type: ["string", "null"],
                      minLength: 1,
                      maxLength: 40,
                      description:
                        "Optional section key for add_existing, create_and_add, or update_allocation (null unassigns).",
                    },
                    position: {
                      type: "integer",
                      minimum: 0,
                      maximum: 9999,
                      description:
                        "Optional zero-based position for add_existing or create_and_add.",
                    },
                    marks: marksSchemaV190,
                    negativeMarks: negativeMarksSchemaV190,
                    questionIds: {
                      type: "array",
                      uniqueItems: true,
                      maxItems: 200,
                      items: { type: "string", format: "uuid" },
                      description:
                        "Required for reorder: complete unique ordered list of question UUIDs on the paper.",
                    },
                  },
                },
              },
            },
          },
        }
      }
      if (action.key === "assessment.manage-draft") {
        return {
          ...action,
          description:
            "Rename a draft assessment (operation: rename; req assessmentId, expectedRevision, title) or clone a shared test (operation: clone; req sourceAssessmentId, opt targetTitle).",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["operation"],
            properties: {
              operation: {
                type: "string",
                enum: ["rename", "clone"],
                description:
                  "rename requires assessmentId, expectedRevision, and title. clone requires sourceAssessmentId (optional targetTitle).",
              },
              assessmentId: {
                type: "string",
                format: "uuid",
                description: "Target assessment UUID. Required for rename.",
              },
              expectedRevision: {
                type: "integer",
                minimum: 1,
                description:
                  "Current integer revision for rename optimistic locking.",
              },
              title: {
                type: "string",
                minLength: 1,
                maxLength: 200,
                description: "New title (1–200 chars). Required for rename.",
              },
              sourceAssessmentId: {
                type: "string",
                format: "uuid",
                description:
                  "Accessible shared/community assessment UUID. Required for clone.",
              },
              targetTitle: {
                type: ["string", "null"],
                minLength: 1,
                maxLength: 120,
                description: "Optional custom title for the cloned draft.",
              },
            },
          },
        }
      }
      if (action.key === "attempt.manage") {
        return {
          ...action,
          description:
            "Start/resume an attempt (create), save answers (record_answers using expectedRevision), or submit (submit using expectedAnswerRevision). Share launchUrl instead unless user asks to answer in chat.",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["operation"],
            properties: {
              operation: {
                type: "string",
                enum: ["create", "record_answers", "submit"],
                description:
                  "create (req assessmentId, opt community); record_answers (req attemptId, expectedRevision, answers); submit (req attemptId; pass expectedAnswerRevision for open attempts).",
              },
              assessmentId: {
                type: "string",
                format: "uuid",
                description: "Published assessment UUID. Required for create.",
              },
              community: {
                type: "boolean",
                description:
                  "Optional flag for create: set true to start/resume a shared practice paper in your personal workspace.",
              },
              attemptId: {
                type: "string",
                format: "uuid",
                description:
                  "Attempt UUID. Required for record_answers and submit.",
              },
              expectedRevision: {
                type: "integer",
                minimum: 0,
                description:
                  "Answer revision lock required for operation='record_answers' (NOT submit — use expectedAnswerRevision for submit).",
              },
              expectedAnswerRevision: {
                type: "integer",
                minimum: 0,
                description:
                  "Answer revision lock for operation='submit' on open attempts (NOT record_answers — use expectedRevision for record_answers).",
              },
              answers: {
                type: "array",
                minItems: 1,
                maxItems: 50,
                description:
                  "Batch of 1–50 answers to save atomically. Required for record_answers.",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["questionId"],
                  properties: {
                    questionId: {
                      type: "string",
                      format: "uuid",
                      description: "UUID of the question being answered.",
                    },
                    selectedOptionKeys: {
                      type: "array",
                      maxItems: 26,
                      uniqueItems: true,
                      items: { type: "string", minLength: 1, maxLength: 2 },
                      description:
                        "Selected choice key(s) for SINGLE_CHOICE, MULTIPLE_CHOICE, or TRUE_FALSE.",
                    },
                    answerText: {
                      type: ["string", "null"],
                      maxLength: 8000,
                      description:
                        "Numeric response text for NUMERIC questions (pass null to clear).",
                    },
                    timeSpentSeconds: {
                      type: ["integer", "null"],
                      minimum: 0,
                      maximum: 86400,
                      description:
                        "Optional elapsed seconds spent on this question (0–86400).",
                    },
                  },
                },
              },
            },
          },
        }
      }
      if (action.key === "mock-tests.delete") {
        return {
          ...action,
          description:
            "Archive an assessment (entity: assessment; req assessmentId, expectedRevision) or bank question (entity: question; req questionId) while retaining history.",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["entity"],
            properties: {
              entity: {
                type: "string",
                enum: ["assessment", "question"],
                description:
                  "assessment requires assessmentId and expectedRevision; question requires questionId.",
              },
              assessmentId: {
                type: "string",
                format: "uuid",
                description:
                  "Assessment UUID. Required when entity='assessment'.",
              },
              expectedRevision: {
                type: "integer",
                minimum: 1,
                description:
                  "Current integer revision for entity='assessment' optimistic locking.",
              },
              questionId: {
                type: "string",
                format: "uuid",
                description: "Question UUID. Required when entity='question'.",
              },
            },
          },
        }
      }
      if (action.key === "assessment.publish-private") {
        return {
          ...action,
          description:
            "Publishes an immutable private test version in a personal workspace (no visibility/cloning expansion) and returns the playable CBT launchUrl.",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["assessmentId", "expectedRevision"],
            properties: {
              assessmentId: {
                type: "string",
                format: "uuid",
                description: "UUID of the draft assessment to publish.",
              },
              expectedRevision: {
                type: "integer",
                minimum: 0,
                description:
                  "Current integer revision from prior create/update output.",
              },
              resultReleaseAt: {
                type: ["string", "null"],
                maxLength: 40,
                description:
                  "Optional UTC ISO timestamp to hold scores until release.",
              },
              revealSolutions: {
                type: "boolean",
                description:
                  "Optional flag; set false to hide worked solutions in review.",
              },
            },
          },
        }
      }
      if (action.key === "assessment.publish-workspace") {
        return {
          ...action,
          description:
            "Publishes an immutable test version scoped to a shared workspace (no public/cloning expansion) and returns the playable CBT launchUrl.",
          inputSchema: {
            type: "object",
            additionalProperties: false,
            required: ["assessmentId", "expectedRevision"],
            properties: {
              assessmentId: {
                type: "string",
                format: "uuid",
                description: "UUID of the draft assessment to publish.",
              },
              expectedRevision: {
                type: "integer",
                minimum: 0,
                description:
                  "Current integer revision from prior create/update output.",
              },
              resultReleaseAt: {
                type: ["string", "null"],
                maxLength: 40,
                description:
                  "Optional UTC ISO timestamp to hold scores until release.",
              },
              revealSolutions: {
                type: "boolean",
                description:
                  "Optional flag; set false to hide worked solutions in review.",
              },
            },
          },
        }
      }
      return action
    }),
    {
      key: "assessment.get-detail",
      name: "Get test details",
      description:
        "Returns full assessment configuration (title, revision, status, timing, marks, instructions, benchmarks, blueprint, questionCount) without answer keys.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["assessmentId"],
        properties: {
          assessmentId: {
            type: "string",
            format: "uuid",
            description: "UUID of the assessment to inspect.",
          },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.assessment",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
  ],
})

// ─── Question PYQ / Source Provenance & Tags (1.10.0) ────────────────────────

const questionSourceSchemaV1100 = {
  type: ["object", "null"] as const,
  additionalProperties: false,
  description:
    "Optional PYQ or source provenance metadata (pass null to clear on update).",
  properties: {
    isPyq: {
      type: "boolean",
      description:
        "True when this question is a Previous Year Question (PYQ).",
    },
    exam: {
      type: ["string", "null"] as const,
      maxLength: 80,
      description:
        "Optional exam name (max 80 chars, e.g. 'GATE CSIT', 'GATE DA', 'IBPS PO').",
    },
    year: {
      type: ["integer", "null"] as const,
      minimum: 1950,
      maximum: 2100,
      description: "Optional exam year (integer 1950–2100, e.g. 2024).",
    },
    shift: {
      type: ["string", "null"] as const,
      maxLength: 40,
      description:
        "Optional paper shift or set label (max 40 chars, e.g. 'Set 1', 'Shift 2').",
    },
    label: {
      type: ["string", "null"] as const,
      maxLength: 120,
      description:
        "Optional free-form source label (max 120 chars, e.g. 'GO Classes Quiz 4', 'AI Practice').",
    },
  },
}

const questionTagsSchemaV1100 = {
  type: "array",
  maxItems: 10,
  description:
    "Optional question tags (up to 10 trimmed lowercase strings, 1–40 chars each; duplicates removed).",
  items: {
    type: "string",
    minLength: 1,
    maxLength: 40,
  },
}

const questionMetadataPropertiesV1100 = {
  source: questionSourceSchemaV1100,
  tags: questionTagsSchemaV1100,
}

export const mockTestsQuestionTagsManifest = parseToolManifest({
  ...structuredClone(mockTestsErgonomicsManifest),
  release: {
    version: "1.10.0",
    schemaVersion: 1,
  },
  actions: structuredClone(mockTestsErgonomicsManifest.actions).map(
    (action) => {
      const properties = action.inputSchema.properties as Record<
        string,
        unknown
      >
      if (action.key === "question.create-batch") {
        const itemsProp = properties.items as {
          items: { properties: Record<string, unknown> }
        }
        itemsProp.items.properties = {
          ...itemsProp.items.properties,
          ...questionMetadataPropertiesV1100,
        }
      } else if (action.key === "question.update") {
        action.inputSchema.properties = {
          ...properties,
          ...questionMetadataPropertiesV1100,
        }
      } else if (action.key === "assessment.create-with-questions") {
        const itemsProp = properties.items as {
          items: {
            properties: {
              newQuestion: { properties: Record<string, unknown> }
            }
          }
        }
        itemsProp.items.properties.newQuestion.properties = {
          ...itemsProp.items.properties.newQuestion.properties,
          ...questionMetadataPropertiesV1100,
        }
      } else if (action.key === "assessment.apply-paper-changes") {
        const opsProp = properties.operations as {
          items: {
            properties: {
              question: { properties: Record<string, unknown> }
            }
          }
        }
        opsProp.items.properties.question.properties = {
          ...opsProp.items.properties.question.properties,
          ...questionMetadataPropertiesV1100,
        }
      }
      return action
    }
  ),
})

// ─── Practice Room & Unified Evidence (1.11.0) ───────────────────────────────

export const mockTestsPracticeRoomManifest = parseToolManifest({
  ...structuredClone(mockTestsQuestionTagsManifest),
  release: {
    version: "1.11.0",
    schemaVersion: 1,
  },
  actions: [
    ...structuredClone(mockTestsQuestionTagsManifest.actions),
    {
      key: "practice.create-session",
      name: "Create practice session",
      description:
        "Creates an untimed Practice Room session from questionIds (1–50) or multi-subject/tag/PYQ/history filters (no Assessment/Attempt created). Returns launchUrl.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title"],
        properties: {
          title: {
            type: "string",
            minLength: 1,
            maxLength: 160,
            description:
              "Short descriptive title (e.g. 'Daily Mixed PYQ Drill — OS & Algo').",
          },
          note: {
            type: ["string", "null"],
            maxLength: 1000,
            description:
              "Optional coaching note shown on the session card in Practice Room.",
          },
          questionIds: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            uniqueItems: true,
            items: { type: "string", format: "uuid" },
            description:
              "Explicit ordered list of workspace question UUIDs (1–50). Omit when using filters.",
          },
          filters: {
            type: "object",
            additionalProperties: false,
            description:
              "Smart question selector rules (supports multi-subject/chapter/topic, PYQ, cross-cutting tags, historyStatus, ordering, and limit).",
            properties: {
              blockIds: {
                type: "array",
                maxItems: 50,
                items: { type: "string", format: "uuid" },
                description:
                  "Agent-visible Exam Prep exam/subject/chapter/topic block UUIDs (parents automatically expand to descendant topics).",
              },
              pyq: {
                type: "string",
                enum: ["ALL", "PYQ", "NON_PYQ"],
                description:
                  "Filter by PYQ provenance (ALL, PYQ, or NON_PYQ).",
              },
              tags: {
                type: "array",
                maxItems: 20,
                items: { type: "string", minLength: 1, maxLength: 40 },
                description:
                  "Cross-cutting tags (lowercase-normalized; matches questions with any listed tag). Use blockIds/targets for syllabus hierarchy instead of duplicating subject/topic names in tags.",
              },
              difficulties: {
                type: "array",
                maxItems: 5,
                items: { type: "integer", minimum: 1, maximum: 5 },
                description: "Optional difficulty levels (1–5).",
              },
              kinds: {
                type: "array",
                maxItems: 5,
                items: {
                  type: "string",
                  enum: [
                    "SINGLE_CHOICE",
                    "MULTIPLE_CHOICE",
                    "TRUE_FALSE",
                    "NUMERIC",
                    "SHORT_ANSWER",
                  ],
                },
                description: "Optional question kinds filter.",
              },
              historyStatus: {
                type: "string",
                enum: ["ALL", "unseen", "wrong_before", "mastered"],
                description:
                  "Filter by Practice Room history status (ALL, unseen, wrong_before, or mastered).",
              },
              order: {
                type: "string",
                enum: ["interleaved", "weak_first", "random"],
                description:
                  "Question ordering mode (interleaved mixes topics round-robin; weak_first prioritizes missed and low-proficiency topics; random shuffles).",
              },
              limit: {
                type: "integer",
                minimum: 1,
                maximum: 50,
                description: "Max questions in session (1–50, default 20).",
              },
            },
          },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.question",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["mock-tests.question"],
      },
    },
    {
      key: "practice.query",
      name: "Query practice room",
      description:
        "Query Practice Room by view: insights (summary, unified weakTopics, recurringMisses), session_list (active/completed sessions), or session_detail (req sessionId; never exposes unchecked answer keys).",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["view"],
        properties: {
          view: {
            type: "string",
            enum: ["insights", "session_list", "session_detail"],
            description:
              "Selects read mode: insights (opt days, blockIds, limit), session_list (opt status, limit), or session_detail (req sessionId).",
          },
          days: {
            type: ["integer", "null"],
            minimum: 1,
            maximum: 365,
            description:
              "Lookback window in days for insights (1–365, default 30).",
          },
          blockIds: {
            type: "array",
            maxItems: 50,
            items: { type: "string", format: "uuid" },
            description:
              "Optional Exam Prep block UUID scope for insights (parents expand to descendants).",
          },
          limit: {
            type: ["integer", "null"],
            minimum: 1,
            maximum: 50,
            description: "Optional max rows (1–50).",
          },
          status: {
            type: "string",
            enum: ["ACTIVE", "COMPLETED"],
            description: "Optional status filter for session_list.",
          },
          sessionId: {
            type: "string",
            format: "uuid",
            description:
              "Practice session UUID. Required when view is 'session_detail'.",
          },
        },
      },
      output: {
        rootBlockTypeKey: "mock-tests.question",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
  ],
})

// ─── Study Timeline & Recent Activity Read View (1.12.0) ─────────────────────

const mockTestsRecentActivityActions = structuredClone(
  mockTestsPracticeRoomManifest.actions
).map((action) => {
  if (action.key !== "practice.query") return action
  const props = action.inputSchema.properties as Record<string, unknown>
  return {
    ...action,
    description:
      "Query Practice Room: insights, session_list, session_detail (req sessionId; no unchecked keys), or recent_activity (date, month, fromDate/toDate <=366d, days 1–366, kind, limit <=200; streaks, totals, events & stale topics).",
    inputSchema: {
      ...action.inputSchema,
      properties: {
        ...props,
        view: {
          type: "string",
          enum: [
            "insights",
            "session_list",
            "session_detail",
            "recent_activity",
          ],
          description:
            "Selects read mode: insights, session_list, session_detail (req sessionId), or recent_activity (date, month, fromDate/toDate <=366d, days 1–366, kind, limit <=200).",
        },
        days: {
          type: ["integer", "null"],
          minimum: 1,
          maximum: 366,
          description:
            "Rolling lookback window in days (insights default 30, recent_activity default 14, 1–366 when date/month/fromDate/toDate omitted; 1 = today).",
        },
        limit: {
          type: ["integer", "null"],
          minimum: 1,
          maximum: 200,
          description:
            "Optional max rows (1–50 for insights/session_list; 1–200 default 50 for recent_activity events).",
        },
        date: {
          type: ["string", "null"],
          maxLength: 10,
          description:
            "Optional exact calendar day (YYYY-MM-DD in workspace timezone) for recent_activity; takes precedence over month, fromDate/toDate, and days.",
        },
        month: {
          type: ["string", "null"],
          maxLength: 7,
          description:
            "Optional calendar month (YYYY-MM) for recent_activity; expands to 1st–last day of month (precedence after date, before fromDate/toDate).",
        },
        fromDate: {
          type: ["string", "null"],
          maxLength: 10,
          description:
            "Optional inclusive start date (YYYY-MM-DD) for recent_activity custom range (max 366 days).",
        },
        toDate: {
          type: ["string", "null"],
          maxLength: 10,
          description:
            "Optional inclusive end date (YYYY-MM-DD) for recent_activity custom range (defaults to today when only fromDate is set).",
        },
        kind: {
          type: "string",
          enum: ["all", "learning", "revision", "practice", "test"],
          description:
            "Optional activity stage filter for recent_activity (all, learning, revision, practice, or test).",
        },
      },
    },
  }
})

export const mockTestsRecentActivityManifest = parseToolManifest({
  ...structuredClone(mockTestsPracticeRoomManifest),
  release: {
    version: "1.12.0",
    schemaVersion: 1,
  },
  actions: mockTestsRecentActivityActions,
})

// ─── Question Source Marks (1.13.0) ──────────────────────────────────────────

const questionSourceMarksFieldV1130 = {
  type: ["number", "null"] as const,
  minimum: 0.25,
  maximum: 100,
  description:
    "Optional original exam weightage (0.25–100, max 2 decimal places, e.g. 1 or 2 for GATE PYQs).",
}

function withSourceMarks(sourceSchema: Record<string, unknown>) {
  const properties = sourceSchema.properties as Record<string, unknown>
  return {
    ...sourceSchema,
    properties: {
      ...properties,
      marks: questionSourceMarksFieldV1130,
    },
  }
}

const mockTestsQuestionSourceMarksActions = structuredClone(
  mockTestsRecentActivityManifest.actions
).map((action) => {
  const properties = action.inputSchema.properties as Record<string, unknown>
  if (action.key === "question.create-batch") {
    const itemsProp = properties.items as {
      items: { properties: Record<string, unknown> }
    }
    itemsProp.items.properties.source = withSourceMarks(
      itemsProp.items.properties.source as Record<string, unknown>
    )
  } else if (action.key === "question.update") {
    properties.source = withSourceMarks(
      properties.source as Record<string, unknown>
    )
  } else if (action.key === "assessment.create-with-questions") {
    const itemsProp = properties.items as {
      items: {
        properties: {
          newQuestion: { properties: Record<string, unknown> }
        }
      }
    }
    itemsProp.items.properties.newQuestion.properties.source = withSourceMarks(
      itemsProp.items.properties.newQuestion.properties.source as Record<
        string,
        unknown
      >
    )
  } else if (action.key === "assessment.apply-paper-changes") {
    const opsProp = properties.operations as {
      items: {
        properties: {
          question: { properties: Record<string, unknown> }
        }
      }
    }
    opsProp.items.properties.question.properties.source = withSourceMarks(
      opsProp.items.properties.question.properties.source as Record<
        string,
        unknown
      >
    )
  }
  return action
})

export const mockTestsQuestionSourceMarksManifest = parseToolManifest({
  ...structuredClone(mockTestsRecentActivityManifest),
  release: {
    version: "1.13.0",
    schemaVersion: 1,
  },
  actions: mockTestsQuestionSourceMarksActions,
})
