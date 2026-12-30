---
name: mock-test-builder
description: Minimum-call workflow for creating, editing, publishing, and reviewing TCS iON–style CBT mock tests in Character Arc via MCP, with strict question schema and student-first exam guardrails.
---

# CBT Mock Test Builder & Reviewer Skill (Character Arc)

Use this skill when authoring, updating, publishing, or analyzing **TCS iON–style CBT mock tests** in **Character Arc** (`https://www.characterarc.xyz/api/mcp`) for any Indian competitive or CBT-based exam (GATE, JEE, NEET, SSC, Banking/IBPS/SBI, CAT, CUET, Railways/RRB, UPSC/State PSC, or custom drills).

Character Arc is free and has **no in-app AI chat or BYOK/API-key settings** — you create the test via MCP, share the playable CBT `launchUrl`, let the student sit the test in the realistic exam room, and review the graded telemetry afterward.

## Compact Mock Tests Tools

- `mock_query` — read `assessment_list`, `assessment_detail`, `questions` (with agent-visible `targets`, `source`, `tags`, and no answer keys), `launch_url`, or `question_list` (includes `source` and `tags`)
- `mock_attempt_query` — read `attempt_list`, `analysis` (full graded review), or `weak_topics`
- `mock_create_paper` — atomically create a draft test with up to 40 allocations (existing `questionId` or up to 20 inline `newQuestion` items)
- `mock_edit_paper` — apply up to 40 ordered paper edits (`add_existing`, `create_and_add` up to 20 inline, `update_allocation`, `remove_from_paper`, `reorder`)
- `mock_update` — true partial patch for draft config (omit to keep current values; `null` clears nullable fields; echoes updated config)
- `mock_draft_manage` — `rename` a draft or `clone` an accessible shared test
- `mock_question_batch` — create up to 20 standalone bank questions atomically
- `mock_question_update` — replace a bank question's stem, options, answer key, explanation, `targets`, `source`, and `tags`
- `mock_validate` — run server-authoritative readiness checks (optional on the happy path)
- `mock_publish_private` — publish an immutable private version in a **personal** workspace and return `launchUrl`
- `mock_publish_workspace` — publish an immutable version scoped to a **shared** workspace and return `launchUrl`
- `mock_attempt_manage` — `create`, `record_answers` (`expectedRevision`), or `submit` (`expectedAnswerRevision`)
- `mock_attempt_abandon` — abandon an in-progress attempt without grading
- `mock_delete` — archive an inactive assessment or bank question while retaining history
- `practice_create_session` — create an untimed **Practice Room** session (`AGENT`-sourced, never creates an `Assessment` or `Attempt`) from explicit `questionIds` or multi-subject `blockIds` + `pyq`/`tags`/`historyStatus` filters; returns `launchUrl`
- `practice_query` — read `insights` (summary, unified `weakTopics`, `recurringMisses`), `session_list`, `session_detail` (never exposes unchecked answer keys), or `recent_activity` (streaks, daily breakdown, touched/stale topics, recent attempts)

## Minimum-Call Workflows

### 1. Fastest Path to a Playable CBT Test (<= 20 New Questions = 2 Write Calls)

1. **Optional linking read:** Call `exam_query` (`view: "exam_list"` → `exam_context` → `subject_context`) to grab `examBlockId` and relevant topic UUIDs for `targets`. Linking lets evaluated attempts automatically update Exam Prep test progress and weak-topic analytics.
2. **Create paper in 1 call (`mock_create_paper`):** Supply:
   - `title`, optional `instructions` (Markdown), `durationMinutes` (1–1440), `totalMarks` (0.01–999999.99), `examBlockId`, `passingBenchmark` (default 33), `distinctionBenchmark` (default 70).
   - `blueprint`: `sections` (array of `{ key, title, description? }`, max 20), `calculatorAllowed` (boolean — enables on-screen scientific calculator), `shuffleQuestions` (boolean — defaults to `true`, deterministic per-section shuffling), and `taxonomy` (`paperType`, `subjectScope`, `subjects`, `examTag`).
   - `items`: up to 40 allocations total, at most **20** inline `newQuestion` objects per call. Each item must specify **either** `questionId` **or** `newQuestion` (never both), plus `marks` (`>= 0`, max 2 decimals), optional `negativeMarks` (`<= 0`, max 2 decimals), optional `section` matching `blueprint.sections`, and optional `position`.
