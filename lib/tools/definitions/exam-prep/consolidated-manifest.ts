import { parseToolManifest } from "@/lib/tools/contracts"
import { agentReadPageProperties } from "@/lib/tools/agent-read-contract"
import { examPrepCompleteLoopManifest } from "./authoring-manifest"

export const examPrepConsolidatedManifest = parseToolManifest({
  ...examPrepCompleteLoopManifest,
  release: {
    version: "1.15.0",
    schemaVersion: 1,
  },
  actions: [
    ...examPrepCompleteLoopManifest.actions,
    {
      key: "study.query",
      name: "Query exams and study progress",
      description:
        "Read exams, context summaries, weak topics, subjects, syllabus chapters/topics, or four-stage progress using view.",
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
              "exam_list",
              "exam_context",
              "exam_weak_topics",
              "subject_list",
              "subject_context",
              "subject_progress",
            ],
          },
          search: agentReadPageProperties.search,
          limit: { type: ["integer", "null"], minimum: 1, maximum: 50 },
          cursor: agentReadPageProperties.cursor,
          examId: { type: "string", format: "uuid" },
          subjectId: { type: "string", format: "uuid" },
          chapterId: { type: "string", format: "uuid" },
          stage: {
            type: "string",
            enum: ["learning", "revision", "practice", "test"],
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
      key: "study.create",
      name: "Create exam or subject",
      description:
        "Create an exam container or a subject attached to an existing exam using entity.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["entity", "title"],
        properties: {
          entity: { type: "string", enum: ["exam", "subject"] },
          title: { type: "string", minLength: 1, maxLength: 120 },
          summary: { type: ["string", "null"], maxLength: 4000 },
          expectedStartDate: { type: ["string", "null"], maxLength: 32 },
          targetMarks: { type: "number", minimum: 0 },
          examId: { type: "string", format: "uuid" },
          weightage: { type: "number", minimum: 0, maximum: 100 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: ["exam-prep.exam", "exam-prep.subject"],
        writesBlockTypeKeys: ["exam-prep.exam"],
      },
    },
    {
      key: "study.update",
      name: "Update exam or subject settings",
      description:
        "Update basic exam details, advanced exam settings, subject progress targets, or detach a subject using target.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["target"],
        properties: {
          target: {
            type: "string",
            enum: [
              "exam",
              "exam_settings",
              "subject_settings",
              "detach_subject",
            ],
          },
          examId: { type: "string", format: "uuid" },
          subjectId: { type: "string", format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          summary: { type: ["string", "null"], maxLength: 4000 },
          expectedStartDate: { type: ["string", "null"], maxLength: 32 },
          expectedEndDate: { type: ["string", "null"], maxLength: 32 },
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
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.exam", "exam-prep.subject"],
      },
    },
    {
      key: "scheduled-test.manage",
      name: "Manage scheduled tests",
      description:
        "Create, update, cancel, restore, complete, or reopen personal scheduled study tests using operation.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["operation"],
        properties: {
          operation: {
            type: "string",
            enum: [
              "create",
              "update",
              "cancel",
              "restore",
              "complete",
              "reopen",
            ],
          },
          examId: { type: "string", format: "uuid" },
          subjectId: { type: "string", format: "uuid" },
          scheduledTestId: { type: "string", format: "uuid" },
          expectedRevision: { type: "integer", minimum: 1 },
          title: { type: "string", minLength: 1, maxLength: 120 },
          scope: {
            type: "string",
            enum: ["subject", "chapter", "multi-chapter"],
          },
          targetChapterIds: {
            type: "array",
            maxItems: 100,
            uniqueItems: true,
            items: { type: "string", format: "uuid" },
          },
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
          reason: { type: ["string", "null"], maxLength: 500 },
          marksObtained: { type: "number", minimum: 0, maximum: 999999.99 },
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
      key: "test-record.manage",
      name: "Manage manual test records",
      description:
        "Create or update manual chapter and subject test-completion records using operation.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["operation"],
        properties: {
          operation: { type: "string", enum: ["create", "update"] },
          workspaceId: { type: "string", format: "uuid" },
          examId: { type: "string", format: "uuid" },
          subjectId: { type: "string", format: "uuid" },
          chapterId: { type: ["string", "null"], format: "uuid" },
          testRecordId: { type: "string", format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          marksObtained: { type: "number", minimum: 0, maximum: 999999.99 },
          totalMarks: { type: "number", minimum: 0.01, maximum: 999999.99 },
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
      key: "study.delete",
      name: "Delete exam prep entity",
      description:
        "Permanently delete an exam, chapter, topic, uncompleted scheduled test, or manual test record using entity.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["entity"],
        properties: {
          entity: {
            type: "string",
            enum: [
              "exam",
              "chapter",
              "topic",
              "scheduled_test",
              "test_record",
            ],
          },
          workspaceId: { type: "string", format: "uuid" },
          examId: { type: "string", format: "uuid" },
          chapterId: { type: "string", format: "uuid" },
          topicId: { type: "string", format: "uuid" },
          scheduledTestId: { type: "string", format: "uuid" },
          expectedRevision: { type: "integer", minimum: 1 },
          testRecordId: { type: "string", format: "uuid" },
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
  ],
})

export const examPrepSubjectManagementManifest = parseToolManifest({
  ...examPrepConsolidatedManifest,
  release: {
    version: "1.16.0",
    schemaVersion: 1,
  },
  actions: [
    ...examPrepConsolidatedManifest.actions.map((action) => {
      if (action.key === "study.update") {
        const schema = action.inputSchema as {
          properties: Record<string, unknown>
        }
        return {
          ...action,
          description:
            "Update exam details, exam settings, shared subject metadata or per-exam weightage, subject progress targets, or detach a subject using target.",
          inputSchema: {
            ...action.inputSchema,
            properties: {
              ...schema.properties,
              target: {
                type: "string",
                enum: [
                  "exam",
                  "exam_settings",
                  "subject",
                  "subject_settings",
                  "detach_subject",
                ],
              },
              weightage: { type: "number", minimum: 0, maximum: 100 },
              expectedRevision: { type: "integer", minimum: 1 },
            },
          },
        }
      }
      if (action.key === "study.delete") {
        const schema = action.inputSchema as {
          properties: Record<string, unknown>
        }
        return {
          ...action,
          description:
            "Archive or delete an exam, subject, chapter, topic, uncompleted scheduled test, or manual test record using entity.",
          inputSchema: {
            ...action.inputSchema,
            properties: {
              ...schema.properties,
              entity: {
                type: "string",
                enum: [
                  "exam",
                  "subject",
                  "chapter",
                  "topic",
                  "scheduled_test",
                  "test_record",
                ],
              },
              subjectId: { type: "string", format: "uuid" },
            },
          },
        }
      }
      return action
    }),
    {
      key: "subject.update",
      name: "Update subject",
      description:
        "Update a shared subject's title or summary, or update its weightage within a specific exam.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["subjectId"],
        properties: {
          subjectId: { type: "string", format: "uuid" },
          title: { type: "string", minLength: 1, maxLength: 120 },
          summary: { type: ["string", "null"], maxLength: 4000 },
          examId: { type: "string", format: "uuid" },
          weightage: { type: "number", minimum: 0, maximum: 100 },
          expectedRevision: { type: "integer", minimum: 1 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.subject"],
      },
    },
    {
      key: "subject.delete",
      name: "Delete subject",
      description:
        "Archive a workspace subject, archive its exclusive syllabus tree, and unlink it from attached exams.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["subjectId"],
        properties: {
          subjectId: { type: "string", format: "uuid" },
          expectedRevision: { type: "integer", minimum: 1 },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.subject",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: [
          "exam-prep.subject",
          "exam-prep.chapter",
          "exam-prep.topic",
        ],
      },
    },
  ],
})

const withDescription = (
  schema: unknown,
  description: string
): Record<string, unknown> => ({
  ...(schema as Record<string, unknown>),
  description,
})

const HIGH_YIELD_TARGET_DESCRIPTION =
  "Target reps for High Yield topics (topics with important: true)."

export const examPrepSchemaErgonomicsManifest = parseToolManifest({
  ...examPrepSubjectManagementManifest,
  release: {
    version: "1.17.0",
    schemaVersion: 1,
  },
  actions: examPrepSubjectManagementManifest.actions.map((action) => {
    if (action.key === "study.query") {
      const schema = action.inputSchema as {
        properties: Record<string, unknown>
      }
      const props = schema.properties
      return {
        ...action,
        description:
          "Read study data by view: exam_list; exam_context (examId); exam_weak_topics (examId, stage); subject_list (opt examId); subject_context (subjectId, opt chapterId, no examId); subject_progress (subjectId only).",
        inputSchema: {
          ...action.inputSchema,
          properties: {
            ...props,
            view: withDescription(
              props.view,
              "Selects read mode and required parameters: exam_list (opt search, limit, cursor; no examId/subjectId/chapterId/stage); exam_context (req examId; opt search, limit, cursor); exam_weak_topics (req examId, stage; opt search, limit, cursor); subject_list (opt examId, search, limit, cursor); subject_context (req subjectId; opt chapterId to browse topics in that chapter instead of chapters, search, limit, cursor; do NOT pass examId); subject_progress (req subjectId only; do NOT pass examId or chapterId)."
            ),
            search: withDescription(
              props.search,
              "Optional case-insensitive title filter. Valid for all views except subject_progress."
            ),
            limit: withDescription(
              props.limit,
              "Optional page size (1–50, default 25). Ignored for subject_progress."
            ),
            cursor: withDescription(
              props.cursor,
              "Optional pagination cursor from a previous nextCursor. Ignored for subject_progress."
            ),
            examId: withDescription(
              props.examId,
              "Exam UUID. Required for exam_context and exam_weak_topics; optional filter for subject_list. Do NOT pass for exam_list, subject_context, or subject_progress."
            ),
            subjectId: withDescription(
              props.subjectId,
              "Subject UUID. Required for subject_context and subject_progress. Do NOT pass for exam_list, exam_context, exam_weak_topics, or subject_list."
            ),
            chapterId: withDescription(
              props.chapterId,
              "Chapter UUID. Optional for subject_context to browse topics in that chapter instead of chapters. Do NOT pass for exam_list, exam_context, exam_weak_topics, subject_list, or subject_progress."
            ),
            stage: withDescription(
              props.stage,
              "Progress stage filter. Required for exam_weak_topics. Do NOT pass for other views."
            ),
          },
        },
      }
    }
    if (action.key === "syllabus.apply") {
      const schema = action.inputSchema as {
        properties: {
          examId: unknown
          subjectId: unknown
          expectedRevisions: {
            items: {
              properties: {
                blockId: unknown
                revision: unknown
                [key: string]: unknown
              }
              [key: string]: unknown
            }
            [key: string]: unknown
          }
          operations: {
            items: {
              required?: string[]
              properties: Record<string, unknown>
              [key: string]: unknown
            }
            [key: string]: unknown
          }
          [key: string]: unknown
        }
      }
      const props = schema.properties
      const expectedRevItems = props.expectedRevisions.items
      const opItems = props.operations.items
      const opProps = opItems.properties
      return {
        ...action,
        description:
          "Apply up to 50 chapter, topic, and subject-attachment ops atomically. update-chapter and update-topic are partial patches: omitted title, summary, or important keep existing values; pass summary: null to clear summary.",
        inputSchema: {
          ...action.inputSchema,
          properties: {
            ...props,
            examId: withDescription(
              props.examId,
              "Top-level exam UUID scope. Required for attach-subject and reorder-subjects; at least one of examId or subjectId must be set."
            ),
            subjectId: withDescription(
              props.subjectId,
              "Top-level subject UUID scope. Omit for attach-subject and reorder-subjects; at least one of examId or subjectId must be set."
            ),
            expectedRevisions: {
              ...props.expectedRevisions,
              description:
                "Optional optimistic-concurrency guards ({ blockId, revision }). Fails with REVISION_CONFLICT if any block changed.",
              items: {
                ...expectedRevItems,
                properties: {
                  ...expectedRevItems.properties,
                  blockId: withDescription(
                    expectedRevItems.properties.blockId,
                    "UUID of an existing exam, subject, chapter, or topic block within scope."
                  ),
                  revision: withDescription(
                    expectedRevItems.properties.revision,
                    "Expected current integer revision (>= 1) from prior read/write output."
                  ),
                },
              },
            },
            operations: {
              ...props.operations,
              description:
                "Sequential batch of 1–50 syllabus operations executed atomically in one transaction.",
              items: {
                ...opItems,
                required: ["op"],
                properties: {
                  ...opProps,
                  op: withDescription(
                    opProps.op,
                    "Operation type. create-chapter/create-topic require title. update-chapter/update-topic are partial patches: omitted title, summary, or important keep existing values; pass summary: null to clear summary. Reorder ops require full unique active child lists."
                  ),
                  clientKey: withDescription(
                    opProps.clientKey,
                    "Optional temporary non-UUID key (1–64 chars) assigned on create-chapter or create-topic so later operations in the same batch can reference it."
                  ),
                  subjectId: withDescription(
                    opProps.subjectId,
                    "Target subject UUID for create-chapter, reorder-chapters, or attach-subject."
                  ),
                  chapterId: withDescription(
                    opProps.chapterId,
                    "Target chapter UUID for update-chapter, create-topic, or reorder-topics."
                  ),
                  chapterKey: withDescription(
                    opProps.chapterKey,
                    "Temporary clientKey from an earlier create-chapter in this batch (exclusive with chapterId) for create-topic or reorder-topics."
                  ),
                  topicId: withDescription(
                    opProps.topicId,
                    "Target topic UUID for update-topic."
                  ),
                  title: withDescription(
                    opProps.title,
                    "Display title (1–120 non-whitespace chars). Required for create-chapter and create-topic; optional on update-chapter and update-topic (omit to keep existing title; empty/whitespace strings are rejected)."
                  ),
                  summary: withDescription(
                    opProps.summary,
                    "Optional notes/description (max 4000 chars). On update-chapter and update-topic, omit to keep existing summary; pass null to clear summary."
                  ),
                  important: withDescription(
                    opProps.important,
                    "Maps to 'High Yield' in the UI. Defaults to false (Standard). Setting important: true applies the subject's highYieldRevisionTarget and highYieldPracticeTarget (default 5/5 instead of 3/3 standard). Toggling from true to false clamps existing revision/practice/test counts to 3. On update-chapter and update-topic, omit to keep existing value."
                  ),
                  weightage: withDescription(
                    opProps.weightage,
                    "Optional exam weightage percentage (0–100) for attach-subject."
                  ),
                  subjectIds: withDescription(
                    opProps.subjectIds,
                    "Complete ordered list of unique active subject UUIDs attached to examId for reorder-subjects."
                  ),
                  chapterRefs: withDescription(
                    opProps.chapterRefs,
                    "Complete ordered list of unique active chapter UUIDs or in-batch clientKeys for reorder-chapters."
                  ),
                  topicRefs: withDescription(
                    opProps.topicRefs,
                    "Complete ordered list of unique active topic UUIDs or in-batch chapter-scoped clientKeys for reorder-topics."
                  ),
                },
              },
            },
          },
        },
      }
    }
    if (action.key === "study.update") {
      const schema = action.inputSchema as {
        properties: Record<string, unknown>
      }
      const props = schema.properties
      return {
        ...action,
        inputSchema: {
          ...action.inputSchema,
          properties: {
            ...props,
            highYieldRevisionTarget: withDescription(
              props.highYieldRevisionTarget,
              HIGH_YIELD_TARGET_DESCRIPTION
            ),
            highYieldPracticeTarget: withDescription(
              props.highYieldPracticeTarget,
              HIGH_YIELD_TARGET_DESCRIPTION
            ),
          },
        },
      }
    }
    return action
  }),
})
