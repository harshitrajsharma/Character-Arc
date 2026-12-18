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