3. **Publish & share in 1 call:** Call `mock_publish_private` (personal workspace) or `mock_publish_workspace` (shared workspace) with `assessmentId` and the returned `expectedRevision`. Immediately share the returned playable CBT `launchUrl` with the student — no separate `mock_query` (`launch_url`) or `mock_validate` call is needed on the happy path.

### 2. Papers With > 20 New Questions

1. Call `mock_create_paper` with the first batch of up to 20 inline `newQuestion` items (save the returned `id` and `revision`).
2. Append additional batches of up to 20 inline questions using `mock_edit_paper` with `op: "create_and_add"` (passing `question`, `marks`, `negativeMarks`, optional `section`, and the latest `expectedRevision`). Repeat with the newly returned `revision` until complete.
3. Publish with `mock_publish_private` or `mock_publish_workspace` and share `launchUrl`.

### 3. Updating or Inspecting Existing Drafts

- Use `mock_query` (`view: "assessment_detail"`) to read full config (`durationMinutes`, `totalMarks`, `instructions`, `examBlockId`, benchmarks, `blueprint`, `questionCount`, `revision`) without answer keys.
- Use `mock_query` (`view: "questions"`) to inspect question allocations and agent-visible `targets` (without answer keys).
- Use `mock_update` to patch only the fields you want to change — omitted fields keep their stored values; explicit `null` clears nullable fields (`instructions`, `durationMinutes`, `totalMarks`, `examBlockId`).

### 4. Post-Test Mistake Analysis & Coaching Loop

1. After the student submits in the CBT exam room, call `mock_attempt_query` with `{ "view": "attempt_list", "assessmentId": "..." }` to find the evaluated `attemptId`.
2. Call `mock_attempt_query` with `{ "view": "analysis", "attemptId": "..." }` (do not rely on `limit`/`cursor` here; they are ignored).
3. Summarize:
   - Score, accuracy, and **negative-marking loss** (wrong attempts vs skipped).
   - Section-wise performance and time spent.
   - Specific weak topics (`targets` linked to Exam Prep blocks).
   - Worked-solution takeaways for missed questions (only after submission).
4. Recommend concrete follow-ups: focused revision reps or a short targeted drill targeting the weak topics.

### 5. Daily Mixed Practice Sessions (Practice Room — Untimed, No Mock/Attempt Pollution)

1. Call `practice_query` (`view: "recent_activity"`, optional `date` `"YYYY-MM-DD"`, `month` `"YYYY-MM"`, `fromDate`/`toDate` inclusive range <=366d, `days` 1–366 default 14, `kind` `"all" | "learning" | "revision" | "practice" | "test"`, `limit` 1–200 default 50) for `range`, `streak`, `totals`, `dailyBreakdown`, exact `events` (`totalEvents`, `hasMore`), recently touched topics, stale topics ordered by oldest `lastPracticedAt`, and recent attempts — or `view: "insights"` for unified `weakTopics` and `recurringMisses`.
2. Call `exam_query` (`view: "exam_list"` → `exam_context` → `subject_context`) to get agent-visible subject/chapter/topic UUIDs (`blockIds` automatically expand parent subjects/chapters to descendant topics).
3. Call `practice_create_session` with a clear `title`, optional coaching `note`, and either:
   - Explicit `questionIds` (1–50, e.g. from `recurringMisses`), OR
   - `filters`: `{ blockIds, pyq, tags, difficulties, kinds, historyStatus ("unseen" | "wrong_before" | "mastered"), order ("interleaved" | "weak_first" | "random"), limit (1–50) }`.
4. Share the returned 1-click `launchUrl` directly with the student. Practice Room checks feed `TopicProgress` automatically without creating `Assessment` or `Attempt` rows.

## Question Payload Rules (Strict)

- `stem`: Markdown with optional LaTeX math.
- `kind`:
  - `SINGLE_CHOICE` (MCQ): `options` required (unique `key`, Markdown `content`, optional `position` defaulting to array index); `answerKeys` must have **exactly 1** matching key.
  - `MULTIPLE_CHOICE` (MSQ): `options` required; `answerKeys` must have **1 or more** matching keys.
  - `TRUE_FALSE`: **exactly 2** `options` and **1** matching `answerKeys` entry.
  - `NUMERIC` (NAT): **no `options` and no `answerKeys`**; `numericAnswer` (finite number) is **required**.
  - Do **not** use `SHORT_ANSWER` or send `textAnswer` (unsupported in auto-graded CBT mock tests).
