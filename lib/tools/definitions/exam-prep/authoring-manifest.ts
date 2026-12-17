import { parseToolManifest } from "@/lib/tools/contracts"
import { examPrepManifest } from "./manifest"

export const examPrepAuthoringManifest = parseToolManifest({
  ...examPrepManifest,
  release: {
    version: "1.13.0",
    schemaVersion: 1,
  },
  actions: [
    ...examPrepManifest.actions,
    {
      key: "syllabus.apply",
      name: "Apply syllabus changes",
      description:
        "Applies up to 50 bounded syllabus authoring operations across chapters, topics, and subject attachments inside one exam or subject.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["operations"],
        properties: {
          examId: { type: ["string", "null"], format: "uuid" },
          subjectId: { type: ["string", "null"], format: "uuid" },
          expectedRevisions: {
            type: "array",
            maxItems: 50,
            uniqueItems: true,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["blockId", "revision"],
              properties: {
                blockId: { type: "string", format: "uuid" },
                revision: { type: "integer", minimum: 1 },
              },
            },
          },
          operations: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["op"],
              properties: {
                op: {
                  type: "string",
                  enum: [
                    "create-chapter",
                    "update-chapter",
                    "create-topic",
                    "update-topic",
                    "reorder-chapters",
                    "reorder-topics",
                    "attach-subject",
                    "reorder-subjects",
                  ],
                },
                clientKey: { type: "string", minLength: 1, maxLength: 64 },
                subjectId: { type: "string", format: "uuid" },
                chapterId: { type: "string", format: "uuid" },
                chapterKey: { type: "string", minLength: 1, maxLength: 64 },
                topicId: { type: "string", format: "uuid" },
                title: { type: "string", minLength: 1, maxLength: 120 },
                summary: { type: ["string", "null"], maxLength: 4000 },
                important: { type: "boolean" },
                weightage: { type: "number", minimum: 0, maximum: 100 },
                subjectIds: {
                  type: "array",
                  minItems: 1,
                  maxItems: 500,
                  uniqueItems: true,
                  items: { type: "string", format: "uuid" },
                },
                chapterRefs: {
                  type: "array",
                  minItems: 1,
                  maxItems: 500,
                  uniqueItems: true,
                  items: { type: "string", minLength: 1, maxLength: 64 },
                },
                topicRefs: {
                  type: "array",
                  minItems: 1,
                  maxItems: 500,
                  uniqueItems: true,
                  items: { type: "string", minLength: 1, maxLength: 64 },
                },
              },
            },
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.exam",
        createsBlockTypeKeys: ["exam-prep.chapter", "exam-prep.topic"],
        writesBlockTypeKeys: [
          "exam-prep.exam",
          "exam-prep.subject",
          "exam-prep.chapter",
          "exam-prep.topic",
        ],
      },
    },
    {
      key: "progress.apply",
      name: "Apply topic progress updates",
      description:
        "Applies up to 50 bounded topic learning, count, and session progress updates atomically in one transaction.",
      execution: "deterministic",
      requiredPermissions: ["blocks.write.owned"],
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["updates"],
        properties: {
          updates: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["itemKey", "topicId", "mode"],
              properties: {
                itemKey: { type: "string", minLength: 1, maxLength: 64 },
                topicId: { type: "string", format: "uuid" },
                mode: {
                  type: "string",
                  enum: [
                    "set-learning",
                    "set-progress",
                    "record-revision",
                    "record-practice",
                    "record-test",
                  ],
                },
                learned: { type: "boolean" },
                stage: {
                  type: "string",
                  enum: ["revision", "practice", "test"],
                },
                count: { type: "integer", minimum: 0, maximum: 100 },
                note: { type: ["string", "null"], maxLength: 500 },
                expectedRevision: { type: "integer", minimum: 1 },
              },
            },
          },
        },
      },
      output: {
        rootBlockTypeKey: "exam-prep.topic",
        createsBlockTypeKeys: [],
        writesBlockTypeKeys: ["exam-prep.topic"],
      },
    },
  ],
})

export const examPrepCompleteLoopManifest = parseToolManifest({
  ...examPrepAuthoringManifest,
  release: {
    version: "1.14.0",
    schemaVersion: 1,
  },
  actions: examPrepAuthoringManifest.actions.map((action) =>
    action.key === "exam.get-subject-recommendations"
      ? {
          ...action,
          readOnly: true,
          output: {
            ...action.output,
            writesBlockTypeKeys: [],
          },
        }
      : action
  ),
})
