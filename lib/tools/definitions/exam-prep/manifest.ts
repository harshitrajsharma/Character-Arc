import { parseToolManifest } from "@/lib/tools/contracts"
import { agentReadPageProperties } from "@/lib/tools/agent-read-contract"

// ─── Shared property helpers ───────────────────────────────────────────────

const optionalText = (maxLength: number) => ({
  type: ["string", "null"] as const,
  maxLength,
})

// ─── Block property schemas ────────────────────────────────────────────────

/** Topic-level progress properties stored in the block's `properties` JSONB. */
const topicPropertiesSchema = {
  type: "object",
  additionalProperties: false,
  required: ["learningStatus", "revisionCount", "practiceCount", "testCount"],
  properties: {
    /** Whether the topic has been learned at least once. Must be true before
     *  revision/practice/test counts can advance. */
    learningStatus: { type: "boolean" },
    /** Number of completed revisions (0–5 for important topics, 0–3 otherwise). */
    revisionCount: { type: "integer", minimum: 0, maximum: 5 },
    /** Number of completed practice sessions. */
    practiceCount: { type: "integer", minimum: 0, maximum: 5 },
    /** Number of completed test sessions. */
    testCount: { type: "integer", minimum: 0, maximum: 5 },
    /** ISO-8601 datetime of the last revision event. */
    lastRevised: optionalText(32),
    /** ISO-8601 datetime when learning was most recently completed. */
    learningCompletedAt: optionalText(32),
    /** ISO-8601 datetime of the last practice event. */
    lastPracticed: optionalText(32),
    /** ISO-8601 datetime when the next revision is due (spaced repetition). */
    nextRevision: optionalText(32),
    /** Whether this topic is flagged as high-importance (1.5× weight in rollup). */
  },
}

const chapterPropertiesSchema = {
  type: "object",
  additionalProperties: false,
  required: [],
  properties: {/** Whether this chapter is high-priority. */},
}

const subjectPropertiesSchema = {
  type: "object",
  additionalProperties: false,
  required: [],
  properties: {
    /** Percentage weight of this subject in the exam (0–100). */
    /** User's starting knowledge level. */
    /** Expected marks from this subject (optional, for planning). */
    /** Progress Policy overrides for this subject */
    revisionTarget: { type: "integer", minimum: 1, maximum: 100 },
    practiceTarget: { type: "integer", minimum: 1, maximum: 100 },
    highYieldRevisionTarget: { type: "integer", minimum: 1, maximum: 100 },
    highYieldPracticeTarget: { type: "integer", minimum: 1, maximum: 100 },
    chapterTestTarget: { type: "integer", minimum: 0, maximum: 100 },
    subjectTestTarget: { type: "integer", minimum: 0, maximum: 100 },
  },
}

const examPropertiesSchema = {
  type: "object",
  additionalProperties: false,
  required: [],
  properties: {
    /** Short exam code, e.g. "EXAM-2027". */
    /** Conducting body, e.g. "Examination Board". */
    /** Total duration in minutes. */
    /** Total marks available. */
    /** User's target marks. */
    /** ISO-8601 date of the exam (YYYY-MM-DD). */
    /** Official URL for exam information. */
  },
}

// ─── Action input schemas ──────────────────────────────────────────────────

const topicIdInput = { topicId: { type: "string", format: "uuid" } }
const subjectIdInput = { subjectId: { type: "string", format: "uuid" } }
const examIdInput = { examId: { type: "string", format: "uuid" } }
const testRecordIdInput = { testRecordId: { type: "string", format: "uuid" } }
const scheduledTestIdInput = {
  scheduledTestId: { type: "string", format: "uuid" },
}
const scheduledTestScopeInput = {
  scope: {
    type: "string",
    enum: ["subject", "chapter", "multi-chapter"],
  },
}
const scheduledTestTargetsInput = {
  targetChapterIds: {
    type: "array",
    maxItems: 100,
    uniqueItems: true,
    items: { type: "string", format: "uuid" },
  },
}