- `difficulty`: integer `1`–`5` (`1` = Basic, `2` = Easy, `3` = Medium, `4` = Hard, `5` = Advanced).
- `marks`: non-negative number, max **2 decimal places**.
- `negativeMarks`: **`0` or negative**, max **2 decimal places** (e.g. `-0.33` for `-1/3`, `-0.67` for `-2/3`, `-0.5`, `-1`). **Never pass a positive number.**
- `explanation`: Markdown/LaTeX worked solution shown in post-submission review (unless `revealSolutions: false` on publish).
- `source`: optional PYQ/source provenance object (`{ isPyq?: boolean, exam?: string | null, year?: integer | null, shift?: string | null, label?: string | null, marks?: number | null }`, `year` in `1950..2100`, `exam` ≤ 80 chars, `shift` ≤ 40 chars, `label` ≤ 120 chars, `marks` original exam weightage in `0.25..100` with max 2 decimal places e.g. `1` or `2` for GATE PYQs; pass `null` to clear on update).
- `tags`: optional array of up to 10 trimmed lowercase tags (each 1–40 chars; duplicates removed). **Never duplicate syllabus subject/chapter/topic names in `tags`** — use `targets` / `blockIds` for syllabus hierarchy, and reserve `tags` strictly for cross-cutting labels like `nptel-mock`, `tricky`, or `formula-based`.
- `targets`: array of `{ blockId, weight, isPrimary? }` where `blockId` is an active agent-visible Exam Prep block UUID and `weight` is `0–100`.

### Diagrams in Questions (`stem`, `options`, `explanation`)

- Use ```` ```mermaid ```` for trees, heaps, linked lists, flowcharts, ER diagrams, and DFAs/NFAs (`stateDiagram-v2`).
- Use ```` ```svg ```` for Digital Logic circuits (AND/OR/XOR/NOT/MUX/flip-flops), timing diagrams, weighted/directed graphs, and custom K-maps.
- Always set `viewBox="0 0 W H"` and use `stroke="currentColor"` / `fill="currentColor"` (no hardcoded black/white fills) so diagrams adapt seamlessly to dark mode, light mode, and the light CBT exam room.
- Keep using GFM Markdown tables for truth tables, scheduling tables, and adjacency matrices.
- Scripts, event handlers, `<style>`, `<foreignObject>`, and SMIL animation tags are stripped automatically during rendering. Use fenced ```` ```xml ```` when you want raw XML/SVG markup shown as code instead of rendered inline.

## Exact `mock_query` & `mock_attempt_query` Views

- `mock_query`:
  - `"assessment_list"`: optional `search`, `limit`, `cursor`, `contextBlockId`.
  - `"assessment_detail"`: requires `assessmentId`.
  - `"questions"`: requires `assessmentId` (returns questions + agent-visible `targets`, no answer keys).
  - `"launch_url"`: requires `assessmentId`.
  - `"question_list"`: optional `search`, `limit`, `cursor`.
- `mock_attempt_query`:
  - `"attempt_list"`: optional `assessmentId`, `status`, `search`, `limit`, `cursor`.
  - `"analysis"`: requires `attemptId`.
  - `"weak_topics"`: optional `limit`.

## Do / Don't

- **DO** use `mock_create_paper` + `mock_publish_private` (personal) or `mock_publish_workspace` (shared) for the fastest 2-call publish flow, and share `launchUrl`.
- **DO** link `examBlockId` and per-question `targets` so CBT results automatically update Exam Prep progress and weak-topic tracking.
- **DO** pass a unique `_idempotencyKey` (8–128 visible ASCII chars) on every write call and reuse it unchanged on retry.
- **DO** honor optimistic locking: `expectedRevision` on `mock_update`, `mock_edit_paper`, `mock_draft_manage` (`rename`), `mock_delete` (`assessment`), and `mock_attempt_manage` (`record_answers`) — vs **`expectedAnswerRevision`** on `mock_attempt_manage` (`submit`).
- **DON'T** call `mock_attempt_manage` to answer or submit a test on the student's behalf unless they explicitly ask to take the test in chat.
- **DON'T** reveal answer keys or worked solutions for an unattempted test or an `IN_PROGRESS` attempt unless the student explicitly requests solutions.
- **DON'T** pass positive `negativeMarks`, more than 2 decimal places, `options` on `NUMERIC` questions, or `textAnswer`.
- **DON'T** exceed 20 inline new questions per `mock_create_paper` or `mock_edit_paper` call — split larger papers into batches of up to 20.
