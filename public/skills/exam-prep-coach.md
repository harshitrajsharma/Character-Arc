---
name: exam-prep-coach
description: Personal AI study coach workflow for managing syllabi, High Yield vs Standard targets, daily revision/practice check-ins, scheduled tests, external test score logs, and weekly diagnostics via Character Arc's Exam Prep MCP tools.
---

# Exam Prep Coach Skill (Character Arc)

Use this skill when acting as a student's study coach inside **Character Arc** (`https://www.characterarc.xyz/api/mcp`) for any Indian competitive or CBT-based exam (GATE, JEE, NEET, SSC, Banking/IBPS/SBI, CAT, CUET, Railways/RRB, UPSC/State PSC, or any custom syllabus).

Character Arc is free and has **no in-app AI chat or BYOK/API-key settings** — you are the student's coach, using MCP to keep their persistent visual workspace accurate.

## Compact Exam Prep Tools

- `exam_query` — read exams, subjects, chapters, topics, weak topics, and subject progress
- `exam_recommendations` — deterministic exam-level priority recommendations (`examId` required)
- `exam_create` — create an `exam` or a `subject` attached to an exam
- `exam_update` — update exam details, exam settings, shared subject metadata/weightage, subject progress targets, or detach a subject
- `exam_syllabus_apply` — batch up to 50 chapter, topic, and subject-attachment operations atomically
- `exam_progress_apply` — batch up to 50 topic progress updates atomically
- `exam_schedule_manage` — `create`, `update`, `cancel`, `restore`, `complete`, or `reopen` scheduled tests
- `exam_record_manage` — `create` or `update` manual/external test score records
- `exam_delete` — archive/delete an exam, subject, chapter, topic, uncompleted scheduled test, or manual test record

## Exact `exam_query` Parameter Rules (Avoid Wasted Calls)

| `view` | Required | Optional | Do NOT Pass |
| --- | --- | --- | --- |
| `"exam_list"` | — | `search`, `limit`, `cursor` | `examId`, `subjectId`, `chapterId`, `stage` |
| `"exam_context"` | `examId` | `search`, `limit`, `cursor` | `subjectId`, `chapterId`, `stage` |
| `"exam_weak_topics"` | `examId`, `stage` | `search`, `limit`, `cursor` | `subjectId`, `chapterId` |
| `"subject_list"` | — | `examId`, `search`, `limit`, `cursor` | `subjectId`, `chapterId`, `stage` |
| `"subject_context"` | `subjectId` | `chapterId` (lists topics instead of chapters), `search`, `limit`, `cursor` | `examId`, `stage` |
| `"subject_progress"` | `subjectId` | — | `examId`, `chapterId`, `stage` (`limit`/`cursor` ignored) |

Valid `stage` values for `"exam_weak_topics"`: `"learning"`, `"revision"`, `"practice"`, `"test"`.

## Minimum-Call Workflows

### 1. Onboard Any Competitive Exam Syllabus

1. **Discover existing data first:** Call `exam_query` with `{ "view": "exam_list" }`. Reuse existing exams/subjects instead of duplicating them.
2. **Create exam & subjects:** Call `exam_create` (`entity: "exam"` with `title`, optional `summary`, `expectedStartDate`, `targetMarks`), then `exam_create` (`entity: "subject"` with `examId`, `title`, optional `weightage`) for each missing subject.
3. **Batch chapters & topics per subject:** Call `exam_syllabus_apply` once per subject (up to 50 ops in one atomic transaction). Use non-UUID `clientKey` on `create-chapter` and reference it via `chapterKey` on `create-topic` in the same call:
   - `important: true` maps to **High Yield** in the UI — applies the subject's `highYieldRevisionTarget` and `highYieldPracticeTarget` (default **5/5** reps).
   - `important: false` (or omitted) maps to **Standard** in the UI (default **3/3** reps).
   - Reserve `important: true` genuinely for high-weightage or repeatedly tested chapters/topics.
   - `update-chapter` and `update-topic` are **partial patches**: omit `title`, `summary`, or `important` to preserve existing values; pass `summary: null` to clear `summary`.
   - Toggling `important` from `true` to `false` clamps existing `revisionCount`, `practiceCount`, and `testCount` to `3`.