export const examPrepManifest = parseToolManifest({
  manifestVersion: 1,
  tool: {
    key: "core.exam-prep",
    name: "Exam Prep",
    description:
      "Track exam subjects, chapters, and topics through four study stages: Learn, Revise, Practice, and Test.",
    icon: "graduation-cap",
    category: "learn",
  },
  release: {
    version: "1.12.0",
    schemaVersion: 1,
  },
  routes: {
    home: "/tools/exam-prep",
    create: "/tools/exam-prep/new",
  },
  defaultGrants: [
    {
      permissionKey: "blocks.read.owned",
      effect: "allow",
      constraints: {
        origin: "installation",
        blockTypeKeys: [
          "exam-prep.exam",
          "exam-prep.subject",
          "exam-prep.chapter",
          "exam-prep.topic",
        ],
      },
    },
    {
      permissionKey: "blocks.write.owned",
      effect: "allow",
      constraints: {
        origin: "installation",
        blockTypeKeys: [
          "exam-prep.exam",
          "exam-prep.subject",
          "exam-prep.chapter",
          "exam-prep.topic",
        ],
      },
    },
  ],

  // ─── Block types ─────────────────────────────────────────────────────────
  blockTypes: [
    {
      key: "exam-prep.exam",
      name: "Exam",
      description: "An exam with a date, target, and set of subjects.",
      kind: "container",
      schemaVersion: 1,
      propertiesSchema: examPropertiesSchema,
    },
    {
      key: "exam-prep.subject",
      name: "Subject",
      description:
        "A subject in an exam with weightage and four-stage progress tracking.",
      kind: "container",
      schemaVersion: 1,
      propertiesSchema: subjectPropertiesSchema,
    },
    {
      key: "exam-prep.chapter",
      name: "Chapter",
      description:
        "A chapter within a subject, grouping related topics together.",
      kind: "container",
      schemaVersion: 1,
      propertiesSchema: chapterPropertiesSchema,
    },
    {
      key: "exam-prep.topic",
      name: "Topic",
      description:
        "An atomic study topic tracking Learn, Revise, Practice, and Test completion.",
      kind: "entity",
      schemaVersion: 1,
      propertiesSchema: topicPropertiesSchema,
    },
  ],

  // ─── Relation types ───────────────────────────────────────────────────────
  relationTypes: [
    {
      key: "exam-prep.exam-has-subject",
      name: "Exam has subject",
      description:
        "Links an exam to a subject. A subject can belong to multiple exams (e.g. Linear Algebra in GATE and GRE).",
      sourceBlockTypeKey: "exam-prep.exam",
      targetBlockTypeKey: "exam-prep.subject",
      cardinality: "many_to_many",
    },
    {
      key: "exam-prep.subject-has-chapter",
      name: "Subject has chapter",
      description: "Connects a subject to one of its chapters.",
      sourceBlockTypeKey: "exam-prep.subject",
      targetBlockTypeKey: "exam-prep.chapter",
      cardinality: "one_to_many",
    },
    {
      key: "exam-prep.chapter-has-topic",
      name: "Chapter has topic",
      description: "Connects a chapter to one of its topics.",
      sourceBlockTypeKey: "exam-prep.chapter",
      targetBlockTypeKey: "exam-prep.topic",
      cardinality: "one_to_many",
    },
  ],

  // ─── Agent-callable actions ───────────────────────────────────────────────
  actions: [
    {
      key: "exam.create",
      name: "Create exam",
      description: "Creates an exam prep container.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: 120 },
          summary: { type: ["string", "null"], maxLength: 4000 },
          expectedStartDate: { type: ["string", "null"], maxLength: 32 },
          targetMarks: { type: "number", minimum: 0 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: ["exam-prep.exam"],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "exam.update",
      name: "Update exam",
      description: "Updates an exam's basic details.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId", "title"],
        properties: {
          examId: { type: "string", format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          summary: { type: ["string", "null"], maxLength: 4000 },
          expectedStartDate: { type: ["string", "null"], maxLength: 32 },
          targetMarks: { type: "number", minimum: 0 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "exam.update-settings",
      name: "Update exam settings",
      description: "Updates advanced exam settings.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId"],
        properties: {
          examId: { type: "string", format: "uuid" },
          examCode: { type: ["string", "null"], maxLength: 80 },
          conductingBody: { type: ["string", "null"], maxLength: 120 },
          targetMarks: { type: ["number", "null"], minimum: 0 },
          targetRank: { type: ["integer", "null"], minimum: 1 },
          scheduleStatus: {
            type: "string",
            enum: [
              "EXPECTED",
              "ANNOUNCED",
              "CONFIRMED",
              "POSTPONED",
              "CANCELLED",
            ],
          },
          expectedStartDate: { type: ["string", "null"], maxLength: 32 },
          expectedEndDate: { type: ["string", "null"], maxLength: 32 },
          patternVersion: { type: "integer", minimum: 1 },
          durationMinutes: { type: ["integer", "null"], minimum: 1 },
          totalMarks: {
            type: ["number", "null"],
            minimum: 0.01,
            maximum: 999999.99,
          },
          officialUrl: { type: ["string", "null"], maxLength: 512 },
          scoringRules: {
            type: "object",
            additionalProperties: false,
            properties: {
              correctMarks: { type: "number" },
              incorrectMarks: { type: "number", maximum: 0 },
              unansweredMarks: { type: "number" },
            },
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "exam.delete",
      name: "Permanently delete exam",
      description:
        "Permanently deletes an exam and syllabus content that is not used by another active exam.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId"],
        properties: {
          examId: { type: "string", format: "uuid" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [
          "exam-prep.exam",
          "exam-prep.subject",
          "exam-prep.chapter",
          "exam-prep.topic",
        ],
      },
    },
    {
      key: "subject.create",
      name: "Create subject",
      description: "Creates a subject under an exam.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId", "title", "weightage"],
        properties: {
          examId: { type: "string", format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          summary: { type: "string", minLength: 1, maxLength: 4000 },
          weightage: { type: "number", minimum: 0, maximum: 100 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: ["exam-prep.subject"],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "exam.attach-subject",
      name: "Attach subject to exam",
      description:
        "Links an existing subject to an exam with exam-specific settings.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId", "subjectId", "weightage"],
        properties: {
          examId: { type: "string", format: "uuid" },
          subjectId: { type: "string", format: "uuid" },
          weightage: { type: "number", minimum: 0, maximum: 100 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam", "exam-prep.subject"],
      },
    },
    {
      key: "exam.detach-subject",
      name: "Detach subject from exam",
      description:
        "Removes an exam-subject link without deleting the shared subject syllabus.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId", "subjectId"],
        properties: {
          examId: { type: "string", format: "uuid" },
          subjectId: { type: "string", format: "uuid" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam", "exam-prep.subject"],
      },
    },
    {
      key: "exam.reorder-subjects",
      name: "Reorder exam subjects",
      description: "Reorders the subjects attached to one exam.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId", "subjectIds"],
        properties: {
          examId: { type: "string", format: "uuid" },
          subjectIds: {
            type: "array",
            uniqueItems: true,
            maxItems: 500,
            items: { type: "string", format: "uuid" },
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "chapter.create",
      name: "Create chapter",
      description: "Creates a chapter under a subject.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["subjectId", "title", "important"],
        properties: {
          subjectId: { type: "string", format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          summary: { type: "string", minLength: 1, maxLength: 4000 },
          important: { type: "boolean" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.chapter",
        createsBlockTypeKeys: ["exam-prep.chapter"],
        writesBlockTypeKeys: ["exam-prep.subject"],
      },
    },
    {
      key: "topic.create",
      name: "Create topic",
      description: "Creates a topic under a chapter.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["chapterId", "title", "important"],
        properties: {
          chapterId: { type: "string", format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          summary: { type: "string", minLength: 1, maxLength: 4000 },
          important: { type: "boolean" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: ["exam-prep.topic"],
        writesBlockTypeKeys: ["exam-prep.chapter"],
      },
    },
    {
      key: "chapter.update",
      name: "Update chapter",
      description: "Updates a chapter's properties.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["chapterId", "title", "important"],
        properties: {
          chapterId: { type: "string", format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          important: { type: "boolean" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.chapter",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.chapter"],
      },
    },
    {
      key: "chapter.delete",
      name: "Delete chapter",
      description: "Deletes a chapter.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["chapterId"],
        properties: {
          chapterId: { type: "string", format: "uuid" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.chapter",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.chapter"],
      },
    },
    {
      key: "topic.update",
      name: "Update topic",
      description: "Updates a topic's properties.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topicId", "title", "important"],
        properties: {
          ...topicIdInput,
          title: { type: "string", minLength: 1, maxLength: 120 },
          important: { type: "boolean" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.topic"],
      },
    },
    {
      key: "topic.delete",
      name: "Delete topic",
      description: "Deletes a topic.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topicId"],
        properties: {
          ...topicIdInput,
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.topic"],
      },
    },
    {
      key: "chapter.reorder",
      name: "Reorder chapters",
      description: "Reorders chapters within a subject.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["subjectId", "chapterIds"],
        properties: {
          ...subjectIdInput,
          chapterIds: {
            type: "array",
            uniqueItems: true,
            items: { type: "string", format: "uuid" },
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.subject"],
      },
    },
    {
      key: "topic.reorder",
      name: "Reorder topics",
      description: "Reorders topics within a chapter.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["chapterId", "topicIds"],
        properties: {
          chapterId: { type: "string", format: "uuid" },
          topicIds: {
            type: "array",
            uniqueItems: true,
            items: { type: "string", format: "uuid" },
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.chapter",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.chapter"],
      },
    },
    {
      key: "topic.set-progress",
      name: "Set topic progress count",
      description: "Sets revision/practice/test count directly for a topic.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topicId", "stage", "count"],
        properties: {
          ...topicIdInput,
          stage: { type: "string", enum: ["revision", "practice", "test"] },
          count: { type: "integer", minimum: 0, maximum: 100 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.topic"],
      },
    },
    // ── Topic progress mutations ───────────────────────────────────────────
    {
      key: "topic.set-learning",
      name: "Set topic learning status",
      description:
        "Marks a topic as learned (or unlearned). Learning must be true before revision, practice, or test can advance.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topicId", "learned"],
        properties: {
          ...topicIdInput,
          learned: {
            type: "boolean",
            description: "true to mark learned, false to unmark.",
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.topic"],
      },
    },
    {
      key: "topic.record-revision",
      name: "Record topic revision",
      description:
        "Increments the revision count for a topic. Topic must be learned first. Updates spaced-repetition schedule.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topicId"],
        properties: {
          ...topicIdInput,
          note: {
            type: ["string", "null"],
            maxLength: 500,
            description: "Optional note about this revision session.",
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.topic"],
      },
    },
    {
      key: "topic.record-practice",
      name: "Record topic practice",
      description:
        "Increments the practice count for a topic. Topic must be learned first.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topicId"],
        properties: {
          ...topicIdInput,
          note: { type: ["string", "null"], maxLength: 500 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.topic"],
      },
    },
    {
      key: "topic.record-test",
      name: "Record topic test",
      description:
        "[DEPRECATED – use test-record.create] Increments the legacy test count for a topic. Retained for backward compatibility only.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topicId"],
        properties: {
          ...topicIdInput,
          note: { type: ["string", "null"], maxLength: 500 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.topic"],
      },
    },

    // ── Canonical TestRecord mutations ─────────────────────────────────────
    // Scheduled test planning and lifecycle
    {
      key: "scheduled-test.create",
      name: "Schedule test",
      description:
        "Creates a personal test plan scoped to one exam and subject, with optional chapter targets and date.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId", "subjectId", "title", "scope", "targetChapterIds"],
        properties: {
          ...examIdInput,
          ...subjectIdInput,
          ...scheduledTestScopeInput,
          ...scheduledTestTargetsInput,
          title: { type: "string", minLength: 1, maxLength: 120 },
          scheduledFor: { type: ["string", "null"], format: "date" },
          durationMinutes: {
            type: ["integer", "null"],
            minimum: 1,
            maximum: 1440,
          },
          totalMarks: {
            type: ["number", "null"],
            minimum: 0.01,
            maximum: 999999.99,
          },
          notes: { type: ["string", "null"], maxLength: 2000 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "scheduled-test.update",
      name: "Update scheduled test",
      description:
        "Updates the plan, scope, chapter targets, date, duration, marks target, or notes for an incomplete scheduled test.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "scheduledTestId",
          "expectedRevision",
          "title",
          "scope",
          "targetChapterIds",
        ],
        properties: {
          ...scheduledTestIdInput,
          ...scheduledTestScopeInput,
          ...scheduledTestTargetsInput,
          expectedRevision: { type: "integer", minimum: 1 },
          title: { type: "string", minLength: 1, maxLength: 120 },
          scheduledFor: { type: ["string", "null"], format: "date" },
          durationMinutes: {
            type: ["integer", "null"],
            minimum: 1,
            maximum: 1440,
          },
          totalMarks: {
            type: ["number", "null"],
            minimum: 0.01,
            maximum: 999999.99,
          },
          notes: { type: ["string", "null"], maxLength: 2000 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "scheduled-test.cancel",
      name: "Cancel scheduled test",
      description:
        "Cancels an incomplete scheduled test while retaining it in the planning history.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scheduledTestId", "expectedRevision"],
        properties: {
          ...scheduledTestIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
          reason: { type: ["string", "null"], maxLength: 500 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "scheduled-test.restore",
      name: "Restore scheduled test",
      description: "Restores a cancelled test to planned or scheduled status.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scheduledTestId", "expectedRevision"],
        properties: {
          ...scheduledTestIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "scheduled-test.complete",
      name: "Complete scheduled test",
      description:
        "Atomically records marks and evidence for a scheduled test and marks the plan completed.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "scheduledTestId",
          "expectedRevision",
          "marksObtained",
          "totalMarks",
        ],
        properties: {
          ...scheduledTestIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
          marksObtained: {
            type: "number",
            minimum: 0,
            maximum: 999999.99,
          },
          totalMarks: {
            type: "number",
            minimum: 0.01,
            maximum: 999999.99,
          },
          summary: { type: ["string", "null"], maxLength: 4000 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "scheduled-test.reopen",
      name: "Reopen scheduled test",
      description:
        "Removes the linked result and reopens a completed scheduled test for correction.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scheduledTestId", "expectedRevision"],
        properties: {
          ...scheduledTestIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "scheduled-test.delete",
      name: "Delete scheduled test",
      description:
        "Deletes an uncompleted personal scheduled test from the exam plan.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scheduledTestId", "expectedRevision"],
        properties: {
          ...scheduledTestIdInput,
          expectedRevision: { type: "integer", minimum: 1 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },

    // Canonical TestRecord mutations
    {
      key: "test-record.create",
      name: "Create test record",
      description:
        "Creates a canonical test-completion record scoped to a chapter (examId + subjectId + chapterId) or full subject (examId + subjectId, no chapterId).",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "workspaceId",
          "examId",
          "subjectId",
          "title",
          "marksObtained",
          "totalMarks",
        ],
        properties: {
          workspaceId: { type: "string", format: "uuid" },
          ...examIdInput,
          ...subjectIdInput,
          chapterId: { type: ["string", "null"], format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          marksObtained: {
            type: "number",
            minimum: 0,
            maximum: 999999.99,
          },
          totalMarks: {
            type: "number",
            minimum: 0.01,
            maximum: 999999.99,
          },
          summary: { type: ["string", "null"], maxLength: 4000 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "test-record.update",
      name: "Update test record",
      description:
        "Updates title, marks, and summary of an existing test record. Ownership by principal.actorId is enforced.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "workspaceId",
          "testRecordId",
          "title",
          "marksObtained",
          "totalMarks",
        ],
        properties: {
          workspaceId: { type: "string", format: "uuid" },
          ...testRecordIdInput,
          title: { type: "string", minLength: 1, maxLength: 120 },
          marksObtained: {
            type: "number",
            minimum: 0,
            maximum: 999999.99,
          },
          totalMarks: {
            type: "number",
            minimum: 0.01,
            maximum: 999999.99,
          },
          summary: { type: ["string", "null"], maxLength: 4000 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "test-record.delete",
      name: "Delete test record",
      description:
        "Deletes a test record. Ownership by principal.actorId is enforced.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["workspaceId", "testRecordId"],
        properties: {
          workspaceId: { type: "string", format: "uuid" },
          ...testRecordIdInput,
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },

    // ── Read / query actions ──────────────────────────────────────────────
    {
      key: "exam.get-context",
      name: "Get exam context",
      description:
        "Returns exam metadata and one bounded page of agent-visible subjects. Continue with cursor; browse each subject through subject.get-context.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId"],
        properties: { ...agentReadPageProperties, ...examIdInput },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "exam.get-subject-recommendations",
      name: "Get subject recommendations",
      description:
        "Returns deterministic exam-level recommendations for revision, priority focus, starting next, and test progress.",
      execution: "deterministic",
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId"],
        properties: examIdInput,
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "subject.update-settings",
      name: "Update subject settings",
      description: "Updates the progress policy targets for a subject.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "subjectId",
          "revisionTarget",
          "practiceTarget",
          "highYieldRevisionTarget",
          "highYieldPracticeTarget",
          "chapterTestTarget",
          "subjectTestTarget",
        ],
        properties: {
          ...subjectIdInput,
          revisionTarget: { type: "integer", minimum: 1, maximum: 100 },
          practiceTarget: { type: "integer", minimum: 1, maximum: 100 },
          highYieldRevisionTarget: {
            type: "integer",
            minimum: 1,
            maximum: 100,
          },
          highYieldPracticeTarget: {
            type: "integer",
            minimum: 1,
            maximum: 100,
          },
          chapterTestTarget: { type: "integer", minimum: 0, maximum: 100 },
          subjectTestTarget: { type: "integer", minimum: 0, maximum: 100 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.subject"],
      },
    },
    {
      key: "exam.get-weak-topics",
      name: "Get weak topics",
      description:
        "Finds below-complete topics in a bounded exam syllabus page. Test stage uses the current user’s assessment proficiency; other stages use subject completion targets. Continue with cursor.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["examId", "stage"],
        properties: {
          ...agentReadPageProperties,
          ...examIdInput,
          stage: {
            type: "string",
            enum: ["learning", "revision", "practice", "test"],
            description: "Which study stage to filter on.",
          },
          limit: {
            type: ["integer", "null"],
            minimum: 1,
            maximum: 50,
            description: "Maximum number of topics to return (default 20).",
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "subject.get-progress",
      name: "Get subject progress",
      description:
        "Returns canonical four-stage progress for agent-visible subject content and the current user’s manual test records. Reports incomplete rather than a partial rollup above safety limits.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["subjectId"],
        properties: subjectIdInput,
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "exam.list",
      name: "List exams",
      description:
        "Find agent-visible exams in this workspace, with bounded cursor pagination. Use returned IDs for subject discovery.",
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
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "subject.list",
      name: "List subjects",
      description:
        "Find agent-visible subjects, optionally within one exam. Shared subjects retain their canonical IDs.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [],
        properties: {
          ...agentReadPageProperties,
          examId: { type: "string", format: "uuid" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
    {
      key: "subject.get-context",
      name: "Get subject study context",
      description:
        "Get a subject and one bounded page of its chapters; supply chapterId to browse that chapter’s topics. Returns agent-visible content only.",
      execution: "deterministic",
      readOnly: true,
      requiredPermissions: ["blocks.read.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["subjectId"],
        properties: {
          ...agentReadPageProperties,
          subjectId: { type: "string", format: "uuid" },
          chapterId: { type: "string", format: "uuid" },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [],
      },
    },
  ],
})