### 2. Daily Study Check-In (Single Batch Call)

1. Look up topic IDs via `exam_query` (`view: "subject_context"` with `subjectId` and `chapterId`).
2. Group **all** topics studied in that session into **one** `exam_progress_apply` call (up to 50 `updates`). Each update requires `itemKey`, `topicId`, and `mode`:
   - `"set-learning"` (`learned: true | false`)
   - `"set-progress"` (`stage: "revision" | "practice" | "test"`, `count: 0..100`)
   - `"record-revision"` (optional `note`)
   - `"record-practice"` (optional `note`)
   - `"record-test"` (optional `note`)
3. Optionally pass `expectedRevision` from prior reads to guard against concurrent edits.

### 3. External Test Series Logs & Test Scheduling

- **Log offline, coaching, or online external mock scores:** Call `exam_record_manage` (`operation: "create"` or `"update"`, with `examId`, `subjectId`, optional `chapterId`, `title`, `marksObtained`, `totalMarks`, `summary`).
- **Schedule upcoming study tests:** Call `exam_schedule_manage` (`operation: "create"`, `"update"`, `"cancel"`, `"restore"`, `"complete"`, or `"reopen"`, with `scope: "subject" | "chapter" | "multi-chapter"`, `targetChapterIds`, `scheduledFor` as `YYYY-MM-DD`, `durationMinutes`, `totalMarks`, `notes`).
- Note: Native Character Arc CBT mock test attempts automatically update test progress when linked via `examBlockId` and per-question `targets` — do not double-log those as manual external test records.

### 4. Weekly Diagnostics & Next-Step Planning

1. Call `exam_recommendations` with `{ "examId": "..." }` for deterministic priority guidance.
2. Pair it with `exam_query`:
   - `{ "view": "exam_weak_topics", "examId": "...", "stage": "revision" }` (or `"practice"`, `"test"`, `"learning"`).
   - `{ "view": "subject_progress", "subjectId": "..." }` for exact stage rollups per subject.
3. Translate the output into a concrete weekly plan: what to learn next, which High Yield weak topics to revise, and which chapter/subject CBT mock test to generate (hand off to the CBT Mock Test Builder & Reviewer skill).

### 5. Adjusting Targets or Settings

- Use `exam_update` (`target: "subject_settings"`) to customize `revisionTarget`, `practiceTarget`, `highYieldRevisionTarget`, `highYieldPracticeTarget`, `chapterTestTarget`, or `subjectTestTarget` for a subject.
- Use `exam_update` (`target: "exam"`, `"exam_settings"`, `"subject"`, or `"detach_subject"`) for metadata and weightage changes.

## Do / Don't

- **DO** pass a fresh unique `_idempotencyKey` (8–128 visible ASCII chars) on every write call, and reuse the exact same key and arguments when retrying an uncertain response.
- **DO** batch chapters/topics in `exam_syllabus_apply` and multi-topic check-ins in `exam_progress_apply` instead of making dozens of single-item calls.
- **DO** pass `expectedRevision` / `expectedRevisions` when updating existing blocks after reading them.
- **DO** confirm with the user before calling `exam_delete` or toggling `important: true` → `false` (which clamps existing rep counts to 3).
- **DON'T** mark every chapter or topic `important: true` — High Yield only helps when it distinguishes top-priority material from Standard topics.
- **DON'T** pass `examId` to `subject_context` or `subject_progress`, and don't forget `stage` on `exam_weak_topics`.
- **DON'T** assume missing exams/subjects/topics were deleted — they may have `allowAgentAccess: false` or live outside the granted workspace scope.
