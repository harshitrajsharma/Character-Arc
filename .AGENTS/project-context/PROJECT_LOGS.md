# Character Arc — Project & Architecture Logs

This document tracks all major architectural milestones, system decisions, tool additions, and UI/UX refactors for future AI agents and human developers working on Character Arc.

---

## 📜 Agent Guidelines for Maintaining Project Logs
> **Rule for all AI Agents:**
> Whenever you implement new features, refactor data models, alter UI/UX paradigms, or introduce new tool actions, you MUST add a new entry to this file documenting:
> 1. **Date & Scope of Change**
> 2. **Context & Motivation**
> 3. **Architecture & Data Layer Changes**
> 4. **UI/UX & Design System Choices**
> 5. **Verification & Testing Results**

---

## 📅 Log Entries

### 2026-12-31 — Practice Room, CBT Attempt Player & Exam Prep Bug Fixes (`main`)
- **Context & Motivation**: Fixed verified High & Medium bugs across Practice Room server/actions/UI, CBT Attempt Player, MSQ scoring, and Exam Prep recommendations/zero-target math (zero Prisma schema or MCP manifest changes).
- **Changes**:
  - [`lib/tools/mock-tests/practice-service.ts`](../../lib/tools/mock-tests/practice-service.ts): Acquired `SELECT id FROM practice_sessions WHERE id = ... FOR UPDATE` via `tx.$executeRaw` before reading `session` / `sessionLogs` in `submitPracticeCheck`, and guarded `tx.practiceSession.update` with `session?.status !== PracticeSessionStatus.COMPLETED` so already-completed sessions preserve their original `completedAt`.
  - [`lib/tools/mock-tests/actions/practice-actions.ts`](../../lib/tools/mock-tests/actions/practice-actions.ts): Switched `createPracticeSessionAction` and `submitPracticeCheckAction` to `getMockTestsWriteContext` (keeping `previewPracticeCountAction` on `getMockTestsActionContext`), and parsed `input` via `retrySchema.parse(input)` in `retryMissedPracticeSessionAction`.
  - [`components/tools/mock-tests/practice-runner.tsx`](../../components/tools/mock-tests/practice-runner.tsx): Replaced mutable `sessionCompleted` state with `serverCompleted` + derived `sessionCompleted = serverCompleted || (questions.length > 0 && questions.every((q) => Boolean(q.check)))` so failed optimistic rollbacks cannot clobber concurrent completions; sliced `sourceSessionTitle` to 120 chars in `handleRetryMissed`; matched desktop condition (`activeIndex < questions.length - 1 || stats.checked < questions.length`) on mobile pill dock Next/Summary button.
  - [`components/tools/mock-tests/attempt-player.tsx`](../../components/tools/mock-tests/attempt-player.tsx): Seeded `questionStartedAt.current` from `attempt.questions[initialPosition.index]`, and attempted a single bounded `flushPending()` (1500ms timeout, `timeUpFlushingRef` guard) before `queue.stop()` and `beginSubmit()` in `handleTimeUp()`.
  - [`lib/tools/definitions/mock-tests/calculations/scoring.ts`](../../lib/tools/definitions/mock-tests/calculations/scoring.ts): Deduplicated `setsEqual(left, right)` using `Set` size and membership checks so duplicate MSQ keys (`["A", "A"]` vs `["A", "B"]`) are rejected.
  - [`lib/tools/exam-prep/recommendations/engine.ts`](../../lib/tools/exam-prep/recommendations/engine.ts): Formatted same-day overdue revisions (`nextRev < now`, `overdueDays === 0`) as `"Overdue today"` instead of `"Overdue by 0 days"`.
  - [`lib/tools/exam-prep/calculations/test-records.ts`](../../lib/tools/exam-prep/calculations/test-records.ts): Updated `calculateTargetPercentage(completed, target)` to return `0` when `target <= 0` (noting that `exam-subjects-engine.ts`, `overview.ts`, `statistics.ts`, `test-record-progress.test.ts`, and `exam-subject-recommendations.test.ts` previously relied on `100` for `NO_TEST_POLICY` / disabled test targets because `PROGRESS_MODE_WEIGHTS.test = 0.15` is not redistributed).
  - Tests updated/added in `scoring.test.ts`, `practice-room.test.ts`, `recommendations-engine.test.ts`, `test-record-progress.test.ts`, and `exam-subject-recommendations.test.ts`.
- **Verification**:
  - Confirmed zero Prisma schema or MCP manifest changes (`git diff --stat -- prisma/schema.prisma prisma/migrations lib/tools/definitions/*/manifest.ts lib/tools/registry.ts lib/tools/trusted-release-fingerprints.json` empty).
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 18 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `980 pass, 0 fail, 7741 expect() calls` across `147` files).

### 2026-12-30 — Batch A Diagram Support: Safe Inline `svg` & Lazy `mermaid` in `RichContent` (`main`)

- **Context & Motivation**: Added safe inline fenced ```` ```svg ```` diagram rendering and lazy-loaded fenced ```` ```mermaid ```` diagram rendering to `RichContent`, plus authoring guidance for connected AI agents in `public/skills/mock-test-builder.md` (zero Prisma schema, Supabase Storage, server action, or MCP manifest changes).
- **Changes**:
  - Installed `mermaid` (`^13.0.0`) in `package.json` / `package-lock.json` (no other dependencies added).
  - Created [`components/tools/mock-tests/editor/mermaid-diagram.tsx`](../../components/tools/mock-tests/editor/mermaid-diagram.tsx): `"use client"` component dynamically importing `mermaid` inside `useEffect` (0 KB on pages/questions without Mermaid blocks), reading `useTheme().resolvedTheme` with `MutationObserver` fallback on `document.documentElement.classList` and forced light-mode detection for `.cbt-exam-root` / `[data-cbt-theme="light"]`, initializing with `startOnLoad: false`, `securityLevel: "strict"`, `theme: isDark ? "dark" : "default"`, and `fontFamily: "inherit"`, sanitizing rendered SVG via shared `DOMPURIFY_CONFIG`, showing a pulsing `h-28` skeleton while loading, and falling back to a muted `<pre><code>` block with `"Diagram syntax error"` on invalid syntax.
  - Updated [`components/tools/mock-tests/editor/rich-content.tsx`](../../components/tools/mock-tests/editor/rich-content.tsx): exported expanded `DOMPURIFY_CONFIG` (added safe SVG primitives, attributes, and `foreignobject` in `FORBID_TAGS`), added `"mermaid"` to `KNOWN_FENCE_LANGUAGES`, exported `parseRichContentSegments` to detect ```` ```svg ```` and ```` ```mermaid ```` fences after CommonMark code-fence masking (so 4-backtick literal spans, ```` ```xml ````, and `$` signs inside diagrams are handled safely), rendered ```` ```svg ```` inline inside a scrollable `<figure className="my-3 max-w-full overflow-x-auto rounded-xl border border-border bg-card p-3 text-foreground [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full">`, and mounted `<MermaidDiagram />` via `next/dynamic(..., { ssr: false })`.
  - Updated [`public/skills/mock-test-builder.md`](../../public/skills/mock-test-builder.md) with a concise **Diagrams in Questions (`stem`, `options`, `explanation`)** section covering Mermaid vs SVG vs GFM tables, `viewBox`, and `currentColor` adaptation.
  - Extended [`tests/editor/rich-content.test.tsx`](../../tests/editor/rich-content.test.tsx) with 7 unit/security tests covering safe SVG primitives/attributes, XSS stripping, ```` ```xml ```` code-block preservation, mixed segment ordering without leaking raw Mermaid text, 4-backtick literal spans, `$` preservation inside SVG `<text>`, mid-line Mermaid fences, and DOMPurify compatibility with Mermaid CSS custom properties.
- **Verification**:
  - Confirmed zero hardcoded colors across `mermaid-diagram.tsx` and `rich-content.tsx` and confirmed only `mermaid: ^13.0.0` was added to `package.json` (no Prisma schema, Supabase Storage, server action, or MCP manifest changes).
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 18 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `975 pass, 0 fail`, `7731 expect() calls` across `147` files).

### 2026-12-29 — Workspace Home `Up next` Strip (`main`)

- **Context & Motivation**: Promoted active Practice Room sessions and brand-new unattempted mock tests directly above **Study Timeline** on Workspace Home via a clean **`Up next`** strip, removing the bottom `Ready to take` box and keeping targeted drills out of Workspace Home (zero Prisma schema changes, zero MCP manifest/fingerprint changes, semantic Tailwind tokens only).
- **Changes**:
  - [`lib/workspaces/workspace-home.ts`](../../lib/workspaces/workspace-home.ts): added `listPracticeSessions(prisma, { workspaceId, workspaceSlug, userId, status: "ACTIVE", limit: 3 })` inside `getWorkspaceHome`'s existing `Promise.all` (when `hasAssessments` is true), selected `blueprint` on `readyTestsRaw` and filtered out targeted drills via `!isDrillAssessment(item.blueprint)`, and returned `activePracticeSessions` on `WorkspaceHomeData`.
  - Created [`components/workspace/up-next-strip.tsx`](../../components/workspace/up-next-strip.tsx): combines up to 3 active Practice Room sessions followed by up to 3 unattempted mock tests (`readyTests.filter((t) => t.isUntaken)` — the existing field name on `HomeReadyTestItem`), capped at 4 cards total; returns `null` when empty. Uses a single horizontal bar for 1 item and `grid-cols-1 md:grid-cols-2` for 2+ items, with `Practice Room` + `Agent` badges (`border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink`), solved progress bar (`bg-brand-violet`), `New Mock` badge (`border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink`), and clipped `NavigationLinkFeedback` links.
  - [`components/workspace/workspace-home.tsx`](../../components/workspace/workspace-home.tsx): rendered `<UpNextStrip />` between `Active exams` and `<StudyTimelineCard />`, kept `activePracticeSessions` optional on `WorkspaceHomeInput`, removed `<ReadyTestsCard />` from the bottom row, and rendered `<UpcomingTestsCard />` full-width when `hasExamPrep && exams.length > 0`.
  - Updated [`tests/tools/workspace-home.test.tsx`](../../tests/tools/workspace-home.test.tsx), [`tests/tools/workspace-home-cockpit-ui.test.tsx`](../../tests/tools/workspace-home-cockpit-ui.test.tsx), and [`tests/tools/workspace-home-cockpit-loader.test.ts`](../../tests/tools/workspace-home-cockpit-loader.test.ts) to cover `Up next` ordering above `Study Timeline`, empty hiding, single-item bar & 4-item cap, active practice session loading, and targeted drill exclusion (`categories: ["persistent_gap"]`).
- **Verification**:
  - Confirmed zero hardcoded hex colors across `up-next-strip.tsx` and `workspace-home.tsx`.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 18 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `968 pass, 0 fail`, `7638 expect() calls` across `147` files).

### 2026-12-29 — Practice Room Mobile-First UX Polish (`main`)

- **Context & Motivation**: Applied mobile-first UX polish across Practice Room runner and hub pages for comfortable 390×844 ergonomics, safe math/code overflow, and floating mobile dock clearance (zero Prisma schema changes, zero MCP manifest/fingerprint changes, semantic Tailwind tokens only).
- **Changes**:
  - [`app/(app)/workspace/[workspaceSlug]/assessments/practice/[sessionId]/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/practice/[sessionId]/page.tsx): updated container spacing to `gap-4 px-3 pt-18 pb-32 sm:gap-6 sm:px-6 sm:pt-20 sm:pb-16`.
  - [`app/(app)/workspace/[workspaceSlug]/assessments/practice/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/practice/page.tsx): increased mobile bottom padding to `pb-32 sm:pb-16`.
  - [`components/tools/mock-tests/practice-runner.tsx`](../../components/tools/mock-tests/practice-runner.tsx): tightened header padding (`p-3.5 sm:p-4`), clamped `initialSession.note` (`line-clamp-1 sm:line-clamp-none`), added bottom 2px progress bar (`h-0.5 bg-muted` track + `bg-brand-violet` fill for `stats.checked / stats.total`), tightened active card padding (`space-y-4 p-4 sm:space-y-5 sm:p-6`), added `scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })` for the active question pill, added mobile-only smooth scroll to the feedback banner right after checking a question, made pre-check/post-check/summary/missed-review buttons full-width thumb-friendly tap targets (`grid-cols-2`, `h-11` mobile), wrapped `QuestionStem` (active + missed list) and `QuestionExplanation` in `min-w-0 overflow-x-auto`, and updated the NAT numeric `<Input>` to `w-full sm:max-w-sm` with `h-11 text-base`.
  - [`components/tools/mock-tests/practice-hub-view.tsx`](../../components/tools/mock-tests/practice-hub-view.tsx): set explicit `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` with `max-h-72 sm:max-h-80` on the `Subjects, Chapters & Topics` list (keeping `min-h-11` tap rows and stacked `flex-col gap-3` builder footer with `h-11 w-full sm:w-auto` `Start Practice` button).
- **Verification**:
  - Confirmed zero hardcoded hex colors across all 4 files via `Select-String -LiteralPath`.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 18 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `967 pass, 0 fail`, `7591 expect() calls` across `147` files).

### 2026-12-29 — Question `source.marks` & Release `core.mock-tests@1.13.0` (`main`)

- **Context & Motivation**: Added optional `source.marks` (original exam weightage, `0.25..100`, max 2 decimal places, e.g. `1` or `2` for GATE PYQs) inside existing `Question.metadata.source` JSON and released `core.mock-tests@1.13.0` additively from `1.12.0` (zero Prisma schema changes/migrations, zero new MCP tools or OAuth scopes, immutable prior manifests `1.4.0`–`1.12.0`, semantic Tailwind tokens only).
- **Metadata Contract & Badge Formatting**:
  - [`lib/tools/mock-tests/question-metadata.ts`](../../lib/tools/mock-tests/question-metadata.ts): added `QUESTION_SOURCE_MARKS_MIN` (`0.25`), `QUESTION_SOURCE_MARKS_MAX` (`100`), `QuestionSourceMeta.marks?: number | null`, `hasAtMostTwoDecimals`, and `normalizeSourceMarks`. Updated `questionSourceMetaSchema` (automatically shared by [`question-actions.ts`](../../lib/tools/mock-tests/actions/question-actions.ts)), `validateQuestionMetadataFields` (rejecting non-numeric, `<= 0`, `< 0.25`, `> 100`, or `> 2` decimal places), `normalizeQuestionMetadata` / `readQuestionMetadata` (preserving valid rounded-to-2dp marks and dropping `null`/`undefined`/invalid values), and `formatQuestionSourceBadge` (appending `· {marks}M`, e.g. `PYQ · GATE CSIT 2024 · Set 1 · 2M`, `NPTEL Mock · 2M`, `PYQ · 2M`, or `2M`).
- **Question Form & Backward Compatibility**:
  - [`components/tools/mock-tests/question-form.tsx`](../../components/tools/mock-tests/question-form.tsx): added optional **Original Marks** numeric input (`step="any"`, placeholder `e.g. 2`) in the collapsible `Source & Tags` section (2-col grid with `Source label` spanning full width), wired to live `previewSourceBadge`, validation, dirty-check fingerprint, reset, and submit payload. Only includes `marks` when non-empty (or `marks: null` when explicitly clearing an existing `marks` value on edit) so unpromoted `1.10.0`–`1.12.0` installations stay compatible.
- **Release `core.mock-tests@1.13.0` & Docs**:
  - Cloned `1.12.0` additively in [`manifest.ts`](../../lib/tools/definitions/mock-tests/manifest.ts) as `mockTestsQuestionSourceMarksManifest`, adding optional `marks: { type: ["number", "null"], minimum: 0.25, maximum: 100 }` to `source` in `question.create-batch`, `question.update`, `assessment.create-with-questions` (`items[].newQuestion`), and `assessment.apply-paper-changes` (`operations[].question`).
  - Added `mockTestsQuestionSourceMarksCapabilities` in [`capabilities.ts`](../../lib/tools/definitions/mock-tests/capabilities.ts), set `1.13.0` as latest default with reviewed transitions `1.4.0`–`1.12.0 <-> 1.13.0` in [`registry.ts`](../../lib/tools/registry.ts), copied handler bindings in [`execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts), appended SHA-256 fingerprint `b061ed4ba306fa73875896c866e03827332584569f2c05dc8676e5d6deb5ddef` to [`trusted-release-fingerprints.json`](../../lib/tools/trusted-release-fingerprints.json), and updated [`public/skills/mock-test-builder.md`](../../public/skills/mock-test-builder.md) and [`tool-architecture-rules.md`](./tool-architecture-rules.md).
- **Verification**:
  - Extended [`tests/tools/mock-tests/question-metadata.test.ts`](../../tests/tools/mock-tests/question-metadata.test.ts) with `source.marks` bounds/precision/round-trip, badge formatting (`· 2M`, `· 1M`, `· 0.5M`, `· 1.5M`, `NPTEL Mock · 2M`), `QuestionSourceTags`/`AnalysisReviewList` rendering, and `core.mock-tests@1.13.0` schema checks across all 4 authoring actions (plus verifying `1.12.0` omits `source.marks`).
  - Updated latest-version assertions (`1.12.0` → `1.13.0`) across `capability-release-safety.test.ts` (ceiling counts `73/47/331` scoping `1.13.0` specifically to `core.mock-tests`), `attempt-shuffle.test.ts`, `phase-3-mcp-complete-loop.test.ts`, `phase-4-mcp-consolidation.test.ts`, `release-activation.test.ts`, `remote-registry-sync-helpers.test.ts`, and `scripts/verify-tool-release-fixture.ts`.
  - `git diff --stat prisma/schema.prisma`: empty.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 18 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `967 pass, 0 fail`, `7591 expect() calls` across `147` files).

### 2026-12-29 — Study Timeline Fallback Cutoff Fix (`main`)

- **Context & Motivation**: Fixed the Study Timeline fallback cutoff bug where logging a single `exam-prep.*` `ProgressEvidence` row in a month suppressed all earlier pre-evidence topic updates in that same month (zero Prisma schema changes, zero MCP manifest/fingerprint changes).
- **Changes**:
  - [`lib/workspaces/study-timeline.ts`](../../lib/workspaces/study-timeline.ts): removed the month-wide `if (inMonthEvidence.length === 0)` gate in `getStudyTimelineData` and moved the `fallbackTopics` query (`exam-prep.topic` blocks with `updatedAt` in the viewed month) into the main `Promise.all`. Built `evidencedTopicDates` (`Set<string>` of `${row.blockId}:${formatDateInTimeZone(row.occurredAt, timeZone)}`) from `inMonthEvidence` and skipped a fallback topic only when `${topic.id}:${dateKey}` is already present, eliminating duplicates while preserving pre-evidence days and keeping `fallbackDateKeys` in streak computation.
  - Checked `getRecentStudyActivity` in [`lib/workspaces/study-timeline.ts`](../../lib/workspaces/study-timeline.ts): confirmed it has no `fallbackTopics` query or month/window-wide fallback gate, so no change was needed there.
  - Confirmed append-only retention: `appendExamPrepActivityEvidence` in [`lib/tools/exam-prep/activity-log.ts`](../../lib/tools/exam-prep/activity-log.ts) only calls `tx.progressEvidence.createMany`, and there are zero `progressEvidence.delete`/`update`/`upsert` calls under `lib/`. Verified positive increments in [`lib/tools/exam-prep-handlers.ts`](../../lib/tools/exam-prep-handlers.ts) (`topic.set-learning`, `topic.set-progress`, `topic.record-revision`, `topic.record-practice`, `topic.record-test`) and [`lib/tools/exam-prep/progress-authoring.ts`](../../lib/tools/exam-prep/progress-authoring.ts) append new rows without overwriting prior entries (including `topic.record-*` even when the capped count is already `5`).
  - [`tests/workspaces/study-timeline.test.ts`](../../tests/workspaces/study-timeline.test.ts): added 3 tests covering (a) coexistence of a Dec 28 `ProgressEvidence` revision and a Dec 15 legacy fallback topic without duplicating Dec 28, (b) same-topic `ProgressEvidence` revisions on Dec 28 and Dec 29 retained on both days without duplicating Dec 29, and (c) append-only `appendExamPrepActivityEvidence` writes.
- **Verification**:
  - `git diff --stat prisma/schema.prisma lib/tools/definitions/mock-tests/manifest.ts lib/tools/trusted-release-fingerprints.json`: empty.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 17 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `965 pass, 0 fail`, `7411 expect() calls` across `147` files).

### 2026-12-28 — Study Timeline (Heatmap, Streaks, Activity Feed) & `core.mock-tests@1.12.0` (`recent_activity`, `main`)

- **Context & Motivation**: Added a live **Study Timeline** calendar heatmap, streak tracker, and selected-day activity feed on Workspace Home plus flexible agent-readable `practice_query(view: "recent_activity")` in `core.mock-tests@1.12.0` (zero Prisma schema changes/migrations, zero new MCP tools or OAuth scopes, immutable prior manifests `1.4.0`–`1.11.0`, semantic Tailwind tokens only).
- **Append-Only Exam Prep Activity Logging**:
  - Created [`lib/tools/exam-prep/activity-log.ts`](../../lib/tools/exam-prep/activity-log.ts) (`appendExamPrepActivityEvidence`) writing `STUDY_ACTIVITY` rows with `evidenceKey: "exam-prep.learning" | "exam-prep.revision" | "exam-prep.practice" | "exam-prep.test"` (guarded when `tx.progressEvidence?.createMany` is absent in legacy test stubs). Excluded from `rebuildTopicProgressForBlocks`, so Exam Prep logs never skew `TopicProgress` weak-topic accuracy.
  - Wired into [`lib/tools/exam-prep/progress-authoring.ts`](../../lib/tools/exam-prep/progress-authoring.ts) (`exam_progress_apply`) and [`lib/tools/exam-prep-handlers.ts`](../../lib/tools/exam-prep-handlers.ts) (`topic.set-learning`, `topic.set-progress`, `topic.record-revision`, `topic.record-practice`, `topic.record-test`).
- **Shared Study Timeline Engine & Lazy Month Action**:
  - Created [`lib/workspaces/study-timeline-model.ts`](../../lib/workspaces/study-timeline-model.ts) (`computeStudyStreaks`, `computeDayIntensity`, `buildMonthHeatmapGrid`, `shiftIsoDateKey`, `shiftYearMonth`, `getPaddedMonthRangeUtc`).
  - Created [`lib/workspaces/study-timeline.ts`](../../lib/workspaces/study-timeline.ts): `getStudyTimelineData` (last-365d active dates + month events across `exam-prep.*` evidence, grouped Practice Room logs, CBT attempts, manual `TestRecord` rows, and day-1 fallback for updated topics when no `exam-prep.*` evidence exists yet) and `getRecentStudyActivity` (flexible `resolveRecentActivityWindow` with precedence `date` > `month` > `fromDate`/`toDate` <= 366d > rolling `days` 1–366 default 14, optional `kind` filter, `limit` 1–200 default 50, returning `range`, `streak`, `totals`, `dailyBreakdown`, `events`, `totalEvents`, `hasMore`, `recentTopics`, `recentAttempts`, `staleTopics`, with `agentOnly` enforcement).
  - Created [`lib/workspaces/actions/study-timeline-actions.ts`](../../lib/workspaces/actions/study-timeline-actions.ts) (`getStudyTimelineMonthAction`).
- **Workspace Home UI (`StudyTimelineCard`)**:
  - Created [`components/workspace/study-timeline-card.tsx`](../../components/workspace/study-timeline-card.tsx) and wired initial month data into [`lib/workspaces/workspace-home.ts`](../../lib/workspaces/workspace-home.ts) and [`components/workspace/workspace-home.tsx`](../../components/workspace/workspace-home.tsx).
  - Summary box shows viewed-month active days (`{activeDaysInViewedMonth} / {denominatorDays} days`), consistency progress bar, `{consistencyPct}% consistency · {totalActiveDays} active this year`, compact `Log today` (amber) / `Active today` (green) cue on current month (calendar icon on past/future months), and hides redundant `0 activities` pill on empty days.
  - Mobile polish (390px): `scroll-mt-20` navbar clearance, compact `h-9` calendar cells on phones, inline single-row streak cells, swipeable single-row stage filter pills, full-width `line-clamp-2` event titles with timestamp in the metadata row, and native page scrolling on mobile (`lg:max-h-[380px] lg:overflow-y-auto` on desktop).
- **Release `core.mock-tests@1.12.0` (`practice_query` `view: "recent_activity"`)**:
  - Cloned `1.11.0` additively in [`manifest.ts`](../../lib/tools/definitions/mock-tests/manifest.ts) (using supported schema keywords only — no `pattern`, string-only `enum` for `kind`), added `mockTestsRecentActivityCapabilities`, registered `1.12.0` as latest default with reviewed transitions `1.4.0`–`1.11.0 <-> 1.12.0` in [`registry.ts`](../../lib/tools/registry.ts), copied bindings in [`execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts), wired `recent_activity` in [`mock-tests-handlers.ts`](../../lib/tools/mock-tests-handlers.ts), appended SHA-256 fingerprint `cc8d519f9baff38946828d382cee83be4ce4b9da61815f96b4f98edb70e1abf9` to [`trusted-release-fingerprints.json`](../../lib/tools/trusted-release-fingerprints.json), and updated [`lib/mcp/server.ts`](../../lib/mcp/server.ts), [`public/llms.txt`](../../public/llms.txt), [`public/skills/mock-test-builder.md`](../../public/skills/mock-test-builder.md), and [`tool-architecture-rules.md`](./tool-architecture-rules.md).
- **Verification**:
  - Added [`tests/workspaces/study-timeline.test.ts`](../../tests/workspaces/study-timeline.test.ts), extended [`tests/tools/mock-tests/practice-room.test.ts`](../../tests/tools/mock-tests/practice-room.test.ts) (including `exam-prep.*` exclusion from `TopicProgress`, `recent_activity` precedence/validation/`kind`/`limit`/`hasMore`/`agentOnly`), updated `workspace-home` / `workspace-home-cockpit-ui` / `workspace-home-cockpit-loader` tests and release/safety/fixture assertions (`1.11.0` → `1.12.0`).
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 17 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `962 pass, 0 fail`, `7394 expect() calls` across `147` files).

### 2026-12-28 — Practice Room Visual Refinement (`main`)

- **Context & Motivation**: Polished Practice Hub hierarchy ordering/disambiguation, filter grid spacing, button consistency, and Practice Runner header/pill-strip/summary alignment based on live UI review (zero Prisma schema, MCP manifest, or release fingerprint changes; semantic Tailwind tokens only).
- **Changes**:
  - [`practice-page.ts`](../../lib/tools/mock-tests/practice-page.ts): added `"exam-prep.exam-has-subject"` parent edges and a cycle-safe ancestor exam resolver (`findAncestorExamTitle`), appended ancestor exam title when `(blockTypeKey, title, parentTitle)` entries collide (e.g. across GATE CSIT and GATE DA), and sorted `blockOptions` explicitly as `exam-prep.subject` → `exam-prep.chapter` → `exam-prep.topic` → `title` → `parentTitle`.
  - [`practice/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/practice/page.tsx): rendered the header **Question Bank** link via `<Button variant="outline" className="h-10 shrink-0" render={<Link ... />} />` matching `DashboardHeader`.
  - [`practice-hub-view.tsx`](../../components/tools/mock-tests/practice-hub-view.tsx): added the `All | Subjects | Chapters | Topics` segmented filter pill bar beside the syllabus search (defaults to `Subjects` when subjects exist, automatically widens to `All` while searching), changed the `Source / History / Order / Question count` grid to `grid-cols-1 gap-5 md:grid-cols-2`, and kept the live matching count visible with an inline spinner during `counting`.
  - [`practice-runner.tsx`](../../components/tools/mock-tests/practice-runner.tsx): removed the redundant inline `← Back to Practice` link (placing the `Agent` badge next to the title), added `px-1 py-1.5` padding on the question-number pill strip `<nav>` to prevent focus ring clipping, rendered `Back to Practice` in **Session complete** with `<Button variant="outline" className="h-10" render={<Link ... />} />` side-by-side with `Retry Missed` (`flex shrink-0 items-center gap-2.5`, matching `h-10`), and changed `Skip / Next` to `variant="outline"` `h-10` matching `Check Answer` (`h-10`).
- **Verification**:
  - Confirmed zero changes to `prisma/schema.prisma`, `lib/tools/definitions/mock-tests/manifest.ts`, and `lib/tools/trusted-release-fingerprints.json`, and `ZERO_HEX_HITS` across all 4 edited files.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 16 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `955 pass, 0 fail`, `7193 expect() calls` across `146` files).

### 2026-12-28 — Global `Ctrl+K` Quick Search for Exams, Subjects, Practice & Assessments (`main`)

- **Context & Motivation**: Upgraded the global `Ctrl+K` / `Cmd+K` Command Palette (`NavbarSearch`) to lazy-load and jump directly to active Exams, Subjects (per exam), active Practice Sessions, and non-archived Assessments (excluding targeted drills) without touching `getAppShellData`, Prisma schema, MCP manifests, or release fingerprints.
- **Changes**:
  - Created pure helpers in [`lib/workspaces/quick-search.ts`](../../lib/workspaces/quick-search.ts) (`mapQuickSearchIndexData` capping at 20 exams / 80 unique `(examId, subjectId)` subjects / 15 active practice sessions / 40 non-drill assessments, `formatQuickSearchAssessmentStatus`, and multi-token case-insensitive substring matcher `matchesQuickSearch`).
  - Created `"use server"` action [`lib/workspaces/actions/quick-search-actions.ts`](../../lib/workspaces/actions/quick-search-actions.ts) (`getWorkspaceQuickSearchIndexAction`), verifying membership via `getWorkspaceIdentity`, checking active `core.exam-prep` / `core.mock-tests` installations, and fetching a lightweight titles/IDs-only index in one `Promise.all`.
  - Updated [`components/navigation/navbar-search.tsx`](../../components/navigation/navbar-search.tsx) with a 60s TTL module-level cache keyed by `primarySlug`, event-driven lazy loading (`ensureQuickSearchIndex` from `setSearchOpen`, guarded by `fetchTokenRef` to satisfy `react-hooks/set-state-in-effect` and avoid stale workspace responses), `"Exams & Subjects"` and `"Practice & Assessments"` categories, multi-token filtering across `label`/`description`/`badge`, non-blocking first-fetch loading indicator, and clamped `selectedIndex`.
- **Verification**:
  - Added [`tests/workspaces/quick-search.test.ts`](../../tests/workspaces/quick-search.test.ts) covering multi-token matching, multi-exam subject deduplication, targeted-drill/archived exclusion, caps, and zero hardcoded hex colors in `navbar-search.tsx`.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 16 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `955 pass, 0 fail`, `7193 expect() calls` across `146` files).

### 2026-12-28 — Practice Room Navigation & Ready-to-Practice Assessments Strip (`main`)

- **Context & Motivation**: Surfaced **Practice room** at the top of the Assessment library sidebar/mobile nav and Cmd+K search, and added a compact **Ready to practice** strip on the Assessments home page with zero Prisma schema, MCP manifest, or release fingerprint changes.
- **Changes**:
  - Updated [`components/sidebar/assessment-navigation.ts`](../../components/sidebar/assessment-navigation.ts): added `"practice"` (`Practice room`, `TargetIcon`) before `"questions"` in `getAssessmentLibraryLinks`, and matched `/practice` and `/practice/*` in `getAssessmentDestination` (automatically inherited by `app-sidebar.tsx` and `mobile-nav-sheet.tsx`).
  - Updated [`components/navigation/navbar-search.tsx`](../../components/navigation/navbar-search.tsx): added static `"Practice room"` quick link (`workspaceRoutes.mockTests.practice(primarySlug)`).
  - Created [`components/tools/mock-tests/dashboard/ready-practice-sessions-strip.tsx`](../../components/tools/mock-tests/dashboard/ready-practice-sessions-strip.tsx) (returns `null` when empty; renders up to 3 active sessions with `Agent` badge, truncated coach note, solved count, and 1-click `Start`/`Resume` CTA), extended [`dashboard/types.ts`](../../components/tools/mock-tests/dashboard/types.ts), mounted it below `ActiveAttemptBanner` in [`mock-tests-dashboard.tsx`](../../components/tools/mock-tests/mock-tests-dashboard.tsx), and fetched up to 3 `ACTIVE` sessions in [`assessments/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/page.tsx) guarded on `overview.issue` and transient errors.
- **Verification**:
  - Updated [`tests/tools/workspace-home.test.tsx`](../../tests/tools/workspace-home.test.tsx) (`"practice"` link ordering and active matching) and [`tests/tools/mock-tests/practice-room.test.ts`](../../tests/tools/mock-tests/practice-room.test.ts) (`ReadyPracticeSessionsStrip` empty/populated SSR and zero hardcoded hex check).
  - `npm run verify`: passed (`951 pass, 0 fail`, `7174 expect() calls` across `145` files).

### 2026-12-28 — Practice Room Speed & Keyboard-First UX Polish (`main`)

- **Context & Motivation**: Removed redundant server round-trips and RSC re-fetches across the Practice Room Hub and Runner and added keyboard-first controls with zero Prisma schema, MCP manifest, or release fingerprint changes.
- **Changes**:
  - [`practice-actions.ts`](../../lib/tools/mock-tests/actions/practice-actions.ts): removed `revalidatePath` on the active Practice Runner route inside `submitPracticeCheckAction` and only revalidate the Practice Hub route when `result.sessionCompleted` is true.
  - [`practice-hub-view.tsx`](../../components/tools/mock-tests/practice-hub-view.tsx): added `didMountRef` + `prevCountFiltersRef` so initial mount reuses SSR `totalQuestionCount` (including StrictMode double-mount), and split memoized `countFilters` (excluding `order` and `limit`) so changing count (`10/20/30/50`) or order triggers zero DB preview calls.
  - [`practice-page.ts`](../../lib/tools/mock-tests/practice-page.ts): removed the duplicate `countAllMatchingPracticeQuestions(..., filters: {})` query from `Promise.all` in `getPracticeHubData` and derived `totalQuestionCount = questionMetaRows.length`.
  - [`practice-runner.tsx`](../../components/tools/mock-tests/practice-runner.tsx): added a single `window` `keydown` listener (via `keyHandlerRef` updated in `useEffect` for `react-hooks/refs` compliance) supporting `1`–`9` / `a`–`i` choice selection/toggling on unchecked choice questions, `Enter` to check (including inside the single-line NAT input `#practice-numeric-answer`) or advance when checked, and `ArrowLeft`/`ArrowRight` navigation (disabled on summary view, modifier keys, and form inputs/buttons/links where appropriate). Added a subtle muted desktop hint row (`hidden sm:flex`) below the action bar.
- **Verification**:
  - Confirmed zero changes to `prisma/schema.prisma`, `lib/tools/definitions/mock-tests/manifest.ts`, and `lib/tools/trusted-release-fingerprints.json`.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 16 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `950 pass, 0 fail`, `7158 expect() calls` across `145` files).

### 2026-12-28 — Practice Room, Per-Question Practice History, Unified Evidence & Agent Sessions (`core.mock-tests@1.11.0`, `main`)

- **Context & Motivation**: Added a fast, distraction-free **Practice Room** backed by 2 lean tables (`practice_sessions`, `question_practice_logs`), unified `TopicProgress` weak-area evidence across Mock Tests and Practice Room, and 2 compact MCP tools (`practice_create_session`, `practice_query`) in `core.mock-tests@1.11.0` without mutating prior manifests (`1.4.0`–`1.10.0`), their fingerprints, or creating `Assessment`/`Attempt` rows for practice sessions.
- **Prisma Schema & Migration**:
  - Updated [`prisma/schema.prisma`](../../prisma/schema.prisma) with enums `PracticeSessionStatus` (`active`, `completed`), `PracticeSessionSource` (`user`, `agent`), models `PracticeSession` (`practice_sessions`) and `QuestionPracticeLog` (`question_practice_logs`), and back-relations on `Profile`, `Workspace`, and `Question`.
  - Added [`prisma/migrations/20261228190000_practice_room/migration.sql`](../../prisma/migrations/20261228190000_practice_room/migration.sql) with all 4 indexes, foreign keys, and deny-by-default RLS (`ENABLE ROW LEVEL SECURITY` on both tables, zero policies). Not yet applied to the live DB.
- **Unified Evidence & Practice Engine**:
  - Updated [`evidence.ts`](../../lib/tools/definitions/mock-tests/calculations/evidence.ts): extracted `rebuildTopicProgressForBlocks` aggregating `(ASSESSMENT_ATTEMPT, "mock-tests.attempt") OR (STUDY_ACTIVITY, "mock-tests.practice")` clamped to `[0, 100]`, kept `writeAttemptEvidence`, and added `writePracticeEvidence`.
  - Added pure helpers in [`practice-selection.ts`](../../lib/tools/mock-tests/practice-selection.ts) (`clampPracticeLimit`, `getQuestionHistoryStatus`, `selectPracticeQuestionIds` supporting multi-block descendant filtering, PYQ/tags/difficulty/kind/history filters, and `interleaved` / `weak_first` / `random` ordering with unlinked questions placed after interleaved linked blocks, plus `buildDefaultPracticeTitle`).
  - Added [`practice-service.ts`](../../lib/tools/mock-tests/practice-service.ts), [`practice-page.ts`](../../lib/tools/mock-tests/practice-page.ts), and [`practice-actions.ts`](../../lib/tools/mock-tests/actions/practice-actions.ts) (`createPracticeSession`, `submitPracticeCheck` using `markResponse()` + advisory lock `assessment-evidence:${workspaceId}:${userId}`, `listPracticeSessions`, `getPracticeSessionDetail` with zero-spoiler stripping on unchecked items and MCP reads, and `getPracticeInsights`).
- **Release `core.mock-tests@1.11.0` & MCP Surface**:
  - Added `mockTestsPracticeRoomManifest` (`1.11.0`, `schemaVersion: 1`, 180-line additive clone of `1.10.0` leaving `1.4.0`–`1.10.0` untouched) in [`manifest.ts`](../../lib/tools/definitions/mock-tests/manifest.ts) and capabilities `practice.session.create` / `practice.insights.read` in [`capabilities.ts`](../../lib/tools/definitions/mock-tests/capabilities.ts) (`legacyOAuth: null`, `legacyDeveloperKey: false`, `oauthEligible: true`, `developerKeyEligible: true`, `minimumRole: "member"`).
  - Registered `1.11.0` as latest default with reviewed transitions `1.4.0`–`1.10.0 <-> 1.11.0` in [`registry.ts`](../../lib/tools/registry.ts), bound handlers in [`execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts) and [`mock-tests-handlers.ts`](../../lib/tools/mock-tests-handlers.ts), added `blockIds` visibility gating in [`agent-action-access.ts`](../../lib/tools/agent-action-access.ts), mapped compact wire names `practice_create_session` and `practice_query` in [`lib/mcp/contracts.ts`](../../lib/mcp/contracts.ts), appended SHA-256 fingerprint `4226f036d4733566350d966e3ba9ffc68ad5faac93bd1a06432ec56e548f3102` to [`trusted-release-fingerprints.json`](../../lib/tools/trusted-release-fingerprints.json), and updated [`lib/mcp/server.ts`](../../lib/mcp/server.ts), [`lib/tools/capability-catalog.ts`](../../lib/tools/capability-catalog.ts), [`public/llms.txt`](../../public/llms.txt), [`public/skills/mock-test-builder.md`](../../public/skills/mock-test-builder.md), and [`tool-architecture-rules.md`](./tool-architecture-rules.md) with Practice Room workflows and tagging hygiene (no syllabus hierarchy duplication in `tags`).
  - Compact MCP tool surface grew from `23` → `25` (`9` Exam Prep + `16` Mock Tests & Practice), full surface `86` → `88`, OAuth Read `5` → `6` groups/tools (`4` → `5` for `VIEWER`), OAuth Write `21` → `23` groups (`19` → `21` compact tools), and Developer Key profiles `6 / 8 / 23 / 25` (`read_only` / `oauth_workspace` / `non_destructive_authoring` / `full_workbench`), while preserving exact `12 / 20 / 63` `LEGACY_COMPAT` baselines.
- **Practice Room UI (Semantic Tokens Only, Zero Hardcoded Hex)**:
  - Added routes `workspaceRoutes.mockTests.practice` and `workspaceRoutes.mockTests.practiceSession` in [`workspace-tools.ts`](../../lib/routes/workspace-tools.ts), [`practice/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/practice/page.tsx), and [`practice/[sessionId]/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/practice/[sessionId]/page.tsx).
  - Added entry buttons in [`dashboard-header.tsx`](../../components/tools/mock-tests/dashboard/dashboard-header.tsx) and [`question-bank-view.tsx`](../../components/tools/mock-tests/question-bank-view.tsx).
  - Built [`practice-hub-view.tsx`](../../components/tools/mock-tests/practice-hub-view.tsx) (30d summary strip, `Ready to practice` active sessions with `Agent` badge/note/progress, Custom Practice Builder with live match count, Completed list) and [`practice-runner.tsx`](../../components/tools/mock-tests/practice-runner.tsx) (distraction-free single-question workspace, pauseable per-question timer, pill strip, reused math/markdown/image renderers + `QuestionSourceTags`, instant feedback + explanation, and Session Complete view with 1-click `Retry Missed`).
- **Verification**:
  - Added [`tests/tools/mock-tests/practice-room.test.ts`](../../tests/tools/mock-tests/practice-room.test.ts) and updated latest-version/surface/profile assertions across release, MCP consolidation, consent UI, Developer Key, `public-llms-contract`, and `scripts/verify-tool-release-fixture.ts`.
  - Audited all new/edited UI files (`ZERO_HEX_HITS`).
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 16 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `950 pass, 0 fail`, `7158 expect() calls` across `145` files).

### 2026-12-28 — Question PYQ / Source Provenance & Tags (`core.mock-tests@1.10.0`, `main`)

- **Context & Motivation**: Added structured **PYQ / Source Provenance & Tags** stored in the existing `Question.metadata` JSON column (zero Prisma schema edits or DB migrations), exposed end-to-end across Question Bank UI, Question Form, Published Snapshots, Attempt Analysis review, and `core.mock-tests@1.10.0` MCP authoring/read tools while keeping all prior tool manifests (`1.4.0`–`1.9.0`) and their fingerprints immutable.
- **Metadata Contract & Backend Support**:
  - Created [`lib/tools/mock-tests/question-metadata.ts`](../../lib/tools/mock-tests/question-metadata.ts) exporting `QuestionSourceMeta`, `QuestionMetadata`, Zod schemas, `normalizeQuestionTag`, `parseQuestionTagsInput`, `validateQuestionMetadataFields`, `normalizeQuestionMetadata`, `readQuestionMetadata`, `mergeQuestionMetadata`, and `formatQuestionSourceBadge`.
  - Updated [`authoring-services.ts`](../../lib/tools/mock-tests/authoring-services.ts): extended `QuestionPayload` with optional `source` and `tags`, validated them in `validateQuestionPayload`, persisted normalized metadata in `createBankQuestion`, and merged/normalized (preserving existing metadata when omitted for `1.4.0`–`1.9.0` callers, preserving unrelated keys) in `updateBankQuestion`.
  - Updated [`publication.ts`](../../lib/tools/mock-tests/publication.ts): added `metadata: z.unknown().optional()` to `versionQuestionSchema` for backward compatibility with older snapshots, and selected/stored `metadata: readQuestionMetadata(question.metadata)` in `publishAssessmentVersion`.
  - Updated read surfaces: [`repository.ts`](../../lib/tools/definitions/mock-tests/repository.ts) (`QuestionBankItem`, `QuestionDetail`, `getQuestionDetail`, `getAttemptAnalysis` preferring published snapshot metadata with live fallback), [`analysis.ts`](../../lib/tools/definitions/mock-tests/calculations/analysis.ts) (`AnalysisQuestionRow.metadata`), [`question-bank-page.ts`](../../lib/tools/mock-tests/question-bank-page.ts) (`pyq` `"ALL" | "PYQ" | "NON_PYQ"` using safe PYQ-ID exclusion so missing `{}` JSON keys remain included in `NON_PYQ`, plus `tag` JSONB `array_contains` filter and returned `metadata`), [`agent-read-handlers.ts`](../../lib/tools/agent-read-handlers.ts) (`question.list`), and [`mock-tests-handlers.ts`](../../lib/tools/mock-tests-handlers.ts) (`assessment.get-questions` and `attempt.get-analysis`).
- **Release `core.mock-tests@1.10.0`**:
  - Added `mockTestsQuestionTagsManifest` (`1.10.0`, `schemaVersion: 1`, cloned from `1.9.0` without mutating prior releases) in [`manifest.ts`](../../lib/tools/definitions/mock-tests/manifest.ts) adding optional `source` and `tags` to `question.create-batch`, `question.update`, `assessment.create-with-questions` (`items[].newQuestion`), and `assessment.apply-paper-changes` (`operations[].question`).
  - Added `mockTestsQuestionTagsCapabilities` in [`capabilities.ts`](../../lib/tools/definitions/mock-tests/capabilities.ts), registered `1.10.0` as latest default with reviewed transitions `1.4.0`–`1.9.0 <-> 1.10.0` in [`registry.ts`](../../lib/tools/registry.ts), bound handlers in [`execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts), appended SHA-256 fingerprint `4e8fdd25c090ba60642e9c5b059924d2a9f4b03d8d25423e2d41489b5b548ccc` to [`trusted-release-fingerprints.json`](../../lib/tools/trusted-release-fingerprints.json), and updated [`public/skills/mock-test-builder.md`](../../public/skills/mock-test-builder.md) and [`tool-architecture-rules.md`](./tool-architecture-rules.md).
- **UI (Semantic Tokens Only, Light/Dark Parity)**:
  - Created [`question-source-tags.tsx`](../../components/tools/mock-tests/questions/question-source-tags.tsx) displaying `brand-amber` PYQ badges (or neutral outline non-PYQ source badges) and up to 3 muted tag pills with `+N` overflow.
  - Updated [`question-form.tsx`](../../components/tools/mock-tests/question-form.tsx), [`question-actions.ts`](../../lib/tools/mock-tests/actions/question-actions.ts), and [`edit/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/questions/[questionId]/edit/page.tsx) with a collapsible `Source & Tags` section (PYQ `Switch`, Exam/Year/Shift/Label 2×2 grid, comma-separated Tags input with live removable chips; omits `source`/`tags` keys when unset and untouched so unpromoted `1.9.0` installations stay compatible).
  - Updated [`question-bank-view.tsx`](../../components/tools/mock-tests/question-bank-view.tsx) with a `Source` filter select (`All sources` / `PYQs only` / `Non-PYQ`), clearable active tag chip when `?tag=` is set, and `QuestionSourceTags` in each card summary.
  - Updated [`analysis-review-list.tsx`](../../components/tools/mock-tests/analysis-review-list.tsx), [`question-review-summary.tsx`](../../components/tools/mock-tests/questions/question-review-summary.tsx), and [`question-types.ts`](../../components/tools/mock-tests/questions/question-types.ts) to render `QuestionSourceTags` in the question review header when present.
- **Verification**:
  - Added [`tests/tools/mock-tests/question-metadata.test.ts`](../../tests/tools/mock-tests/question-metadata.test.ts) and updated latest-version assertions (`1.9.0 -> 1.10.0`) across `capability-release-safety.test.ts`, `phase-3-mcp-complete-loop.test.ts`, `phase-4-mcp-consolidation.test.ts`, `release-activation.test.ts`, `remote-registry-sync-helpers.test.ts`, `attempt-shuffle.test.ts`, and `scripts/verify-tool-release-fixture.ts`.
  - Live E2E creation catch after promoting `core.mock-tests@1.10.0`: updated [`question-actions.ts`](../../lib/tools/mock-tests/actions/question-actions.ts) so `createQuestionAction` routes through `question.create-batch`, `createAssessmentQuestionAction` routes through `assessment.apply-paper-changes` (`op: "create_and_add"`), and `updateQuestionAction` omits `textAnswer` (matching `1.9.0`/`1.10.0` strict schemas without modifying immutable `1.10.0`).
  - Live Playwright E2E verified creating a real PYQ question (`32cbd459-f86e-477d-ac56-7360abfd9d9a`) via the form, Postgres `Question.metadata` persistence, `PYQs only` (`1–1 of 1`), `Non-PYQ` (`1–20 of 42`, keeping `{}` rows), and `?tag=dp` (`1–1 of 1`, clearable `Tag: dp` chip) with light/dark screenshots.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 15 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `942 pass, 0 fail`, `6984 expect() calls` across `144` files).

### 2026-12-23 — Targeted Drills in Attempt Mastery Matrix (`main`)

- **Context & Motivation**: Added custom timed **Targeted Drills** directly inside the **Attempt Mastery Matrix** without modifying the Prisma schema, tool manifests, or release fingerprints. Child drill metadata lives in `assessment.blueprint.drill`, child drills set `examBlockId: null`, and drills are excluded from dashboard, community, linkable-catalog, and Exam Prep linked-assessment lists so full-paper metrics and Exam Prep counts remain unpolluted.
- **Helpers & Server Action**:
  - Created [`lib/tools/mock-tests/targeted-drill.ts`](../../lib/tools/mock-tests/targeted-drill.ts) with pure helpers: `readDrillMeta`, `isDrillAssessment`, `formatDrillTitle`, `formatDrillBadgeLabel`, `computeProportionalDurationMinutes`, `selectDrillQuestionIds`, and `computeLatestDrillOutcomes`.
  - Created [`lib/tools/mock-tests/actions/targeted-drill-actions.ts`](../../lib/tools/mock-tests/actions/targeted-drill-actions.ts) (`createTargetedDrillAction`): validates with Zod, authorizes via `getMockTestsWriteContext`, blocks drill-of-a-drill and non-parent question IDs, creates child `Block` + `Assessment` (`examBlockId: null`) + `AssessmentQuestion` rows in a transaction, publishes immediately via `publishAssessmentVersion` (updating `status: "PUBLISHED"` and `publishedAt`; note `Assessment` has no `currentVersionId` column in Prisma schema), revalidates parent detail/analysis paths, and returns `{ drillAssessmentId, launchUrl }`.
- **List Exclusions & Parent Back-Links**:
  - Filtered `!isDrillAssessment(blueprint)` in `getMockTestsOverview` and `getCommunityMockTests` ([`repository.ts`](../../lib/tools/definitions/mock-tests/repository.ts)), `queryUnassignedAssessmentCatalog` ([`assessment-actions.ts`](../../lib/tools/exam-prep/actions/assessment-actions.ts)), and `getSubjectAssessmentData` / `getExamLevelAssessmentData` / `mapExamLevelAssessments` ([`linked-assessments.ts`](../../lib/tools/exam-prep/linked-assessments.ts)).
  - Resolved `drillMeta` and `drillParent` in `getAssessmentOverviewAction` ([`assessment-overview-actions.ts`](../../lib/tools/mock-tests/actions/assessment-overview-actions.ts)) and `getAttemptAnalysis` ([`repository.ts`](../../lib/tools/definitions/mock-tests/repository.ts)), rendering `"Part of {Parent Title}"` back-links on [`mock-test-detail-view.tsx`](../../components/tools/mock-tests/mock-test-detail-view.tsx) and the Attempt Analysis page.
- **Mastery Matrix Loader & UI**:
  - Extended `AttemptMasteryMatrixModel` and `MasteryQuestionRow` ([`attempt-mastery-matrix.ts`](../../lib/tools/mock-tests/attempt-mastery-matrix.ts)) with optional backward-compatible fields (`canCreateDrill`, `parentTitle`, `parentDurationMinutes`, `targetedDrills`, `latestDrillOutcome`).
  - Updated `loadAttemptMasteryMatrix` ([`attempt-mastery-loader.ts`](../../lib/tools/mock-tests/attempt-mastery-loader.ts)) with a guarded `tx.assessment?.findMany` lookup to load child drills, latest evaluated attempts, and per-question `latestDrillOutcome` without mutating primary full-paper `mastery.status` or `takes`.
  - Created [`create-targeted-drill-dialog.tsx`](../../components/tools/mock-tests/create-targeted-drill-dialog.tsx) and updated [`attempt-mastery-matrix.tsx`](../../components/tools/mock-tests/attempt-mastery-matrix.tsx) with the header segmented toggle (`Full attempts` | `Targeted drills` with count badge), `New drill` button on the filter pill row and empty state, `Remediated in drill` (`text-brand-cyan-ink`) / `Missed in drill` (`text-destructive`) sub-labels linking to drill analysis, and the `Targeted drills` list/table panel. Used `DEFAULT_APP_TIMEZONE` for hydration-safe date formatting and semantic Tailwind tokens only.
- **Verification**:
  - Added [`tests/tools/mock-tests/targeted-drill.test.ts`](../../tests/tools/mock-tests/targeted-drill.test.ts) and expanded [`tests/tools/attempt-mastery-matrix-ui.test.tsx`](../../tests/tools/attempt-mastery-matrix-ui.test.tsx) (mocking the `"use server"` action module for Bun SSR isolation).
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 14 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `933 pass, 0 fail`, `6825 expect() calls` across `143` files).

### 2026-12-23 — "Review with AI" Embedded in Scorecard, Perplexity Removed & 2×2 Mobile Metrics (`main`)

- **Context & Motivation**: Integrated the **"Review this attempt with AI"** strip directly inside `AnalysisScorecard` as Segment 3 (below the 4 metrics grid and above the Question Performance Heatmap), removed the Perplexity button, and switched the 4 scorecard metrics to a compact `2×2` grid on mobile and tablet.
- **Files Updated**:
  - [`components/tools/mock-tests/analysis-ai-prompt-bar.tsx`](../../components/tools/mock-tests/analysis-ai-prompt-bar.tsx): Added `variant?: "standalone" | "embedded"` (`embedded` renders a `div role="region"` with `border-t border-border bg-muted/20` and aligned `px-5 py-4 sm:px-6` padding), and removed `PerplexityMark` / Perplexity button (leaving Claude, ChatGPT, and Gemini).
  - [`lib/tools/mock-tests/ai-review-prompt.ts`](../../lib/tools/mock-tests/ai-review-prompt.ts): Removed `perplexity` from `buildAttemptReviewLinks`.
  - [`components/tools/mock-tests/analysis-scorecard.tsx`](../../components/tools/mock-tests/analysis-scorecard.tsx): Added optional `aiReviewBar?: ReactNode` slot rendered as Segment 3 between the metrics grid and Question Performance Heatmap (now Segment 4); changed metrics grid to `grid-cols-2 lg:grid-cols-4` with proper hairline dividers, `p-4 sm:p-5`, `text-xl sm:text-2xl`, and `gap-2` + `truncate` headers with `shrink-0` icons.
  - [`app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/page.tsx): Passed `<AnalysisAiPromptBar variant="embedded" />` into `<AnalysisScorecard aiReviewBar={...} />` when evaluated.
  - [`tests/tools/mock-tests/analysis-ai-prompt-bar.test.tsx`](../../tests/tools/mock-tests/analysis-ai-prompt-bar.test.tsx): Asserted Perplexity removal, embedded placement between metrics and heatmap, and `grid-cols-2 border-t border-border lg:grid-cols-4`.
- **Verification**:
  - Visually verified updated desktop dark/light and scrolled mobile dark/light screenshots (all 4 metric labels fit cleanly in `2×2` with zero truncation; temp capture script deleted, disposable demo rows & auth user purged).
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 14 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `926 pass, 0 fail`, `6771 expect() calls` across `142` files).

### 2026-12-23 — "Review with AI" Action Strip on Attempt Analysis (`main`)

- **Context & Motivation**: Added a compact, Supabase-style horizontal **"Review this attempt with AI"** strip on the Attempt Analysis page pre-filled with the exact `attemptId`, `assessmentId`, `assessmentTitle`, and `takeNumber` (derived from `masteryMatrix.takes`) so students can launch their AI assistant and review an evaluated attempt in a single `mock_attempt_query` MCP call.
- **Files Added / Updated**:
  - Created [`lib/tools/mock-tests/ai-review-prompt.ts`](../../lib/tools/mock-tests/ai-review-prompt.ts) (`buildAttemptReviewPrompt` + `buildAttemptReviewLinks`) as the single source of truth for the pre-filled prompt and Claude/ChatGPT/Perplexity/Gemini launch URLs.
  - Created [`components/tools/mock-tests/analysis-ai-prompt-bar.tsx`](../../components/tools/mock-tests/analysis-ai-prompt-bar.tsx) using semantic Tailwind tokens only (no hardcoded hex colors, faint `--border` grid backdrop, full light/dark parity, `size-10 min-h-10 min-w-10` touch targets), Base UI `Tooltip` hover labels, reused `/brand/assistants/{claude,chatgpt,gemini}.svg` assets plus a monochrome inline Perplexity mark, Gemini clipboard handoff with inline `role="status"` notice + `sonner` toast, and primary `Copy prompt` button swapping to `Copied` for 2 seconds.
  - Wired `<AnalysisAiPromptBar />` into [`app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/page.tsx) right below the attempt header banner when `analysis.status === "EVALUATED"`.
  - Added [`tests/tools/mock-tests/analysis-ai-prompt-bar.test.tsx`](../../tests/tools/mock-tests/analysis-ai-prompt-bar.test.tsx) covering prompt formatting (`Take #N` vs `attempt`), URL encoding, SSR markup/touch targets, and semantic-token enforcement.
- **Verification**:
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 14 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `925 pass, 0 fail`, `6766 expect() calls` across `142` files).

### 2026-12-22 — Theme-Aware Banking Exams Landing Screenshots & Cleanup (`main`)

- **Context & Motivation**: Replaced the landing page placeholder cards in `LandingFeatureWalkthrough` (`#product`) with 8 real, high-DPI (`1440×900` @ `2x`) light/dark screenshots captured via Playwright against a disposable **Banking Exams (IBPS PO & SBI PO 2026–27)** demo workspace.
- **Screenshots Captured (`public/landing/`)**:
  - `01-workspace-dashboard-light.png` / `01-workspace-dashboard-dark.png` (326.8 KB / 306.3 KB): Workspace Home showing `IBPS PO & SBI PO 2026–27`, 4 subjects, 26 topics, `182 days left`, stage bars, Test trajectory chart, Ready to take mock, and Upcoming test.
  - `02-subject-syllabus-light.png` / `02-subject-syllabus-dark.png` (395.7 KB / 371.6 KB): `Quantitative Aptitude` syllabus (`Revise` tab) with `Data Interpretation` expanded (`68%`, `High yield`) displaying topic rep counters (`4/5`, `3/5`, `3/3`, `1/3`) and collapsed sibling chapters.
  - `03-cbt-exam-room-light.png` / `03-cbt-exam-room-dark.png` (194.2 KB / 197.3 KB): Live TCS iON–style CBT attempt on `"IBPS PO Prelims — Quant & Reasoning Mini Mock"` with timer, section switcher (`All (10)`, `Quantitative Aptitude (5)`, `Reasoning Ability (5)`), `+1.00 / -0.25` marking, and 4-state palette (`5` Answered, `1` Not Answered, `1` Marked for Review, `1` Answered & Marked, `2` Not Visited). Note: the CBT exam room intentionally keeps its authentic light exam-room palette in both modes.
  - `04-attempt-analysis-light.png` / `04-attempt-analysis-dark.png` (342.6 KB / 319.8 KB): Evaluated attempt analysis (`5.5 / 10`, `55%`, `75%` accuracy, `-0.5` negative marks lost, `8 / 10` attempted, `2` skipped, Question Performance Heatmap).
- **UI/UX & Verification**:
  - Updated [`components/landing/landing-feature-walkthrough.tsx`](../../components/landing/landing-feature-walkthrough.tsx) `LANDING_SCREENSHOTS` to use `lightSrc`/`darkSrc` and render both `<img>` tags with `block dark:hidden` / `hidden dark:block` (zero hydration flicker; graceful placeholder fallback preserved when either PNG is absent; `loading="lazy"`, `decoding="async"`).
  - Updated [`tests/landing/landing-page.test.tsx`](../../tests/landing/landing-page.test.tsx) to assert all 8 PNG files exist, are non-empty, and render with `dark:hidden` / `dark:block`.
  - Visually inspected all 8 PNGs (zero login redirects, zero blank screens, zero Next.js dev badges). Deleted the temporary capture script and verified every disposable Supabase Auth user, profile, workspace, block, assessment, question, and attempt row was completely purged (`0` remaining across all checked tables).
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 14 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `920 pass, 0 fail`, `6733 expect() calls` across `141` files).

### 2026-12-22 — Public Landing Page Redesign for Indian Competitive & CBT Exams (`main`)

- **Context & Motivation**: Redesigned `app/page.tsx` and `components/landing/*` so non-technical Indian competitive exam aspirants immediately understand the AI-first + TCS iON–style CBT model (chat with ChatGPT/Claude/Gemini, zero API keys/BYOK, Character Arc stores the visual syllabus, progress, and CBT exam room).
- **Design System & Components**:
  - Replaced the 2-column synthetic hero with a centered editorial hero (`LandingHero`) and 16:9 `LandingDemoVideo` (`HERO_VIDEO_CONFIG` supporting a future `youtube-nocookie.com/embed/...` URL with lazy loading, or an intentional preview frame pointing to `#ask-ai`).
  - Added client component `LandingAskAi` (`#ask-ai`) reusing `public/brand/assistants/{chatgpt,claude,gemini}.svg`, with URL-encoded `https://www.characterarc.xyz/llms.txt` prompt links for ChatGPT, Claude, and Perplexity, clipboard handoff + inline notice for Gemini, `Copy prompt` button, and links to `/llms.txt`, `/skills/exam-prep-coach.md`, and `/skills/mock-test-builder.md`.
  - Added `LandingFeatureWalkthrough` (`#product`) with `LANDING_SCREENSHOTS` for the 4 real screenshots under `public/landing/` (`01-workspace-dashboard.png`, `02-subject-syllabus.png`, `03-cbt-exam-room.png`, `04-attempt-analysis.png`), checking `fs.existsSync` server-side so missing PNGs render intentional placeholder preview cards with the expected filename badge and zero broken `<img>` tags.
  - Tightened `LandingHowItWorks` (`#workflow`) to 3 zero-jargon steps; aligned `LandingNav` (`Ask your AI`, `Features`, `How it works` while preserving `CharacterArcLogo`), `LandingFinalCta`, `LandingFooter` (replacing the hardcoded `bg-[#0000ff]` nested `<footer>` with a `bg-brand-neon` `<div>` band and adding `llms.txt` / skill links, with `dark:brightness-100` on the footer wordmark), and `app/page.tsx` metadata.
  - Deleted unused `landing-workspace-preview.tsx`, `landing-tools-strip.tsx`, and `landing-principles.tsx` after verifying zero external imports.
- **Verification**:
  - Added [`tests/landing/landing-page.test.tsx`](../../tests/landing/landing-page.test.tsx) verifying metadata, hero, video placeholder, `#ask-ai` links, `/llms.txt` + `/skills/*.md` links, walkthrough placeholders, 3-step workflow, and absence of hardcoded hex colors in `components/landing/*.tsx`.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 14 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `920 pass, 0 fail`, `6708 expect() calls` across `141` files).

### 2026-12-22 — Public `llms.txt`, Modular Agent Skills & Static Discovery Headers (`main`)

- **Context & Motivation**: Added grounded public discovery documentation and attachable Markdown skills so both students clicking "Ask ChatGPT / Claude / Gemini" and connected MCP agents understand Character Arc accurately without invented features, paid tiers, or wrong tool names.
- **Files Added / Updated**:
  - Created [`public/llms.txt`](../../public/llms.txt) positioning Character Arc (`https://www.characterarc.xyz`) as a free, India-first, exam-agnostic TCS iON–style CBT mock exam and AI-first exam prep workspace (citing GATE, JEE, NEET, SSC, Banking/IBPS/SBI, CAT, CUET, Railways/RRB, and UPSC/State PSC strictly as examples), explicitly stating there is no in-app AI chat or BYOK/API-key setting, including a 3-step zero-jargon student quick start + 6 English/Hinglish prompts, indexing all 23 compact MCP wire names (`9` Exam Prep + `14` Mock Tests) with core guardrails, and linking to both public skills.
  - Created [`public/skills/exam-prep-coach.md`](../../public/skills/exam-prep-coach.md) and [`public/skills/mock-test-builder.md`](../../public/skills/mock-test-builder.md) with YAML frontmatter, exact `exam_query` / `mock_query` / `mock_attempt_query` view rules, minimum-call workflows (batched syllabus/progress, 2-call `<=20` question publish returning `launchUrl`, `>20` `create_and_add` batching, post-test analysis), question payload rules, and student-first guardrails.
  - Updated [`next.config.ts`](../../next.config.ts) `headers()` to serve `/llms.txt` as `text/plain; charset=utf-8` and `/skills/:path*` as `text/markdown; charset=utf-8` with `Cache-Control: public, max-age=3600` and `Access-Control-Allow-Origin: *`.
  - Updated [`app/layout.tsx`](../../app/layout.tsx) `metadata.alternates.types` to expose `<link rel="alternate" type="text/plain" href="/llms.txt" title="Character Arc LLMs Guide" />` via Next.js's Metadata API.
  - Added [`tests/mcp/public-llms-contract.test.ts`](../../tests/mcp/public-llms-contract.test.ts) (using `bun:test`, matching the repository test runner) verifying file existence, exact `exam_*`/`mock_*` alignment against `COMPACT_MCP_WIRE_NAMES` (plus `study.query` view and `study.update` target enums), skill URL resolution, YAML frontmatter, and explicit no-in-app-AI / no-BYOK disclosures.
- **Verification**:
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 14 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `917 pass, 0 fail`, `6660 expect() calls` across `140` files).

### 2026-12-22 — Mock Tests Partial Updates, Readback Parity, `core.mock-tests@1.9.0` & MCP `initialize.instructions` (`main`)

- **Context & Motivation**: Fixed silent null-wiping in `assessment.update` (`mock_update`), added `assessment_detail` and agent-visible question `targets` readback parity, shipped immutable `core.mock-tests@1.9.0` with comprehensive JSON Schema descriptions (keeping `1.4.0`–`1.8.0` untouched), and upgraded MCP `initialize.instructions` for minimum-call authoring with student-first CBT guardrails.
- **Partial Updates & Readback Parity**:
  - Updated `SafeAssessmentConfigInput`, `assertSafeAssessmentConfigInput`, and `updateAssessmentConfigService` ([`lib/tools/mock-tests/authoring-services.ts`](../../lib/tools/mock-tests/authoring-services.ts)) and `executeMockTestsAssessmentUpdateV2` ([`lib/tools/mock-tests-handlers.ts`](../../lib/tools/mock-tests-handlers.ts)) so `title` is optional on updates (preserving existing `block.title` when omitted; still rejecting blank/whitespace strings if supplied; `requireTitle` defaults to `true` on create), `durationMinutes`/`totalMarks`/`instructions` are only written when `!== undefined` (explicit `null` clears), and the response echoes `{ id, title, revision, durationMinutes, totalMarks, instructions, examBlockId, passingBenchmark, distinctionBenchmark, blueprint }`. Narrowed `input.title` in `createAssessmentWithQuestionsService`.
  - Added read-only `executeMockTestsAssessmentGetDetail` (`assessment.get-detail`, wired into `assessment.query` `view: "assessment_detail"` in [`lib/tools/execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts)) enforcing workspace isolation and `allowAgentAccess` without returning answer keys or governance fields.
  - Updated `executeMockTestsAssessmentGetQuestions` ([`lib/tools/mock-tests-handlers.ts`](../../lib/tools/mock-tests-handlers.ts)) to select and return `targets` (`blockId`, `weight`, `isPrimary`), filtering out non-`allowAgentAccess` / inactive / archived blocks for non-`"web"` callers.
- **Immutable Release `core.mock-tests@1.9.0` & MCP Metadata**:
  - Appended `mockTestsErgonomicsCapabilities` ([`capabilities.ts`](../../lib/tools/definitions/mock-tests/capabilities.ts), classifying `assessment.get-detail` under `assessment.inventory.read` with `legacyOAuth: null`, `legacyDeveloperKey: false`) and `mockTestsErgonomicsManifest` ([`manifest.ts`](../../lib/tools/definitions/mock-tests/manifest.ts), `37` actions) derived from `1.8.0`: removed `title` from `assessment.update.required`, removed dead `textAnswer`, made `options[].position` optional, added `assessment_detail` to `assessment.query`, and added concise JSON Schema `description` strings across `assessment.query`, `attempt.query`, `assessment.update`, `question.create-batch`, `question.update`, `assessment.create-with-questions`, `assessment.apply-paper-changes`, `assessment.manage-draft`, `attempt.manage`, `mock-tests.delete`, `assessment.publish-private`, and `assessment.publish-workspace`.
  - Mapped `core.mock-tests:assessment.get-detail` in `MCP_ACTION_REPLACEMENTS` ([`lib/mcp/contracts.ts`](../../lib/mcp/contracts.ts), `63` entries) so compact discovery remains at `23` tools (`86` full workbench actions).
  - Registered `core.mock-tests@1.9.0` as default in [`lib/tools/registry.ts`](../../lib/tools/registry.ts) with reviewed `1.4.0`–`1.8.0 <-> 1.9.0` transitions, cloned `1.8.0` handlers and bound `assessment.get-detail` in [`lib/tools/execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts), appended its SHA-256 fingerprint (`3736ba992158a5c9b01fd1b708bb286a1e279f52d0a0d528ecb13bbba3283acf`) to [`lib/tools/trusted-release-fingerprints.json`](../../lib/tools/trusted-release-fingerprints.json), and upgraded `initialize.instructions` in [`lib/mcp/server.ts`](../../lib/mcp/server.ts).
  - Updated [`scripts/verify-tool-release-fixture.ts`](../../scripts/verify-tool-release-fixture.ts) and context docs (`tool-architecture-rules.md`, `mcp-production-readiness.md`).
- **Verification**:
  - Added [`tests/tools/mock-tests/ergonomics-v190.test.ts`](../../tests/tools/mock-tests/ergonomics-v190.test.ts) (fixing its `toolInstallation.findFirstOrThrow` mock for `runReadAction`) and updated release/discovery assertions in `capability-release-safety.test.ts` (consolidated counts `39` read / `24` write / `192` devKey across `1.15.0`–`1.17.0` and `1.7.0`–`1.9.0`), `lib/mcp/server.test.ts` (`63` redundant, `86` full, `[40, 40, 6]` pagination, instructions checks), `lib/mcp/oauth/oauth-lifecycle.test.ts` (`fullRead: [17]`, `fullWriteList: [27]`), `tests/tools/mock-tests/attempt-shuffle.test.ts` (default version `"1.9.0"`), `phase-3-mcp-complete-loop.test.ts`, `phase-4-mcp-consolidation.test.ts`, `release-activation.test.ts`, and `remote-registry-sync-helpers.test.ts`.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 14 releases with `1.4.0`–`1.8.0` and `1.12.0`–`1.16.0` untouched, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `913 pass, 0 fail`, `6506 expect() calls` across `139` files).

### 2026-12-21 — Exam Prep MCP Schema Ergonomics, Partial Syllabus Patches & `core.exam-prep@1.17.0` (`main`)

- **Context & Motivation**: Fixed 4 Exam Prep MCP ergonomics and readback gaps without altering any prior immutable release (`1.12.0`–`1.16.0`) or its fingerprint: `subject.get-context` omitted `important` and `summary`, `syllabus.apply` required `title` on `update-chapter`/`update-topic` and did not echo updated item state, and `study.query`, `syllabus.apply`, and `study.update` lacked clear JSON Schema descriptions for per-view parameters and High Yield (`important`) semantics.
- **Readback & Partial Patch Changes**:
  - Updated `subject.get-context` in [`lib/tools/agent-read-handlers.ts`](../../lib/tools/agent-read-handlers.ts) to select `summary` on `subject`/`chapter`/`toBlock`, select `topicDetails.isImportant` when `childType === "topic"` and `chapterDetails.isImportant` when `childType === "chapter"`, and return `summary` (nullable) and `important` (boolean) on every item in `items` and on `chapter` (plus `summary` on `subject`) while preserving `id`, `title`, `revision`, `updatedAt`, and `position`.
  - Updated `updateChapterOpSchema`, `updateTopicOpSchema`, `requireChapterInScope`, `requireTopicInScope`, and `applyExamPrepSyllabusInTransaction` in [`lib/tools/exam-prep/syllabus-authoring.ts`](../../lib/tools/exam-prep/syllabus-authoring.ts) so `title` is optional on `update-chapter`/`update-topic` (preserving existing `title`, rejecting empty/whitespace strings if supplied), omitted `summary`/`important` preserve existing values (explicit `summary: null` clears summary), and `data.updated` echoes `{ id, type, title, summary, important, revision }` alongside `touchedBlockIds` and `revisions`.
- **Immutable Release `core.exam-prep@1.17.0`**:
  - Appended `examPrepSchemaErgonomicsCapabilities` ([`capabilities.ts`](../../lib/tools/definitions/exam-prep/capabilities.ts)) and `examPrepSchemaErgonomicsManifest` ([`consolidated-manifest.ts`](../../lib/tools/definitions/exam-prep/consolidated-manifest.ts)) derived from `1.16.0` with zero edits to `1.12.0`–`1.16.0`. Added rich JSON Schema descriptions on `study.query` (per-view required/optional/disallowed parameters), `syllabus.apply` (`examId`, `subjectId`, `expectedRevisions`, `clientKey`, `chapterKey`, `weightage`, `summary`, High Yield `important` 5/5 vs 3/3 and clamping behavior, and partial-patch `update-chapter`/`update-topic`), and `study.update` (`highYieldRevisionTarget`/`highYieldPracticeTarget` cross-referencing `important: true`).
  - Registered `core.exam-prep@1.17.0` as the new-workspace default in [`lib/tools/registry.ts`](../../lib/tools/registry.ts) with reviewed `1.12.0`–`1.16.0 <-> 1.17.0` transitions, cloned `1.16.0` handler bindings in [`lib/tools/execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts), appended its SHA-256 fingerprint (`a9c75985a439440736bc123580cdf66f10842399edd2eea7749737c84601571f`) to [`lib/tools/trusted-release-fingerprints.json`](../../lib/tools/trusted-release-fingerprints.json), and updated [`scripts/verify-tool-release-fixture.ts`](../../scripts/verify-tool-release-fixture.ts) and context docs (`tool-architecture-rules.md`, `mcp-production-readiness.md`).
- **Verification**:
  - Added unit tests in `tests/tools/agent-read-boundaries.test.ts` (`subject.get-context` `important`/`summary` on chapters and topics), `tests/tools/phase-2c-exam-prep-authoring.test.ts` (partial `update-topic`/`update-chapter` preserving `title`/`summary`, clamping counts, `summary: null` clear, and echoed `data.updated`), and `tests/tools/capability-release-safety.test.ts` (`1.17.0` capability parity and schema descriptions). Updated latest-version assertions in `phase-3-mcp-complete-loop.test.ts`, `phase-4-mcp-consolidation.test.ts`, `release-activation.test.ts`, and `remote-registry-sync-helpers.test.ts`.
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 13 releases with `1.12.0`–`1.16.0` untouched, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `909 pass, 0 fail`, `6341 expect() calls` across `138` files).

### 2026-12-19 — Rich Markdown/KaTeX Rendering, Analysis Section Titles, Scoped Remediation & Revision Queue (`main`)

- **Context & Motivation**: Upgraded `RichContent` to support authored/AI-generated GFM Markdown, inline fenced code, and protected LaTeX math alongside TipTap HTML; fixed Mock Test Analysis showing raw section IDs (`sec_1m`), UTC header timestamps, unrelated workspace `weakTopics`, negative mastery percentages (`-33%`), and non-persisted Revision Queue buttons.
- **Track A — `RichContent` & `.rich-text` (`package.json`, `components/tools/mock-tests/editor/rich-content.tsx`, `app/globals.css`)**:
  - Installed `marked` and `isomorphic-dompurify` so `RichContent` renders TipTap HTML unchanged while synchronously parsing Markdown/GFM (`gfm: true`), normalizing mid-line/inline triple-backtick code blocks, masking code before `tokenizeLegacyMathWithRanges` math protection, using `marked.parseInline` for single-line options without block syntax, rendering KaTeX (`renderTex` / `normalizeLegacyTex`), and sanitizing via DOMPurify with KaTeX HTML/MathML/SVG tags and attributes preserved (skipping redundant `useLayoutEffect` math enhancement on the Markdown path and excluding `.math-inline, .math-block, .katex` from `enhanceLegacyMath`).
  - Updated `.rich-text` rules in `app/globals.css` with semantic tokens for inline `code`, scrollable `pre`/`pre code`, and block-scrollable GFM `table`/`th`/`td` across light Exam Room and dark Analysis surfaces.
- **Track B — Analysis Data & Server Action (`lib/tools/definitions/mock-tests/calculations/analysis.ts`, `repository.ts`, `lib/tools/mock-tests/actions/remediation-actions.ts`)**:
  - Updated `getAttemptAnalysis` (`repository.ts`) to select `blueprint` on `version`/`assessment`, resolve `sectionTitle` via `parseAssessmentSections` (falling back to `section` only when unmatched), and populate `sectionTitle` on `AnalysisQuestionRow` and `SectionBreakdown` (`analysis.ts`).
  - Extended `getWeakTopics` with optional `options?: { blockIds?: string[]; missedBlockIds?: string[] }`, returning `[]` immediately for `blockIds: []`, scoping strictly to the attempt's linked/snapshot `blockId`s, clamping `proficiency` to `[0, 100]`, prioritizing missed/skipped topics (`proficiency < 100 && (missed || proficiency < 80)`), and enriching `WeakTopicItem` with `revisionCount`, `revisionTarget`, and `isQueuedForRevision`.
  - Created `queueTopicsForRevisionAction` (`remediation-actions.ts`) enforcing `getMockTestsWriteContext` + workspace ownership inside a `Serializable` `prisma.$transaction` with optimistic `revision` CAS (`updateMany`), scheduling `nextRevision` or bumping `revisionTarget = revisionCount + 1` with idempotent `alreadyQueued` handling and Exam Prep / Analysis path revalidation.
- **Track C — Analysis UI (`analysis/page.tsx`, `analysis-scorecard.tsx`, `analysis-review-list.tsx`, `weak-topics-remediation.tsx`)**:
  - Rendered `sectionTitle ?? section` across Heatmap filter pills (with truncation + `title` tooltip) and hover cards, Sectional Score & Accuracy Breakdown, and `AnalysisReviewList` filter pills/badges; formatted the Analysis header timestamp with `DEFAULT_APP_TIMEZONE` (`Asia/Kolkata` from `@/lib/dates/timezone`); clamped mastery bars/labels to `0–100%`; replaced raw `blockTypeKey` strings with human-readable labels; restricted queueing controls to `exam-prep.topic` rows; and wired `WeakTopicsRemediation` to `queueTopicsForRevisionAction` with persistent `Queued` state, `motion-reduce:transition-none`, and differentiated toast feedback.
- **Verification**:
  - Added unit/integration coverage in `tests/editor/rich-content.test.tsx` and `tests/tools/mock-tests/analysis-remediation.test.ts` (plus `lib/tools/definitions/mock-tests/calculations/analysis.test.ts`); verified `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, and Playwright browser checks on the Analysis route.

### 2026-12-19 — Deterministic Per-Section Question Scrambling & `core.mock-tests@1.8.0` (`main`)

- **Deterministic Scrambling Helper & Exam Room Wiring**:
  - Added pure helper `lib/tools/mock-tests/attempt-shuffle.ts` (`scrambleQuestionsBySection`) using FNV-1a 32-bit hash of `${attemptId}:${sectionKey}` feeding `mulberry32` + Fisher-Yates shuffle. Preserves section boundaries and explicit `sectionOrder` (falling back to first-appearance order), leaves inputs immutable, updates display `position` sequentially (`1..N`), and leaves `questionId` untouched so answer saving, resume, and server-side grading continue keying strictly by `questionId`.
  - Updated `getAttemptForExamRoom` (`lib/tools/definitions/mock-tests/repository.ts`) to read `blueprint?.shuffleQuestions !== false` (defaulting to enabled unless explicitly disabled), scramble questions via `scrambleQuestionsBySection` when enabled and `questionsData.length > 1`, and expose `shuffleQuestions` on `PlayerAttempt` and `AssessmentDetail`.
  - Updated `publishAssessment` (`lib/tools/mock-tests/publication.ts`) to snapshot `shuffleQuestions: blueprint?.shuffleQuestions !== false` into `AssessmentVersion.blueprint`.
  - Updated `getAssessmentEntry` (`lib/tools/mock-tests/assessment-entry.ts`), `AssessmentInstructions` (`components/tools/mock-tests/assessment-instructions.tsx`), and `AttemptPlayer` (`components/tools/mock-tests/attempt-player.tsx`) to expose and note per-section scrambling during exam instructions.
- **Authoring UI & `core.mock-tests@1.8.0` MCP Parity**:
  - Added strict boolean validation/preservation for `shuffleQuestions` in `pickAuthoringBlueprintFields` (`lib/tools/mock-tests/authoring-services.ts`) and `assessmentBlueprintSchema` (`lib/tools/mock-tests/actions/assessment-actions.ts`).
  - Added **"Scramble questions within each section"** `Switch` toggle in `AssessmentTimingFields` (`components/tools/mock-tests/assessment-metadata-fields.tsx`), defaulting to `true` in `NewAssessmentForm` and reading `assessment.shuffleQuestions !== false` in `AssessmentBuilder` / `BlueprintFormFields` (`assessment-metadata-model.ts`, `builder-validation.ts`).
  - Added immutable release `core.mock-tests@1.8.0` (`manifest.ts`, `capabilities.ts`, `execute-tool-action.ts`, `registry.ts`, `trusted-release-fingerprints.json`) adding optional `shuffleQuestions?: boolean` to `blueprint` on `assessment.create`, `assessment.update`, and `assessment.create-with-questions` without modifying any prior frozen release (`1.4.0`–`1.7.0`) or adding extra tools.
- **Verification**:
  - Added `tests/tools/mock-tests/attempt-shuffle.test.ts` and updated release/metadata test assertions (`capability-release-safety.test.ts`, `phase-3-mcp-complete-loop.test.ts`, `release-activation.test.ts`, `remote-registry-sync-helpers.test.ts`, `component-reuse.test.tsx`, `scripts/verify-tool-release-fixture.ts`).

### 2026-12-19 — Canonical IST Timezone (`Asia/Kolkata`), Home Stage Copy, Trajectory Labels & Rail Fade (`main`)

- **Canonical Timezone (`Asia/Kolkata`)**:
  - Added `lib/dates/timezone.ts` exporting `DEFAULT_APP_TIMEZONE` (`"Asia/Kolkata"`), `resolveAppTimeZone` (validating via `Intl.DateTimeFormat`), and `parseIsoDateInTimeZone` (DST-safe two-pass midnight instant resolution).
  - Updated `Profile.timezone` in `prisma/schema.prisma` (`@@map("profiles")`, not `"User"`) to `@default("Asia/Kolkata")` and added migration `prisma/migrations/20261219000000_default_timezone_asia_kolkata/migration.sql` setting the column default and backfilling existing `'UTC'` rows.
  - Replaced hardcoded `"Asia/Kolkata"` and `"UTC"` defaults across `lib/dates/attempt-date.ts`, `lib/dates/local-date.ts`, `lib/workspaces/workspace-access.ts`, `lib/workspaces/workspace-home.ts`, `lib/workspaces/workspace-home-cockpit.ts`, `lib/tools/exam-prep/overview.ts`, `app/(app)/workspace/[workspaceSlug]/exam-prep/(overview)/page.tsx`, `app/(app)/workspace/[workspaceSlug]/exam-prep/[id]/page.tsx`, `components/tools/exam-prep/exam-countdown.tsx`, `components/tools/exam-prep/exam-detail-header.tsx`, `components/tools/exam-prep/subjects/exam-recommendations/exam-subject-recommendations.tsx`, `components/settings/mcp-settings-panel.tsx`, `components/tools/mock-tests/dashboard/assessment-card.tsx`, `components/tools/mock-tests/detail/score-trend-chart.tsx`, `components/tools/mock-tests/submission-status.tsx`, and `components/workspace/test-trajectory-card.tsx`.
- **Home & Exam Page Polish**:
  - Updated `buildExamHorizonSummary` (`lib/workspaces/workspace-home-cockpit.ts`) to emit `"In progress"` when `completedCount === 0 && percentage > 0` instead of `"0/N topics"`.
  - Updated `formatTrajectoryAxisLabels` (`lib/workspaces/workspace-home-cockpit.ts`) to include both date and time (`Dec 17, 10:15`) whenever multiple tests share the same calendar day.
  - Added semantic `bg-gradient-to-r/l from-background via-background/85 to-transparent` fade backdrops behind the left/right chevrons in `components/tools/exam-prep/subjects/exam-recommendations/recommendation-rail.tsx`.
- **Verification**:
  - Updated `tests/dates/local-date.test.ts` and `tests/tools/workspace-home-cockpit-ui.test.tsx`, and added `tests/dates/timezone-ist.test.tsx`.
  - `npm run db:validate`, targeted ESLint (0 errors), `npx tsc --noEmit`, `npm test` (`852 pass, 0 fail`, `5811 expect() calls` across `128` files), `npm run build` (`18/18` static pages), and `git diff --check` all passed cleanly. (Migration SQL was added but not deployed against any remote database.)

### 2026-12-19 — Hover Variant Fix, Share Dialog Overflow, Navbar Bell Hidden & Mobile Bottom Bar Option B (`main`)

- **Windows Chrome + Tailwind v4 Hover Fix**:
  - Added `@custom-variant hover (&:hover);` in `app/globals.css` directly below `@custom-variant dark` so `hover:*` and `group-hover/*:` (`DayPulse`, cards) compile to plain `:hover` without `@media (hover: hover)`.
  - Replaced `any-hover` media wrappers with `md:group-focus-within/subject:opacity-0 md:group-hover/subject:opacity-0 md:[@media(not_(any-pointer:fine))]:mr-28` in `components/tools/exam-prep/subjects/subject-card.tsx` and `[@media(not_(any-pointer:fine))]:pointer-events-auto [@media(not_(any-pointer:fine))]:opacity-100` in `subject-management-actions.tsx` and `assessment-management-actions.tsx`.
- **Share Assessment Dialog Overflow Fix**:
  - Added `overflow-x-hidden` to `OverlayBody` (`components/ui/overlay-viewport.tsx`), `min-w-0` to `<form>`, `<FieldGroup>`, and `<FieldSet>`, and `overflow-x-hidden px-0.5` to `<DialogBody>` in `components/tools/mock-tests/share-assessment-dialog.tsx`.
- **Top Navbar & Global Search Event**:
  - Commented out `<NavbarNotifications />` in `components/navigation/navbar.tsx` while leaving all other top-bar elements intact.
  - Added a `"character-arc:open-search"` window listener in `components/navigation/navbar-search.tsx` calling `setSearchOpen(true)`.
- **Mobile Bottom Bar Rewrite (Option B)**:
  - Split the mobile navigation into `components/navigation/mobile-bottom-bar.tsx` (`Home`, `Exams`, `Tests`, `Menu` pill with pure-CSS sliding active indicator and `relative overflow-hidden` clipped `<NavigationLinkFeedback />` links + detached `size-14` circular Search FAB) and `components/navigation/mobile-nav-sheet.tsx` (grabber handle, profile header, workspaces with `Active` badge, 2-column Quick Tools / Assessment Library grid keeping `React.Suspense`, segmented Light/Dark switcher, Settings, and Sign out).
  - Auto-hid the mobile bottom bar on `/workspace/*/assessments/new` and `/workspace/*/assessments/*/edit` (`isFocusedMobileEditorRoute`) and scoped `--mobile-nav-clearance` inside `html:has(.mobile-nav-glass)` in `app/globals.css` (defaulting to `env(safe-area-inset-bottom)` when hidden).
- **Verification**:
  - Added `tests/navigation/mobile-bottom-bar.test.tsx` and updated `tests/tools/subject-management-ui.test.tsx` and `tests/tools/assessment-and-header-ui.test.tsx`.
  - Targeted ESLint (0 errors on all TS/TSX files), `npm run typecheck`, `npm test` (`848 pass, 0 fail`, `5782 expect() calls` across `127` files), `npm run build` (`18/18` static pages), compiled CSS inspection (`@media not all and (any-pointer:fine)`, plain `:hover` on `group-hover/day` & `group-hover/subject`, reactive `:has(.mobile-nav-glass)` clearance), and `git diff --check` all passed cleanly.

### 2026-12-19 — UI Polish Pass: Subject Card Hover/Badge Alignment, Assessment Detail Header Menu & Compact Exam Header (`main`)

- **Subject Card Hybrid Hover & Mobile Badge Alignment**:
  - Updated `components/tools/exam-prep/subjects/subject-card.tsx` to use `mr-9 md:mr-0 md:[@media(any-hover:hover)]:group-focus-within/subject:opacity-0 md:[@media(any-hover:hover)]:group-hover/subject:opacity-0 md:[@media(any-hover:none)]:mr-28` so phone badges sit cleanly beside the `top-2 right-2` `...` menu without a `112px` gap and touchscreen laptops keep mouse hover-reveal behavior.
  - Updated desktop hover-reveal pills in `components/tools/exam-prep/subjects/subject-management-actions.tsx` and `components/tools/mock-tests/dashboard/assessment-management-actions.tsx` from `[@media(hover:none)]` to `[@media(any-hover:none)]`.
- **Assessment Detail Header Action Menu**:
  - Extended `AssessmentManagementActions` with `variant?: "card" | "header"` and `onDeleted?: () => void`, rendering an outline `...` `DropdownMenu` (`size-11 sm:size-9`) with Rename and Delete (reusing the Rename `Dialog` / Delete `AlertDialog`, adding `autoFocus` to Rename `<Input>` and `Cancel` button), mounted in `components/tools/mock-tests/detail/assessment-overview-card.tsx` when `canWrite && assessment.status !== "archived"`, with `onDeleted` navigating back to `workspaceRoutes.mockTests.home(workspaceSlug)` via `components/tools/mock-tests/mock-test-detail-view.tsx`.
- **Compact Exam Detail Header**:
  - Updated `components/tools/exam-prep/exam-detail-header.tsx` to place the exam title on the left and stack the target date / edit control over the right-aligned `View details` button (`px-1.5`) while preserving `lg:grid-cols-[minmax(0,1fr)_17rem]` countdown layout and narrow-viewport wrapping (`min-w-[8rem] flex-1`, `wrap-break-word`).
- **Verification**:
  - Updated `tests/tools/subject-management-ui.test.tsx`, `tests/tools/phase-2a-capability-authorization.test.ts`, and added `tests/tools/assessment-and-header-ui.test.tsx`.
  - Targeted UI ESLint and tests (`22 pass, 0 fail`), full `npm run verify` (`844 pass, 0 fail`, `5749 expect() calls` across `126` files), `npm run build` (`18/18` static pages), and `git diff --check` all passed cleanly.

### 2026-12-18 — Subject Edit, Detach & Delete Across Web UI + `core.exam-prep@1.16.0` (`main`)

- **Problem & Goal**: Shared subjects lacked first-class Web UI controls and MCP actions to edit subject identity/weightage, detach from a single exam, or delete/archive cleanly across the workspace while keeping all prior release artifacts immutable and keeping compact MCP discovery at 23 tools (`9` Exam Prep + `14` Mock Tests).
- **Backend & `core.exam-prep@1.16.0`**:
  - Added transactional handlers `executeExamPrepUpdateSubject` (`subject.update`) and `executeExamPrepDeleteSubject` (`subject.delete`) in `lib/tools/exam-prep-handlers.ts`, preserving `expectedRevision` optimistic locking (`Number(subject.revision)`), shared `Block.title`/`summary` updates + per-exam `ExamSubjectConfig.weightage` upserts, cascading soft-archive (`ARCHIVED` + `archivedAt`) of exclusive chapter/topic subtrees, cleanup of uncompleted `ScheduledTest`s, and `allowAgentAccess: false` descendant guards in `lib/tools/agent-action-access.ts` plus receipt-only replay registration in `lib/tools/agent-legacy-replay.ts`.
  - Appended `examPrepSubjectManagementCapabilities` and `examPrepSubjectManagementManifest` (`core.exam-prep@1.16.0`, `49` actions) with zero edits to prior manifests/capabilities (`1.12.0`–`1.15.0`, `1.4.0`–`1.7.0`), registered `1.16.0` with `1.12.0/1.13.0/1.14.0/1.15.0 <-> 1.16.0` transitions in `lib/tools/registry.ts`, appended its SHA-256 fingerprint to `lib/tools/trusted-release-fingerprints.json`, extended `study.update` (`target: "subject"`) and `study.delete` (`entity: "subject"`) dispatch in `lib/tools/execute-tool-action.ts`, and mapped `subject.update`/`subject.delete` in `MCP_ACTION_REPLACEMENTS` (`lib/mcp/contracts.ts`, `62` entries) so compact discovery stays at `23` tools (`LEGACY_COMPAT` unchanged at `legacyOAuth: null`, `legacyDeveloperKey: false`).
- **Web Server Actions & UI**:
  - Added `updateSubjectAction`, `detachSubjectAction`, and `deleteSubjectAction` in `lib/tools/exam-prep/actions/subject-actions.ts` with `requireWritableSubjectContext` (`VIEWER` blocked) and path revalidation across home, exam-prep home, exam detail, and subject detail routes.
  - Added `SubjectManagementActions` (`components/tools/exam-prep/subjects/subject-management-actions.tsx`) with hover/focus desktop icon pill + `md:hidden` mobile menu, Edit `Dialog`, and `Remove from exam` / `Delete subject` `AlertDialog` confirmations; wired `summary`, `revision`, and `canWrite` (`workspace.role !== "VIEWER"`) through `dashboard-queries.ts`, `SubjectCard` (sibling outside `<BreadcrumbLink className="relative block h-full overflow-hidden ...">`, non-overlapping `{overall}%` badge), `SortableSubjectCard`, `SubjectsView`, `SubjectHeader`, `SubjectDetailPage`, and exam/subject App Router pages.
- **Verification**:
  - `npm run verify`: passed (`prisma validate`, `tools:validate` across all 11 releases, `tsc --noEmit`, `eslint app components lib proxy.ts next.config.ts --quiet`, and `bun test --isolate`: `841 pass, 0 fail`, `5714 expect() calls` across `125` files, including new `tests/tools/subject-management.test.ts` and `tests/tools/subject-management-ui.test.tsx`).
  - Targeted ESLint on touched `scripts/` and `tests/` files: passed with exit code `0`.
  - `npm run build`: succeeded (`18/18` static pages generated, TypeScript clean).

### 2026-12-18 — Short Compact MCP Wire Names, Metadata & Query Ergonomics (`main`)

- **Context & Motivation**: Fixed MCP client tool-name length compatibility (`<= 22` chars on compact discovery), stale `initialize` startup `instructions`, missing `serverInfo.icons`, view-specific `limit`/`cursor` rejection on non-paginated consolidated query views, missing-`stage` error messaging on `exam_weak_topics`, and inflated raw action counts in Settings tool inventory—without modifying any immutable tool manifest, capability map, or `trusted-release-fingerprints.json`.
- **Compact Wire Names & Server Metadata ([`contracts.ts`](../../lib/mcp/contracts.ts), [`server.ts`](../../lib/mcp/server.ts))**:
  - Added `COMPACT_MCP_WIRE_NAMES` (`23` short `exam_*` / `mock_*` names `<= 22` chars), `formatCompactMcpToolName`, and `resolveMcpToolWireNames` in [`contracts.ts`](../../lib/mcp/contracts.ts).
  - Updated `wireNames` in [`server.ts`](../../lib/mcp/server.ts) to register both short compact names and canonical `formatMcpToolName` identifiers with collision checks so `tools/call` accepts either form seamlessly. Updated `listMcpToolsForWorkspace` to emit short compact wire names on `surface: "compact"` for `CAPABILITY_GRANTS` calls on consolidated releases (`1.15.0` / `1.7.0`), while falling back to canonical `formatMcpToolName` for `?surface=full`, older releases, and `LEGACY_COMPAT` credentials.
  - Updated `initialize` `serverInfo.icons` (`https://www.characterarc.xyz/icons/icon-192.png?v=2`) and `instructions` to guide clients toward `exam_query` (`view: "exam_list"`), `mock_query` (`view: "assessment_list"`), and `mock_attempt_query` (`view: "attempt_list"`).
- **Consolidated Query & Settings Inventory Fixes ([`execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts), [`settings-actions.ts`](../../lib/workspaces/settings-actions.ts))**:
  - Updated `resolveConsolidatedDispatch` to ignore optional `limit` / `cursor` on `study.query` (`view: "subject_progress"`) and `attempt.query` (`view: "analysis"`), and raise an explicit `INVALID_INPUT` error (`stage is required when view is "exam_weak_topics".`) when `stage` is omitted on `exam_weak_topics`.
  - Updated `getSettingsToolInventory` to count compact actions via `isCompactMcpAction` (`9` Exam Prep · `14` Mock Tests).
- **Verification**: Added regression assertions in [`server.test.ts`](../../lib/mcp/server.test.ts), [`phase-4-mcp-consolidation.test.ts`](../../tests/tools/phase-4-mcp-consolidation.test.ts), [`oauth-lifecycle.test.ts`](../../lib/mcp/oauth/oauth-lifecycle.test.ts), and [`verify-tool-release-fixture.ts`](../../scripts/verify-tool-release-fixture.ts); passed targeted ESLint, `npm run tools:validate` (`10` releases validated), `npm run verify` (`836` passing / `0` failing tests across `123` files), `npm run build`, and `git diff --check`.

### 2026-12-18 — Consolidated MCP Workbench Release (`core.exam-prep@1.15.0` & `core.mock-tests@1.7.0`, `main`)

- **Context & Motivation**: Some external MCP clients cap or degrade around ~40+ registered tools, which could leave a `51`-tool compact workbench truncated in client UIs. Shipped a strictly additive, backward-compatible tool consolidation release (`core.exam-prep@1.15.0` and `core.mock-tests@1.7.0`) that shrinks the default compact `full_workbench` MCP surface from `51` tools to **`23` tools** (`9` Exam Prep + `14` Mock Tests, fitting on a single `40`-item `tools/list` page) while keeping all prior release manifests, fingerprints, `prisma/schema.prisma`, `LEGACY_COMPAT` behavior, capability boundaries, and direct `tools/call` support 100% intact.
- **Consolidated Releases & Dispatchers ([`consolidated-manifest.ts`](../../lib/tools/definitions/exam-prep/consolidated-manifest.ts), [`exam-prep/capabilities.ts`](../../lib/tools/definitions/exam-prep/capabilities.ts), [`mock-tests/manifest.ts`](../../lib/tools/definitions/mock-tests/manifest.ts), [`mock-tests/capabilities.ts`](../../lib/tools/definitions/mock-tests/capabilities.ts), [`execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts))**:
  - Added `core.exam-prep@1.15.0` (`47` total actions) with `6` consolidated actions reusing existing `@1` capability IDs (`study.query`, `study.create`, `study.update`, `scheduled-test.manage`, `test-record.manage`, `study.delete`), and `core.mock-tests@1.7.0` (`36` total actions) with `5` consolidated actions (`assessment.query`, `attempt.query`, `assessment.manage-draft`, `attempt.manage`, `mock-tests.delete`). All `11` consolidated actions enforce `legacyOAuth: null` and `legacyDeveloperKey: false` (`developerKeyEligible: true`, `oauthEligible` inherited from each capability group).
  - Implemented `CONSOLIDATED_DISPATCH` / `resolveConsolidatedDispatch` in [`execute-tool-action.ts`](../../lib/tools/execute-tool-action.ts) so consolidated calls validate the discriminator, re-validate the stripped sub-payload against the target action schema via `resolveToolActionStrict`, apply assessment admission (`attempt.manage`), lock & authorize inside the serializable transaction, and delegate cleanly to the exact existing handler with full `allowAgentAccess`, replay, and error-code parity.
- **Replacement-Aware Surface & Registry ([`contracts.ts`](../../lib/mcp/contracts.ts), [`registry.ts`](../../lib/tools/registry.ts), [`trusted-release-fingerprints.json`](../../lib/tools/trusted-release-fingerprints.json), [`capability-catalog.ts`](../../lib/tools/capability-catalog.ts), [`token-actions.ts`](../../lib/mcp/token-actions.ts))**:
  - Extended `MCP_ACTION_REPLACEMENTS` (`60` superseded actions total: `21` prior + `39` consolidated) so workspaces on `1.15.0` / `1.7.0` automatically discover the consolidated surface (`read_only`: `5`, `oauth_workspace`: `8`, OAuth consent `OWNER` Read/Write: `5`/`19`, `non_destructive_authoring`: `21`, `full_workbench`: `23`), `?surface=full` exposes all `83` actions, and older releases or `LEGACY_COMPAT` keys (`12/19/62` on `1.12`/`1.4`–`1.14`/`1.6`) continue working unchanged.
  - Updated `buildActiveCapabilityCatalog` (`legacyDeveloperKey` OR-merge; `legacyOAuth` `"write" > "read" > null`) and `countToolsForCapabilityGrants` (`grantModel` / `oauthMode`) so Developer Keys and Consent UI counts match compact `tools/list` 1:1.
  - Registered `core.exam-prep@1.15.0` and `core.mock-tests@1.7.0`, updated `firstPartyManifests` defaults and `REVIEWED_RELEASE_TRANSITIONS` (`1.12.0/1.13.0/1.14.0 <-> 1.15.0`, `1.4.0/1.4.1/1.5.0/1.6.0 <-> 1.7.0`), appended both immutable SHA-256 hashes to `trusted-release-fingerprints.json`, and updated [`.AGENTS/project-context/tool-architecture-rules.md`](./tool-architecture-rules.md), [`.AGENTS/project-context/mcp-production-readiness.md`](./mcp-production-readiness.md), and [`scripts/verify-tool-release-fixture.ts`](../../scripts/verify-tool-release-fixture.ts).
- **Verification**: Added [`tests/tools/phase-4-mcp-consolidation.test.ts`](../../tests/tools/phase-4-mcp-consolidation.test.ts) and updated affected release, consent, OAuth, and MCP tests; passed targeted ESLint on all modified script/test files, `npm run tools:validate` (`10` releases validated), `npm run verify` (`prisma validate`, `tools:validate`, `tsc --noEmit`, `lint:runtime`, `834` passing / `0` failing tests across `123` files), `npm run build`, and `git diff --check`.

### 2026-12-18 — Replacement-Aware Compact MCP Surface & Reviewed Developer Key Presets (`main`)

- **Context & Motivation**: Fixed two subtle issues on `main` without altering immutable tool manifests or `prisma/schema.prisma`: (1) unconditional compact filtering hid legacy actions even for tokens/releases lacking the replacement batch tool (`LEGACY_COMPAT` keys or pre-`1.14.0`/`1.6.0` installations), and (2) `listDeveloperKeyProfiles` built presets from `legacyDeveloperKey` instead of `developerKeyEligible`, omitting reviewed batch capabilities (`study.syllabus.apply`, `study.progress.apply`, Mock Tests batch/safe publish actions) from newly issued keys.
- **Replacement-Aware Compact Filtering ([`contracts.ts`](../../lib/mcp/contracts.ts), [`server.ts`](../../lib/mcp/server.ts))**:
  - Added `MCP_ACTION_REPLACEMENTS` mapping each of the 21 superseded `${toolKey}:${actionKey}` actions to its replacement `${toolKey}:${replacementActionKey}` list, deriving `REDUNDANT_MCP_ACTIONS` from `Object.keys(MCP_ACTION_REPLACEMENTS)`, and updating `isCompactMcpAction(toolKey, actionKey, accessibleActions?)` to keep a superseded action visible unless at least one replacement is accessible to the caller.
  - Updated `listMcpToolsForWorkspace` to evaluate `evaluateToolAccess` across installed releases first, build `accessibleActions`, and pass it into `isCompactMcpAction` when `surface !== "full"`.
- **Reviewed Developer Key Presets & 1:1 Counting ([`capability-catalog.ts`](../../lib/tools/capability-catalog.ts))**:
  - Kept `getLegacyDeveloperKeyGrants` (`legacyDeveloperKey: true`) untouched for existing legacy keys while updating `listDeveloperKeyProfiles` to build `read_only` (`15`), `non_destructive_authoring` (`44`), and `full_workbench` (`51`) from `entry.developerKeyEligible` and extend `oauth_workspace` (`21`) with OAuth-eligible `study.syllabus.apply` and `study.progress.apply`.
  - Stored `actions` (`CapabilityActionRef[]`) on `CapabilityCatalogEntry` and updated `countToolsForCapabilityGrants` and `buildActiveCapabilityCatalog` to use replacement-aware `isCompactMcpAction` so UI `toolCount` matches `listMcpToolsForWorkspace` 1:1 across both new presets and `LEGACY_COMPAT` keys (`63` DevKey / `20` OAuth Write / `13` OAuth Read).
- **Verification**: Added regression tests for `full_workbench`, `oauth_workspace`, legacy/partial grant fallbacks, and 1:1 UI count parity in [`server.test.ts`](../../lib/mcp/server.test.ts), updated expectations across [`oauth-lifecycle.test.ts`](../../lib/mcp/oauth/oauth-lifecycle.test.ts), [`phase-2a-consent-and-keys.test.tsx`](../../tests/mcp/phase-2a-consent-and-keys.test.tsx), [`phase-2a-capability-authorization.test.ts`](../../tests/tools/phase-2a-capability-authorization.test.ts), [`phase-2b-mock-tests-authoring.test.ts`](../../tests/tools/phase-2b-mock-tests-authoring.test.ts), [`phase-2c-challenger.test.ts`](../../tests/tools/phase-2c-challenger.test.ts), and [`phase-2c-exam-prep-authoring.test.ts`](../../tests/tools/phase-2c-exam-prep-authoring.test.ts), and ran targeted ESLint, `npm run verify`, `npm run build`, and `git diff --check`.

### 2026-12-18 — Compact Default MCP Tool Surface & Aligned UI Tool Counts (`main`)

- **Context & Motivation**: Reduced `tools/list` catalog bloat on `/api/mcp` by hiding 21 strictly superseded single-item/legacy actions from default discovery (`surface: "compact"`) and aligned Developer Keys & OAuth Consent UI `toolCount` readouts with the compact discovery surface while preserving 100% of application capabilities, all destructive `*.delete` operations, all unique tools, and full `tools/call` backward compatibility. Prior tool manifests, release fingerprints, `prisma/schema.prisma`, and `tools:validate` contracts remain untouched.
- **Compact Surface Filter & Shared Helper ([`contracts.ts`](../../lib/mcp/contracts.ts), [`server.ts`](../../lib/mcp/server.ts), [`http.ts`](../../lib/mcp/http.ts), [`route.ts`](../../app/api/mcp/route.ts), [`mcp-capability-audit.ts`](../../scripts/lib/mcp-capability-audit.ts), [`capability-catalog.ts`](../../lib/tools/capability-catalog.ts))**:
  - Defined `REDUNDANT_MCP_ACTIONS` (`21` `${toolKey}:${actionKey}` entries) and pure `isCompactMcpAction(toolKey, actionKey)` in [`contracts.ts`](../../lib/mcp/contracts.ts) (re-exported from `server.ts`): `13` Exam Prep actions superseded by `syllabus.apply` (`chapter.create`, `chapter.update`, `chapter.reorder`, `topic.create`, `topic.update`, `topic.reorder`, `exam.attach-subject`, `exam.reorder-subjects`) and `progress.apply` (`topic.set-learning`, `topic.set-progress`, `topic.record-revision`, `topic.record-practice`, `topic.record-test`), plus `8` Mock Tests actions superseded by `assessment.create-with-questions` / `assessment.apply-paper-changes` (`assessment.create`, `assessment.create-question`, `assessment.add-questions`, `assessment.remove-question`, `assessment.reorder-questions`), `question.create-batch` (`question.create`), `assessment.publish-private` / `assessment.publish-workspace` (`assessment.publish`), and `attempt.record-answers` (`attempt.record-answer`).
  - Updated `listMcpToolsForWorkspace` and `processMcpJsonRpcRequest` to default to `surface: "compact"` (filtering `REDUNDANT_MCP_ACTIONS` while keeping deterministic alphabetical sorting and cursor pagination) and support `surface: "full"` via `getMcpToolSurface(req)` (`?surface=full` on `POST /api/mcp`).
  - Updated `buildActiveCapabilityCatalog` in [`capability-catalog.ts`](../../lib/tools/capability-catalog.ts) to include only `isCompactMcpAction(toolKey, action.key)` actions in `wireNames` / `toolCount` while keeping every capability key in the catalog for `parseCapabilityGrants`, `evaluateToolAccess`, and backward-compatible `tools/call`. Aligned Developer Key profiles (`read_only`: `14`, `oauth_workspace`: `18`, `non_destructive_authoring`: `36`, `full_workbench`: `43`) and OAuth Consent (`15` Read / `41` Write) with compact `tools/list`.
  - Left `handleMcpToolCall` unfiltered so direct calls to any hidden legacy action still execute subject to normal workspace, grant, role, and permission checks, and updated `auditMcpCapabilities` (`probeProtocol`) to pass `{ surface: "full" }` so raw capability diagnostics continue verifying full manifest parity.
- **Verification**: Added compact/full surface, catalog UI parity, and backward-compatibility tests across [`server.test.ts`](../../lib/mcp/server.test.ts), [`http-route.test.ts`](../../lib/mcp/http-route.test.ts), [`protocol-security.test.ts`](../../lib/mcp/protocol-security.test.ts), [`oauth-lifecycle.test.ts`](../../lib/mcp/oauth/oauth-lifecycle.test.ts), [`consent-ui.test.tsx`](../../tests/integrations/consent-ui.test.tsx), [`phase-2a-consent-and-keys.test.tsx`](../../tests/mcp/phase-2a-consent-and-keys.test.tsx), [`phase-2a-capability-authorization.test.ts`](../../tests/tools/phase-2a-capability-authorization.test.ts), [`phase-2b-mock-tests-authoring.test.ts`](../../tests/tools/phase-2b-mock-tests-authoring.test.ts), [`phase-2c-challenger.test.ts`](../../tests/tools/phase-2c-challenger.test.ts), and [`phase-2c-exam-prep-authoring.test.ts`](../../tests/tools/phase-2c-exam-prep-authoring.test.ts); passed targeted ESLint, `npm run verify`, `npm run build`, and `git diff --check`.

### 2026-12-17 — Minimal Workspace Home & Unified Test Trajectory (`main`)

- **Context & Motivation**: Rebuilt Workspace Home (`/workspace/[workspaceSlug]`) directly on `main` into an ultra-fast minimal operational overview featuring compact stacked Horizon cards, a full-width Unified Test Trajectory big segmented card combining CBT `Attempt` and Exam Prep `TestRecord`, and a compact 2-column Ready to take + Upcoming tests bottom row—while deleting obsolete Cockpit components (`ai-copilot-card.tsx`, `study-queue-card.tsx`, `workspace-cockpit-body.tsx`) and fixing the critical `NavigationLinkFeedback` full-screen pulse overlay bug via strict `relative overflow-hidden` link containment.
- **Server Loader & Trajectory Helpers ([`page.tsx`](../../app/(app)/workspace/[workspaceSlug]/page.tsx), [`workspace-home.ts`](../../lib/workspaces/workspace-home.ts), [`workspace-home-cockpit.ts`](../../lib/workspaces/workspace-home-cockpit.ts))**:
  - Removed `?exam=` `searchParams` routing, `getWeakTopics`, `generateExamSubjectRecommendations`, `buildCopilotWorkflows`, and per-exam `getExamDashboardData` waterfalls.
  - Parallelized bounded Prisma reads (`exams` `take: 6` batched via `getExamsDashboardSubjectsBatch`, `attempt.findMany` `take: 100`, `testRecord.findMany` `take: 100`, `readyTests` `take: 12` sorted untaken-first to `3`, `scheduledTests` `take: 4`, `activeAttempt`, `pendingSubmission`, `mcpConnection.count`), normalized `trajectoryTests` chronologically via `mergeAndSortTrajectoryPoints`, and added pure 0ms filter/KPI helpers (`filterTrajectoryPoints`, `computeTrajectoryStats`, `getDefaultTrajectoryRange`).
- **Big Segmented UI & Skeleton ([`workspace-home.tsx`](../../components/workspace/workspace-home.tsx), [`workspace-cockpit-header.tsx`](../../components/workspace/workspace-cockpit-header.tsx), [`exam-horizon-card.tsx`](../../components/workspace/exam-horizon-card.tsx), [`test-trajectory-card.tsx`](../../components/workspace/test-trajectory-card.tsx), [`ready-tests-card.tsx`](../../components/workspace/ready-tests-card.tsx), [`upcoming-tests-card.tsx`](../../components/workspace/upcoming-tests-card.tsx), [`loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/loading.tsx))**:
  - Rendered compact single-row header (`<h1>` workspace name + AI pill + `All exams →`), stacked full-card clickable `ExamHorizonCard`s, full-width `TestTrajectoryCard` (uniform `h-8 rounded-lg` filter toolbar with `7d`/`14d`/`30d`/`All` pills + shadcn `<Select>` Type/Exam dropdowns + `All tests →`, left-aligned KPI rail paired with a full-width rounded bar chart featuring a dashed `Avg %` reference line, `5%` minimum bar height, same-day `HH:mm` X-axis disambiguation via `formatTrajectoryAxisLabels`, Selected Test Inspector footer, and `pendingSubmission` strip), and 2-column `ReadyTestsCard` + `UpcomingTestsCard`.
- **Verification**: Updated [`workspace-home.test.tsx`](../../tests/tools/workspace-home.test.tsx), [`workspace-home-cockpit-loader.test.ts`](../../tests/tools/workspace-home-cockpit-loader.test.ts), and [`workspace-home-cockpit-ui.test.tsx`](../../tests/tools/workspace-home-cockpit-ui.test.tsx).

### 2026-12-17 — Workspace Home Cockpit UI/UX Polish (`fix/workspace-home-cockpit-ux`)

- **Context & Motivation**: Addressed visual density, alignment, light-mode progress track contrast, mobile wrapping, and protocol-jargon defects in the Workspace Home Cockpit (`/workspace/[workspaceSlug]`) while preserving `prisma/schema.prisma`, tool registries/manifests, MCP contracts, and protected components (`SubjectCard`, `ExamSubjectRecommendations`, `RecommendationRail`, `RecommendationLane`, `RecommendationSubjectRow`, `AiConnections`).
- **UI/UX & Layout Refinements ([`workspace-home.tsx`](../../components/workspace/workspace-home.tsx), [`workspace-cockpit-header.tsx`](../../components/workspace/workspace-cockpit-header.tsx), [`exam-horizon-card.tsx`](../../components/workspace/exam-horizon-card.tsx), [`study-queue-card.tsx`](../../components/workspace/study-queue-card.tsx), [`ai-copilot-card.tsx`](../../components/workspace/ai-copilot-card.tsx), [`test-trajectory-card.tsx`](../../components/workspace/test-trajectory-card.tsx), [`upcoming-tests-card.tsx`](../../components/workspace/upcoming-tests-card.tsx), [`workspace-cockpit-body.tsx`](../../components/workspace/workspace-cockpit-body.tsx), [`loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/loading.tsx), [`workspace-home-cockpit.ts`](../../lib/workspaces/workspace-home-cockpit.ts))**:
  - Replaced oversized `rounded-4xl` `<Card>` wrappers (`gap-6`/`py-6`) and nested sub-cards with crisp divider-separated `rounded-2xl border-border bg-card` operational panels, eliminating clipped vertical dividers and dead header spacing.
  - Moved `<ExamSubjectRecommendations />` (and `<ExamSubjectRecommendationsSkeleton />` in `loading.tsx`) outside `max-w-6xl px-4 md:px-6 xl:px-10` to match `exam-prep/[id]` full-bleed carousel gutters (`app/globals.css`).
  - Replaced `bg-muted` track inside `bg-surface-inset` in `ExamHorizonCard` with hairline-divided `Stage readiness` cells directly on `bg-card`, restoring light-mode track contrast and removing duplicate countdown/subtitle chrome.
  - Simplified header copy (`AI connected` / `Connect AI`), replaced internal external-arrow icon on `All exams`, hid exam switcher when `exams.length <= 1`, sized mobile switcher pills to fit 390px cleanly, rewrote `buildCopilotWorkflows` copy in natural study language, expanded prompt `<Textarea>` to `rows={5}` with clean `AI connections →` header alignment, upgraded Test Trajectory with Y-axis `%` guides + date-labeled X-axis selector buttons (and clean single-attempt copy without empty SVG chrome when `attempts.length === 1`), compacted `UpcomingTestsCard`, and omitted Exam Prep-only Study Queue / Upcoming Tests when no active exam is installed.
- **Verification & Visual QA**:
  - Updated [`tests/tools/workspace-home-cockpit-ui.test.tsx`](../../tests/tools/workspace-home-cockpit-ui.test.tsx) and [`tests/tools/workspace-home.test.tsx`](../../tests/tools/workspace-home.test.tsx).
  - Ran `npm run verify` (`prisma validate`, 8 manifests validated, `tsc --noEmit`, ESLint, `bun test` 825 pass / 0 fail across 122 files) and `npm run build` cleanly.
  - Captured and inspected Playwright screenshots at Desktop (`1440×900`) and Mobile (`390×844`) across Light and Dark themes (`scrollWidth === innerWidth`, 0 console/page errors, 0 HTTP errors >= 400).

### 2026-12-17 — Workspace Home ("Daily Study Cockpit") Redesign (`feat/workspace-home-cockpit`)

- **Context & Motivation**: Upgraded `/workspace/[workspaceSlug]` from the legacy card summary into a responsive, exam-aware Daily Study Cockpit grounded in canonical subject rollups, real weak-topic data, evaluated test trajectories, and MCP Co-Pilot workflows while preserving `prisma/schema.prisma`, tool registries/manifests, MCP contracts, and protected components (`SubjectCard`, `ExamSubjectRecommendations`, `RecommendationRail`, `RecommendationLane`, `RecommendationSubjectRow`, `AiConnections`).
- **Backend & Onboarding Reuse ([`lib/workspaces/workspace-home.ts`](../../lib/workspaces/workspace-home.ts), [`lib/workspaces/workspace-home-cockpit.ts`](../../lib/workspaces/workspace-home-cockpit.ts), [`lib/mcp/oauth/assistant-onboarding.ts`](../../lib/mcp/oauth/assistant-onboarding.ts), [`page.tsx`](../../app/(app)/workspace/[workspaceSlug]/page.tsx))**:
  - Updated `page.tsx` to read `searchParams.exam` and pass `selectedExamId` into `getWorkspaceHome`.
  - Bounded and parallelized `getWorkspaceHome`: loads up to 10 active non-archived exams (without calling `getExamDashboardData` in an N+1 loop), resolves the active exam, fetches `getExamDashboardData` once for the active exam alongside up to 12 upcoming scheduled tests (prioritizing active-exam tests and slicing to 4), last 6 released `EVALUATED` attempts reversed `oldest -> newest` while retaining `latestResult`, `pendingSubmission`, and `activeAttempt`, `getWeakTopics(..., 5)`, and active `mcpConnection.count`.
  - Extracted pure helpers in `workspace-home-cockpit.ts` (`buildActiveExamSnapshot`, `buildStudyQueue`, `computeTrajectoryStats`, `buildCopilotWorkflows`) reusing `calculateExamRollup`, `formatExamDateAndCountdown`, `calculateSubjectProgress`, `getSubjectOverview`, and `generateExamSubjectRecommendations`.
  - Exported shared `buildAssistantLaunchUrl` and `getAssistantPromptLaunchDescriptors` from `assistant-onboarding.ts` so `AiConnections` and Cockpit AI Co-Pilot share one canonical URL-prefill (ChatGPT, Claude) and clipboard-handoff (Gemini) implementation.
- **UI & Loading State ([`workspace-home.tsx`](../../components/workspace/workspace-home.tsx), [`workspace-cockpit-header.tsx`](../../components/workspace/workspace-cockpit-header.tsx), [`exam-horizon-card.tsx`](../../components/workspace/exam-horizon-card.tsx), [`study-queue-card.tsx`](../../components/workspace/study-queue-card.tsx), [`ai-copilot-card.tsx`](../../components/workspace/ai-copilot-card.tsx), [`test-trajectory-card.tsx`](../../components/workspace/test-trajectory-card.tsx), [`upcoming-tests-card.tsx`](../../components/workspace/upcoming-tests-card.tsx), [`workspace-cockpit-body.tsx`](../../components/workspace/workspace-cockpit-body.tsx), [`loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/loading.tsx), [`settings-context.tsx`](../../components/settings/settings-context.tsx))**:
  - Built the top exam switcher bar (`?exam=<examId>`), live MCP status trigger (`useOptionalSettings` decoupled into `settings-context.tsx` so SSR/tests never pull `next/navigation`), conditional Live CBT banner, divided Exam Horizon card with SVG mastery ring and 4-stage spectrum (`brand-cyan`, `brand-neon`, `brand-amber`, `brand-violet`), verbatim `<ExamSubjectRecommendations />`, two-column Study Queue + AI Co-Pilot Studio | Test Trajectory + Upcoming Tests, full-width 6-card `<SubjectCard />` grid, graceful uninstalled/empty states, and accessible `WorkspaceLoading` skeleton (`motion-reduce:animate-none`).
- **Verification**: Ran targeted ESLint across all modified/created files, `npm run verify` (`db:validate`, `tools:validate`, `typecheck`, `lint:runtime`, `npm test` — 824 pass / 0 fail across 122 files including [`tests/tools/workspace-home.test.tsx`](../../tests/tools/workspace-home.test.tsx), [`tests/tools/workspace-home-cockpit-loader.test.ts`](../../tests/tools/workspace-home-cockpit-loader.test.ts), [`tests/tools/workspace-home-cockpit-ui.test.tsx`](../../tests/tools/workspace-home-cockpit-ui.test.tsx), and [`lib/mcp/oauth/assistant-onboarding.test.ts`](../../lib/mcp/oauth/assistant-onboarding.test.ts)), and `npm run build` cleanly.

### 2026-12-17 — Exam Prep Overview Real Progress Rollup & Desktop/Mobile UX (`feat/exam-prep-overview-progress-and-ux`)

- **Context & Motivation**: Replaced the stale `userStates.progressPercent` (`0%`) readout on `/workspace/[workspaceSlug]/exam-prep` with canonical subject-based rollups, lifecycle derivation, a 3-card Study Focus Strip, and a dedicated responsive `ExamListRow` while leaving `ToolListRow`, `prisma/schema.prisma`, tool manifests, and MCP contracts untouched.
- **Bounded Exam-Level Rollup & Lifecycle Grouping ([`dashboard-queries.ts`](../../lib/tools/definitions/exam-prep/dashboard-queries.ts), [`repository.ts`](../../lib/tools/definitions/exam-prep/repository.ts), [`overview.ts`](../../lib/tools/exam-prep/overview.ts))**:
  - Added `getExamsDashboardSubjectsBatch` in `dashboard-queries.ts` to fetch active subjects, chapters, topics, and exam-scoped `testRecords` for all overview exams in flat bounded queries without per-exam waterfalls.
  - Updated `getExamsOverview` to compute weightage-weighted (or equal-weighted when weightages sum to `0`) `progressPercent` and `stageProgress` (`learning`, `revision`, `practice`, `test`) via `calculateSubjectProgress`, `subjectCount`, `topicCount`, `quickFocusSubject` (lowest-progress active subject across non-paused unfinished exams), and derived `lifecycleStatus` (`not_started`, `active`, `completed`, preserving explicit `paused`/`archived` overrides).
- **Study Focus Strip, Dedicated `ExamListRow` & Skeleton ([`page.tsx`](../../app/(app)/workspace/[workspaceSlug]/exam-prep/(overview)/page.tsx), [`study-focus-strip.tsx`](../../components/tools/exam-prep/study-focus-strip.tsx), [`exam-list-row.tsx`](../../components/tools/exam-prep/exam-list-row.tsx), [`exam-prep-page-skeleton.tsx`](../../components/skeletons/exam-prep/exam-prep-page-skeleton.tsx))**:
  - Added the 3-card Study Focus Strip (Next exam milestone, Active syllabus coverage, Quick action) with `sm:grid-cols-3` desktop grid and horizontally swipeable `min-w-[230px]` mobile row, plus full-width mobile `+ New exam` CTA.
  - Built `ExamListRow` using `app/globals.css` semantic tokens (`brand-violet*`, `brand-amber*`, `success*`, `muted*`), `font-mono tabular-nums`, `@/lib/dates/local-date` formatting with timezone-safe countdown badges (`51d left`, `Today`, `Past`), single trailing `⋮` `ExamListActions`, desktop inline 4-stage readout, and mobile `grid-cols-4` stage strip.
  - Updated `ExamPrepPageSkeleton` (rendered by `(overview)/loading.tsx`) with `motion-reduce:animate-none` placeholders matching the Focus Strip and updated row geometry.
- **Verification**: Added unit and SSR component tests in [`tests/tools/exam-prep-overview-rollup.test.ts`](../../tests/tools/exam-prep-overview-rollup.test.ts), [`tests/tools/exam-prep-overview-ui.test.tsx`](../../tests/tools/exam-prep-overview-ui.test.tsx), and [`tests/tools/exam-prep-overview-page.test.tsx`](../../tests/tools/exam-prep-overview-page.test.tsx).

### 2026-12-17 — Exam Detail Page Query Collapse, Optimistic Subject Reorder & Grid Skeleton (`perf/exam-detail-page`)

- **Context & Motivation**: Reduced server DB query latency, eliminated redundant post-drag full-page RSC refetches, and prevented streaming layout shift on `/workspace/[workspaceSlug]/exam-prep/[id]` without changing `prisma/schema.prisma`, tool registries, manifests, or MCP contracts.
- **Query Waterfall Collapse ([`lib/tools/definitions/exam-prep/dashboard-queries.ts`](../../lib/tools/definitions/exam-prep/dashboard-queries.ts))**:
  - Collapsed `getExamDashboardData` from 4 sequential hops (7 queries, including 3 separate `block.findMany` round-trips) down to 3 hops / 5 queries (4 when a subject has zero chapters, 1 when an exam has zero subjects) by selecting and filtering `toBlock` (`subjectDetails`, `chapterDetails`, `topicDetails`) directly inline on `blockRelation.findMany`.
  - Moved `testRecord.findMany` and `scheduledTest.findMany` (`take: DASHBOARD_RECORD_WINDOW`) into Hop 2 in `Promise.all` alongside `chaptersRels`, pre-grouped records in linear `Map`s, unified `isActiveToolBlock` behind `checkExamEligibility`/`checkSubjectOnlyEligibility`, and preserved exact `position` ordering and `SubjectWithRelations[]` return structure.
- **Optimistic Subject Reorder Without RSC Refetch ([`lib/tools/exam-prep/actions/subject-actions.ts`](../../lib/tools/exam-prep/actions/subject-actions.ts), [`components/tools/exam-prep/subjects/subjects-view.tsx`](../../components/tools/exam-prep/subjects/subjects-view.tsx))**:
  - Removed the redundant `revalidatePath(workspaceRoutes.examPrep.exam(...))` call from `reorderSubjectsAction`.
  - Switched `orderedSubjects` in `SubjectsView` from `useOptimistic` (which would revert once the transition resolves without a server prop refresh) to prop-synced local `useState` with immediate optimistic ordering and error rollback + toast.
- **Subject-Grid Streaming & Route Skeletons ([`exam-subjects-grid-skeleton.tsx`](../../components/tools/exam-prep/subjects/exam-subjects-grid-skeleton.tsx), [`exam-prep/[id]/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/exam-prep/[id]/page.tsx), [`exam-prep/[id]/loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/exam-prep/[id]/loading.tsx))**:
  - Added semantic `ExamSubjectsGridSkeleton` matching the `max-w-6xl` container, segmented toolbar + search/add row, and `grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3` card grid using design-system tokens and `motion-reduce:animate-none`, mounted in both the `<Suspense>` fallback and route `loading.tsx`.
- **Tests ([`tests/tools/exam-detail-dashboard-queries.test.ts`](../../tests/tools/exam-detail-dashboard-queries.test.ts), [`tests/tools/exam-detail-reorder-and-skeleton.test.tsx`](../../tests/tools/exam-detail-reorder-and-skeleton.test.tsx))**:
  - Added unit tests verifying inline `toBlock` query collapse (0 `block.findMany` calls, Hop 3 skip on zero chapters, eligibility & `position` preservation, record/scheduled test mapping), zero `revalidatePath` calls on `reorderSubjectsAction`, and accessible skeleton rendering.

### 2026-12-17 — Assessment Loading Skeletons, UX Polish & Waterfall Fixes (`perf/ux-skeletons-and-polish`)

- **Context & Motivation**: Completed pre-Alpha Assessment and Exam Prep UI/UX and latency polish across 5 targeted improvements with zero tool-registry, manifest, or MCP contract modifications.
- **Route-Level `loading.tsx` Skeletons**:
  - Added semantic `Skeleton` loading states across all 6 remaining Assessment App Router routes: [`analysis/loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/loading.tsx), [`attempts/[attemptId]/loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/loading.tsx), [`[assessmentId]/edit/loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/[assessmentId]/edit/loading.tsx), [`questions/loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/questions/loading.tsx), [`questions/[questionId]/edit/loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/questions/[questionId]/edit/loading.tsx) (reusing `QuestionFormSkeleton`), and [`authoring/loading.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/authoring/loading.tsx).
- **Eliminated Redundant `revalidatePath` + `router.refresh()` Double-Renders**:
  - Removed redundant `router.refresh()` calls from 10 components whose Server Actions already revalidate the active route/layout (`exam-settings-form.tsx`, `subject-settings-form.tsx`, `edit-exam-dialog.tsx`, `update-exam-date-dialog.tsx`, `create-exam-dialog.tsx`, `exam-list-actions.tsx`, `add-chapter-dialog.tsx`, `publish-assessment-button.tsx`, `mock-test-detail-view.tsx` agent-access toggle, `assessment-management-actions.tsx`) while adding explicit `detail`/`edit` revalidation on `publishAssessmentAction` and preserving manual retry / polling `router.refresh()` controls.
- **In-App Discard-Draft Confirmation Modal ([`discard-draft-dialog.tsx`](../../components/tools/mock-tests/discard-draft-dialog.tsx), [`attempt-player.tsx`](../../components/tools/mock-tests/attempt-player.tsx))**:
  - Replaced both `window.confirm(...)` calls in the CBT exam room with a shared accessible `DiscardDraftDialog` built on `@/components/ui/dialog` primitives, preserving the `hasReachedDeadline.current` guard, disabled/loading state while `queue.clearDraft()` executes, and distinct failure reporting for the save-status banner (`setDiscardStatusFailed`) and submission dialog (`setSubmissionIssue`). Zero `window.confirm`/`window.alert` calls remain in `attempt-player.tsx`.
- **Parallel Detail Waterfall & Bounded Queries ([`assessments/[assessmentId]/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/[assessmentId]/page.tsx), [`settings-queries.ts`](../../lib/tools/exam-prep/actions/settings-queries.ts), [`subject-actions.ts`](../../lib/tools/exam-prep/actions/subject-actions.ts))**:
  - Moved `resolveSubjectTestsReturn` into `Promise.all` alongside `getAssessmentOverviewAction`, `getAttemptHistoryAction`, and `getAttemptMasteryMatrixAction` (short-circuiting when `returnTo` is absent).
  - Bounded `listSettingsExams` (`take: 200`, `orderBy: [{ title: "asc" }, { id: "asc" }]`) and `getAttachableSubjectsAction` (`take: 500` + deterministic `orderBy` on both `attachedRelations` and `subjects`).
- **Tests ([`tests/tools/ux-skeletons-and-discard-dialog.test.tsx`](../../tests/tools/ux-skeletons-and-discard-dialog.test.tsx), [`tests/tools/exam-prep-bounded-queries.test.ts`](../../tests/tools/exam-prep-bounded-queries.test.ts))**:
  - Added regression tests covering `DiscardDraftDialog` interactive/loading/guard/error behavior, rendering all 6 loading skeletons, deduplicated `router.refresh()` verification, and bounded `findMany` query parameters.

### 2026-12-17 — Subject Page & Mutation Latency Optimization (`perf/syllabus-and-mutation-latency`)

- **Context & Motivation**: Eliminated unnecessary client re-renders, sequential database round-trips inside `Serializable` handlers, full-list position rewrites on reorder mutations, and over-broad `"layout"` / `/dashboard` cache invalidations across Exam Prep syllabus actions and Mock Tests question mutations, without relaxing any authorization, transaction isolation, or MCP contracts.
- **Diff-Only Reorder & Handler Round-Trip Reductions ([`lib/tools/exam-prep-handlers.ts`](../../lib/tools/exam-prep-handlers.ts), [`lib/tools/exam-prep/syllabus-authoring.ts`](../../lib/tools/exam-prep/syllabus-authoring.ts), [`lib/tools/mock-tests-handlers.ts`](../../lib/tools/mock-tests-handlers.ts), [`lib/tools/definitions/exam-prep/action-context.ts`](../../lib/tools/definitions/exam-prep/action-context.ts))**:
  - Updated `createExamPrepReorderExecutor` to parallelize `toolInstallation`, parent `block`, and `blockRelationType` lookups, select `position`, and only call `tx.blockRelation.update` for relations whose `position` changed (0 updates on no-op, 2 updates on a 1-slot swap) while still recording idempotent `toolRun` receipts.
  - Applied the same diff-only position update pattern via shared `applyDiffChildOrder` in `applyExamPrepSyllabusInTransaction` (`reorder-chapters`, `reorder-topics`, `reorder-subjects`) and `executeMockTestsAssessmentReorderQuestions` (two-phase shift/update scoped strictly to changed `questionId`s, skipping writes and revision bumps on no-op).
  - Extracted shared `executeExamPrepTopicProgressMutation` for `topic.set-learning`, `topic.set-progress`, `topic.record-revision`, `topic.record-practice`, and `topic.record-test`, cutting 5 sequential DB steps down to 3 (`Promise.all([toolInstallation, block])` → `Promise.all([block.updateMany, toolRun.create])` → `toolRun.update`) under `withExamPrepSerializableTransaction`.
  - Consolidated `getExamPrepActionContext` into a single `cache()`-wrapped `prisma.workspace.findFirst` query joining membership role and active `core.exam-prep` installation.
- **Scoped Cache Revalidation ([`lib/tools/exam-prep/actions/syllabus-actions.ts`](../../lib/tools/exam-prep/actions/syllabus-actions.ts), [`lib/tools/mock-tests/actions/question-actions.ts`](../../lib/tools/mock-tests/actions/question-actions.ts))**:
  - Removed redundant `revalidateExamPrep` calls from optimistically reconciled actions (`reorderChaptersAction`, `reorderTopicsAction`, `updateSyllabusItemAction`, `deleteSyllabusItemAction`) and narrowed `revalidateExamPrep` on `createChapterAction` / `createTopicAction` to exclude `/dashboard` and `/exam-prep` `"layout"`.
  - Narrowed `revalidateMockTests` in `question-actions.ts` to targeted mock-tests routes (and `examPrep.home` only when syllabus targets are supplied), eliminating `/dashboard` and `/exam-prep` `"layout"` invalidation on question saves.
- **Client Memoization & Queue Churn Prevention ([`components/tools/exam-prep/subjects/syllabus/syllabus-topic-row.tsx`](../../components/tools/exam-prep/subjects/syllabus/syllabus-topic-row.tsx), [`syllabus-chapter-card.tsx`](../../components/tools/exam-prep/subjects/syllabus/syllabus-chapter-card.tsx), [`subject-syllabus.tsx`](../../components/tools/exam-prep/subjects/syllabus/subject-syllabus.tsx), [`use-subject-syllabus.ts`](../../components/tools/exam-prep/subjects/syllabus/use-subject-syllabus.ts), [`topic-progress-queue.ts`](../../components/tools/exam-prep/subjects/syllabus/topic-progress-queue.ts))**:
  - Wrapped `SyllabusTopicRow` in `React.memo`, stabilized callback signatures (`(chapterId, topic, value)` / `(chapterId, topicId, ...)`), memoized `SortableContext` ID arrays, narrowed `navigationTarget` props per chapter/row, and updated `createTopicProgressQueue` (`areTopicProgressStatesEqual` + `clearPending`) to skip redundant second state updates when confirmed server progress matches the already-published optimistic state.
- **Tests ([`tests/tools/perf-reorder-diff.test.ts`](../../tests/tools/perf-reorder-diff.test.ts), [`tests/tools/exam-prep-action-context.test.ts`](../../tests/tools/exam-prep-action-context.test.ts), [`tests/tools/syllabus-progress-queue.test.ts`](../../tests/tools/syllabus-progress-queue.test.ts))**:
  - Added unit regression tests covering diff-only reorders (`createExamPrepReorderExecutor`, `syllabus.apply`, `assessment.reorder-questions`), single-query `getExamPrepActionContext` boundaries, and `topic-progress-queue` equality/no-redundant-publish behavior.

### 2026-12-17 — Reusable Per-Question Attempt Mastery Matrix (Assessment Detail & Attempt Analysis)

- **Context & Motivation**: Added a cross-attempt, per-question **Attempt Mastery Matrix** table to both the Assessment Detail page (`/workspace/[workspaceSlug]/assessments/[assessmentId]`) and the Attempt Analysis page (`/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis`), allowing candidates to spot persistent gaps, regressions, and remediated streaks at a glance across takes.
- **Pure Calculation & View Model ([`lib/tools/mock-tests/attempt-mastery-matrix.ts`](../../lib/tools/mock-tests/attempt-mastery-matrix.ts))**:
  - Builds chronological `Take 1 .. Take N` columns (`MASTERY_MATRIX_PAGE_SIZE = 8`, anchored from newest window with query-preserving `?masteryPage=` pagination), formatted duration headers, `Q01`–`QNN` ordinals, compact question kind badges (`MCQ` / `MSQ` / `NAT` / `T/F` / `SAQ`), marks, formatted answers/cell durations, nullable `officialKeyDisplay`, and deterministic `classifyQuestionMastery` diagnoses (`flawless`, `remediated` with trailing streak range e.g. `Take 3–5` or `Take 2`, `regression`, `persistent_gap`, `unattempted`).
  - Preserves accurate diagnosis streaks across full evaluated history (`MASTERY_MATRIX_HISTORY_CAP = 50`) even when viewing a windowed subset of takes, and handles cross-version question additions cleanly without false `skipped` classifications.
- **Server Data Loader & Action ([`lib/tools/mock-tests/attempt-mastery-loader.ts`](../../lib/tools/mock-tests/attempt-mastery-loader.ts), [`lib/tools/mock-tests/actions/attempt-mastery-actions.ts`](../../lib/tools/mock-tests/actions/attempt-mastery-actions.ts))**:
  - Pure read loader (`loadAttemptMasteryMatrix`, plus Server Action wrapper `getAttemptMasteryMatrixAction`) enforcing `requireVerifiedClaims` (`claims.sub === userId`), `workspaceId` & `userId` scoping, `status: "EVALUATED"`, released `resultReleaseAt` boundaries, and strict fail-closed solution gating (`revealSolutions = !isShared && current.revealSolutions !== false && latest.revealSolutions !== false`). Solution rows/keys are omitted completely at query and view-model layers whenever hidden.
- **Shared UI & Page Mounts ([`components/tools/mock-tests/attempt-mastery-matrix.tsx`](../../components/tools/mock-tests/attempt-mastery-matrix.tsx), [`components/tools/mock-tests/mock-test-detail-view.tsx`](../../components/tools/mock-tests/mock-test-detail-view.tsx), [`app/(app)/workspace/[workspaceSlug]/assessments/[assessmentId]/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/[assessmentId]/page.tsx), [`app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/page.tsx`](../../app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/page.tsx))**:
  - Built inside `AssessmentPanel` with `app/globals.css` semantic tokens (`success-*`, `brand-cyan-*`, `brand-amber-*`, `destructive`, `brand-violet-*`), Lucide icons, opaque sticky `Question` column, horizontally scrollable clickable `Take N` header links preserving `returnTo`, active attempt highlight (`aria-current="page"`), conditional `Official Key` column, filter chips (`All`, `Persistent gaps`, `Regressions`, `Remediated`, `Flawless`) with counts, collapsible rows (`> 12`), and click-to-jump review dispatch (`select-review-question`) on the Attempt Analysis page.
- **Tests ([`tests/tools/attempt-mastery-matrix.test.ts`](../../tests/tools/attempt-mastery-matrix.test.ts), [`tests/tools/attempt-mastery-matrix-ui.test.tsx`](../../tests/tools/attempt-mastery-matrix-ui.test.tsx))**:
  - Added 12 unit, security-boundary, and SSR markup tests covering all five mastery states, formatting, >8 take pagination windows, claim/workspace/release/solution-reveal enforcement, active attempt highlighting, hidden-key omission, filter chips, row collapsing, and analysis question jump controls.

### 2026-12-17 — Shared-Subject Exam Context Resolution for Assessment Coverage & Subject Tests

- **Context & Motivation**: Fixed two shared-subject context bugs when an Exam Prep subject is attached to multiple exams (`GATE DA` and `GATE CSIT`): (1) the Assessment Detail Syllabus coverage card previously picked the first active `exam-prep.exam-has-subject` edge (`take: 1`) regardless of `paper.examBlockId`, showing/linking a sibling exam instead of the assessment's scoped exam; and (2) the Subject Tests listing filtered question-target matches to `examBlockId IN [examId, null]`, hiding assessments created under a sibling exam even when their questions directly targeted topics inside the shared subject.
- **Assessment Overview Coverage ([`lib/tools/mock-tests/coverage-context.ts`](../../lib/tools/mock-tests/coverage-context.ts), [`lib/tools/mock-tests/actions/assessment-overview-actions.ts`](../../lib/tools/mock-tests/actions/assessment-overview-actions.ts))**:
  - Extracted pure helpers `resolveOwningExamIdFromStudyBlock` and `resolveCoverageHierarchy`.
  - Updated `getAssessmentOverviewAction` to select `examBlockId` and active `examBlock` metadata, expand `incomingRelations` lookup bound from `take: 1` to `take: 20` on `parentEdge`, prefer the owning exam matching the assessment's `examBlockId` (for `exam` and unambiguous single-exam `subject`/`chapter`/`topic` ancestors), and fall back deterministically to the first active relation ordered by `position ASC, id ASC`, updating both breadcrumb `context` and clickable `subject: { id, examId }` link.
- **Subject Linked Assessments ([`lib/tools/exam-prep/linked-assessments.ts`](../../lib/tools/exam-prep/linked-assessments.ts))**:
  - Updated `getSubjectAssessmentData` so question-target matches (`questions.some...targets.some.targetWhere`) include assessments regardless of sibling `examBlockId` while strictly excluding unrelated sibling-exam assessments with zero question targets in the subject.
  - Preserved exact `linkage` classification: `"context"` when `examBlockId` is inside `targetIds`, `"exam"` only when `examBlockId === examId`, and `"syllabus"` when matched via shared-subject question targets (including sibling-exam and unlinked papers), with `workspaceId` & active/non-archived checks reinforced across subqueries.
- **Tests ([`tests/tools/shared-subject-assessment-context.test.ts`](../../tests/tools/shared-subject-assessment-context.test.ts))**:
  - Added unit and integration regression tests verifying shared-subject overview context/links, fallback ordering, Exam A vs Exam B `getSubjectAssessmentData` `linkage` classification, exclusion of untargeted sibling-exam assessments, and workspace/archive isolation.
### 2026-12-17 — OAuth Consent Default-All-Tools (`defaultSelectedForRead` / `defaultSelectedForWrite`)

- **Context & Motivation**: Pre-selected all OAuth-eligible read and non-destructive mutate capabilities by default on the OAuth AI consent screen so newly connected assistants receive full candidate study, authoring, recommendations, manual test records, and private/workspace publishing access out of the box without manual multi-checkbox opt-in, while preserving user customization and strict exclusions.
- **Changes (`lib/tools/capability-catalog.ts`, `lib/mcp/oauth/consent-state.ts`, `components/integrations/consent-flow.tsx`)**:
  - Updated `listOAuthConsentCapabilities` in `lib/tools/capability-catalog.ts` to compute `defaultSelectedForRead: entry.effect === "read"` and `defaultSelectedForWrite: entry.effect === "read" || entry.effect === "mutate"` instead of gating on `entry.legacyOAuth`. Kept `legacyOAuth`, `oauthEligible`, `LEGACY_COMPAT` profiles, and all tool manifests/fingerprints untouched. Explicit `entry.effect` matching ensures any hypothetical future `effect: "delete"` capability cannot auto-select even if OAuth-eligible.
  - Updated `resolveConsentCapabilityKeysForModeChange` JSDoc in `lib/mcp/oauth/consent-state.ts` and permission summary copy in `components/integrations/consent-flow.tsx` while keeping individual capability checkboxes toggleable and VIEWER read-only restrictions intact.
- **Tests (`tests/integrations/consent-ui.test.tsx`, `tests/tools/phase-2b-mock-tests-authoring.test.ts`, `tests/tools/phase-2c-exam-prep-authoring.test.ts`, `tests/tools/phase-3-mcp-complete-loop.test.ts`)**:
  - Updated expectations so Read mode pre-selects all OAuth-eligible read capabilities, Write mode pre-selects all OAuth-eligible read + mutate capabilities, custom user toggles / individual unchecks continue to work, hypothetical `effect: "delete"` capabilities never default-select, and `LEGACY_COMPAT` + `oauthEligible: false` capabilities remain excluded.

### 2026-12-17 — Milestone 4B: Controlled Cutover Enablement & Candidate AI Onboarding

- **Context & Motivation**: Removed the Phase 1 same-`handlerVersion` activation blocker so operators can safely promote existing remote workspaces to reviewed `core.exam-prep@1.14.0` and `core.mock-tests@1.6.0` releases, switched `firstPartyManifests` defaults so new workspaces provision `1.14.0` and `1.6.0` out of the box, added a masked interactive multi-workspace promotion CLI (`npm run db:promote-releases:remote`), and surfaced candidate **Starter Workflows** prompts in **Settings → AI Connections**.
- **Release Activation & Default Cutover (`lib/tools/release-activation.ts`, `lib/tools/registry.ts`)**:
  - Removed the legacy `trustedCurrent.handlerVersion !== trustedNext.handlerVersion` check inside `changeInstalledRelease` while keeping strict checks for `!trustedNext`, `!trustedCurrent`, `current.status === "PUBLISHED"`, `toolDefinitionId`, `schemaVersion`, canonical `matchesTrustedManifest` comparison, and the explicit `canChangeInstalledRelease(toolKey, current.version, targetVersion)` allowlist.
  - Switched `firstPartyManifests` defaults in `lib/tools/registry.ts` from `1.12.0` / `1.4.0` to `examPrepCompleteLoopManifest` (`core.exam-prep@1.14.0`) and `mockTestsCompleteLoopManifest` (`core.mock-tests@1.6.0`), keeping all 8 immutable trusted releases in `releaseArtifacts` and `lib/tools/trusted-release-fingerprints.json`. Existing pinned `1.12.0` / `1.4.0` `LEGACY_COMPAT` profiles stay at `12 / 20 / 63`, while new `1.14.0` / `1.6.0` workspaces surface `13 / 21 / 64` for `LEGACY_COMPAT` (adding `assessment.get-launch-url` under `assessment.inventory.read`) with all new write/recommendation/publish grants remaining strictly opt-in under `CAPABILITY_GRANTS`.
- **Interactive Remote Promotion CLI & CA Path Polish (`scripts/promote-remote-releases.ts`, `scripts/lib/remote-release-cli.ts`, `scripts/lib/remote-registry-sync-helpers.ts`, `scripts/sync-remote-registry.ts`, `package.json`)**:
  - Extracted shared TTY prompt, masked stdin, remote target validation, and env-cleanup utilities into `scripts/lib/remote-release-cli.ts` and added `normalizeOptionalPathInput` (stripping balanced `"..."` / `'...'` surrounding quotes from optional CA certificate paths in both sync and promote CLIs) plus `planWorkspacePromotions` in `scripts/lib/remote-registry-sync-helpers.ts`.
  - Added `npm run db:promote-releases:remote` (`scripts/promote-remote-releases.ts`) to inspect active workspaces on a remote Supabase target, allow promoting all active workspaces or picking one single workspace, verify target `PUBLISHED` releases exist before prompting for exact 20-char `projectRef` confirmation, execute `changeInstalledRelease` inside per-installation `Serializable` transactions via `openReleaseDatabase("remote-db", ...)`, and print every rollback `receiptId` cleanly (including already-committed receipts on partial failure).
- **Candidate Starter Workflows UI (`lib/mcp/oauth/assistant-onboarding.ts`, `components/settings/ai-connections.tsx`)**:
  - Added `getStarterWorkflowPrompts()` returning 4 clean prompts (*Set up my exam & syllabus*, *Generate & publish a timed mock test*, *Analyze my last mock test*, *Log an external test score & plan next week*) with no workspace IDs, user IDs, or secrets.
  - Added a 2-column semantic-token **Starter Workflows** section in Settings → AI Connections (between `Connected applications` and `Manual setup & CLI guides`) using neutral `bg-card/80` cards, `brand-{cyan,violet,neon,amber}` icon tiles, one-click `Copy prompt` buttons with feedback state, collapsible prompt previews, and automatic inline manual-copy fallback when clipboard access is unavailable.
- **Verification & Tests**:
  - Added `tests/tools/release-activation.test.ts`, expanded `tests/tools/remote-registry-sync-helpers.test.ts` and `tests/settings/ai-connections.test.tsx`, updated expected counts/version assertions in `tests/tools/phase-3-mcp-complete-loop.test.ts`, `tests/tools/capability-release-safety.test.ts`, `lib/mcp/oauth/oauth-lifecycle.test.ts`, and `lib/mcp/protocol-security.test.ts`, and updated `scripts/verify-tool-release-fixture.ts` to test both fresh `1.14.0` / `1.6.0` default provisioning + cross-handler-version `changeInstalledRelease` upgrades/rollbacks alongside pinned historical release regressions.

### 2026-12-17 — Interactive Masked Remote Registry Sync CLI (`npm run db:sync-registry:remote`)

- **Context & Motivation**: Added an interactive terminal helper so operators can stage immutable trusted tool releases against a remote Supabase DB without placing DB URLs or passwords in shell history or CLI arguments.
- **Implementation (`scripts/lib/remote-registry-sync-helpers.ts`, `scripts/sync-remote-registry.ts`, `package.json`, `.AGENTS/project-context/tool-architecture-rules.md`)**:
  - Kept `lib/tools/release-database.ts` validation strict (`releaseDatabaseConfig("remote-db", ...)` unmodified) and avoided loading `.env` or `.env.local`.
  - Rejected non-empty CLI arguments beyond `--help` (`rejectCliCredentialArgs`) and enforced `process.stdin.isTTY && process.stdout.isTTY`.
  - Read remote PostgreSQL URLs via raw-mode masked stdin input (`*` masking, Backspace, Enter, Ctrl+C cleanup, ANSI escape ignoring) or explicit operator confirmation to reuse an existing `CHARACTER_ARC_RELEASE_DATABASE_URL`, with `finally` cleanup restoring/deleting `CHARACTER_ARC_RELEASE_DATABASE_URL`.
  - Added pure helpers `extractSupabaseProjectRef` (supporting direct `db.<ref>.supabase.co` and pooler `<role>.<ref>@aws-<n>-<region>.pooler.supabase.com`), `formatRedactedTarget` (redacting username, password, and query string), `selectLatestTrustedReleases` (`core.exam-prep@1.14.0` and `core.mock-tests@1.6.0`), `groupTrustedReleasesByTool`, and `validateRemoteSyncTarget` (with clear hints for port `6543` and unsupported query params).
  - Required typing the exact 20-char `projectRef` to confirm before invoking `syncTools([toolKey], version, "remote-db", { projectRef, caFile })` sequentially and reminded operators to use `npm run db:change-tool-release` for workspace activation.
- **Tests (`tests/tools/remote-registry-sync-helpers.test.ts`)**:
  - Verified direct & pooler project ref extraction, password-free redacted summaries, latest-release & semver grouping (`core.exam-prep@1.14.0` + `core.mock-tests@1.6.0`), CLI argument rejection, `6543`/query error messaging, and non-TTY/help subprocess behavior alongside full `npm run verify`, `npm run build`, and `git diff --check`.

### 2026-12-17 — Milestone 3 (Phase 3 MCP Complete Loop): Audience-Safe Publish, Playable CBT Launch URL, and Exam Prep OAuth Completion

- **Context & Motivation**: Completed the end-to-end OAuth-connected candidate loop so external AI clients (Claude, ChatGPT, Gemini) can manage exams/syllabus, fetch pure-read recommendations, record/update study tests, author questions/papers, validate readiness, and publish private or workspace-scoped assessments directly to a canonical playable CBT start URL without an extra confirmation dialog—while preserving strict fail-closed isolation against public/link sharing, policy relaxation, destructive deletes, and silent `LEGACY_COMPAT` capability expansion. Active `firstPartyManifests` defaults remain unchanged at `core.exam-prep@1.12.0` and `core.mock-tests@1.4.0` ahead of Milestone 4 cutover.
- **Part 3A — `core.mock-tests@1.6.0` (`lib/tools/definitions/mock-tests/manifest.ts`, `lib/tools/definitions/mock-tests/capabilities.ts`, `lib/tools/mock-tests-handlers.ts`, `lib/auth/urls.ts`)**:
  - Staged immutable `mockTestsCompleteLoopManifest` (`core.mock-tests@1.6.0`) and `mockTestsCompleteLoopCapabilities` extending `1.5.0` while keeping `assessment.publish` (`assessment.publish.legacy`, `oauthEligible: false`) and prior immutable artifacts untouched.
  - Added `assessment.publish-private` (`assessment.publish.private`) and `assessment.publish-workspace` (`assessment.publish.workspace`): enforce `workspace.archivedAt: null`, writer membership (`OWNER`/`EDITOR`), `PERSONAL` workspace (for `publish-private`) or `PERSONAL`/`SHARED` workspace (for `publish-workspace`), `allowAgentAccess: true` for non-web callers, non-public `blueprint.visibility` (`undefined | null | "private"` only), exclusive paper locking (`lockAssessmentPaper`), `expectedRevision` (`requireAssessmentRevision`), `validateAssessmentReadinessService`, non-relaxation of active future `resultReleaseAt` or `revealSolutions: false` on re-publish, immutable snapshot creation via `publishAssessmentVersion`, `bumpAssessmentRevision`, and canonical URLs via `getConfiguredSiteOrigin()` (`NEXT_PUBLIC_SITE_URL`) + `workspaceRoutes.mockTests`.
  - Added `assessment.get-launch-url` under `assessment.inventory.read` (`readOnly: true`, `writesBlockTypeKeys: []`, zero `ToolRun` writes) returning playable `startUrl` + `detailUrl` for `PUBLISHED`, `startUrl: null` + writer-only `editUrl` for `DRAFT`, and `NOT_AVAILABLE` for `ARCHIVED`.
- **Part 3B — `core.exam-prep@1.14.0` (`lib/tools/definitions/exam-prep/authoring-manifest.ts`, `lib/tools/definitions/exam-prep/capabilities.ts`, `lib/tools/exam-prep-handlers.ts`)**:
  - Staged immutable `examPrepCompleteLoopManifest` (`core.exam-prep@1.14.0`) and `examPrepCompleteLoopCapabilities`, overriding `exam.get-subject-recommendations` to `readOnly: true` and `writesBlockTypeKeys: []`, binding `exam-prep.exam.get-subject-recommendations.v2` as a pure read (zero `ToolRun`/`ToolRunPayload` writes), and setting `oauthEligible: true` (keeping `legacyOAuth: null`) on `study.recommendations.read` and `study.records.edit`.
  - Hardened `test-record.create` and `test-record.update` to enforce `archivedAt: null` and (for non-web callers) `allowAgentAccess: true` on `examId`, `subjectId`, optional `chapterId`, and target chapters inside transactions.
- **Part 3C — Access, Catalog, Registry, Validator & Fingerprints (`lib/tools/agent-action-access.ts`, `lib/tools/capability-catalog.ts`, `lib/tools/registry.ts`, `lib/tools/execute-tool-action.ts`, `scripts/validate-tool-manifests.ts`, `lib/tools/trusted-release-fingerprints.json`, `.AGENTS/project-context/human-agent-capability-architecture.md`)**:
  - Added plain-language `CAPABILITY_UI_DESCRIPTIONS` entries for `assessment.publish.private` and `assessment.publish.workspace` (`legacyOAuth: null`, writer-only opt-ins).
  - Updated `canChangeInstalledRelease` for `core.mock-tests` (`1.4.0 <-> 1.4.1`, `1.4.0 <-> 1.6.0`, `1.4.1 <-> 1.6.0`, `1.5.0 <-> 1.6.0`) and `core.exam-prep` (`1.12.0 <-> 1.14.0`, `1.13.0 <-> 1.14.0`).
  - Updated `scripts/validate-tool-manifests.ts` so `readOnly: true` actions with `legacyOAuth: null` (`oauthEligible: true`) validate cleanly without weakening `legacyOAuth` read/write consistency checks, and appended `core.exam-prep@1.14.0` (`104f8f69bc5da0cae037b28a1518ac41ee6426730f5955db5e65ea3ec772b006`) and `core.mock-tests@1.6.0` (`e73d425dbd7cd30b06bd83d1e6807c92820b56f0bc220ed99d4a5ed08780c5ae`) to the fingerprint ledger without altering prior hashes.
- **Verification**:
  - Added `tests/tools/phase-3-mcp-complete-loop.test.ts` and updated catalog count assertions in affected Phase 1/2 tests.
  - Scoped `countToolsForCapabilityGrants` in `scripts/verify-tool-release-fixture.ts` to the installed fixture releases (`core.exam-prep@1.12.0` + `core.mock-tests@1.4.0`, yielding 9 tools) via `buildActiveCapabilityCatalog` so staged `1.6.0` read actions do not inflate the fixture assertion before cutover.
  - Verified full `npm run verify` (`prisma validate`, `tools:validate` across all 8 releases, `tsc --noEmit`, `eslint`, `bun test`: `748 pass, 0 fail, 3974 expect() calls` across `105 files`), `npm run mcp:audit -- --target source`, `npm run mcp:audit -- --target fixture`, `npm run build`, and `git diff --check origin/main...HEAD`.

### 2026-12-17 — Milestone 2: TCS iON CBT 5-state Save & Next workflow and Scientific Calculator

- **Context & Motivation**: Hardened the live CBT Exam Room (`/assessments/[attemptId]`) to match the authentic TCS iON competitive-exam (GATE/JEE) candidate workflow: preventing premature Green palette states / auto-persistence before explicit `Save & Next` commits, protecting against lost unsaved selections at Submit, and rebuilding `VirtualCalculator` to match the official TCS iON GATE Scientific Calculator UI, postfix/infix semantics, and viewport-safe pointer dragging.
- **State Machine & CBT Workflow (`lib/tools/mock-tests/cbt-player-state.ts`, `components/tools/mock-tests/attempt-player.tsx`, `components/tools/mock-tests/attempt-submission-dialog.tsx`, `scripts/e2e-browser-test.ts`)**:
  - Extracted pure state-machine helpers (`createInitialCommittedAnswers`, `applyWorkingOptionToggle`, `buildCommittedAnswerFromWorking`, `buildClearedAnswer`, `resolveTargetVisitState`, `hasUnsavedWorkingChange`, `getPaletteStatus`, `countPaletteStatuses`).
  - Split `AttemptPlayer` into `committedAnswers` (backing the 5-state palette & `AttemptAnswerQueue` server writes) and `workingSelection` (ephemeral active edits). Selecting MCQ/MSQ options or typing NAT text no longer mutates `AttemptAnswerQueue` or turns an unvisited/Red tile Green until `Save & Next` or `Mark for Review & Next` is explicitly clicked, showing `[data-unsaved-selection-cue="true"]` above the footer and discarding unsaved selections when navigating away via palette, section tabs, `Question Paper`, or `Previous`.
  - Extended `AttemptSubmissionDialog` with `unsavedQuestion` + `onSaveUnsavedQuestion` so clicking **Submit Assessment** while the active question has unsaved edits surfaces `"You have an unsaved selection on Question #N that will not be counted unless saved."` alongside 1-click **"Save Q#N & Continue"** and **"Submit Without Saving Q#N"** (suppressed on deadline expiry). Updated `scripts/e2e-browser-test.ts`'s `answerCurrentQuestion` helper to align with explicit `Save & Next` commits.
- **TCS iON Scientific Calculator (`lib/tools/mock-tests/tcs-calculator-engine.ts`, `components/tools/mock-tests/virtual-calculator.tsx`, `app/globals.css`)**:
  - Implemented an `eval`-free Shunting-Yard precedence parser + postfix-unary math engine supporting `Deg`/`Rad` trig (`sin`, `cos`, `tan`, inverses) with degree exact-angle handling and sub-epsilon residual cleanup, hyperbolics (`sinh`..`tanh⁻¹`), logs/powers/roots (`log₂x`, `logᵧx`, `ln`, `log`, `eˣ`, `10ˣ`, `xʸ`, `ʸ√x` including odd negative roots, `x²`, `x³`, `√`, `∛`), `n!` (`0! = 1`, integer cap `<= 170`), `Exp` scientific notation (`a * 10^b` with `+/-` exponent sign flip), `mod`, `%`, nested parentheses, `MC/MR/MS/M+/M-`, and domain error messages (`Invalid Input`, `Infinity`, `Undefined`) with clean reset on digit/`C`.
  - Added semantic `--cbt-calc-*` tokens in `app/globals.css` (under `.cbt-exam-root, [data-cbt-theme="light"]`) and rebuilt `VirtualCalculator` with a blue `"Scientific Calculator"` pointer-draggable header (`Help` inline quick-reference toggle, `_` minimize / `▢` restore, `×` close), dual read-only displays, control row (`mod`, `Deg`/`Rad` default `Deg`, `M` badge, `MC..M-`), exact 11×5 keypad, and calculator-scoped keyboard handling without global key hijacking on `#nat-input`.
- **Verification**:
  - Added `tests/tools/tcs-calculator-engine.test.ts` and `tests/tools/cbt-player-tcs-ion.test.tsx`, plus extended `tests/tools/assessment-completion-experience.test.tsx`.
  - Verified full `npm run verify`, `npm run build`, `git diff --check`, and headless Chromium browser UI verification across `1280×800` / `1440×900` viewports (component harness with compiled production CSS and mocked server actions; live `/login` E2E was blocked externally by Supabase Auth Custom Access Token Hook unavailability `Failed to reach hook after maximum retries`).

### 2026-12-16 — Phase 2C Exam Prep authoring (`core.exam-prep@1.13.0`)

- **Context & Motivation**: Extended `core.exam-prep` with bounded composite syllabus and progress authoring (`syllabus.apply`, `progress.apply`), hardened granular syllabus creation (`chapter.create`, `topic.create`), and opt-in OAuth/scoped-Developer-key exposure for existing syllabus, progress, and non-destructive `scheduled-test.*` lifecycle actions while preserving `core.exam-prep@1.12.0` compatibility and frozen legacy credential profiles (`12` OAuth Read-only, `20` OAuth Read & Write, `63` Developer-key; scoped Developer-key profiles `read_only` [`13`], `oauth_workspace` [`20`], `non_destructive_authoring` [`56`], `full_workbench` [`63`]).
- **Shared Domain Services & Handler Hardening (`lib/tools/exam-prep/syllabus-authoring.ts`, `lib/tools/exam-prep/progress-authoring.ts`, `lib/tools/exam-prep-handlers.ts`, `lib/tools/exam-prep/native-exam-settings.ts`, `lib/tools/agent-action-access.ts`)**:
  - Added `syllabus.apply` (`parseSyllabusApplyInput`, `applyExamPrepSyllabusInTransaction`, `executeExamPrepSyllabusApply`) supporting up to `50` sequential operations (`create-chapter`, `update-chapter`, `create-topic`, `update-topic`, `reorder-chapters`, `reorder-topics`, `attach-subject`, `reorder-subjects`) inside one `Serializable` transaction with `st1_` run reservation (`reserveToolRun`, `completeToolRun`, `failToolRunAndThrow`), per-`op` strict discriminated-union Zod validation, non-UUID `clientKey`/`chapterKey` chaining, `expectedRevisions` pre-batch conflict guards (`REVISION_CONFLICT`), strict `examId`/`subjectId` scope containment without cross-exam reparenting or cloning, `summary` preserve-vs-clear semantics, `TopicBlock`/`ChapterBlock`/`ExamSubjectConfig` sync, hidden-child reorder rejection, and `assertAgentResultBlockAccess` verification inside `Serializable` `runActionTransaction` on non-`"web"` replays.
  - Added `progress.apply` (`parseProgressApplyInput`, `applyExamPrepProgressInTransaction`, `executeExamPrepProgressApply`) supporting up to `50` sequential updates (`set-learning`, `set-progress`, `record-revision`, `record-practice`, `record-test`) inside one `Serializable` transaction with unique `itemKey`, `expectedRevision` conflict checks, single `Block.revision` increment per touched topic, `>= 5` count preservation and `nextRevision` scheduling on `record-*`, zero mutations to official `Attempt`/`TopicProgress` records, and replay `assertAgentResultBlockAccess` enforcement.
  - Hardened `executeExamPrepCreateChapter` and `executeExamPrepCreateTopic` (trimmed non-empty `title`, `BlockStatus.ACTIVE` + `archivedAt: null` + detail-row parent checks, `summary` persistence on `topic.create`) and preserved `ToolActionExecutionError` codes across Exam Prep handlers instead of coercing transactional authorization errors to `RUN_FAILED`.
  - Updated `saveNativeExamSettings` to validate any trusted `core.exam-prep` release (`1.12.0` and `1.13.0`) via `getTrustedToolRelease` + `matchesTrustedManifest`.
  - Extended `assertAgentActionAccess` for per-op `syllabus.apply` references (`attach-subject` and subsequent in-batch ops on subjects attached earlier in the batch use `requireAncestry = false`, while pre-existing subjects, `chapterId`/`topicId`, and `expectedRevisions` require full active visible exam ancestry) and `progress.apply` (`updates[*].topicId` -> `"topic"`).
- **Capability Separation & Release Staging (`lib/tools/capabilities.ts`, `lib/tools/definitions/exam-prep/capabilities.ts`, `lib/tools/definitions/exam-prep/authoring-manifest.ts`, `lib/tools/registry.ts`, `lib/tools/execute-tool-action.ts`, `lib/tools/capability-catalog.ts`, `lib/tools/effective-access.ts`, `components/integrations/consent-flow.tsx`, `lib/tools/trusted-release-fingerprints.json`)**:
  - Added `oauthEligible` and `developerKeyEligible` separation (`defineCapabilities`) while leaving `defineLegacyCapabilities` output unchanged for existing release fingerprints (`1.0.0`, `1.12.0`, `1.4.0`, `1.4.1`) and preserving `12/20/63` `LEGACY_COMPAT` and `13/20/56/63` scoped Developer-key profile counts.
  - Staged `core.exam-prep@1.13.0` (`handlerVersion: "1.13.0"`, `41` actions) alongside `1.12.0` (`firstPartyManifests` default remains `1.12.0` until an explicit controlled cutover), exposing `study.syllabus.apply@1`, `study.progress.apply@1`, `study.syllabus.edit@1`, `study.progress.record@1`, and `study.schedule.edit@1` (the `6` non-destructive `scheduled-test.*` actions) as opt-in `CAPABILITY_GRANTS` while keeping destructive deletions (`study.remove@1`) and native-only governance controls (`allowAgentAccess`, `visibility`) excluded from OAuth.
  - Preserved `ConsentFlow` Read → Write switching (`resolveConsentCapabilityKeysForModeChange`) so newly exposed opt-in Phase 2B/2C capabilities are never auto-selected when initializing write grants.
- **Verification**:
  - Verified rebased branch (`core.mock-tests@1.5.0` + `core.exam-prep@1.13.0` coexistence) with `git diff --check`, `npm run verify`, `npm run tools:validate` against `origin/main`, `npm run mcp:audit -- --target source` (`12 / 20 / 63` legacy baselines), `npm run build`, and GitHub Actions PostgreSQL 17 fixture checks in `scripts/verify-tool-release-fixture.ts`.

### 2026-12-16 — Phase 2B Mock Tests authoring (Workstream A, staged `core.mock-tests@1.5.0`)

- **Context & Motivation**: Implemented Mock Tests authoring capabilities (`major: 1`) on `feat/phase-2b-mock-tests-authoring` so consenting OAuth Read & Write connections (`CAPABILITY_GRANTS`) and scoped developer keys on upgraded workspaces can author questions, configure draft tests, assemble/reorder papers atomically, and validate publish readiness while keeping `LEGACY_COMPAT` profiles (`12 / 20 / 63`), `core.mock-tests@1.4.0` / `1.4.1`, default workspace provisioning, and `core.exam-prep` / `core.goals-paths` untouched.
- **Shared Authoring & Domain Services (`lib/tools/mock-tests/authoring-services.ts`, `lib/tools/mock-tests/actions/assessment-actions.ts`)**:
  - Consolidated payload size guards (`MAX_AUTHORING_PAYLOAD_BYTES = 256 * 1024`), decimal/benchmark/question validation (`validateQuestionPayload`, `createBankQuestion`, `updateBankQuestion`), governance-field rejection (`assertNoAgentGovernanceFields`, blocking top-level `allowAgentAccess`, `visibility`, `allowCloning`, `status`, `publishedAt`, `publication` and nested `blueprint.visibility` / `blueprint.allowCloning` on non-web callers), config updates (`updateAssessmentConfigService`, preventing removal of sections with assigned questions and preserving stored `visibility`/`allowCloning`), bounded batch creation (`createQuestionBatchService`, max `20` items with `clientItemKey -> idMap`), composite draft creation (`createAssessmentWithQuestionsService`, max `40` allocations / `20` inline new items / `20` sections), composite paper editing (`applyAssessmentPaperChangesService`, max `40` ops / `20` inline new items / `200`-question cap with `expectedRevision` CAS and `requireUnusedPaper`), and read-only readiness validation (`validateAssessmentReadinessService`, returning structured `{ assessment, issues }` without exposing solutions).
  - Decoupled native `updateAssessmentSharingAction` onto a direct `Serializable` transaction matching `updateAssessmentAgentAccessAction`, enabling `core.mock-tests@1.5.0` agent schemas (`blueprintAuthoringSchema`) to omit `visibility` and `allowCloning` completely.
- **Manifests, Capabilities & Authorization Guards (`lib/tools/definitions/mock-tests/{manifest,capabilities}.ts`, `lib/tools/{capabilities,capability-catalog,effective-access,registry,execute-tool-action,agent-action-access}.ts`, `lib/tools/trusted-release-fingerprints.json`, `lib/mcp/oauth/consent-service.ts`, `components/integrations/consent-flow.tsx`)**:
  - Staged `core.mock-tests@1.5.0` (`handlerVersion: "1.5.0"`, SHA-256 `94e96e8b2a1e8fdd6fafd35bb74efe1823269d645193ca1da95ce1c2fc030401`, `28` actions) alongside immutable `1.4.0` and `1.4.1`.
  - Separated `oauthEligible` and `developerKeyEligible` declarations from legacy defaults: `LEGACY_COMPAT` preserves exact `12` OAuth Read-only, `20` OAuth Read & Write, and `63` Developer-key inventories across both `1.4.0` and `1.5.0`, while `CAPABILITY_GRANTS` exposes `assessment.bank.author`, `assessment.bank.batch`, `assessment.draft.author`, `assessment.draft.compose`, and `assessment.readiness.read` (`major: 1`, `minimumRole: "writer"`) exclusively on `1.5.0` for non-`VIEWER` workspace members. `VIEWER` consent/execution requests for writer capabilities fail closed, and publication (`assessment.publish`), deletions (`assessment.delete`, `question.delete`, `assessment.remove-question`), and legacy `rename`/`clone` stay excluded from OAuth authoring scopes.
  - Extended `assertAgentActionAccess` (`lib/tools/agent-action-access.ts`) to validate nested `items[].targets`, `items[].newQuestion.targets`, and `operations[].question.targets`, and extended `execute-tool-action.ts` post-create result visibility verification to `assessment.create-with-questions`.
- **Verification & Review Remediation**:
  - Added `tests/tools/phase-2b-mock-tests-authoring.test.ts`, `tests/integrations/consent-ui.test.tsx`, and additive isolated PostgreSQL checks in `scripts/verify-tool-release-fixture.ts`.
  - Addressed PR #15 independent engineering & security review conditions: fixed `ConsentFlow` Read → Write mode toggle (`lib/mcp/oauth/consent-state.ts`, `components/integrations/consent-flow.tsx`) to restore only `defaultSelectedForWrite` scopes instead of auto-selecting opt-in Phase 2B write groups; deferred single-sided partial benchmark ordering checks to DB load inside `updateAssessmentConfigService` and aligned fractional benchmark validation in `assertSafeAssessmentConfigInput` / `validateAssessmentReadinessService`; enforced pre-transaction `options[].position` uniqueness and `MAX_AUTHORING_PAYLOAD_BYTES` inside `validateQuestionPayload`; and sanitized `1.4.0` `executeMockTestsAssessmentCreate` blueprints with `pickAuthoringBlueprintFields` (`lib/tools/mock-tests/authoring-services.ts`, `lib/tools/mock-tests-handlers.ts`).
  - `npm run verify` (`db:validate`, `tools:validate` with `CHARACTER_ARC_RELEASE_BASE=2d5ab61019fd82278513b4c3fe0fb841c848a86c`, `typecheck`, `lint:runtime`, and `npm test`: `682 pass`, `0 fail`, `3109` assertions across `97` files), `npm run mcp:audit -- --target source` (`63` Developer-key / `12` OAuth read / `20` OAuth write), and `git diff --check` verified.

### 2026-12-16 — Phase 2A capability-major authorization, scoped credentials, and native parity

- **Context & Motivation**: Established the reusable capability-major authorization foundation (`2A–2F`) needed before Phase 2B/2C authoring while preserving Phase 1's frozen legacy tool scopes (`12` OAuth Read-only, `20` OAuth Read & Write, `63` Developer-key), active releases (`core.exam-prep@1.12.0`, `core.mock-tests@1.4.0`), and native web usability without an AI connection.
- **Database & Capability Catalog Changes (`prisma/schema.prisma`, `prisma/migrations/20261216000000_mcp_capability_major_grants/migration.sql`, `lib/tools/capability-catalog.ts`, `lib/mcp/capability-backfill.ts`)**:
  - Added `enum McpGrantModel` (`LEGACY_COMPAT`, `CAPABILITY_GRANTS`) and additive columns `grantModel`, `capabilityGrants`, `grantVersion` (on tokens), `minRuntimeFloor`, `expiresAt`, `purpose`, `profileKey` (on tokens), and `rotatedFromId` self-relation across `McpToken` and `McpConnection` under deny-by-default RLS (`0` policies across all `45` public tables).
  - Built canonical runtime catalog (`buildActiveCapabilityCatalog`, `SUPPORTED_CAPABILITY_RUNTIME_FLOOR = 2`, arbitrary integer `major >= 1`, fail-closed `parseCapabilityGrants`, exclusion of paused `core.goals-paths` and unreviewed capabilities) plus bounded idempotent compatibility backfill (`backfillLegacyCapabilityGrants`, `scripts/backfill-mcp-capability-grants.ts`) that populates `LEGACY_COMPAT` grant snapshots without advancing `grantVersion` epochs.
- **Unified Enforcement (`lib/mcp/credential-policy.ts`, `lib/tools/effective-access.ts`, `lib/mcp/discovery-access.ts`, `lib/mcp/auth.ts`, `lib/tools/execute-tool-action.ts`, `app/api/internal/mcp-token-hook/route.ts`)**:
  - Routed MCP discovery, token hook issuance, request auth, and `Serializable` `FOR SHARE` action dispatch (including idempotent replay) through shared policy checks enforcing revocation, expiry, rollback floor (`minRuntimeFloor <= SUPPORTED_CAPABILITY_RUNTIME_FLOOR`), and strict capability-major intersection.
- **Consent & Scoped Developer Keys (`lib/mcp/oauth/{consent-state,consent-service,connection-actions}.ts`, `lib/mcp/token-actions.ts`, `components/integrations/consent-flow.tsx`, `components/settings/{mcp-oauth-connections,mcp-settings-panel,settings-dialog}.tsx`)**:
  - Updated `/integrations/consent` with collapsible reviewed capability groups, optional purpose note and expiry (`"keep"` / `"never"` / `30`/`90`/`365` days), `Legacy connection` & `Expired` badges, expired-connection renewal + same-grant note/expiry edits without false `Existing connection conflict` rejections, material-expansion confirmation checkbox (`confirmExpansion` preserving active grants on deny/failure via post-provider CAS), and post-connection Settings capability narrowing (`reduceMcpOAuthConnectionAccess`) and per-row revocation UI state.
  - Added scoped developer key profiles (`read_only` [`13` tools], `oauth_workspace` [`20` tools], `non_destructive_authoring` [`56` tools], `full_workbench` [`63` tools], plus `custom`), purpose/expiry metadata, atomic `rotateMcpToken` (rejecting expired keys rotated without explicit `expiresInDays` and validating `minRuntimeFloor <= SUPPORTED_CAPABILITY_RUNTIME_FLOOR`, with Rotate dialog expiry reset to `"90"`), idempotent `maskMcpTokenPrefix`, and `Effective authority` disclosure while keeping legacy keys frozen at `LEGACY_COMPAT`.
- **Native Parity (`lib/tools/exam-prep/native-exam-settings.ts`, `lib/tools/exam-prep/actions/create-actions.ts`, `lib/tools/exam-prep-handlers.ts`, `lib/tools/mock-tests/actions/assessment-actions.ts`, `lib/tools/mock-tests-handlers.ts`, `components/tools/mock-tests/{blueprint-form-fields,assessment-builder,mock-test-detail-view}.tsx`, `components/tools/mock-tests/detail/assessment-overview-card.tsx`)**:
  - Fixed `exam.update-settings` contract mismatch via atomic `saveNativeExamSettings` (saving settings, `allowAgentAccess`, `visibility`, `title`, and `summary` while blocking agent escalation in both `exam.update` and `exam.update-settings`).
  - Added authorized native `updateAssessmentAgentAccessAction` and UI controls on editable Mock Tests (`AssessmentOverviewCard` `#assessment-agent-access` matching `capabilities.edit`, plus `BlueprintFormFields`) independent of community `visibility` and `allowCloning`.
- **Verification**:
  - Static & unit suite `npm run verify` passed (`db:validate`, `tools:validate`, `typecheck`, `lint:runtime`, `675` Bun tests / `2944` assertions across `96` files including rendered `<ConsentFlow />` renewal/metadata/expansion form submissions, expired & runtime-floor `rotateMcpToken` guards, and draft/published `AssessmentOverviewCard` coverage in `tests/tools/phase-2a-capability-authorization.test.ts` and `tests/mcp/phase-2a-consent-and-keys.test.tsx`).
  - GitHub Actions CI (`ci.yml`) additionally runs `npm run db:secure-isolation && npm run db:check-isolation` against both fresh PostgreSQL 17 databases after `prisma migrate deploy`.
  - Release fingerprint ledger checks passed against `introduced^`, `introduced` (`65d4ddcc5bd3e57ba7e837725be42e5c2cf50658`), and `main`.
  - Isolated full-stack PGlite + Next.js production build + Mock Supabase HTTPS OAuth + Chromium Playwright E2E verified migrations, `db:secure-isolation` (`45` public tables, `0` policies), `db:sync-registry`, idempotent twice-run `backfill-mcp-capability-grants.ts`, VIEWER switch, narrowed OAuth grant (`18` tools / `FORBIDDEN` on excluded `exam_create`), legacy expansion confirm & Deny preservation, Settings narrowing to `12` tools, scoped key creation (`13` tools) + rotation (`401` on old key), and native Exam Prep / Mock Tests `allowAgentAccess` persistence across light/dark and desktop/mobile viewports. Remaining gate before production cutover: PostgreSQL 17 concurrency fixture (`scripts/verify-tool-release-fixture.ts`) execution in GitHub Actions CI.

### 2026-12-15 — Phase 1 shared authorization and release safety

- Bound module-owned capability metadata to reviewed release versions and connected MCP discovery, trusted execution and diagnostics to the same decision. OAuth and developer-key scope remains on the frozen compatibility profile. Installed release, credential status and current membership are rechecked before dispatch.
- Separated immutable staging from targeted compare-and-set activation. Added serializable rollback receipts, reviewed exact 1.4.0/1.4.1 bridge bindings and CI fingerprint validation. Historical same-version changes in `b328bf8` require a controlled cutover. [Release safety contract](./tool-architecture-rules.md#3-database-publication-and-activation)

### 2026-12-15 — Phase II capability architecture review

- Refined consent to use stable capability IDs and approved major versions. Compatible tools can ship under an existing grant within the same authority. Added standing private-practice publication, distinct external audience approvals, and scoped developer-key compatibility. [Revised architecture](./human-agent-capability-architecture.md)
- Reclassified publication and participation, estimated call counts and payloads for five workflows, and defined exact registry activation and rollback gates. The 68-action source inventory remains separate from the target policy. [Action matrix](./mcp-capability-matrix.md#phase-ii-proposed-action-authorization)

### 2026-12-15 — Phase II human and agent capability architecture proposal

- Proposed versioned manifest capabilities, explicit OAuth consent, shared discovery and execution checks, bounded assessment authoring, and separate approval for publication and sharing. Documented the release lifecycle, migration and rollback constraints, and acceptance scenarios. [Architecture proposal](./human-agent-capability-architecture.md)
- Classified all 68 current declarations against the proposed policy, including the five paused Goals & Paths actions. Kept the verified audit matrix and proposed authorization dispositions distinct. [Action classification](./mcp-capability-matrix.md#phase-ii-proposed-action-authorization)

### 2026-12-15 — MCP discovery and capability audit

- Traced the nine reported Exam Prep tools and 11 additional OAuth-eligible Mock Tests actions through the checked-in registry, action authorization, and protocol. The isolated OAuth harness reproduced the exact nine-tool list with a stale Mock Tests release. Other registry and grant faults can produce the same inventory, and the raw hosted list remains unverified.
- Added `npm run mcp:audit` for read-only, explicitly targeted registry and role comparisons. It replays discovery and follows every cursor without tool invocation. The OAuth suite now checks healthy and stale discovery and the developer-key second page. [Audit report and action matrix](./mcp-capability-audit.md)

### 2026-12-15 — Canonical product and architecture standards

- Established the human-first, agent-native product standard, shared domain and persistence rules, capability parity and permission boundaries, assessment lifecycle, and MCP principles. [Product and architecture standards](./product-and-architecture.md)
- Replaced the context index's early AI-memory thesis and architecture summary with authoritative references. Retained the early roadmap and product exploration as historical proposals. Linked the standards from the agent instructions and the existing domain guides. [Project context](./README.md)
- Updated MCP readiness against the dispatcher, manifests, and OAuth allowlist. Documented the remaining scoped authoring gaps, distinct from current developer-key and OAuth verification. [MCP readiness](./mcp-production-readiness.md#current-capability-coverage-and-gaps)
- Scope and verification covered repository documentation and links. Application code, schema and authorization policies were outside this change.

### 2026-12-15 — Responsive Settings split-pane composition, ancestor breadcrumbs, and browser-history navigation

- **Context & Motivation**: Replaced the desktop top-header + sidebar hybrid Settings layout with a clean full-height split-pane experience matching Ambient Spatial UI, removed desktop root/Clean-state chrome clutter, eliminated duplicate title repetition in nested breadcrumbs, and synchronized hierarchical Settings navigation with browser session history (`Back` / `Forward` / Android system Back) alongside scoped unsaved-change reconciliation.
- **Architecture & Navigation Controller**:
  - Added pure state-machine controller `components/settings/settings-history.ts` (`createSettingsHistoryController`) and bound a single authoritative listener in `components/settings/settings-provider.tsx` (`popstate` + `usePathname()` route dismissal + `Cmd/Ctrl+,` shortcut).
  - Established full logical ancestry on contextual opens (`settingsAncestry` in `components/settings/settings-destination.ts`) so direct Exam/Subject entries step back cleanly level by level and close only at root; separated Back (`history.back()`) from Explicit Close (`history.go(-(liveDepth + 1))` without `go(0)` reloads, clearing closed-session markers cleanly).
  - Preserved Next.js router state keys (`withSettingsHistoryState`), prevented stale marker re-open after reload or Close, and implemented `popstate` cursor restoration (`reconcileTargetDepth`) when leaving a dirty/pending draft scope.
- **UI/UX & Design System Choices**:
  - Updated `components/settings/settings-layout.tsx`, `components/settings/settings-dialog.tsx`, `components/settings/settings-learning.tsx`, and `app/globals.css`:
    - Desktop (`>= 56rem` & `>= 34rem`): Full-height sidebar with persistent `"Settings"`, user/workspace identity card, and `"Account"` selected on desktop `root`; independent `max-w-2xl` content pane with left-aligned `<h2>`, top-right `X` Close button, no mobile Back button on top-level sections, and dirty-only floating glass action pill (`Cancel` | `Save Changes`) rendered strictly inside the content pane (`0` footer elements and `0` reserved space when clean).
    - Nested learning header: Compact tactile Back chip inline with clickable **ancestor-only** breadcrumb pills aligned directly above the section `<h2>`, avoiding title repetition.
    - Compact viewports (`< 56rem` wide or `< 34rem` tall): Full-screen layout (`max-block-size: 100%`) with floating circular Back button, centered title, and continuous equal-width `Close` ↔ `Cancel | Save Changes` floating pill.
- **Verification**:
  - Regression unit and SSR tests added in `tests/settings/settings-history.test.ts` and `tests/settings/settings-layout.test.tsx`.
  - Isolated production Chromium E2E (`run-e2e.ts`) verified OAuth consent + AI Connections flows, desktop clean light/dark split-pane, deep contextual Subject/Exam `goBack()`/`goForward()` stepping, Explicit Close + focus restoration, desktop dirty footer geometry/reachability, `"Continue editing"`, simulated 500 failure + live `updateSubjectSettingsAction` `"Save and continue"` DB persistence, `"Discard changes"`, tablet/mobile light/dark layouts with equal-width `Cancel | Save Changes` transition, and live mobile-to-desktop draft preservation; handoff note: E2E stopped at the post-reload `Control+,` shortcut timing step before completing Flow E (`page.reload()` hydration check left for follow-up).

### 2026-12-15 — MCP OAuth consent flow, Read & Write defaults, and AI Connections onboarding

- **Context & Motivation**: Production OAuth redirects reached `/integrations/consent?authorization_id=...`, which 404'd because `z.uuid()` rejected Supabase Auth's opaque alphanumeric authorization identifiers. Additionally, consent needed to default eligible workspace memberships (`OWNER`/`EDITOR`) to `Read & Write access`, provide safe recovery error states, preserve `authorization_id` across authentication and `www.`/apex redirects, and upgrade Settings → AI Connections to a consumer-first onboarding experience.
- **Architecture & Protocol Fixes**:
  - Replaced UUID-only `authorization_id` validation with bounded opaque URL-safe segment validation (`parseAuthorizationId` in `lib/mcp/oauth/identifiers.ts`) while keeping UUID enforcement for registered `client_id` values and strict HTTPS/loopback callback validation.
  - Moved consent service logic into `lib/mcp/oauth/consent-service.ts` & `lib/mcp/oauth/consent-state.ts`, introducing structured safe failure states (`oauth_unavailable`, `invalid_request`, `expired_request`, `auth_required`, `provider_unavailable`, `account_mismatch`, `permission_conflict`) without logging raw IDs or upstream errors.
  - Updated `isOAuthCredential` in `lib/mcp/oauth/claims.ts` and `lib/mcp/oauth/token-hook.ts` so non-OAuth browser login tokens with `null`/empty `client_id` remain accepted as browser sessions while OAuth resource tokens enforce strict audience and active-grant checks.
  - Added `getCanonicalHostRedirect` in `lib/supabase/proxy.ts`, preserved `?next=` across `/auth/callback` & `/auth/confirm`, bypassed `/auth/` and `/integrations/` in `public/sw.js`, and added a contextual OAuth waiting banner on `/login` and `/signup`.
- **UI/UX & Design System Choices**:
  - Built standalone `/integrations/consent` (`app/integrations/consent/page.tsx`, `components/integrations/{consent-shell,consent-flow,consent-error-view}.tsx`) with Ambient Spatial UI tokens, CSS-first Tailwind `dark:` variants in `ThemeToggleButton` (zero `useEffect`/`setState` hydration flicker), non-verified client-name notices beside provider-verified callback origins, `Read & Write access` first and preselected for eligible roles (with automatic `VIEWER` restriction and re-evaluation on workspace switches), and explicit `Allow access` / `Deny` actions.
  - Redesigned **Settings → AI Connections** (`components/settings/ai-connections.tsx`, `components/settings/mcp-oauth-connections.tsx`, `lib/mcp/oauth/assistant-onboarding.ts`) with deployment-derived `<origin>/api/mcp`, official local SVG logos (`public/brand/assistants/{chatgpt,claude,gemini}.svg`), one-click ChatGPT (`chatgpt.com/?q=`) & Claude (`claude.ai/new?q=`) prompt launch, Gemini clipboard handoff (`gemini.google.com/app`), Copy Prompt fallbacks with inline clipboard/popup recovery, honest backend-only connection management cards, and collapsed manual/CLI guides.
- **Verification**:
  - `npm run verify` passed (Prisma validation, tool manifest validation, TypeScript, ESLint runtime lint, and 632 Bun tests across 88 files with 0 failures).
  - Isolated full-stack E2E (`npx next build` + `next start` + TLS reverse proxy + PGlite PostgreSQL + Mock Supabase ES256 OAuth server + Playwright Chromium) verified canonical redirects, auth continuity, CSS light/dark themes, desktop/tablet/mobile/landscape viewports, Read & Write default & `VIEWER` switching, AI Connections launches/clipboard/popup recovery, PKCE code exchange, `/api/internal/mcp-token-hook`, live `/api/mcp` read/write/revocation, denial redirect, developer API key compatibility, and all consent error/empty states with 0 console/page errors. See [mcp-oauth-deployment.md](mcp-oauth-deployment.md).

### 2026-12-14 — Responsive overlays and mathematical authoring

- Shared Dialog, AlertDialog, Sheet and Drawer now use a bounded viewport frame. Long forms use internal scrolling and selected workspace dialogs fit the full usable screen on small or short viewports. Search has a touch dismissal control. The nested agent-key dialog returns focus to its trigger.
- Fixed exam creation with a blank target score and subject creation with a blank summary. Save errors stay visible in the form and the subject draft survives an error. The existing domain action schemas and developer contracts are preserved.
- Large builder rosters enhance offscreen question formulas as they approach the viewport. The renderer preserves eager math for other surfaces. The isolated interaction profile and overlay matrix are in the [validation record](../engineering/VALIDATION.md#ambient-spatial-ui-phase-ii).

### 2026-12-13 — Global breadcrumb navigation lifecycle

- Moved breadcrumb presentation into the persistent app shell. Added same-workspace intent, related-route metadata reuse, exact-path reconciliation and neutral states for unresolved or unavailable destinations.
- Kept the floating pill, glass, separators and active capsule. Stable route and resource identities preserve common ancestor DOM nodes. New labels enter without an overlapping outgoing label, and pill geometry follows the resolved hierarchy changes.
- Chromium frame checks covered assessment analysis, authoring, Exam Prep, subjects, Question Bank, delayed requests, rapid navigation, browser history, missing resources, workspace switching and reduced motion against an isolated production build.
- See [workspace navigation](workspace-home-navigation.md#navigation-and-top-bar-motion) and the [browser regression](e2e-testing-guide.md#global-breadcrumb-navigation).

### 2026-12-13 — Assessment publication and result release

- Added an immutable result-release time and personal solution visibility to published versions. Revisions preserve their policy unless the author changes it explicitly.
- Reused the PostgreSQL grading queue to hold computed scores and evidence until the database clock permits release. The candidate retains a durable receipt and can check the scheduled release from the web and MCP.
- Extended the browser workflow to verify restored response and review state after reload, including numerical questions. See the [validation record](../engineering/VALIDATION.md) and [worker guide](assessment-worker-deployment.md) for fixture evidence and deployment ordering.

### 2026-12-12 — Assessment client reliability and asynchronous grading

- Moved candidate interactions into a dedicated exam room and added local draft recovery with revisioned, coalesced answer writes.
- Added a durable submission receipt, deadline sweep and a PostgreSQL worker for grading and subsequent progress evidence. Reused the canonical tool actions for browser and MCP clients.
- Reduced checklist write and render churn while preserving optimistic feedback and reconciliation.
- See the [assessment architecture](mock-tests-community-architecture.md#durable-assessment-submission-and-grading) and [validation record](../engineering/VALIDATION.md) for deployment requirements and measured fixture results.

### 2026-12-12 — Cloud product engineering pass

- Moved Assessments data loading to the active tab and parallelized independent exam hierarchy reads while preserving workspace and installation authorization.
- Refactored the workspace home and desktop/mobile navigation. The shell restores the sidebar preference and keeps shared breadcrumb segments mounted during route changes.
- Narrowed MCP invocation to the requested installation, published inventory result schemas, and kept idempotency bindings authoritative during concurrent and failed runs.
- See [the engineering validation record](../engineering/VALIDATION.md) for browser, MCP, performance and build evidence.

### [2026-11-12] — Phase 4: Client Prefetch Tuning, Shell Re-render Elimination & Bundle Optimization

#### 1. Context & Motivation
- Viewport prefetching on high-density pages (like `WorkspaceHomeView` with 30–50 links) fired concurrent RSC requests that flooded the browser network and server connections.
- Breadcrumbs in `navbar-breadcrumbs.tsx` directed to deprecated `/mock-tests/` routes, causing 308 redirect round-trips.
- Breadcrumb provider and day pulse header component triggered multi-stage re-render waterfalls on every navigation.

#### 2. Architecture & UI/UX Changes
- **Next.js Package Optimization (`next.config.ts`):**
  - Added `"motion"` and `"@tanstack/react-query"` to `experimental.optimizePackageImports` for optimal tree-shaking.
- **Breadcrumb Route & Tool Fix (`components/navigation/navbar-breadcrumbs.tsx`):**
  - Updated breadcrumbs to link directly to `/assessments/` instead of `/mock-tests/`, eliminating 308 redirect round-trips.
- **CSS-Driven DayPulse (`components/navigation/day-pulse.tsx`):**
  - Removed 1,000ms `setInterval` state loops and Framer Motion runtime from the global navigation shell. Replaced with lightweight CSS keyframe animations and 60s interval alignment.
- **Memoized Breadcrumb Context (`components/navigation/breadcrumb-context.tsx`):**
  - Derived current breadcrumbs synchronously without setting state during render. Wrapped provider value in `useMemo` to eliminate cascading shell re-renders.
- **Selective `prefetch={false}` Tuning:**
  - Added `prefetch={false}` on secondary dense list links (subject cards, individual mock tests, attempt rows, recent papers) while retaining automatic prefetching for top primary navbar links.

#### 3. Verification & Testing
- Full project verification: `npm run verify` passed with 560/560 tests passing across 73 test files (0 failures).
- TypeScript check (`tsc --noEmit`) and ESLint runtime check exited with 0 errors, 0 warnings.

---

### [2026-11-12] — Phase 2 & Phase 3: Layout Parallelization & Database Query Waterfall Consolidation

#### 1. Context & Motivation
- Diagnosed deep sequential database waterfalls on route navigation to `/workspace/*`, `/exam-prep`, `/goals-paths`, and `/assessments`.
- Root layout (`app/(app)/layout.tsx`) ran `requireVerifiedClaims()` and `getAppShellData()` sequentially, delaying the start of child route rendering and loading skeletons.
- Route layout (`app/(app)/workspace/[workspaceSlug]/layout.tsx`) awaited `getWorkspaceIdentity()` solely as an auth gate without rendering workspace data, blocking streaming of child pages.
- Tool repositories (`exam-prep`, `goals-paths`, `mock-tests`) each executed 3 sequential queries (`blockType.findUnique` -> `block.findMany` -> `userBlockState.findMany`), and community mock tests loaded 100 assessments with full attempt history before filtering by `visibility: public` in Node.js.

#### 2. Architecture & Performance Changes
- **Root Layout Parallelization (`app/(app)/layout.tsx`):**
  - Parallelized root layout loading with `Promise.all([requireVerifiedClaims(), getAppShellData()])`.
- **Unblocked Workspace Layout Streaming (`app/(app)/workspace/[workspaceSlug]/layout.tsx`):**
  - Converted `WorkspaceLayout` to synchronous layout component, removing blocking `await getWorkspaceIdentity(workspaceSlug)` call. Child pages already call and React `cache()` workspace identity, allowing page-level `<Suspense>` / `loading.tsx` to stream immediately.
- **Repository Waterfall Consolidation (`lib/tools/definitions/exam-prep/repository.ts` & `goals-paths/repository.ts`):**
  - Replaced separate `prisma.blockType.findUnique` round-trip with direct Prisma relation filter `blockType: { key: "..." }`.
  - Consolidated block and user state retrieval: included `userStates: { where: { workspaceId, userId }, select: ... }` directly within `block.findMany`, reducing 3 sequential database round-trips to a single query.
  - Also optimized `getExamDetail` and `getArcDetail` to eliminate redundant `blockType.findUnique` round-trips.
- **SQL-Level Community Visibility Filtering (`lib/tools/definitions/mock-tests/repository.ts`):**
  - Pushed `visibility === "public"` filter directly to PostgreSQL/Prisma query via `blueprint: { path: ["visibility"], equals: "public" }` and relation filter `block: { blockType: { key: "mock-tests.assessment" } }`.
  - Eliminated redundant `blockType.findUnique` lookup and prevented pulling private/draft records and all historical attempts across the network.
- **Defensive Error Handling (`lib/workspaces/tool-installation-access.ts`):**
  - Added optional chaining `getFirstPartyToolManifest(toolKey)?.routes?.home ?? "/tools"` in `ToolInstallationUnavailableError`.

#### 3. Verification & Testing
- `bun test ./tests/tools/`: 377 pass, 0 fail (45 files).
- `bun test tests/auth`: 24 pass, 0 fail (4 files).
- `npm run typecheck`: clean (0 errors).

### [2026-11-12] — Phase 1: Authentication & Proxy Fast-Path Optimization

#### 1. Context & Motivation
- Diagnosed high latency during route navigation caused by blocking remote auth calls and sequential database provisioning queries.
- Next.js RSC prefetch requests and client navigations previously triggered 3 serial remote HTTP round-trips to Supabase Auth (`/auth/v1/user`), plus 3 database queries for user provisioning on every navigation.
- Prefetch links in viewports caused concurrent network flooding to Supabase Auth.

#### 2. Architecture & Performance Changes
- **Proxy / Middleware Fast-Path (`lib/supabase/proxy.ts`):**
  - Added prefetch bypass: If `next-router-prefetch: 1` or `purpose: prefetch` and auth cookies exist, returns `NextResponse.next()` immediately without blocking on remote auth calls.
  - Added local JWT decode & expiration inspection: If a valid JWT cookie exists with >60 seconds until expiry, bypasses remote `getClaims()` / `getUser()` session refresh.
  - Preserves fail-closed redirect on expired/missing sessions and 503 error handling on auth transport outages.
- **Deduplicated Server Component Auth (`lib/auth/session.ts`):**
  - Eliminated redundant `supabase.auth.getClaims()` call in `getVerifiedSession`.
  - Now calls `supabase.auth.getUser()` once and derives session claims directly, eliminating a serial remote HTTP hop (~150-300ms) on server component renders.
- **In-Memory User Provisioning Cache (`lib/auth/provision.ts`):**
  - Added process-level `Set<string>` of provisioned user IDs in `ensureUserProvisioned`.
  - Already-provisioned users bypass 3 sequential Prisma database queries (`findUnique` profile, `findFirst` workspace, `upsert` member) on subsequent navigations.

#### 3. Verification & Testing
- `bun test tests/auth`: 24 passing tests (added fast-path test cases for prefetch and unexpired JWT cookies).
- `npm run typecheck`: clean (0 errors).
- ESLint on auth files: clean (0 errors, 0 warnings).

### [2026-11-11] — Production Supabase Database Setup, Migration & Security Isolation

#### 1. Context & Motivation
- Configured and linked the newly connected production Supabase database project (`vrgnqdiwmuutbwjefjuw`).
- Validated environment variables in `.env.local` against deployment security standards.
- Resolved IPv6 direct-connection resolution failures (`P1001: Can't reach database server`) on local/IPv4 environments by routing Prisma migration `DIRECT_URL` through the Supabase session pooler on port 5432 (`aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres?sslmode=require`).

#### 2. Architecture & Data Layer Changes
- Applied all 9 pending Prisma migrations sequentially to the production database:
  - `20260717231853_init`
  - `20260718001509_enable_rls`
  - `20260718115355_add_test_record`
  - `20260727230732_add_tool_run_payload`
  - `20260728071102_exam_prep_typed_blocks`
  - `20260728084637_remove_exam_subject_expected_marks`
  - `20260729085404_exam_prep_personal_attempt_schema`
  - `20260801090000_exam_prep_scheduled_tests`
  - `20260823005052_add_mcp_tokens`
- Enforced strict Application-Level Security & RLS Deny-By-Default Isolation:
  - Ran `npm run db:secure-isolation` (`tsx scripts/check-database-isolation.ts --apply`).
  - Confirmed 41 public tables have Row-Level Security enabled and zero policies.
- Initialized Private Supabase Storage bucket `character-arc-question-images`:
  - Enforced `public = false`, 5 MiB ceiling (`5242880` bytes), and restricted allowed MIME types to `['image/webp']`.
- Synchronized all tool definitions into production database via `bun run db:sync-registry`:
  - `core.goals-paths`
  - `core.exam-prep`
  - `core.mock-tests`

#### 3. Verification & Testing
- Supabase CLI Database Advisors (`supabase db advisors --db-url`): 0 security issues, 0 performance issues.
- `prisma validate`: Schema valid.
- `bun scripts/validate-tool-manifests.ts`: All tool manifests valid.
- `tsc --noEmit`: 0 TypeScript errors.
- `eslint app components lib proxy.ts next.config.ts --quiet`: 0 lint errors.
- `bun test`: All 557 unit & integration tests passed across 73 test files (0 failures).

---

### [2026-10-09] — Fix GlobeIcon Import, Missing Identifier, Dynamic Splitting & Turbopack Invalidation in Settings Dialog

#### 1. Context & Motivation
- **Client Runtime Exception**: After MCP settings refactoring, browsing to `/dashboard` triggered a browser error:
  `Error: Module .../icons/globe.mjs [app-client] <export default as GlobeIcon> was instantiated because it was required from module .../components/settings/settings-dialog.tsx, but the module factory is not available.`
- This triggered an unhandled React hydration error cascading into `TypeError: Cannot read properties of null (reading 'parentNode') at $RS`.
- **Root Cause & Compounding Issues**:
  1. While replacing the SSE endpoint UI icons with `ZapIcon`, `GlobeIcon` was removed from the JSX but remained in the named import list in `components/settings/settings-dialog.tsx`. Next.js Turbopack with `experimental.optimizePackageImports: ["lucide-react"]` attempted to resolve the module factory for the unused import chunk, which was pruned from the client bundle graph.
  2. The initial attempt to remove `newlyCreatedKey` state broke typechecking because `setNewlyCreatedKey(null)` remained in an `onClick` handler on line 637 (`error TS2304: Cannot find name 'setNewlyCreatedKey'`).
  3. `SettingsDialog` was statically imported by `components/settings/settings-provider.tsx`, bundling the entire 1,000-line dialog into the root `AppLayout` and causing any failure in the settings dialog to crash the entire application dashboard on initial load.
  4. 13 other unused `lucide-react` icon imports across the codebase posed identical risks under Turbopack's import optimization.

#### 2. Architecture & Implementation
- Removed unused `GlobeIcon` import from `components/settings/settings-dialog.tsx`.
- Removed stale `setNewlyCreatedKey(null)` call from `components/settings/settings-dialog.tsx`.
- Dynamically imported `SettingsDialog` (`next/dynamic` with `ssr: false`) in `components/settings/settings-provider.tsx` so the heavy dialog code is only fetched when opened, insulating `/dashboard` and `AppLayout` from modal bundle evaluation errors.
- Removed all 13 unused `lucide-react` imports across `assessments/questions/page.tsx`, `assessment-list-view.tsx`, `new-assessment-form.tsx`, `question-bank-view.tsx`, and `question-form.tsx`.

#### 3. Verification & Testing
- `bun run typecheck`: Passed with 0 errors (`$ tsc --noEmit`).
- `npx eslint components/settings/settings-dialog.tsx components/settings/settings-provider.tsx`: Passed with 0 errors, 0 warnings.
- `bun test`: All 301 unit & integration tests passed across 34 test files.
- `bun scripts/verify-mcp-endpoint.ts`: All 12 MCP test suites passed.
- Headless Chromium E2E verification (`scratch/test-dashboard-and-settings.ts` via `npx tsx`):
  - Authenticated user login to `/dashboard`.
  - Opened Settings dialog and navigated all tabs (AI & Agents, Account, Appearance).
  - Tested "New Key" generation flow (modal opened, input filled, submitted).
  - 0 page errors, 0 console errors. Verified clean UI screenshot.
- Full System E2E Suite (`npx tsx scripts/e2e-browser-test.ts`):
  - Passed all 8 steps including auth, mock test creation, builder, publication, CBT attempt submission, scoring scorecard, and public community sharing.

---

### [2026-10-09] — Single Unified HTTP MCP Endpoint & UI Guardrails

#### 1. Context & Motivation
- **Issue**: External AI clients (Cursor, Claude Desktop, Windsurf, Cline) failed to connect to Character Arc using a single HTTP MCP link.
  - Clients connecting via SSE received a static JSON response on `GET /api/mcp` instead of an SSE event stream.
  - Clients connecting via Streamable HTTP / JSON-RPC crashed because `notifications/initialized` returned a `-32601 Method not found` error response (violating JSON-RPC 2.0 §4.1).
  - The legacy SSE endpoint split (`/api/mcp/sse` + `/api/mcp/messages`) failed across serverless workers due to in-memory session isolation.
  - The Settings dialog displayed and copied tokenless URLs (`http://localhost:3000/api/mcp`) when no Agent Key was generated, resulting in immediate 401 Unauthorized errors.

#### 2. Architecture & Implementation
- **Unified Dual-Mode Endpoint (`app/api/mcp/route.ts`)**:
  - `GET`: Content-negotiated SSE streaming when `Accept: text/event-stream` is requested. Sends immediate `endpoint` event (`/api/mcp`), initial `: ping\n\n`, and periodic keep-alive comments every 15s with cleanup on client disconnect. Returns JSON health/capability metadata on standard GET.
  - `POST`: Direct synchronous, stateless JSON-RPC execution compatible with serverless environments.
  - **Headers**: Configured `export const dynamic = "force-dynamic"`, `X-Accel-Buffering: no`, and exposed CORS headers (`mcp-session-id`, `mcp-protocol-version`, `last-event-id`).
- **Notification Safety Engine (`lib/mcp/server.ts`)**:
  - Strictly implements JSON-RPC 2.0 §4.1: messages omitting `id` or starting with `notifications/` (such as `notifications/initialized` and `notifications/cancelled`) return `null`, which the HTTP route responds to with HTTP `202 Accepted` and an empty body.
  - Unknown methods with an `id` return `-32601 METHOD_NOT_FOUND`.
  - Tool discovery queries active installations in `prisma.toolInstallation`, with fallback to first-party manifests during test discovery.
- **Settings UI Guardrails (`components/settings/settings-dialog.tsx`)**:
  - Consolidated connection UI into a single "MCP Endpoint (Dual-Mode HTTP & SSE)" card displaying `/api/mcp?apiKey=...`.
  - Guarded copy button: disabled when `!primaryToken`.
  - Added warning banner prompting users to generate an Agent Key first if no active token exists.
  - Added 1-click "Copy MCP URL" button for individual tokens.

#### 3. Verification & Testing
- Full repo type-check: `bun run typecheck` passed with 0 errors.
- Official E2E suite: `bun scripts/verify-mcp-endpoint.ts` passed 12/12 tests in Bun and Node/tsx.
- Adversarial stress tests: `bun scripts/challenger-mcp-stress.ts` passed 21/21 tests.
- Socket & timing test: `bun scratch/adversarial-mcp-challenge.ts` passed 22/22 tests, confirming 15s keep-alive delivery.
- Independent Post-Victory Audit: Confirmed **VICTORY CONFIRMED**.

---

### [2026-10-09] — Turbopack Cache Invalidation Fix & Multi-Exam Shared-Subject Synthetic Data Seeding

#### 1. Context & Motivation
- **Turbopack Fatal Panic:** Turbopack HMR panic occurred due to stale `.next/` cache holding dangling references to the legacy route `/(app)/workspace/[workspaceSlug]/mock-tests/new/page`.
- **Synthetic Preparation Data Requirement:** Requested realistic working preparation data for user test account (`sharmaharshitraj02@gmail.com` / workspace `personal-14e77ece-6df3-4d5f-bbc9-e90015c4250d`). Specifically required two exams: **GATE CSIT 2027** and **GATE DA 2027**, strictly implementing the Character Arc shared subject architecture where common subjects share identical `Subject` blocks with exam-specific `ExamSubjectConfig` weightages.

#### 2. Architecture & Implementation
- **Cache Remediation:** Cleared corrupted `.next/` cache and validated zero TypeScript errors via `bun run typecheck`.
- **Multi-Exam Common Subject Architecture:**
  - Standardized `GATE CSIT 2027` (Exam Code: `GATE-2027-CSIT`, Target Marks: 85, Rank: 50).
  - Created `GATE DA 2027` (Exam Code: `GATE-2027-DA`, Target Marks: 82, Rank: 40).
  - **Shared Subjects (Single block linked to BOTH exams via separate `exam-has-subject` relations):**
    1. *Engineering Mathematics* (CSIT: 13%, DA: 15%)
    2. *General Aptitude* (CSIT: 15%, DA: 15%)
    3. *Programming and Data Structures* (CSIT: 10%, DA: 12%)
    4. *Algorithms* (CSIT: 10%, DA: 10%)
    5. *Database Management Systems* (CSIT: 8%, DA: 10%)
  - **CSIT-Specific Subjects:** *Operating Systems* (10%), *Computer Networks* (9%), *Theory of Computation* (9%).
  - **DA-Specific Subjects:** *Machine Learning* (20%), *Artificial Intelligence* (18%).
- **Syllabus Hierarchy & Progress Projections:**
  - 40+ chapters and 100+ topics populated across the shared and domain-specific trees.
  - Initialized `TopicProgress` and `UserBlockState` projections with realistic practice counts, revision intervals, proficiencies (62%–94%), and last practiced timestamps.
- **Assessments, Attempts & Question Keys:**
  - Generated full published mock assessments: `GATE CSIT 2027 — All India Mock Test 1 (Full Syllabus)` (100 marks) and `GATE DA 2027 — Data Science & AI Diagnostic Test (Common + ML)` (50 marks).
  - Populated questions, `QuestionOption`, `QuestionSolution`, and `QuestionSolutionOption` records.
  - Created fully evaluated `Attempt`, `AttemptResponse`, and `AttemptResponseOption` records enabling immediate, rich Scorecard and Weak Topics Remediation views.

#### 3. Verification & Testing
- Clean `bun run typecheck` passing with 0 errors.
- Executed `scripts/seed-synthetic-prep.ts` to completion with 0 errors.
- Verified relational consistency via database queries: both exams properly configured, all 5 common subjects confirmed shared across exams, test records and published mock attempts validated.

---

### [2026-09-30] — Full Mock Tests Tool UI/UX Consistency & Design System Standard

#### 1. Context & Motivation
- Following the redesign of the Assessment Dashboard filter toolbar and card architecture, a systemic review of all Mock Tests routes revealed visual inconsistencies, legacy violet/purple tokens violating Character Arc's strict 80/20 palette, disjointed breadcrumb trails, and an outdated `QuestionBankView`.
- Executed `/plan` [`mock-tests-ui-ux-consistency-plan.md`] to enforce complete visual and architectural harmony across all 12 page routes and supporting components of the Mock Tests & Assessments tool.

#### 2. Architecture & Design Implementation
- **Strict Violet/Purple Purge (Zero Violations):**
  - Replaced all legacy `brand-violet-*`, `violet-*`, and `purple-*` tokens across `rich-text-editor.tsx`, `section-dialog.tsx`, `topic-selector-dialog.tsx`, `weak-topics-remediation.tsx`, `question-bank-view.tsx`, `question-preview.tsx`, `question-form.tsx`, `instructions-dialog.tsx`, `attempt-player.tsx`, and `analysis-scorecard.tsx`.
  - Normalized toolbar active states, snippet triggers, and math shortcut badges to high-contrast obsidian tokens (`bg-foreground text-background font-semibold hover:bg-foreground/90`).
  - Standardized CBT exam room status indicators (Marked for Review) to clean `indigo-600` / `indigo-700` to mirror authentic TCS iON Indian CBT palettes without polluting general UI surfaces.
- **QuestionBankView Rewrite (`components/tools/mock-tests/question-bank-view.tsx`):**
  - Rebuilt with Character Arc's **Canonical Monolithic Segmented Card** architecture (`divide-x divide-border/60`) featuring a 4-column key metrics strip: Total Questions, Choice Questions, Numeric (NAT), and Paper Reuse Rate.
  - Implemented the two-deck command ribbon pattern:
    - Upper deck: Search bar with `⌘K` keyboard shortcut, sort select dropdown (`newest`), and `+ New Question` primary action button.
    - Lower deck: Horizontal question kind filter pills (`All Types`, `Single Choice`, `Multiple Choice`, `True / False`, `Numerical (NAT)`), difficulty dropdown, usage scope selector, and inline reset action.
- **Breadcrumb & Taxonomy Alignment:**
  - Standardized parent navigation across all 12 routes to the canonical label **"Assessments"** (matching `/workspace/[slug]/assessments`).
  - Integrated `SetNavbarBreadcrumbs` across all sub-routes:
    - `/workspace/[slug]/assessments` (`Workspace > Assessments`)
    - `/workspace/[slug]/assessments/questions` (`Workspace > Assessments > Question Bank`)
    - `/workspace/[slug]/assessments/questions/new` (`Workspace > Assessments > Question Bank > New Question`)
    - `/workspace/[slug]/assessments/questions/[questionId]/edit` (`Workspace > Assessments > Question Bank > Edit Question`)
    - `/workspace/[slug]/assessments/authoring` (`Workspace > Assessments > Authoring Suite`)
    - `/workspace/[slug]/assessments/new` (`Workspace > Assessments > New Blueprint`)
    - `/workspace/[slug]/assessments/[assessmentId]` (`Workspace > Assessments > [Assessment Title]`)
    - `/workspace/[slug]/assessments/[assessmentId]/edit` (`Workspace > Assessments > [Assessment Title] > Edit Paper Blueprint`)
    - `/workspace/[slug]/assessments/attempts/[attemptId]/analysis` (`Workspace > Assessments > [Assessment Title] > Analysis`)
  - Normalized back navigation labels to `"Back to Assessments"`.

#### 3. Verification & Browser Testing
- **TypeScript:** `bun x tsc --noEmit` passed cleanly with **0 errors**.
- **Automated Playwright E2E Suite (`scripts/verify-all-mock-test-pages.ts`):**
  - Verified and captured full-page screenshots across all pages in `scratch/screenshots/consistency/`:
    - `01-dashboard-workspace-tests.png`: Dashboard workspace tab with canonical segmented cards and command toolbar.
    - `02-dashboard-community-hub.png`: Community Hub tab with cohort telemetry and cloning buttons.
    - `03-question-bank-view.png`: Question bank with 4-metric segmented card and two-deck ribbon.
    - `04-question-bank-filtered.png`: Question bank filtered via kind pills.
    - `05-new-question-form.png`: Question creator form with TipTap KaTeX editor and clean obsidian tokens.
    - `06-blueprint-studio-new-assessment.png`: Blueprint Studio with live blueprint preview and 0 violet.
    - `07-authoring-suite.png`: Authoring suite with normalized 4-column stat strip and test management table.
    - `08-assessment-test-profile.png`: Master Test Profile Hero Card and 65/35 question roster/attempt sidebar split.
    - `09-assessment-builder.png`: Paper Builder with section builder, question bank drawer, and saved toast.
    - `10-attempt-analysis-scorecard.png`: Diagnostic analysis scorecard with question performance heatmap and sectional accuracy.

---

### [2026-09-30] — Community Tab AssessmentCard UI/UX Audit & Truncation Elimination

#### 1. Context & Motivation
- Inspection of the Mock Test Dashboard's Community Tab via Playwright headless browser automation revealed two significant UI/UX defects on `AssessmentCard`:
  1. **Action Ribbon Truncation:** Jamming three wide buttons (`[Cohort & Details ↗]`, `[Clone Paper]`, `[Take Test]`) into a 340-360px card caused the rightmost button to overflow and clip its text (`Take...`).
  2. **Taxonomy & Exam Tag Truncation:** Combining `Full-Length Mock`, `JEE ADVANCED`, `Public`, and `Calc` caused `JEE ADVANCED` to truncate down to `JEE ...` or `J...`.
  3. **Visual Quality:** Community cards lacked the refined author avatar attribution and structured cohort performance metrics present elsewhere in the system.

#### 2. Architecture & Design Fixes
- **Compact & Balanced Action Ribbon:**
  - Shortened left button to `Details ↗` (`size="sm" h-8 px-2.5 text-xs`).
  - Shortened right buttons to `Clone` (`size="sm" h-8 px-2.5 text-xs`) + `Take Test` (`size="sm" h-8 px-3 text-xs`).
  - Total width decreased from 350px+ to 248px, guaranteeing comfortable breathing room and completely eliminating button truncation.
- **Header Badge Layout & Zero-Truncation Geometry:**
  - Shortened `Full-Length Mock` to `Full-Length` in `PAPER_TYPE_CONFIG`.
  - Converted the calculator pill into a compact `size-5` circular icon badge (`CalculatorIcon size-2.5`) with tooltip, saving 28px without sacrificing clarity.
  - Made `item.taxonomy.examTag` `shrink-0 whitespace-nowrap`, completely eliminating truncation even with multiple badges present.
- **Upgraded Community Telemetry:**
  - Added author profile micro-avatar and name.
  - Replaced unstyled metrics with structured cohort pills (`{attemptsCount} attempts` + `★ {avg}% avg`).

#### 3. Verification & Testing
- **TypeScript:** `bun x tsc --noEmit` passed with 0 errors.
- **Headless Browser Capture:** Verified both Community Hub and Workspace views:
  - `scratch/screenshots/community-grid-view.png`: Confirmed `JEE ADVANCED` and `Take Test` render in full without any clipping.
  - `scratch/screenshots/dashboard-grid-view.png`: Confirmed workspace cards maintain perfect visual cadence.

---

### [2026-09-30] — Fix ShareAssessmentDialog Outer Dimensions & Zero-Jump Fixed Geometry

#### 1. Context & Motivation
- The user reported that the Share dialog (`ShareAssessmentDialog`) for assessment cards was constrained to an overly narrow outer width, and furthermore the modal height "jumped" dynamically when toggling between visibility options (since the direct cohort link was conditionally mounted/unmounted).
- Root Cause Analysis:
  1. Width: The underlying `DialogContent` primitive in `components/ui/dialog.tsx` has a default `sm:max-w-md` (448px) constraint with an `sm:` media query variant. When `ShareAssessmentDialog` declared `max-w-xl` without an `sm:` variant, Tailwind specificity prioritized `sm:max-w-md`, locking the dialog to 448px on all viewports `>= 640px`.
  2. Height: Unmounting the ~70px Direct Cohort Share Link section when switching between "Private" and "Shared via Link" / "Community Hub" caused the entire modal container to shrink and expand noticeably.

#### 2. Architectural & Layout Fixes
- **Strict Fixed Dimensions:** Configured `DialogContent` with fixed outer dimensions:
  `w-[740px] max-w-[calc(100%-2rem)] sm:w-[740px] sm:max-w-[740px] h-[640px] max-h-[92vh] flex flex-col justify-between p-6 sm:p-7 gap-0`.
- **Permanent Content Slot:** Refactored the Direct Cohort Share Link into a permanent, stable-height slot:
  - In *Shared via Link* and *Community Hub* modes: displays the live share URL input with the active "Copy Link" CTA.
  - In *Private* mode: displays an informational inactive slot explaining how to enable cohort sharing.
- **Zero Scroll & Zero Jump:** Pinned `DialogHeader` and `DialogFooter` to top and bottom with `shrink-0`, while the middle content zone is `flex-1 py-4 space-y-4 overflow-y-auto`.

#### 3. Verification & Testing
- **TypeScript:** `bun x tsc --noEmit` passed with 0 errors.
- **Playwright Browser Test:** Executed `scripts/verify-share-dialog.ts` across multiple visibility toggles:
  - Initial/Public state: `width=740px, height=640px`.
  - Private state: `width=740px, height=640px`.
  - Shared via Link state: `width=740px, height=640px`.
  - Verified `widthDiff=0px, heightDiff=0px` (Strictly zero jumping!).
  - Captured live screenshots:
    - [`scratch/screenshots/share-dialog-public.png`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/scratch/screenshots/share-dialog-public.png)
    - [`scratch/screenshots/share-dialog-private.png`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/scratch/screenshots/share-dialog-private.png)

---

### [2026-09-30] — High-Craft Redesign of Mock Test Filter Toolbar & Assessment Card

#### 1. Context & Motivation
- The user expressed dissatisfaction with the previous UI/UX of the dashboard filter toolbar and the assessment card design within the Mock Tests dashboard.
- A specialized council of subagents (`ui_ux_analyst` and `design_system_planner`) was deployed to audit the visual and ergonomic weaknesses and formulate an overhaul in alignment with Character Arc's Luma-inspired design system.

#### 2. Visual & Ergonomic Failures Identified
- **Filter Toolbar:**
  - Visual fragmentation from two disconnected rows (floating pills on top vs a large gray box below).
  - "Confetti effect": Paper type filter pills used loud chromatic fills and borders even when unselected, causing badge fatigue and violating the 80/20 neutral rule.
  - Spatial disconnect: The Reset button was positioned in Row 1 while filter pills were in Row 2.
- **Assessment Card:**
  - Badge overload in the card header: Up to 5 badges packed together (`[Full-Length Mock] [JEE ADVANCED] [Published] [Public] [No Calc]`), including negative badges (`No Calc`) and redundant status badges (`Published` + `Public`).
  - Raw monoline bullet telemetry (`2 Questions • 180 mins • 120 Marks`) with poor readability.
  - Heavy black progress bar for Personal Best and bland "Not attempted yet" empty state.
  - Imbalanced button weights in the action ribbon.

#### 3. Architecture & Design System Solutions
1. **Redesigned Dashboard Filter Toolbar (`dashboard-filter-toolbar.tsx`):**
   - **Unified Two-Deck Command Ribbon:** Integrated upper deck (Tabs + View Switcher + Compact Selects) and lower deck (Search + Neutral Filter Ribbon).
   - **Neutral-Default Filter Pills:** All paper type pills default to calm neutral styling (`border-border/70 bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground`). High-contrast active accents (Sky, Teal, Emerald, Amber, Cyan) only appear on active selection.
   - **Embedded Search Shortcut:** Search input now includes a keyboard shortcut badge (`⌘K` / `Ctrl+K`) with a global keydown event listener.
   - **Inline Reset:** Direct inline reset button attached to the toolbar.
2. **Redesigned Assessment Card (`assessment-card.tsx`):**
   - **Consolidated Status Beacon:** Replaced the multi-badge clutter with a single status beacon (pulsing emerald dot + "Published" + micro globe/link icon, or subtle neutral dot + "Draft").
   - **Purged Negative Badges:** Completely eliminated the `No Calc` badge; scientific calculator indicator (`Calc`) only appears when allowed.
   - **3-Column Structured Telemetry Matrix:** Replaced raw bullet text with a structured 3-cell metric grid (`Items` in Qs, `Time` in mins, `Marks`) with subtle dividers and JetBrains Mono numbers.
   - **Refined Personal Best & Unattempted State:** Emerald progress bar (`bg-emerald-500`) with amber trophy icon; unattempted tests feature an inspiring "✨ Ready to attempt" indicator with attempt counter pill.
   - **Tactile Balanced Action Ribbon:** Uniform `rounded-lg` buttons with tactile micro-interactions.

#### 4. Verification & Testing
- **TypeScript:** `bun x tsc --noEmit` compiled with 0 errors.
- **Color Audit:** 0 purple/violet tokens found.
- **Headless Browser Verification:** Executed Playwright suite (`scripts/verify-assessments-dashboard.ts`) verifying:
  - Redesigned Grid View: `scratch/screenshots/dashboard-grid-view.png`
  - Redesigned List View: `scratch/screenshots/dashboard-list-view.png`
  - Redesigned Community Hub: `scratch/screenshots/dashboard-community-hub.png`

---

### [2026-09-24] — Workspace Assessment Dashboard UI/UX Complete Modular Refactor

#### 1. Context & Motivation
- The user requested a complete UI/UX refactoring of the Assessment Dashboard (`/workspace/[workspaceSlug]/assessments`) using a specialized council of autonomous agents (`ui_ux_analyst`, `design_system_planner`, and `frontend_implementer`).
- The previous dashboard was a single monolithic component (`mock-tests-dashboard.tsx`) of 1,406 lines that suffered from:
  - Badge fatigue and inconsistent status styling.
  - "Card-inside-card" telemetry anti-pattern on test cards.
  - Lack of a dense tabular list view for power users managing high volumes of tests.
  - Potential Cumulative Layout Shift (CLS) on the 4-column KPI strip between Workspace and Community tabs.

#### 2. Architecture & Modular Decomposition
Decomposed the monolithic component into 10 modular, single-responsibility subcomponents under `components/tools/mock-tests/dashboard/`:
1. `types.ts`: Strict TypeScript definitions, filter options, view mode (`grid` | `list`), and subcomponent prop contracts.
2. `empty-state-card.tsx`: Zero-state component with dashed border, contextual icon, and conditional CTA.
3. `dashboard-header.tsx`: Page heading with CBT Assessment Engine trust badge, Question Bank link, and primary Create Paper button.
4. `active-attempt-banner.tsx`: Amber notification banner for in-progress tests with live pulse icon, start time, and Resume CTA.
5. `dashboard-metrics-strip.tsx`: Canonical 4-column monolithic segmented card (`divide-x divide-border`) with zero layout shift between tabs, displaying JetBrains Mono numerical telemetry.
6. `dashboard-filter-toolbar.tsx`: Consolidated toolbar featuring:
   - Primary segmented pill tab switcher (`My Workspace Tests` vs `Community Hub`).
   - View mode toggle (`LayoutGridIcon` vs `ListIcon`).
   - Contextual status and sort dropdown selectors.
   - Search input and horizontal paper type filter ribbon (`All`, `Full-Length Mock`, `Subject Test`, `Topic Drill`, `PYQ`).
7. `assessment-card.tsx`: Canonical 4-segment Monolithic Segmented Card (`overflow-hidden rounded-2xl border border-border bg-card shadow-xs divide-y divide-border/60`):
   - Segment 1: Taxonomy eyebrow (Paper type pill, exam tag, clean status pill, calculator icon).
   - Segment 2: Title and subject chips.
   - Segment 3: Telemetry (Question count, duration, maximum marks) + unbordered Personal Best progress bar (eliminating the nested card anti-pattern).
   - Segment 4: Action ribbon (`Details`, `Share`, `Start Test` / `Edit Paper` / `Clone Paper`).
8. `assessment-list-view.tsx`: High-density desktop data table (50px row height) providing power users with comprehensive columns: `[Test Paper & Exam] [Type] [Structure & Pacing] [Status & Visibility] [Personal Best / Cohort] [Actions]`.
9. `recent-attempts-table.tsx`: Clean tabular candidate history with JetBrains Mono scores and `View Analysis →` or `Resume` CTAs.
10. `workspace-tests-view.tsx` & `community-hub-view.tsx`: Mode-specific container views managing empty states and delegating to grid or list views.
11. `mock-tests-dashboard.tsx`: Lean top-level orchestrator (<180 lines) managing state, URL search param synchronization (`?tab=community`), and dialog interactions.

#### 3. Design System & Palette Compliance
- **80/20 Palette:** Strictly 0 violet or purple tokens across all subcomponents.
- Primary actions use high-contrast obsidian buttons (`bg-foreground text-background font-bold hover:bg-foreground/90`).
- Purposeful contextual accents: Sky Blue for Full-Length Mocks (`border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300`), Emerald for Subject Tests, Amber for Topic Drills, and Cyan for PYQ.
- Typography: Plus Jakarta Sans for headers, Inter for labels and body, JetBrains Mono for metrics and scores.

#### 4. Verification & Testing
- **TypeScript:** `bun x tsc --noEmit` passed with 0 errors.
- **Linter & Token Audit:** Zero matches for `violet|purple` tokens.
- **Headless Browser Automation:** Executed automated Playwright test suite (`scripts/verify-assessments-dashboard.ts`) with live session:
  - Verified Grid View (`scratch/screenshots/dashboard-grid-view.png`).
  - Verified List View (`scratch/screenshots/dashboard-list-view.png`).
  - Verified Community Hub tab with zero CLS (`scratch/screenshots/dashboard-community-hub.png`).

---

### [2026-09-24] — Pixel-Perfect Character Arc UI/UX Replication in Google Stitch

#### 1. Context & Motivation
- Following the unification of the Mock Test Profile UI, the user requested an exact, pixel-perfect replication of Character Arc's entire UI/UX design language inside Google Stitch (`StitchMCP`) using project `8800154873422773987` and design system asset `assets/51aef1fc68d945ffb1f3f0bbb223510a` ("Luma Minimalist Narrative").
- The replication leverages the live high-resolution screenshots captured across all core user flows via the headless browser automation suite, ensuring exact spatial cadence, typographic scale, and 80/20 monochrome-to-accent fidelity.

#### 2. Stitch Screen Catalog Generated
1. **Screen 1: Main Cockpit Dashboard (`/dashboard`)**
   - Screen ID: `8d9fb7466465440897f5588ad5b30810`
   - Features: Floating left dock, centered segmented pill tray (`Today`, `Workspace`, `Tools`), digital telemetry clock (`21:57:04`), 4-column KPI strip (Current Momentum, Today's Focus, Installed Tools, Target Milestones), quick action ribbon, current arcs 3-col grid, and installed capabilities segmented card.
2. **Screen 2: Workspace Test Profile (65/35 Split)** (`/workspace/[slug]/assessments/[assessmentId]`)
   - Screen ID: `27bcf745323541f396ecfabb981aa1bd`
   - Features: Canonical Monolithic Segmented Hero Card with taxonomy eyebrow, 4-column metrics grid with JetBrains Mono figures, and integrated action ribbon; 65% left question paper roster with KaTeX formulas and section tabs; 35% right sidebar card uniting score trajectory, blueprint weightage, and attempt history.
3. **Screen 3: Create Test Blueprint Studio** (`/workspace/[slug]/assessments/new`)
   - Screen ID: `b20b9f5c19804b11a85961ca7a7eaea3`
   - Features: 65% left form featuring 4 monolithic segmented sections (Identity, 3-Section Format, Scoring & Penalties, TCS iON Calculator mode); 35% right sticky summary HUD with circular readiness dial (100% Ready) and stepper checklist.
4. **Screen 4: CBT Exam Room & TCS iON Virtual Calculator** (`/assessments/[attemptId]`)
   - Screen ID: `1e8a2dac100b49fe9efee29f2b01ce04`
   - Features: TCS iON standard exam environment with section ribbon, KaTeX mathematical questions, radio options, countdown clock (`02:44:19`), standard 5-state color question palette, and realistic floating scientific calculator overlay with trig/log functions.
5. **Screen 5: Performance Scorecard & Diagnostic Analysis** (`/workspace/[slug]/assessments/attempts/[attemptId]/analysis`)
   - Screen ID: `452389ea3c614930b2b4f59f32a4e542`
   - Features: Scorecard hero card with 4-column telemetry (Score 142/180, 96.4th percentile, 84% accuracy, 2m 44s pacing), sectional score table, 55/45 topic mastery heatmap and AI weak-topic remediation drill planner, and question-by-question review matrix.
6. **Screen 6: Goals & Paths Hub** (`/workspace/[slug]/goals-paths`)
   - Screen ID: `58f15f03b8124aa2bd06cb81858fb17e`
   - Features: 4-column active arcs telemetry strip, active arcs grid with progress bars and next milestones, and recent structured journal/reflexion logs.
7. **Screen 7: Exam Prep & Syllabus Dashboard** (`/workspace/[slug]/exam-prep`)
   - Screen ID: `9ed9478e2e8b43759888431da5cfb988`
   - Features: 84-day exam countdown strip with velocity meter, 3-subject syllabus progression cards (Physics, Chemistry, Maths) with topic completion tags, and high-yield PYQ trendlines analysis.
8. **Screen 8: Tools Catalog & System Registry** (`/tools`)
   - Screen ID: `3090b919b98d4b1fa60258046ca04fa3`
   - Features: Search and category filters, 4 monolithic tool cards (Mock Tests, Goals & Paths, Exam Prep, Local AI Agent Memory Connector), and Prisma-first synchronization status telemetry card.

---

### [2026-09-24] — Unified Mock Test Profile UI & Canonical Monolithic Segmented Card Architecture

#### 1. Context & Motivation
- The user highlighted the visual appeal of the Public Share Mock Test landing page (`/mock-test/share/[assessmentId]`) and requested unifying the test profile experience across the entire app so that both private workspace test detail pages (`/workspace/[slug]/mock-tests/[assessmentId]`) and public community share pages share the exact same canonical Hero Card visual language.
- A team of specialized autonomous subagents (`ui_ux_analyst`, `design_system_planner`, and `frontend_implementer`) was deployed to inspect Stitch project `8800154873422773987`, compare data models and UX states, formulate the component architecture, purge design system violations (including unauthorized violet tokens), and implement the unified UI.

#### 2. Architecture & Component Refactoring
- **Canonical Monolithic Segmented Hero Card (`TestProfileHeroCard`):**
  - Created `components/tools/mock-tests/detail/test-profile-hero-card.tsx` implementing Character Arc's standard `overflow-hidden rounded-2xl border border-border bg-card shadow-xs divide-y divide-border` container.
  - **Segment 1 (Identity & Taxonomy):** Pill taxonomy bar (Paper Type with Sky/Emerald/Amber/Cyan accents, Exam Tag chip, Calculator allowance pill, Status/Revision pill in workspace or Verified Community Paper badge in public, publication timestamp), Plus Jakarta Sans title, Inter description with rich HTML support, subject chips, and author avatar attribution.
  - **Segment 2 (4-Column Key Metrics Grid):** Hairline-divided grid with JetBrains Mono numbers displaying Questions & Structure, Duration & Pacing (with dynamic pacing estimate), Maximum Marks, and Performance Cut-offs (workspace) or Cohort Attempts & Avg Score (public).
  - **Segment 3 (Action & State Ribbon):** Horizontal action bar featuring active CBT in-progress state banner with timer and resume CTA on the left, and high-contrast primary CTA (`bg-foreground text-background font-bold`) with secondary action buttons (`Edit Paper in Builder`, `Share & Distribute`, `Clone to My Workspace`) on the right.
- **Workspace Detail Page Restructuring (65/35 Split):**
  - Replaced the loose `MockTestHeader` and detached `MockTestTelemetryCard` in `components/tools/mock-tests/mock-test-detail-view.tsx` with `<TestProfileHeroCard mode="workspace" ... />`.
  - Structured the bottom section into a clean 65/35 desktop grid:
    - **Left Column (65%):** `QuestionPaperRoster` with search, filter pills, and question preview cards.
    - **Right Column (35%):** Monolithic Segmented Sidebar Card uniting the Score Trajectory Graph (compact layout), Blueprint Distribution cards, and Candidate Attempt History list.
- **Public Share Landing Page Unification:**
  - Refactored `components/tools/mock-tests/community-paper-landing.tsx` to adopt `<TestProfileHeroCard mode="public" ... />`, replacing the legacy gradient container while preserving the syllabus section cards and live cohort leaderboard.
- **Strict Violet / Purple Purge:**
  - Removed all unauthorized violet/purple tokens across `attempt-history-list.tsx`, `question-paper-roster.tsx`, `score-trajectory-graph.tsx`, `mock-test-header.tsx`, and `mock-test-telemetry-card.tsx`.
  - Primary commands restored to canonical solid black `bg-foreground text-background font-bold`; chart telemetry curves and badges restored to Sky Blue (`#0284c7`, `#0ea5e9`) and Emerald (`text-emerald-500`).

#### 3. Verification & Browser Testing
- **TypeScript:** `bun run typecheck` (`tsc --noEmit`) completed with 0 errors.
- **Headless Browser Automation:** Executed `scripts/verify-unified-cards.ts` using Playwright:
  - `unified-workspace-test-profile.png`: Verified the 3-segment hero card, 4-metric hairline grid, bottom action ribbon, and 65/35 split with segmented score/blueprint sidebar.
  - `unified-public-share-page.png`: Verified the unauthenticated public share view in an isolated incognito context, confirming identical card geometry, typography, and responsive ergonomics.

---

### [2026-09-23] — End-to-End Automated Browser Testing, Server Action Schema Fix & Public Route Relocation

#### 1. Context & Motivation
- To guarantee the end-to-end reliability of the Mock Tests platform, a full browser automation test was executed using Playwright against the live running Next.js application (`http://localhost:3000`).
- The test covered the entire user journey: authentication, dashboard empty state verification, blueprint creation with classification, question authoring/saving in builder, publishing, full CBT examination room with scientific calculator, real-time submission & grading, scorecard diagnostic analysis, attempt history tracking, and sharing to Community Hub with unauthenticated incognito verification.

#### 2. Architectural Issues Resolved
- **Server Action Schema Mismatch (`assessment-actions.ts`):**
  - In `lib/tools/mock-tests/actions/assessment-actions.ts`, `assessmentResultSchema` strictly required `title: z.string()`.
  - However, the tool action handlers for `assessment.add-questions` and `assessment.publish` only return `{ id, questionCount, revision }`, causing `saveQuestionsAction` to fail with a runtime `ZodError: title expected string, received undefined`.
  - **Resolution:** Modified `assessmentResultSchema` to make non-essential metadata optional (`title: z.string().optional()`), enabling question updates and publishing to succeed cleanly.
- **Public Community Route Relocation (`/mock-test/share/[assessmentId]`):**
  - The share page was originally placed in `app/(app)/mock-test/share/[assessmentId]/page.tsx`. Because `app/(app)/layout.tsx` enforces `requireVerifiedClaims()`, unauthenticated visitors were redirected to `/login`.
  - **Resolution:** Moved the route to `app/mock-test/share/[assessmentId]/page.tsx` outside the `(app)` route group and added `export const dynamic = "force-dynamic"`. Unauthenticated visitors can now view the public landing page and live cohort leaderboard in incognito without logging in.
- **Direct Header Action Bar Enhancement:**
  - Added `ShareAssessmentDialog` and a direct `Share & Distribute` button to `components/tools/mock-tests/detail/mock-test-header.tsx`, allowing users to share or modify visibility directly from the assessment details page.

#### 3. Verification & Test Results
- Automated Playwright browser suite `scripts/e2e-browser-test.ts` completed with **Exit Code 0**:
  - `01-login-page.png`: Clean authentication view.
  - `02-after-login.png`: Dashboard loaded with user workspace context.
  - `03-mock-tests-dashboard.png`: Mock tests dashboard prior to test creation.
  - `04-new-assessment-form-filled.png`: Blueprint creation filled with format `Full-Length Mock`, Exam tag `JEE Advanced`, Subjects `Physics, Chemistry`, Pacing 180 min, and Calculator switch enabled.
  - `05-assessment-detail-initial.png`: Initial assessment detail redirect.
  - `06-builder-initial.png`: Initial builder canvas.
  - `07-builder-saved-with-questions.png`: Added Section 1: Core Physics & Chemistry, inserted 2 questions from question bank, and saved with `Mock test saved` toast.
  - `08-assessment-published.png`: Published assessment detail page with stacked action buttons (`Start Mock Test`, `Edit Paper in Builder`, `Share & Distribute`), 4-metric Segmented Telemetry Card, and 65/35 question roster/attempt card split.
  - `09-cbt-room-initial.png`: CBT exam player loaded.
  - `10-cbt-calculator-open.png`: On-screen virtual scientific calculator opened with full trig/log/math keypad.
  - `11-cbt-submit-confirmation-modal.png`: Confirmation modal before submission.
  - `12-scorecard-analysis.png`: Evaluated scorecard analysis page (`score: 2/2 (100%)`).
  - `13-dashboard-with-attempt.png`: Dashboard showing attempt history row with score and `View Analysis ->`.
  - `14-share-dialog-open.png`: Share & Distribute dialog open.
  - `15-share-dialog-public-selected.png`: Selected `Community Hub` (Public) option with cloning rights.
  - `16-public-community-landing-page.png`: Public landing page (`/mock-test/share/[assessmentId]`) accessed via clean incognito context with no auth cookies showing syllabus and live cohort leaderboard.

---

### [2026-09-23] — Mock Tests: Blueprint Creation Page (`/mock-tests/new`) Character Arc UI Alignment

#### 1. Context & Motivation
- The blueprint creation page (`/workspace/[slug]/mock-tests/new`) had fallen out of alignment with the Character Arc visual system: it was constrained to `max-w-3xl` (creating a cramped single-card container), used ad-hoc navigation buttons instead of the canonical `ToolPageHeader`, had hardcoded non-semantic colors, and lacked the live responsive feedback patterns expected of Character Arc creation workflows.

#### 2. Layout & UI/UX Refactor
- **Full Width Container (`max-w-6xl`):**
  - Updated the layout container to `max-w-6xl px-4 pt-20 pb-12 sm:pb-16 md:px-6 xl:px-10 space-y-8`, perfectly matching the dashboard and authoring suite surfaces.
- **Header & Breadcrumbs Alignment:**
  - Removed redundant inline "Back" button in favor of the persistent global navbar breadcrumbs (`SetNavbarBreadcrumbs`).
  - Styled `ToolPageHeader` with neutral icon tile (`bg-muted text-foreground`) in strict accordance with the Mock Tests tool palette rules.
- **Monolithic Segmented Card UI Design:**
  - Replaced scattered multi-card elements with Character Arc's canonical **Monolithic Segmented Card** architecture (`overflow-hidden rounded-2xl border border-border bg-card shadow-xs divide-y divide-border`):
    - **Segment 1: Paper Details** — Required title input with live character counter (`length/120`) and candidate instructions textarea.
    - **Segment 2: Assessment Format & Taxonomy** — 4-choice segmented selector honoring Mock Tests 80/20 accents: Sky (Full-Length), Emerald (Subject Test), Warm Amber (Topic Drill), Cyan (PYQ); plus popular exam tag chips and comma-separated subject scope.
    - **Segment 3: Duration & Marks Capacity** — Preset duration chips (`30m`, `45m`, `60m`, `90m`, `120m`, `180m`) or untimed toggle, and total marks.
    - **Segment 4: Benchmarks & Virtual Calculator** — Cut-off inputs with visual 3-zone scale, plus an accessible virtual calculator switch.
  - **Sticky Monolithic Segmented Blueprint Preview (Right Column):**
    - `divide-y divide-border` segmented card with live paper identity, 4-cell internal stats grid (`grid-cols-2 divide-x divide-y`), 4-step creation workflow, and primary command in neutral bold (`bg-foreground text-background font-bold`).
- **Microcopy Streamlining & Text Noise Elimination:**
  - Specialized `ux_copywriter` subagent scrubbed bloated subtitles, instructional paragraphs, and multi-sentence placeholders.
  - Shortened labels to crisp terminology (`Title *`, `Instructions`, `Target exam`, `Subjects`, `Total marks`, `Virtual scientific calculator`).
  - Streamlined Paper Type descriptions to punchy 1-line clauses and simplified the sidebar workflow to 4 clear stages (`Blueprint`, `Questions`, `Sections & Scoring`, `Publish`).
- **Design System Consistency:**
  - Standardized geometry to 8-12px (`rounded-xl` / `rounded-2xl`) and pill geometry for buttons and chips; completely eliminated anti-pattern `rounded-3xl` wrappers and purple/violet accents from the Mock Tests domain.

---

### [2026-09-22] — Mock Tests Platform: Generic Engine, Community Hub & UI/UX Navigation Refactor

#### 1. Context & Motivation
- The original Mock Tests implementation was tied to exam-specific hardcoded schemas and GATE-specific naming.
- Users needed a **generic competitive exam platform** that could simulate computer-based test (CBT) conditions for any exam worldwide (GATE, JEE, UPSC CSE, GRE, SAT, USMLE, etc.).
- Furthermore, competitive preparation thrives on peer groups, cohort benchmarks, and shared test series. A **Community Hub** was needed where learners and educators could share public test papers, compete on live cohort leaderboards, and clone papers into their private workspace with one click.

#### 2. Architecture & Data Model Updates
- **Generic Competitive Exam Engine:**
  - Standardized on Indian/TCS iON CBT question types: **MCQ** (Single Choice), **MSQ** (Multiple Choice / Multiple Select), and **NAT** (Numerical Answer Type with tolerance).
  - Explicitly removed Short Answer questions (cannot be evaluated deterministically in CBT).
  - Added per-assessment toggle for **Virtual Calculator** (`blueprint.calculatorAllowed`).
- **3-Tier Paper Visibility & Taxonomy:**
  - Extended `assessment.blueprint` schema to support:
    - `visibility`: `"private"` (workspace only) | `"unlisted"` (cohort link only) | `"public"` (Community Hub).
    - `allowCloning`: `boolean` (allows cloning into foreign workspaces, default `true`).
    - `taxonomy`:
      - `paperType`: `"full_length"` | `"subject_wise"` | `"topic_wise"` | `"pyq"`
      - `subjectScope`: `"single_subject"` | `"multi_subject"`
      - `subjects`: Array of strings (e.g. `["Algorithms", "Computer Networks"]`)
      - `examTag`: Flexible, freeform string (e.g. `"GATE CS 2026"`, `"JEE Advanced"`) — **never hardcoded**.
- **Cloning Engine (`assessment.clone`):**
  - Registered action `core.mock-tests@1.0.0:assessment.clone`.
  - Implemented `executeMockTestsAssessmentClone`: deep-duplicates `Assessment`, `Block`, `Question`, `QuestionOption`, and `QuestionSolution` into the target workspace with `DRAFT` status and `private` visibility, respecting strict workspace tenancy boundaries.
- **Repository Queries & Caching:**
  - `getCommunityMockTests()`: Queries public, published active assessments across all workspaces with calculated cohort attempts and average accuracy.
  - `getCommunityPaperDetail()`: Fetches public/unlisted paper details with section syllabus breakdown.
  - `getCommunityPaperLeaderboard()`: Fetches top evaluated attempts for that paper with scores, percentile calculation, and duration.

#### 3. UI/UX & Design System Alignment (80/20 Rule)
- **80% Monochrome Neutral Canvas / 20% Contextual Color:**
  - Canvas: Warm neutral background (`bg-background`) with standard 8px/12px card geometry (`rounded-xl border border-border bg-card shadow-2xs`).
  - Strict zero violet/purple rule in the Mock Tests tool.
  - Contextual Pills:
    - **Sky Blue:** Full-Length Mock (`border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300`)
    - **Emerald:** Subject Test (`border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300`) & high accuracy
    - **Warm Amber:** Topic Drill (`border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300`) & Rank #1 Gold
    - **Cyan:** Previous Year Paper (PYQ) (`border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300`) & Calculator flag
- **Dashboard Navigation Refactoring:**
  - Replaced jarring full-page switches with an integrated **Segmented Tab Switcher** (`My Workspace Tests` vs `Community Hub`) synced with URL search params (`?tab=community`).
  - Harmonized 4-KPI metrics grid that maintains exact dimensions across both tabs, completely eliminating Cumulative Layout Shift (CLS).
  - Consolidated filter ribbon: unified universal search bar + unified paper type pills + contextual secondary selects.
  - Streamlined card hierarchy: clear clickable titles, clean telemetry, and prominent primary action buttons.
- **Share Modal & Public Landing Page:**
  - `ShareAssessmentDialog`: 3 visibility cards, classification pills, subjects input, cloning switch, and copyable cohort link.
  - `/mock-test/share/[assessmentId]`: Public landing page with syllabus section breakdown, direct "Take Test" CTA, "Clone to Workspace" CTA, and live **Cohort Test Leaderboard**.

#### 4. Verification & Health
- `bun run tools:validate`: Passed.
- `bun test`: All 300 tests passing across 34 files.
- `bun run typecheck`: 0 TypeScript errors.
- `bun run build`: Next.js 16 App Router production build succeeded across all routes.

---

### [2026-09-22] — Mock Tests Dashboard: Segmented Card Design Language Refactoring
- **Context & Alignment:**
  - Restored strict adherence to Character Arc's **Segmented Card design language** across the Mock Tests dashboard.
  - Replaced unstructured monolithic card bodies with structured, multi-segment containers utilizing hairline dividers (`divide-y divide-border/60` and `divide-x divide-border`) and subtle tonal contrasts.
- **Components Refactored (`components/tools/mock-tests/mock-tests-dashboard.tsx`):**
  - **Summary Metrics Strip:** Replaced 4 separate floating boxes with a single monolithic segmented card bar (`rounded-xl border border-border bg-card shadow-2xs overflow-hidden grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border`), eliminating floating card clutter.
  - **Workspace Test Paper Cards:** Organized into 4 structured horizontal bands:
    1. *Header / Classification Segment (`bg-muted/25 px-4 sm:px-5 py-3`):* Paper type pill, Exam tag chip, Status badge, Visibility pill, and Calculator indicator.
    2. *Identity & Content Segment (`p-4 sm:p-5 bg-card flex-1`):* Prominent clickable title link with hover state and subject discipline chips.
    3. *Telemetry & Progress Segment (`px-4 sm:px-5 py-3 bg-muted/10`):* Monospace telemetry metrics strip (Questions, Duration, Marks) + Personal Best progress bar / attempt status.
    4. *Action Footer Segment (`px-4 sm:px-5 py-2.5 bg-muted/25`):* Secondary navigation (Details, Share) on the left; Primary actions (Start Test, Edit Paper) on the right.
  - **Community Hub Test Paper Cards:** Organized into 4 matching structured segments:
    1. *Header / Classification Segment (`bg-muted/25 px-4 sm:px-5 py-3`):* Paper type pill, Exam tag, Public badge, Calculator flag.
    2. *Identity & Description Segment (`p-4 sm:p-5 bg-card flex-1`):* Clickable title, 2-line summary description, subject discipline chips.
    3. *Cohort & Telemetry Segment (`px-4 sm:px-5 py-3 bg-muted/10`):* Monospace telemetry metrics + Author avatar, author name, cohort attempts, and average score percentage.
    4. *Action Footer Segment (`px-4 sm:px-5 py-2.5 bg-muted/25`):* Cohort & Details link on left; Clone and Take Test primary buttons on right.
- **Verification:**
  - `bun run typecheck`: 0 TypeScript errors.
  - `bun test`: All 300 tests passing.

---

### [2026-09-22] — Paper Classification Relocation: Assessment Creation & Builder Phase
- **Context & User Alignment:**
  - Fixed UX conflict where paper classification (Format: Full-Length, Subject Test, Topic Drill, PYQ; Exam Tag; Subjects) was previously wedged into the Share & Distribution dialog.
  - Paper classification is intrinsic pedagogical metadata belonging strictly to the **Assessment Creation and Building** phase, while the Share dialog should focus solely on access control and distribution.
- **Changes Applied:**
  - **New Assessment Form ([`new-assessment-form.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/new-assessment-form.tsx)):** Added Paper Classification section (Format pill selector, Target Exam tag, and Covered Subjects input).
  - **Assessment Builder ([`assessment-builder.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/assessment-builder.tsx)):** Added Paper Classification controls into the "Test setup" card. Included `paperType`, `examTag`, and `subjectsText` in `SavedSnapshot`, dirty tracking, and blueprint persistence in `updateAssessmentAction`.
  - **Share Dialog ([`share-assessment-dialog.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/share-assessment-dialog.tsx)):** Removed the large classification form. Replaced with a read-only classification preview banner and focused cleanly on 3-tier visibility, cohort link sharing, and cloning permissions.
  - **Backend Blueprint Merge Safety ([`mock-tests-handlers.ts`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/lib/tools/mock-tests-handlers.ts)):** In `executeMockTestsAssessmentUpdate`, ensured existing blueprint properties are safely merged rather than overwritten, guaranteeing taxonomy and sharing metadata are never unintentionally wiped out.
- **Verification:**
  - `bun run typecheck`: 0 TypeScript errors.
  - `bun test`: All 300 tests passing.

---

### [2026-09-24] — Mock Tests: Architectural Move to `(app)/assessments` & `workspace/[slug]/assessments`

- **Context & User Requests:**
  - Structural improvement request #1: "move mock-test into (app) and rename mock-test route to /assesments and also update the related links to it".
  - Structural improvement request #2: "hey also rename the workspace/mock-test into workspace/assesments for consistency".
  - UI/UX unification request: Adopt the clean, segmented Card UI from the public share page across all mock test profile pages (both workspace test detail and community paper share).
- **Architectural Changes Applied:**
  1. **Route Migration into `app/(app)/assessments` & `workspace/[slug]/assessments`:**
     - Relocated CBT Exam Room from `app/mock-test/[attemptId]/page.tsx` to [`app/(app)/assessments/[attemptId]/page.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/app/(app)/assessments/[attemptId]/page.tsx) with fullscreen isolation (`cbt-exam-root light fixed inset-0 z-50 overflow-hidden`).
     - Relocated Community Share Landing from `app/mock-test/share/[assessmentId]/page.tsx` to [`app/(app)/assessments/share/[assessmentId]/page.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/app/(app)/assessments/share/[assessmentId]/page.tsx).
     - Deleted obsolete `app/mock-test` folder.
     - Relocated entire workspace mock-tests tree from `app/(app)/workspace/[workspaceSlug]/mock-tests/` to [`app/(app)/workspace/[workspaceSlug]/assessments/`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/app/(app)/workspace/[workspaceSlug]/assessments/).
  2. **Route Renaming & Compatibility Layer:**
     - Updated canonical routes in [`workspaceRoutes.mockTests`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/lib/routes/workspace-tools.ts):
       - `home`: `/workspace/${slug}/assessments`
       - `authoring`: `/workspace/${slug}/assessments/authoring`
       - `new`: `/workspace/${slug}/assessments/new`
       - `detail`: `/workspace/${slug}/assessments/${assessmentId}`
       - `edit`: `/workspace/${slug}/assessments/${assessmentId}/edit`
       - `attempt`: `/assessments/${attemptId}`
       - `share`: `/assessments/share/${assessmentId}`
       - `analysis`: `/workspace/${slug}/assessments/attempts/${attemptId}/analysis`
       - `questions`: `/workspace/${slug}/assessments/questions`
     - Exported `workspaceRoutes.assessments` alias for future convenience.
     - Configured Next.js permanent redirects in [`next.config.ts`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/next.config.ts):
       - `/mock-test/:path*` $\rightarrow$ `/assessments/:path*`
       - `/assesments/:path*` $\rightarrow$ `/assessments/:path*`
       - `/workspace/:slug/mock-tests/:path*` $\rightarrow$ `/workspace/:slug/assessments/:path*`
       - `/workspace/:slug/mock-test/:path*` $\rightarrow$ `/workspace/:slug/assessments/:path*`
       - `/workspace/:slug/assesments/:path*` $\rightarrow$ `/workspace/:slug/assessments/:path*`
     - Updated all route references and hardcoded links across dashboard metrics, quick action bar, current arcs grid, and E2E browser tests.
  3. **Unified Monolithic Segmented Card (`TestProfileHeroCard`):**
     - Built [`test-profile-hero-card.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/detail/test-profile-hero-card.tsx) with discriminated union (`mode: "workspace"` vs `mode: "public"`).
     - Segment 1: Taxonomy eyebrow (Paper Type, Exam Tag, Calculator status, Status/Rev vs Verified Community Paper badge), Plus Jakarta Sans title, RichContent instructions, subject chips, author attribution.
     - Segment 2: 4-Column key metrics grid (Questions & structure, Duration & pacing, Maximum marks & negative penalty, Performance cut-offs / Cohort stats).
     - Segment 3: Integrated action ribbon with active attempt alert (timer + "Resume Attempt →"), primary launch CTA, and secondary actions (Edit in Builder, Share & Distribute, Clone to Workspace).
     - Refactored [`mock-test-detail-view.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/mock-test-detail-view.tsx) into a 65/35 responsive layout (65% Question Paper Roster, 35% Segmented Sidebar with Score Trajectory, Section Blueprint, and Attempt History).
     - Refactored [`community-paper-landing.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/community-paper-landing.tsx) to use `TestProfileHeroCard mode="public"`.
  4. **Strict Color Compliance (80/20 Rule):**
     - Purged all purple/violet styling (`bg-violet-600`, `text-brand-violet-ink`, `bg-purple-500`) across test profile and dashboard metric components, replacing with solid black primary actions (`bg-foreground text-background font-bold`) and Sky/Emerald/Amber/Cyan accents.
- **Verification:**
  - `bun run typecheck` (`tsc --noEmit`): 0 TypeScript errors.
  - `bun test`: All 300 tests passing.
  - Headless Playwright Verification (`scripts/verify-unified-cards.ts`): Captured both Workspace Detail View (200 OK) and Share Landing Page (200 OK).
  - Headless Playwright E2E Suite (`scripts/e2e-browser-test.ts`): All 8 steps and 16 screenshot checkpoints passed successfully end-to-end.

### [2026-09-23] — Mock Tests: Create Blueprint Flow Redesign & Rich Text Editor Integration
- **Context & Design Council Alignment:**
  - Redesigned the Create Assessment page (`/workspace/[slug]/mock-tests/new`) to strictly follow Character Arc's standard layout and Segmented Card design language.
  - Expanded layout width to `max-w-6xl` (2-column layout: form left, sticky preview right), integrated canonical `ToolPageHeader` (omitting redundant back button as navbar breadcrumbs provide navigation).
  - Convened Design Council (Copywriter, UX Architect, Visual Designer, Lead Implementer) to declutter text, optimize form ergonomics (preset chip toggling, tab-index isolation, platform-aware keyboard shortcut), and calibrate visual hierarchy.
    - Replaced plain candidate instructions `<Textarea>` with the application's native `RichTextEditor` (Tiptap with formatting toolbar, math shortcuts, KaTeX formula support, and live character limit counters via `htmlTextLength` / `stripHtml`).
    - Added universal draggable resizing corner grip (`size-6 cursor-se-resize` with diagonal tactile lines SVG, 60fps pointer events, user-select protection, and double-click reset to auto/min-height) to `RichTextEditor`.
    - **Format & Scope and Timing & Marks Refinement:**
      - Added `multi_subject` as a core paper type across database schemas, tool definitions, actions, dashboard filters, and builder UI.
      - Removed all hardcoded exam presets (`POPULAR_EXAM_TAGS`) and duration preset buttons (`DURATION_PRESETS`) to eliminate visual clutter and regional assumptions.
      - Replaced cramped option rows with Character Arc's standard **one block option per setting** pattern (left-hand title + descriptive microcopy, right-hand value/control) across Format & Scope, Timing & Administration, and Score Benchmarks.
      - Transitioned Paper Type selection to an accessible `<Select>` dropdown menu with archetype color dot glyphs and live contextual description banner, supporting all 5 paper archetypes (`full_length`, `multi_subject`, `subject_wise`, `topic_wise`, `pyq`).
- **Changes Applied:**
  - **Create Blueprint Page ([`page.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/app/(app)/workspace/[workspaceSlug]/mock-tests/new/page.tsx)):** Adopted standard `ToolPageHeader` with `title="Create Test Blueprint"`, `eyebrow="Mock Tests"`.
  - **Blueprint Form ([`new-assessment-form.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/new-assessment-form.tsx)):**
    - Integrated `RichTextEditor` into Segment 1 ("Paper Details") with `showMathHint` and `stripHtml` validation on submission.
    - Organized form into 4 monolithic segmented sections (Paper Details, Format & Scope, Timing & Marks, Score Benchmarks) with hairline dividers.
    - Added sticky summary card featuring live readiness state, calibrated 2×2 specs grid, elevated primary CTA (`⌘/Ctrl + Enter`), and workflow stepper spine.
    - Refined input ergonomics: suppressed native browser numeric spinners to prevent badge collisions (`min`, `pts`, `%`), enabled fluid benchmark typing without zero-jumping, added dual-layer validation with inline distinction error cues, candidate instructions indicator in live preview, and stepper momentum labels.
  - **Rich Text Editor ([`rich-text-editor.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/editor/rich-text-editor.tsx)):**
    - Added `resizable` (default true) and `maxHeight` props with a smooth pointer-driven corner resize handle and double-click reset.
    - Updated CSS (`globals.css`) so `.tiptap` fills `height: 100%` and scrolls seamlessly within the resizable flex container.
  - **Tool Definitions & Actions:**
    - Updated `AssessmentTaxonomy.paperType` in `repository.ts`, `assessmentTaxonomySchema` in `assessment-actions.ts`, and manifest taxonomy schema to support `"multi_subject"`.
    - Added `multi_subject` configuration to `PAPER_TYPE_CONFIG` in `mock-tests-dashboard.tsx` and `assessment-builder.tsx`.
  - **Instructions Display ([`instructions-dialog.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/instructions-dialog.tsx) & [`mock-test-header.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/detail/mock-test-header.tsx)):**
    - Enhanced candidate guidelines display with `RichContent` to render formatted instructions, lists, and KaTeX math formulas cleanly.
- **Verification:**
  - TypeScript compilation verified across all modified mock tests components.

---

### [2026-09-23] — Mock Tests: Edit Page & Blueprint Assembly Overhaul
- **Context & Design Council Alignment:**
  - Resolved the "Double-Form Trap" on `/workspace/[slug]/mock-tests/[assessmentId]/edit`: authors completing test configuration on `/new` were previously re-presented with the exact same 10-field form across 1,000+ vertical pixels, burying the Question Roster and Exam Sections.
  - Aligned page shell layout width with Character Arc's standard `max-w-6xl px-4 pt-20 pb-12 sm:pb-16 md:px-6 xl:px-10`, integrated `<SetNavbarBreadcrumbs>`, and neutralized header icon tile.
  - Extracted shared blueprint form into [`blueprint-form-fields.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/blueprint-form-fields.tsx), consumed identically by both `NewAssessmentForm` and the edit page's `BlueprintSettingsSheet`, ensuring 100% DRY architecture and visual parity.
- **Changes Applied:**
  - **Edit Page Shell ([`edit/page.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/app/(app)/workspace/[workspaceSlug]/mock-tests/[assessmentId]/edit/page.tsx)):**
    - Standardized container to `max-w-6xl space-y-8`, added `<SetNavbarBreadcrumbs>`, removed redundant header back button, and neutralized icon tile to `bg-muted text-foreground`.
  - **Shared Blueprint Form Fields ([`blueprint-form-fields.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/blueprint-form-fields.tsx)):**
    - Extracted 4 monolithic segments (Paper Details, Format & Scope, Timing & Administration, Score Benchmarks) into a reusable component with `RichTextEditor`, one-block-option rows, and live calibrated performance scale.
  - **Assessment Builder ([`assessment-builder.tsx`](file:///C:/Users/sharm/Desktop/Projects/hackathon-openai/components/tools/mock-tests/assessment-builder.tsx)):**
    - Replaced the giant inline form on the main canvas with a sleek **Compact Blueprint Summary HUD Card** displaying title, format archetype pill, exam tag, subjects, specs, and an "Edit Settings" button.
    - Added **Blueprint Settings Sheet** slide-over drawer embedding `<BlueprintFormFields />` with reactive state synchronization and dirty snapshot tracking.
    - Completely eradicated all 26+ forbidden violet/purple & neon classes per Mock Tests design rules (`bg-brand-violet-soft`, `text-brand-violet-ink`, `border-brand-violet-line`, `brand-neon-ink`).
    - Standardized KPI stats strip to a 4-cell monotone hairline grid.
    - Improved Question Bank drawer ergonomics: keeps drawer open upon question addition with visual `Added ✓` state, enabling rapid multi-add without reopening 30 times.
    - Added global keyboard shortcuts: `Cmd/Ctrl + S` (Save changes), `Cmd/Ctrl + P` (Toggle Build / Student Preview), and `Cmd/Ctrl + B` (Open Question Bank).
- **Verification:**
  - `bun x tsc --noEmit`: 0 TypeScript errors in modified components.
  - Playwright Headless Browser E2E Test Suite (`scripts/e2e-browser-test.ts`): Passed all 8 steps and 16 screenshot checkpoints (Sign In -> Dashboard -> Create Blueprint -> Paper Builder -> Sections & Bank Multi-Add -> Save -> CBT Exam Room -> Scoring Analysis -> Community Hub Share -> Incognito Public Landing).

---

### [2026-10-08] — Performance Stress Testing Harness & Empirical Baseline Benchmarks (Milestone 1)
- **Context & Mission:**
  - Initiated full-stack performance profiling and stress testing across Character Arc using an automated Playwright headless browser harness.
  - Goal: Evaluate page load times, Time to Interactive (TTI), Largest Contentful Paint (LCP), Cumulative Layout Shift (CLS), and sub-100ms click-to-visual-feedback responsiveness under normal and throttled (Fast 3G + 4x CPU slowdown) conditions.
- **Deliverables & Test Harness:**
  - **Automated Stress Testing Harness ([`scripts/stress-benchmark.ts`](file:///c:/Users/sharm/Desktop/Projects/hackathon-openai/scripts/stress-benchmark.ts)):**
    - 1,572 lines of TypeScript integrating Playwright CDP session emulation (`CDPSession`) for Fast 3G network conditions (150ms latency, 1.6 Mbps download, 750 Kbps upload) and 4x CPU throttling.
    - Injected in-page `PerformanceObserver` instances tracking LCP, CLS (excluding recent user inputs), FCP, LongTasks, and Total Blocking Time (TBT).
    - Injected in-page `MutationObserver` instrumenting real DOM mutations (`disabled`, `aria-busy`, class changes, spinners) within `<100ms` of button clicks.
    - End-to-end journey profiling across 7 core routes: Sign In (`/login`), Mock Tests Dashboard (`/assessments`), Blueprint Creation (`/assessments/new`), Assessment Builder (`/assessments/[id]/edit`), CBT Exam Room (`/assessments/[id]`), Scorecard Diagnostics (`/assessments/attempts/[id]/analysis`), and Public Community Share (`/assessments/share/[id]`).
- **Empirical Baseline Results ([`scratch/baseline-benchmark.md`](file:///c:/Users/sharm/Desktop/Projects/hackathon-openai/scratch/baseline-benchmark.md) / [`scratch/baseline-benchmark.json`](file:///c:/Users/sharm/Desktop/Projects/hackathon-openai/scratch/baseline-benchmark.json)):**
  - **Immediate Visual Feedback (<100ms Target):**
    - Sign-in: 13ms (base) / 74ms (throttled) — ✅ PASS
    - Publish Assessment: 7ms (base) / 31ms (throttled) — ✅ PASS
    - Create Blueprint: 38ms (base) / 248ms (throttled) — ⚠️ WARN (>100ms under CPU throttling)
    - Builder Save Changes: 53ms (base) / 497ms (throttled) — ⚠️ WARN (main thread blocked during serialization)
    - CBT Submit Exam: 37ms (base) / 276ms (throttled) — ⚠️ WARN
  - **Action Latency:**
    - Builder Save Changes: 13.3s (base) / 18.8s (throttled)
    - CBT Submit Exam: 23.4s (base) / 23.3s (throttled), with throttled CPU task duration reaching 17.1s.
    - Publish Assessment: 7.0s (base) / 10.1s (throttled)
  - **Route Durations:**
    - CBT Exam Room Simulation: 8.7s (base) / 10.1s (throttled)
    - Assessment Builder: 1.2s (base) / 3.6s (throttled)
    - Blueprint Creation: 3.2s (base) / 11.0s (throttled)
- **Verification & Forensic Audit:**
  - Forensic audit (`auditor_m1_1`) returned **CLEAN** verdict: zero hardcoded values, active CDPSession emulation, and verified typecheck (`bun run typecheck` passed with 0 errors).
  - Reviewer 2 (`reviewer_m1_2`), Challenger 1 (`challenger_m1_1`), and Challenger 2 (`challenger_m1_2`) issued unanimous **APPROVE** verdicts.
- **Staged for Milestone 2 (Next Session):**
  - Instant visual feedback fixes (optimistic pending state before heavy client serialization on Blueprint New, Builder Save, and CBT Submit).
  - Decoupling CBT timer ticks from KaTeX re-parsing to eliminate layout thrashing.
  - Server Action & Prisma query optimizations for Builder Save and CBT Submit.
  - Dynamic imports for `RichTextEditor` and `VirtualCalculator` to reduce initial bundle chunk overhead.
  - Adding pulsating skeleton states on Blueprint Creation, Assessment Builder, and CBT Exam Room.



---

### [2026-10-08] — Full-Stack Performance Engineering & Optimization (Milestones 2 & 3)
- **Context & Objectives:**
  - Implemented comprehensive performance optimizations across Requirements R1 (<100ms visual button reaction), R2 (render decoupling, KaTeX LRU caching, and CLS elimination), R3 (Server Action & Prisma query acceleration), and R4 (bundle chunking and package optimization).
- **Core Architecture & Implementation across 17 Files:**
  1. **R1: Sub-100ms Visual Reaction:**
     - Applied synchronous `flushSync` visual pending state updates paired with `setTimeout(0)` execution deferrals in `new-assessment-form.tsx` ("Create Blueprint") and `assessment-builder.tsx` ("Save changes" and "Publish paper").
     - Replaced bare submit buttons with `<SubmitButton>` in `verify-signup-form.tsx`.
     - In `attempt-player.tsx`, encapsulated `submitting` state with `flushSync` and immediate full-screen grading modal overlay backdrop.
  2. **R2: Render Decoupling, KaTeX Caching & CLS Elimination:**
     - In `attempt-player.tsx`, isolated the 1-second timer tick into a leaf component `ExamCountdown`, completely eliminating tree re-renders and re-parsing of questions/options.
     - In `legacy-math.ts`, implemented a 1,000-entry LRU Map cache (`texCache`) in `renderTex` to eliminate redundant KaTeX string rendering.
     - In `rich-content.tsx`, wrapped `RichContent` in `React.memo` with a custom style comparator.
     - In `rich-text-editor.tsx`, exported `ToolbarSkeleton` (fixed 41px) and `RichTextEditorSkeleton`, reserving 29px min-height for math shortcuts to prevent layout shift.
     - In `analysis-review-list.tsx`, lazily expanded only the first candidate by default and wrapped `toggleAll` inside `startTransition`.
  3. **R3: Server Action & Prisma Query Acceleration:**
     - In `prisma/schema.prisma`, added composite indices `@@index([status, publishedAt])` to `Assessment` and `@@index([assessmentId, status])` to `Attempt`.
     - In `lib/tools/mock-tests-handlers.ts`, replaced N+1 iterative queries in `executeMockTestsAttemptRecordAnswer` with batched `tx.questionOption.findMany` and `tx.attemptResponseOption.createMany`.
     - In `lib/tools/mock-tests/actions/attempt-actions.ts`, eliminated aggressive full-page `revalidateMockTests` on every CBT choice selection to preserve client router cache.
     - In `lib/tools/definitions/mock-tests/repository.ts` and `lib/dashboard/current-arcs.ts`, parallelized DB queries via `Promise.all` and decoupled heavy community assessment fetches (`includeCommunity: false`).
     - In `authoring/page.tsx`, swapped heavy `getQuestionBank` with lightweight cached `getQuestionBankCount`.
  4. **R4: Dynamic Chunking & Package Import Optimization:**
     - In `blueprint-form-fields.tsx` and `question-form.tsx`, dynamically imported heavy `RichTextEditor` via `next/dynamic` with `RichTextEditorSkeleton`.
     - In `attempt-player.tsx`, dynamically imported `VirtualCalculator` via `next/dynamic`.
     - In `next.config.ts`, configured `experimental.optimizePackageImports` for `lucide-react`, `date-fns`, `recharts`, `katex`, `@tanstack/react-table`.
- **Verification & Results:**
  - `bun run db:generate`: Passed cleanly (`Generated Prisma Client 7.8.0`).
  - `bun run typecheck`: Passed with 0 errors.
  - `bun run build`: Production build compiled cleanly with Turbopack and static optimization in 17.6s.
  - `npx tsx scripts/e2e-browser-test.ts`: Passed all 8 steps with 0 errors; all 16 screenshot checkpoints captured cleanly.

---

### [2026-10-09] — Unified MCP Endpoint & Protocol Modernization (Milestone 3)
- **Context & Mission:**
  - Modernized Character Arc's Model Context Protocol (MCP) transport to provide a unified, standards-compliant single HTTP entrypoint at `/api/mcp` for external AI clients (Cursor, Claude Desktop, Windsurf, Cline) and added UI guardrails in workspace settings.
- **Changes Applied:**
  1. **Dual-Mode HTTP Endpoint ([`app/api/mcp/route.ts`](file:///c:/Users/sharm/Desktop/Projects/hackathon-openai/app/api/mcp/route.ts)):**
     - Configured `export const dynamic = "force-dynamic"`.
     - Updated CORS configuration to expose `mcp-session-id`, `mcp-protocol-version`, and `last-event-id` in both `Access-Control-Allow-Headers` and `Access-Control-Expose-Headers`.
     - In `GET`: Added content negotiation checking `Accept: text/event-stream`. If requested, initiates SSE stream with immediate `event: endpoint\ndata: /api/mcp${url.search}\n\n` and `: ping\n\n`, followed by 15-second keep-alive `: ping\n\n` comments to prevent reverse proxy/gateway timeouts (`X-Accel-Buffering: no`, timer teardown on abort). Regular GET returns JSON metadata with server health, capabilities (`tools: { listChanged: false }`), and dual transport descriptors.
     - In `POST`: Stateless synchronous JSON-RPC 2.0 processor. Handles notification acknowledgments by returning `HTTP 202 Accepted` with empty body when `response === null` (JSON-RPC 2.0 §4.1). Includes `mcp-protocol-version: "2024-11-05"` and `mcp-session-id` headers on all responses.
  2. **Protocol Server & Notification Safety ([`lib/mcp/server.ts`](file:///c:/Users/sharm/Desktop/Projects/hackathon-openai/lib/mcp/server.ts)):**
     - Updated `processMcpJsonRpcRequest`: Implemented JSON-RPC 2.0 §4.1 notification guard. If a message has no `id` (`req.id === undefined`) or its method starts with `notifications/` (e.g. `notifications/initialized`, `notifications/cancelled`, `notifications/progress`), returns `null` instead of `-32601 METHOD_NOT_FOUND`, allowing the HTTP route to return HTTP 202.
     - Updated `listMcpToolsForWorkspace`: Queries active workspace installations via `prisma.toolInstallation` (`status: ACTIVE`), filtering first-party tool manifests with graceful fallback to all first-party manifests during test discovery or unseeded workspaces.
  3. **Settings UI Guardrails ([`components/settings/settings-dialog.tsx`](file:///c:/Users/sharm/Desktop/Projects/hackathon-openai/components/settings/settings-dialog.tsx)):**
     - Consolidated dual HTTP and SSE endpoint cards into a single unified "Unified MCP Connection Gateway" card displaying `${origin}/api/mcp?apiKey=${primaryToken}`.
     - Added guardrail disabling "Copy URL" button (`disabled={!primaryToken}`) and rendering an amber warning callout instructing the user to generate an Agent Key first when `primaryToken === null`.
     - Replaced dual "Copy HTTP URL" / "Copy SSE URL" buttons in active keys list with a single unified "Copy MCP URL" button.
  4. **Automated Verification Harness ([`scripts/verify-mcp-endpoint.ts`](file:///c:/Users/sharm/Desktop/Projects/hackathon-openai/scripts/verify-mcp-endpoint.ts)):**
     - 522-line automated test suite covering 12 test assertions:
       - CORS preflight (OPTIONS status 204 with exposed headers)
       - Regular GET metadata (status online, capabilities, transport)
       - GET SSE stream negotiation and keep-alive ping heartbeat
       - POST `initialize` handshake with protocol version 2024-11-05
       - POST `notifications/initialized` returning HTTP 202 without `-32601` error
       - POST `notifications/cancelled` & no-id notification returning HTTP 202
       - POST `ping`
       - POST `tools/list` enumerating active workspace tools
       - POST `tools/call` executing tool action (`core_mock_tests__assessment_get_weak_topics`)
       - Unauthenticated requests returning 401 Unauthorized
       - Malformed JSON returning 400 Parse Error
       - Method not found with ID returning -32601
- **Verification:**
  - `bun run typecheck`: 0 TypeScript errors.
  - `bun scripts/verify-mcp-endpoint.ts`: All 12 test cases passed (100% pass rate).
  - `npx tsx scripts/verify-mcp-endpoint.ts`: All 12 test cases passed (100% pass rate).

### [2026-10-12] — Exam Prep development 404 diagnosis and recovery
- Reproduced the reported workspace Exam Prep URL returning HTTP 404 in an authenticated Playwright browser while the same workspace Assessments dashboard returned HTTP 200.
- The source page exists at `app/(app)/workspace/[workspaceSlug]/exam-prep/(overview)/page.tsx`; the route group correctly contributes no URL segment. The running development route types omitted all Exam Prep pages and multiple nested assessment pages despite those source files existing.
- Restarted only this project's Next.js development server, without altering source routes, permissions, installations, or database records. Next.js regenerated its complete development route list.
- Verified the same Exam Prep URL returns HTTP 200 and renders both existing exams and their progress. Assessments also returns HTTP 200 after recovery. The observed failure was stale/incomplete development route discovery; the original trigger is unknown.
- For recurrence, restart the development server before changing valid route files or bypassing access checks. No feature or data-contract change was necessary.

### [2026-10-19] — Assessment question bank responsive UI/UX
- Refined the question bank page and QuestionBankView while preserving existing workspace changes and Prisma-first server access. Kept segmented surfaces for the summary and shared question list; removed the extra toolbar card and duplicate creation command.
- Added mobile filter/sort disclosure, visible field labels, correctly mapped select labels, readable row metadata, inline answer/solution previews with expansion semantics, semantic colors, and bottom-navigation clearance. Numerical metrics count NUMERIC questions only.
- Search trims whitespace and strips HTML; difficulty sorting keeps unset values last. Added recent-update sorting and incremental 20-question rendering. Used semantic links for New/Edit and explicit text for correct answers.
- Validation: npm run typecheck passed; targeted ESLint passed. Authenticated Playwright checks passed for search/reset, numerical empty result, difficulty sorting, preview/answer key, keyboard selection, 44px mobile controls, bounded select popups, edit/new links, and long-content containment. No page errors captured.
- Responsive checks at 320, 390, 768, 1024, and 1440px passed without horizontal overflow, including expanded previews; visually inspected mobile, tablet, desktop and dark-mode previews. Evidence: scratch/question-bank-review/verification.json and screenshots in the same directory.
- Required npx tsx scripts/e2e-browser-test.ts passed all 8 lifecycle phases. Screenshots isolated under scratch/screenshots/question-bank-e2e. Existing non-failing font preload/image warnings remain.

### [2026-10-19] Question creation workflow audit through ChatGPT browser
- Created three real workspace questions exclusively through the frontend: recurrence MCQ (49eaaf7c-a21d-4516-b80a-30c5e7fec181), population-variance NAT (0621870d-2f50-43bb-b3ab-93feee61c32d), and ACID MSQ (6f2d84dd-0957-48db-80cb-d8cc331967e9). Each has a relevant primary topic, difficulty, correct answer, and explanation. Bank count increased from 8 to 11; verified all saved previews and topic chips. New questions are not yet used in papers.
- Used Create & Add Another twice: saves and resets authoring fields/topics while staying on /questions/new. Create question saves and returns to the bank. These outcomes differ; recommend Save & add another and Save & return labels.
- Reproduced topic-selection defect: direct checkbox clicks left selection unchecked; clicking the surrounding row label successfully selected it. Keyboard Space on the focused checkbox also left it unchecked during this run. Root cause has not been established by code inspection.
- Observed topic picker mixes chapters/topics and has duplicate labels without exam/subject/chapter breadcrumbs; search remains from the prior question after Create & Add Another. Topics are optional, allowing unmapped questions. NAT helper mentions a small tolerance without exposing its value or configuration.
- Save actions took roughly 10-15 seconds in the local development app; controls stayed disabled during rendering. Treat timing as development evidence, not a production benchmark.
- Evidence: scratch/question-creation-review/created-questions.png. This was a workflow audit and frontend data-entry task; no product source changes were made.

### [2026-10-19] Question cards and server pagination
- Implemented full-summary question preview disclosure with native keyboard interaction, aria-expanded/aria-controls, hover/focus feedback, and independent Edit link. Expanded answer content stays outside the hit area.
- Added semantic colored difficulty badges with Easy/Medium/Hard/Advanced names and original level numbers. Rearranged the footer so topics sit left and paper usage/update information aligns right, stacking on mobile.
- Replaced client filtering/Show more in the bank route with validated, workspace-scoped Prisma pagination through new question-bank-page.ts. Sizes 10/20/50, Previous/Next, result ranges, whole-bank summary counts, URL-preserved filters, explicit Enter/inline Search submission, deterministic sorting, page bounds, and unknown/zero values are handled. Builder query is unchanged.
- Validation: TypeScript noEmit passed; targeted ESLint passed; query/parser smoke assertions passed for bounds, filters, skip/take, stable/null sorting, workspace constraints, stats, and numeric zero. Fixed a render typo found during browser verification before completing the task.
- Focused authenticated browser checks passed for whole-row and keyboard toggling, independent Edit navigation, two-page navigation using 11 actual questions at size10, final-page disabled bounds, search reset to page1, and no overflow at 320/390/768/1440px. Repeated these checks after final footer placement; inspected light screenshots and the in-app dark layout.
- Required npx tsx scripts/e2e-browser-test.ts passed all eight lifecycle phases. Existing non-failing font/image warnings remain. Evidence: scratch/question-bank-pagination-review (screenshots), scratch/question-bank-pagination-review.log, scratch/question-bank-pagination-e2e.log and scratch/screenshots/question-bank-pagination-e2e.

### [2026-10-19] Recessed question previews and shadcn pager follow-up
- Reused the existing components/ui/pagination.tsx primitives for number links, active page, previous/next and ellipsis. Retained bounded server reads, page sizes and URL filters. Composed anchors explicitly use link semantics; disabled bounds remain aria-disabled and outside the tab order.
- Added shared bg-surface-inset and inset-shadow-recessed theme utilities. Light mode uses muted and dark mode uses background for a well below the card summary; ordinary answer choices sit on bg-card and correct answers retain success colors. Updated the CSS color contract.
- Restarted this project’s dev server after confirming new CSS utilities were absent from stale generated output. Confirmed utilities generated after restart; no source routing/data changes required.
- Investigated reported math scroll controls: option fractions overflowed their rich-text line box by roughly 5–6px and overflow-x:auto implicitly enabled vertical scrolling. Expanded content now uses overflow-y:hidden and math-specific vertical padding, preserving bounded horizontal scrolling and full glyph height.
- Validation: targeted ESLint and TypeScript passed. Browser checks passed for a distinct preview background plus computed inset shadow in light/dark desktop/mobile. Fraction options and solution fit their containers without vertical scrollbars or clipping on desktop/mobile. The full eight-phase E2E suite passed earlier in the same change set; later visual follow-ups use focused browser checks.
- Final shadcn pager regression passed: number/link navigation, disabled final-page bounds, search reset, whole-row keyboard preview, independent Edit, and responsive containment at 320/390/768/1440px. Math-scroll evidence is in scratch/question-bank-pagination-review/math-scroll-fixed-desktop.png and math-scroll-fixed-mobile.png.

### [2026-10-19] Question-type badges, readable equations, and page-size Select
- Added cyan MCQ, neon MSQ and amber NAT badges with type-specific icons and readable labels; unknown legacy kinds stay neutral.
- Increased expanded-preview math to 24px and inline-math vertical padding to 12px. Browser inspection caught KaTeX's unlayered vendor stylesheet overriding the initial font utility; used a scoped important font-size override and verified the computed size.
- Replaced the native Per page menu with the existing shadcn Select primitives. Preserved size10/20/50, server pagination, URL filters and page1 reset.
- Targeted ESLint and TypeScript passed. Final browser checks verified three distinct type badge colors/icons, 24px math, complete fraction/solution bounds without vertical scrolling or page overflow at desktop/mobile, page-size menu bounds on mobile, all three size choices, numbered page links, aria-current and page reset from page2. No page errors captured.
- Evidence: scratch/question-bank-final-verification.log; screenshots in scratch/question-bank-pagination-review including question-type-colors.png, math-readable-desktop.png, math-readable-mobile.png, shadcn-per-page-mobile.png.


### [2026-10-19] Segmented question authoring redesign
- Audited the live new-question page. Replaced competing authoring/preset toolbars, uneven spacing and cramped split setup with one four-segment card: setup, prompt, answer/key, explanation. Added labeled shadcn Selects, optional collapsed explanation, clear Edit/Split/Preview controls and one mobile-aware sticky save footer.
- Paired bulk answer entry with rendered keyboard-operable key selection. Fixed stale options/keys after editing source text, single-key enforcement when switching from MSQ to MCQ, inline validation/focus, and honest numeric tolerance guidance. Preserved create/edit Server Actions and idempotency handling.
- Specialized frontend review fixed topic checkbox double toggling, separated weight/primary interactions, reset search on reopen and improved dialog bounds/labels/coverage copy. Parser review fixed blank option markers swallowing subsequent options; added three regression cases.
- Validation: targeted ESLint passed; TypeScript passed. Parser tests: 8 passed, 30 assertions (Bun also emitted an unrelated directory-access warning). Focused authenticated Playwright checks passed for blank templates, stale-key removal, topic mouse/keyboard/weight behavior, view changes retaining content, and 320/390/1479px containment. Real saves verified numeric zero and linked-topic persistence, MSQ multiple keys, Save & add another resetting/staying, and Save & return navigating to the bank. Removed exactly three isolated verification questions after checking persisted values.
- Mandatory npx tsx scripts/e2e-browser-test.ts completed all eight phases successfully. Existing font/image warnings remain. Evidence: scratch/new-question-verification.log, scratch/new-question-e2e.log and scratch/new-question-review/. Updated mock-tests-community-architecture.md with the authoring contract.


### [2026-10-19] Editable KaTeX, question image uploads and app-wide media plan
- Fixed explicit numeric dollar-delimited math being treated as currency. Shared parsing retains unclosed/escaped currency and ignores code. Added source ranges and editable ProseMirror normalization for loaded, typed, externally synced and mixed pasted equations, with preserved marks/cursor mapping and valid block/list structure. Editor math is 24px. Equation-only/image-only content survives validation and payload serialization.
- Added image file picker, required descriptions, HTTPS URL insertion and pending/error recovery. User explicitly authorized Supabase Storage beyond the prior DB/Auth-only restriction. Added private Storage upload action, 5 MiB/MIME/signature checks, bounded Sharp decode/re-encode, FileObject lifecycle and permission-checked durable image proxy. Sharp was promoted from the existing locked version to a direct dependency. Expected upload failures return safe structured errors for production UI; provider/server details are not exposed.
- Storage is not configured in this environment (server service key/private bucket missing), so live provider upload/download is not claimed. Browser checks verified missing-config recovery, SVG rejection and URL insertion. Cross-workspace cloning and abandoned-upload cleanup are documented follow-ups for the shared image layer.
- Fixed an existing question-save FK failure discovered in server logs. Option IDs are preserved. Attempted question content is protected because immutable question snapshots do not yet exist; semantically unchanged editor math serialization still saves and preserves original content, option IDs and grading configuration. Real unchanged-save persistence check passed.
- User requested app-wide Supabase image handling next. Saved app-image-handling-plan.md covering shared asset services, explicit usage references/permissions, reusable picker, clone independence, quotas/cleanup and migration; question-image-storage.md documents current setup and limits.
- Initial full E2E runs hit pending-publication/navigation timeouts while generated cache reduced free disk below 500 MB. Checkpointed the visible editor draft, restarted only this project's dev server and cleared its verified generated Turbopack cache, recovering about 1.5 GB. Increased the harness's cold-navigation timeout and action-completion wait without replacing assertions. Final verification results follow below.

- Final focused verification: TypeScript noEmit and targeted ESLint passed; 37 tests across five editor/validation/revision files passed. Authenticated browser checks passed for numeric/legacy/rendered math, editable atoms, equation-only validation, 390/768/1479px containment, file validation, structured missing-config recovery, HTTPS image insertion, and unknown image 404s. Real existing-question save preserved exact original stem/options/solution including option IDs. Evidence: scratch/math-image-browser-final.log, scratch/question-existing-save.log, scratch/math-image-typecheck-final.log, scratch/math-image-tests-final.log and scratch/math-image-review/.

- Release blocker found while verifying sharing: public paper landing inherited the authenticated `(app)` layout and redirected anonymous visitors to login. Moved only that page to `app/(public)` with optional claims/workspace context. Protected app layout was not weakened. Browser continuation verified public heading access, protected workspace and attempt redirects, and unknown-paper 404.
- Strengthened the E2E harness's sharing dialog selector and anonymous landing assertion. Broad runs passed creation, builder save, publishing, CBT and evaluated analysis, then encountered a development overlay/ambiguous dialog; the corrected sharing/public phases were verified separately. A further monolithic rerun was prevented by ENOSPC. Do not report a clean final monolithic suite pass for this change.
- Persistent dev cache filled disk again; disabled the documented optional Turbopack filesystem cache for development and cleared only its verified generated cache after stopping this project's server. Recovered roughly 1.8 GB; preserved the visible editor draft checkpoint. The dev server remains running. Final route types were regenerated with next typegen before typecheck.


### 2026-10-19 — Live private Supabase question-image storage

- Configured the existing Character Arc project through its authenticated Supabase dashboard: private `character-arc-question-images` bucket, 5 MiB ceiling, WebP-only objects. No SQL, RLS policies or Edge Functions added.
- Stored the existing server credential in ignored local environment configuration without logging it. Storage helper now prefers `SUPABASE_SECRET_KEY`, retaining the legacy service-role fallback. Hosting environment setup remains separate.
- Verified actual bucket settings through the SDK and actual frontend PNG upload → WebP → private owner read (200/no-store), anonymous rejection (404), persisted topic/image, and successful editor reopen/decoded image. The initial bank Edit-link locator timed out; direct persisted-question reopening passed. Removed only the exact isolated test question, FileObject and provider object, then confirmed provider deletion.
- Updated storage setup documentation and app-wide rollout plan. Full E2E and final static-check results follow below.

- Final checks: TypeScript `tsc --noEmit` and targeted ESLint passed. Mandated full E2E rerun passed login, paper creation, builder save, publish, CBT/calculator/answer entry, then failed at the 60-second analysis redirect while the submit modal remained `Submitting Exam...`. Sharing checks were not reached. This is a separate broad-workflow failure; live image storage checks passed. Evidence: `scratch/storage-setup/full-e2e.log` and `scratch/storage-setup/e2e/error-state.png`.

### 2026-10-20 — Keep local development artifacts out of Git

- Ignore the scratch directory (including screenshots and verification logs), root debug log, local agent teamwork directory, and teamwork checkpoint.
- Remove previously tracked scratch artifacts from the Git index while preserving all local files. Verification uses Git ignore and index checks; no application behavior changed.

### 2026-10-24 — Assessment library direction and management-first cards

- User clarified that this page manages created/community assessments and recent attempts; test-taking is secondary. Keep the assessment engine separate and bring contextual workflows into Exam Prep rather than duplicating papers. Saved community collections, separate discovery and unified progress rules remain planned work.
- Refactored the shared grid/list card into identity/publication/visibility, plain structural facts, and management segments. Drafts link to Edit assessment, published papers to Manage, and archived/view-only/community papers to View assessment. Taking/resuming a test is a secondary ghost action. Removed personal-best and cohort-score telemetry from paper cards.
- Added last-updated context and empty-draft guidance; distinguish unspecified metadata from missing syllabus relationships. Keep real share/eligible clone actions in a named header menu. Do not invent unsupported archive/duplicate mutations. Native links retain normal navigation semantics. Viewer and archived states suppress write commands; zero-question papers do not offer test-taking.
- Retained the preceding in-progress specialist dashboard groundwork (separate recent-attempt view, filter sheet, shared list/card behavior and mobile clearance). Documented current implementation versus the future library plan in assessment-dashboard-ux.md and the architecture reference.
- Validation: TypeScript noEmit and targeted card ESLint passed. Full mandated E2E passed authentication, creation, builder save, publication, CBT/calculator/answering, evaluated analysis, sharing and anonymous public access. Focused browser checks passed published/draft management links, secondary test action, share dialog, desktop list, unbroken-title containment and community cards. Light/dark screenshots at 320/390/768/1440px showed no page overflow and 44px card actions; no page errors captured. Evidence: scratch/assessment-card-*.log and scratch/assessment-card-management/.

### 2026-10-24 — Floating card labels and direct sharing

- Applied user feedback: publication/visibility labels float on the card edge; the paper title leads the content. Replaced the single-command overflow menu with a direct Share icon and eligible community Clone icon, retaining accessible names, tooltip titles and 44px targets.
- Updated the E2E sharing selector to use the direct Share control. Follow-up TypeScript and targeted ESLint passed; focused light/dark browser checks passed at 320/390/768/1440px, including direct share dialog, management navigation, list mode, long titles and community cards. No page errors or horizontal overflow. The full E2E pass above preceded this small presentation follow-up; it was not redundantly rerun.

### 2026-10-24 — Detail-only sharing and whole-card navigation

- User requested assessment type/status/visibility together and sharing only on the individual assessment page. Removed dashboard sharing state/dialog and card callback plumbing. Full E2E passed again with sharing accessed through Share & Distribute on the created paper's detail page.
- Followed the user-approved card layout: title/context first, structural metrics, then grouped type/status/visibility and update information. Removed redundant Manage/Edit/View buttons. A native stretched title link opens the overview from the whole card, including drafts; separate test/resume/clone controls sit above its hit area. There are no nested interactive controls or card click handlers. Keyboard focus uses a card-level ring.
- Focused browser verification passed whole-card body navigation, independent test-button hit targets, detail-page sharing, responsive grid/list and long-title containment. Light/dark checks passed at 320/390/768/1440px with no page overflow or page errors. Final TypeScript noEmit and targeted ESLint passed. Evidence remains in scratch/assessment-card-*.log and scratch/assessment-card-management/.

### 2026-10-24 — Readable list rows and contrasting test actions

- Rebuilt the shared card's list layout: title/context/type/status/visibility form the left identity group; questions/duration/marks have a dedicated 256px center column; update information and the action align right. Tablet uses two columns and a full-width action footer. Removed the shaded metrics column and prevented duration values from wrapping.
- Take test and Resume now use the filled semantic primary variant in both grid and list. Community Clone moved alongside footer actions to avoid overlapping list columns. Whole-card navigation and independent action hit areas are preserved.
- Validation: TypeScript noEmit and targeted ESLint passed. Focused Playwright checks passed light/dark grid at 320/390/768/1440px and list at 768/1024/1440px, with no horizontal overflow or page errors. Desktop rows measured 110px; tablet rows measured 171px. Test-button text contrast measured 16.97:1 in both themes; button-to-card surface contrast was 16.97:1 dark and 17.72:1 light. Existing whole-card navigation, action hit targets, detail-page sharing, long titles and community checks passed. Screenshots: scratch/assessment-card-management/list-{dark,light}-{768,1024,1440}.png; logs: scratch/assessment-card-*.log.

### 2026-10-25 — Confirmation footer corner polish

- Fixed the shared AlertDialogFooter background protruding beyond rounded popup corners by inheriting both bottom corner radii. Kept the popup overflow visible so keyboard focus outlines remain intact.
- Focused authenticated browser verification passed at 390px and 1440px: both footer corners match the popup's computed 26px radius, no horizontal overflow, Cancel closes the dialog, no assessment deleted. Targeted ESLint passed. Evidence: scratch/delete-dialog-corners.log and scratch/delete-dialog-corners-{390,1440}.png. This small styling correction did not require repeating the full exam E2E journey.

### 2026-10-25 — Assessment hover management and incomplete-record deletion

- Added top-right Rename/Delete icon controls with tooltips, hover/focus disclosure on desktop and persistent touch/mobile targets. Rename uses a labeled dialog; deletion requires explicit confirmation. Whole-card navigation and the independent test action remain intact. Adjusted toolbar positioning and title spacing to avoid overlap.
- Registered assessment.rename/delete through the existing manifest, executor and Server Action pipeline, including write context, agent permission, installation/type/workspace scope, optimistic revision and audit/idempotency. Rename preserves all assessment configuration. Delete archives the root Block and existing Assessment details while retaining questions and attempt history; active attempts prevent deletion. Synchronized the code registry without database schema or policy changes.
- Investigated the user's NOT_AVAILABLE delete error. Read-only diagnostics found five active assessment library Blocks without Assessment detail rows. The dashboard already falls back to draft for these records, but the initial management helper required an Assessment row. Resolve the scoped Block first and archive existing details only when present; reject mismatched detail workspaces. No automatic data repair or deletion of existing user papers.
- Regression verification: 14 targeted tests passed (35 assertions); manifest validation, targeted ESLint and TypeScript noEmit passed. Real Prisma transaction checks passed normal rename/delete, revision conflicts, active-attempt protection, retained questions/history and deletion of an incomplete Block; fixtures were rolled back. An actual authenticated browser confirm-delete of a newly created incomplete fixture passed: dialog closes, card remains absent after reload, Block is archived, no Assessment row is invented. Evidence: scratch/assessment-management-data.log and scratch/assessment-delete-regression-browser.log. Full E2E rerun passed login, creation, builder save, publication, CBT/calculator/answers, evaluated analysis, rename/restore, delete confirmation/cancel, sharing and public landing. Evidence: scratch/assessment-delete-e2e.log.

### 2026-10-25 — Assessment pagination and saved layout

- Added shared shadcn pagination to workspace and community views, 12 papers per page after existing filtering/sorting. Controls expose the result range/current page, respect page boundaries, and return focus to the results heading. Filter/search/sort changes reset paging; smaller result sets clamp the current page. Narrow screens keep 44px targets and a compact page-number set.
- Remember gallery/list per workspace in browser localStorage using useSyncExternalStore with a consistent gallery server snapshot and session fallback when storage is unavailable. My papers/Community share the preference; mobile displays cards without overwriting the desktop selection. No user data is saved with the preference.
- Shortened delete confirmation to the assessment identity and one sentence explaining removal and retained attempts/questions. Active-attempt deletion protection remains in the action and returns an error when applicable.
- Scope: presentation pagination of the existing bounded overview snapshot. The 50 workspace-paper/100 community-candidate query bounds and explanatory notices remain. This does not claim full server pagination or expose older records outside those bounds.
- Additional browser verification passed gallery/list switching with localStorage reads and writes explicitly denied; the session fallback remained usable.
- Validation: TypeScript noEmit and targeted ESLint passed. Authenticated browser checks passed next-page contents, 12 visible papers, search/reset back to page one, heading focus, gallery/list persistence after reload, shared community preference, concise confirmation, 390/768/1440px containment and 44px paging targets, with no page errors or assessment mutations. Evidence: scratch/assessment-pagination-browser.log and scratch/assessment-pagination-*.png. Full E2E passed creation, authoring, publishing, CBT, analysis, rename/restore, delete confirmation/cancel, sharing and public landing (scratch/assessment-pagination-e2e.log).

### 2026-10-25 — Pagination hydration correction

- Replaced PaginationLink's Base UI Button render-slot wrapper with a native anchor styled by shared buttonVariants. This removes the extra class-merging layer implicated in server/client className mismatch and retains native link semantics, current-page attributes, sizing and appearance. No hydration warning suppression or client-only pagination workaround.
- Strengthened the full E2E harness to collect and fail on hydration console errors; its prior pageerror-only checks could miss recoverable React attribute mismatches.
- Targeted verification passed exact server-rendered versus hydrated pagination class comparisons on authenticated hard reloads with saved gallery and list preferences, working next/previous links, and no hydration console errors/page errors. TypeScript noEmit and targeted pagination ESLint passed. Evidence: scratch/pagination-hydration-browser.log, scratch/pagination-hydration-typecheck.log and scratch/pagination-hydration-lint.log. Full E2E passed including the added hydration-console assertion (scratch/pagination-hydration-e2e.log).

### 2026-10-25 — Mobile assessment actions and paging labels

- Replaced redundant "N of N papers" in workspace/community headers with a plain paper count; filtered results show the matching count. Pagination retains the page range separately.
- Mobile writable cards now have one 44px vertical three-dot menu containing labeled Rename/Delete commands, using the existing shadcn DropdownMenu primitives and existing dialogs/action pipeline. Reserved title space beside the trigger; desktop retains direct hover/focus icons. Destructive styling uses semantic tokens.
- Assessment pagination keeps Prev/Next text visible on mobile and shows only the current page number between them to fit 320px screens. Desktop retains the fuller numbered navigation. Added an opt-in mobile-label prop to shared paging controls, preserving other pages' behavior.
- Focused authenticated browser checks passed at 320/390/607px for menu/dialog opening and cancellation, title clearance, targets, paging labels/navigation and containment. Desktop direct actions and hard reload passed with no hydration console or page errors. No existing assessments changed. Targeted ESLint passed. The initial concurrent TypeScript process hit an environment memory failure; isolated TypeScript noEmit retry passed. Evidence: scratch/assessment-mobile-polish-*.log and screenshots.

### 2026-10-25 — Direct desktop assessment filters

- Exposed labeled Paper type, Status and Sort by fields in a three-column row on desktop (lg/1024px+), below search and layout controls. Community substitutes Subject scope and its own sorting choices. Hid the sheet trigger on desktop while retaining the mobile/tablet sheet.
- Both presentations reuse the same FilterSelect field definition and existing filter state, preserving search, pagination resets and reset behavior. No repository, data contract, permissions or persistence changes.
- TypeScript noEmit and targeted ESLint passed. Authenticated browser checks passed desktop filtering/sorting/reset at 1024/1440px, community scope/sort controls, retained sheet behavior at 390/768px, containment and hard reload without hydration console/page errors. No assessments changed. Evidence: scratch/assessment-desktop-filters-{browser,typecheck,lint}.log and desktop screenshots. Focused browser verification was appropriate for this presentation-only follow-up; the preceding hydration-aware full E2E pass remains recorded above.

### 2026-10-25 — Compact assessment toolbar refinement

- Replaced the oversized two-row desktop toolbar with one aligned proportional grid: search, paper type, status/scope, sorting and view toggle. Search gets the most space; visible field labels align above consistent 44px controls, and selects use 8px corners with contained/truncated values. Kept existing filters, reset behavior and mobile/tablet sheet.
- Focused browser checks passed at 1024/1440px for filtering/sorting/reset and at 390/768px for the retained sheet; community controls and hard reload passed without hydration/page errors or overflow. Inspected updated desktop screenshots. Targeted ESLint and TypeScript noEmit passed. Evidence: scratch/assessment-desktop-filters-*.log and screenshots. No assessment data changed.

### 2026-10-25 — Community-specific assessment cards

- Specialized the shared card's community presentation around discovery rather than workspace management: retain structural exam facts, show known paper type, total attempts, publisher/workspace attribution and publication date. Removed redundant Community/Public badges, generic Assessment type fallback and missing-taxonomy placeholder text. Use available taxonomy or summary without inferring metadata from the title.
- Replaced the unlabeled clone icon with a 44px "Copy paper" button and in-place Copying state, explicitly described as copying to the workspace. Kept the existing clone action/permissions, with copying-disabled publisher state and no copy command for workspace viewers. Aligned success/error fallback copy. The full card still opens public details; the copy command retains an independent hit area.
- Retained the workspace management variant and shared grid/list component. Narrow community footers wrap so publisher attribution and complete dates fit beside/above the action. No repository, schema, scoring or distribution contracts changed; no ratings or trust assertions invented.
- Validation: TypeScript noEmit and targeted ESLint passed. Focused authenticated browser checks passed community metadata, publisher/date, copy-command hit area, public card navigation, light/dark grids at 320/390/768/1440px, lists at 768/1024/1440px, workspace metadata retention, and reload without hydration/page errors. No existing papers copied or changed by the focused checks. Evidence: scratch/community-assessment-browser.log and screenshots. Full assessment E2E passed creation, authoring, publishing, CBT, analysis, management, sharing and anonymous public landing, including the hydration-console assertion (scratch/community-assessment-e2e.log).

### 2026-10-25 — Complete personal attempt history and chronological list polish

- Replaced the Attempts tab's five-item snapshot with getAttemptHistoryAction: verify claims, workspace membership and active installation, then count/page attempts scoped to the verified workspace and user. Include every status and retained attempts on archived papers. Count and bounded ten-row query share RepeatableRead; order is startedAt descending then ID descending. Invalid/nonpositive pages default to one and oversized pages clamp to the last page. No data writes, SQL/RPC, schema or registry changes.
- Added URL-based attemptPage navigation, actual paging hrefs, pending status, boundary guards and focus return. Tabs now derive from the URL and use router navigation so reload and Back/Forward reflect the selected history page. Kept five recent attempts separately for existing banner/card continuation.
- Refined the list following user feedback: group each page by fixed-zone calendar date, show per-attempt start times, align numeric results and review actions, add subtle row hover/focus feedback, and stack rows on mobile. Review names include full timestamps; native links retain semantics. Submitted results await evaluation; abandoned attempts say Not completed. Preserved actual score denominators/percentages and permission-checked resume controls.
- Validation: focused read-only authenticated browser checks compared all 21 existing personal attempts against database ordering across three pages, with no duplicates/gaps; verified reload, invalid/high page bounds, tab changes, review navigation and 320/390/768/1440px containment without hydration/page errors. TypeScript noEmit and targeted ESLint passed. Evidence: scratch/attempt-history-{browser,typecheck,lint}.log and screenshots. Full E2E passed creation, authoring, publishing, CBT, evaluated analysis, management, sharing and anonymous public landing, including hydration-console assertions (scratch/attempt-history-e2e.log).

### 2026-10-25 — Assessment creation UX audit and plan (no implementation)

- Reviewed the creation route, shared fields, rich editor, create action/handler and builder semantics using Character Arc guidance and Web Interface Guidelines. Confirmed this action creates a DRAFT and opens question authoring; Blueprint terminology and the four-stage compulsory-looking stepper misrepresent that flow.
- Read-only authenticated browser audit covered 320/390/607/768/1024/1440px, invalid Ctrl+Enter, conflicting benchmarks, editor labeling and long exam/subject labels. At 390px the creation command begins around 2545px down the document; the readiness badge persists during a benchmark conflict; blank-title shortcut leaves focus on duration without field invalid state; paper format displays the raw enum; instructions has no named textbox and its label does not focus the editor. No horizontal document overflow, hydration errors or page errors observed. No create action POST was sent and no assessment was created.
- Saved the prioritized findings, proposed focused draft-creation form, reachable action footer, optional disclosures, validation/accessibility work and acceptance checks in assessment-creation-ux-plan.md. Application code remains unchanged. Evidence: scratch/new-assessment-audit.log and screenshots. Full mutation E2E was intentionally not run for this analysis-only request.

### 2026-10-25 — Assessment creation page refactor

- Implemented the approved creation audit: compact Create assessment header and return link; segmented Basic details/Test settings; optional instructions and score benchmarks; one reachable sticky Create draft/Cancel bar above mobile navigation. Removed the repeated preview, misleading Blueprint terminology and compulsory-looking workflow stepper. Main controls are 44px, use semantic tokens and stack on mobile without autofocus.
- Added consistent inline validation and first-error focus for button and form-scoped Ctrl/Cmd+Enter submission, including automatic disclosure expansion. Aligned title/timing/marks precision and stored instructions limits with the action. Named and described the actual rich-editing textbox, retained instructions through disclosure changes, and used one calculator label/switch interaction. A synchronous request lock prevents double creation while pending.
- Kept the existing Server Action, Prisma/tool pipeline, authorization, idempotency and DRAFT/editor flow. Shared builder settings were not refactored; rich-editor accessibility props are additive. No schema or data-contract changes.
- Focused browser checks passed all six widths (320/390/607/768/1024/1440px) in light/dark themes, action reachability, containment, validation/focus, keyboard submission, editor labeling, disclosure retention and calculator interactions without hydration/page errors. Real-save verification confirmed all metadata, instructions, marks, benchmarks and calculator persistence, DRAFT status and builder redirect; two synchronous submits produced one request and one assessment. Archived only that isolated verification draft. TypeScript noEmit, targeted ESLint and source formatting checks passed. Evidence: scratch/assessment-create-{browser,save,typecheck,lint}.log and screenshots.
- Initial concurrent browser runs hit local resource/server failures; verification was rerun sequentially. Corrected a screenshot-induced caret-style hydration false positive by waiting for hydration and preserving caret styles. Physical phone keyboard behavior still needs device QA.
- Full required assessment E2E passed creation, builder authoring/save, publishing, CBT calculator/answers/submission, evaluated analysis, rename/restore, delete cancellation, sharing settings and anonymous public landing, with no hydration-console failure (scratch/assessment-create-e2e.log). Updated the suite's creation selector to Create draft and aligned anonymous navigation timeout with its existing authenticated timeout for slow local development builds.

### 2026-10-25 — Creation page width and navigation feedback

- Matched the new assessment page to the dashboard/detail max-w-6xl container and removed the redundant in-content Back to assessments link. App-bar breadcrumbs and footer Cancel navigation remain.
- Targeted lint/formatting and read-only responsive browser checks passed at 320/390/607/768/1024/1440px in both themes, including reachable actions, validation and no overflow or hydration/page errors. No assessment data changed. Evidence: scratch/assessment-create-width-{lint,browser}.log. This layout-only follow-up reused focused browser checks; the preceding full workflow pass remains recorded above.

### 2026-10-25 — Generic assessment creation copy

- Removed named exam/subject examples from title, exam label and subjects placeholders; replaced paper-specific helper wording with assessment terminology. Field meanings and saved values remain unchanged.
- Verified the creation source contains no JEE Advanced, Physics or Chemistry examples. This copy-only adjustment does not change form behavior or require new browser tests.

### 2026-10-25 — Assessment settings sheet and application scrollbars

- Removed the nested card border/background/shadow/radius around BlueprintFormFields inside the builder sheet, reclaiming its outer padding. Renamed the sheet Assessment settings. Header and 44px Done footer stay fixed while only the middle form body scrolls; Done still closes and Save changes still persists. No field/data contracts changed.
- Added app-wide native scrollbar styling using muted-foreground-derived thumbs, transparent tracks, rounded 6px visible thumbs within 10px gutters, and hover feedback. Standard thin scrollbars provide the non-WebKit fallback; forced-colors uses system colors. Shared ScrollArea uses matching neutral thumbs. Removed separate hardcoded CBT scrollbar palettes so local theme tokens apply consistently. Hidden-scrollbar utility and native keyboard/touch/wheel behavior remain intact.
- Read-only browser checks passed at 320/390/768/1440px in light/dark themes for sheet containment, removed card surface, expanded input space, fixed header/footer, scrolling to final controls, themed scrollbar geometry, forced-colors fallback, select interaction and reload without hydration/page errors. Closing without edits left the assessment Saved. Evidence: scratch/settings-scrollbar-browser.log and screenshots. TypeScript noEmit and lint on BlueprintFormFields/ScrollArea passed. Builder-wide lint reports the same pre-existing render-time ref assignment error and four warnings as HEAD (baseline compared); this change does not introduce them.
- Restarted only the verified workspace Next dev processes after finding stale compiled global CSS. Updated E2E screenshots to preserve caret styles, avoiding screenshot-created DOM attributes before hydration. The initial full-suite attempt was interrupted and encountered a temporary Prisma transaction-start timeout; subsequent full-suite result recorded below.
- Full required E2E rerun passed draft creation, builder authoring/save, publication, CBT calculator/answers/submission, evaluated analysis, rename/restore, delete cancellation, sharing settings and anonymous public landing, with no hydration assertion failure. Evidence: scratch/settings-scrollbar-e2e.log. Existing GATE CSIT draft was not altered by verification; the full suite used its own assessment fixture.

### 2026-10-25 — Remove visible settings-sheet header

- Removed the visible Assessment settings header/description and divider, so Paper Details starts at the sheet's normal section inset. Kept screen-reader-only SheetTitle/SheetDescription for the dialog's accessible name and description. Reserved space in the first section heading for the existing close control; fixed Done footer and form scrolling remain.
- TypeScript noEmit passed. Read-only browser checks passed at 320/390/768/1440px in both themes: named dialog, hidden title geometry, first section 20–28px from the top, close-control clearance, no horizontal overflow, reachable Done and reopening/closing without edits. No hydration/page errors or assessment writes. Evidence: scratch/settings-header-{typecheck,browser}.log and screenshots. Focused checks cover this presentation-only follow-up; the preceding full E2E pass remains recorded above.

### 2026-10-25 — Assessment builder UX audit and plan (no implementation)

- Reviewed edit route, builder assembly/save/publish flow, settings, bank query/picker, populated questions and student preview with product design guidance and Web Interface Guidelines. Saved detailed evidence, prioritized findings, proposed question-first structure, implementation sequence and acceptance checks in assessment-builder-ux-plan.md; linked it from README.
- Browser audit covered the existing empty GATE CSIT draft at 320/390/607/768/1024/1440px and an existing populated fixture at 390/768/1440px. Confirmed fixed editing actions overlap beneath app navigation (z20 vs z40), tablet duplicate controls, Questions heading around y990 desktop/y1330 at320px, small touch targets and unlabeled bank controls. No horizontal document overflow observed at those widths. Source review confirms Publish paper also creates an attempt, readiness depends only on question count, and builder bank loading is capped at200 before client filtering.
- A separate local-only unsaved-title probe confirmed header New question navigates without a warning or fromAssessmentId and sent zero Server Action POSTs. No assessment/question/attempt was saved, published, created or removed. Main audit's final semantic-link lookup timed out; the separate probe used its actual anchor. Screenshots/logs: scratch/builder-audit-* and scratch/builder-navigation-audit.log. Live audit used light mode; supplied dark screenshot informed hierarchy review. Dual-theme/zoom/large-bank/device QA is specified for implementation, not claimed as completed. No mutation E2E run for this analysis-only request.

### 2026-10-25 — Implement question-first assessment builder

- Replaced generic Blueprint header, KPI tiles, repeated metadata card and separate empty sections dashboard with actual assessment identity, compact status/assembly facts and a question-first roster. Sections group their real questions; identifiers are hidden in normal views and advanced-only in the section dialog. Desktop editing commands stay with a compact sticky header. One mobile/tablet Add questions/Save bar respects bottom navigation and safe areas, with no tablet duplication.
- Split reviewed publication from explicit confirmed Test run. Publish saves and publishes in place without changing sharing or creating an attempt. Added dirty-link and browser Back choices (Stay/Discard/Save and continue), native reload/exit protection, and assessment context in all builder question creation/edit return flows.
- Added field-level metadata/decimal/allocation validation, first-error focus and automatic sheet/row expansion. Readiness review shows actual blockers and advisory target-mark mismatches. Settings now align with creation: readable types, 200-character title, raw stored instructions limit, named/described rich textbox, labeled calculator and 44px controls. Metadata and roster still use their existing separate strict actions; acknowledged revisions are tracked immediately, local edits survive failures and partial saves are explained. Removed render-time save ref mutation and replaced the section dialog's reset effect with a mounted form lifecycle.
- Added authorized getBuilderQuestionBankAction, reusing getQuestionBankPage for bounded 20-item server-filtered pages and an optional supported-kind restriction. Removed eager first-200 bank serialization from edit route. No SQL/RPC, schema, registry sync, scoring semantics or permission widening. Shared-question and started-attempt protections remain in existing actions. Rich preview uses formatted instructions/readable section titles; long rosters defer offscreen rendering.
- Verification: TypeScript noEmit, targeted ESLint/formatting and three focused validation tests (16 assertions) passed. Read-only responsive checks passed 320/390/607/768/1024/1440px in both themes for first-screen question assembly, a single reachable Save, no overflow/overlap, named server bank search, invalid-field focus, Back/Stay/Discard and context. Populated/section probes passed narrow menus, expanded rows, preview, advanced key recovery, section reset/edit initialization, edit-question return navigation, 200-character titles, CSS 200% zoom containment and reload cancellation. No existing assessment was saved by these probes. Evidence: scratch/builder-refactor-{browser,typecheck,lint}.log, builder-populated-browser.log, builder-sections-browser.log and builder-validation-tests.log.
- Full required E2E passed on the completed implementation: Save and continue persisted metadata/context; builder assembly saved; publication stayed in place with zero database attempts; explicit Test run created exactly one; calculator/answers/submission, analysis, rename/restore, delete cancellation, sharing and anonymous public landing passed without hydration assertion failures (scratch/builder-refactor-e2e.log). Controlled second-action failure additionally verified partial-save feedback, retained edits and retry at the updated revision; the E2E fixture's temporary title was restored (scratch/builder-save-retry.log).
- Initial compiler attempts exhausted host memory. Paused only the verified workspace Next processes for compilation, then restored the dev server; final static checks passed. Physical-device keyboard/safe-area QA and live 65-question/>200-bank fixture coverage remain unperformed; bounded queries and offscreen row rendering are implemented, without seeding bulk fixtures into the user's workspace.

### 2026-10-29 — Assessment loading and draft navigation follow-up

- Updated shared route/tab skeletons to match current header, toolbar, gallery/list and chronological attempts layouts. Tab navigation uses a transition separate from community copying, selects the requested tab immediately and preserves remembered view mode; loading is decorative, busy/announced and respects reduced motion.
- Writable workspace drafts now open the builder through both the full-card link and Edit test action. Published papers retain overview/Take test behavior; viewer permissions remain unchanged.
- Completed prior focused Playwright verification: delayed tab navigation, rapid switching, remembered list, reduced motion, actual route fallback at 320/390/768/1440px and draft gallery/list/mobile links. TypeScript, targeted lint/formatting and diff checks passed. No assessments or attempts were changed by these checks. Evidence: scratch/assessment-skeleton-browser.log, assessment-loading-inspect.log, draft-card-navigation-browser.log and corresponding static logs/screenshots.

### 2026-10-29 — App question presentation audit and selected-row polish

- Removed the builder question's selected white left stripe; retained muted selection background and keyboard focus styling. Focused read-only Playwright checks passed 390/768/1440px in light/dark, zero left border/overflow, and expand/collapse without page errors or writes. Targeted ESLint passed; evidence: scratch/question-row-browser.log, question-row-lint.log and question-row screenshots. No full mutation E2E rerun for the one-class removal and documentation-only audit.
- Inventoried author preview, builder preview/roster, bank/picker, assessment-detail roster, review and heatmap snippets. Recorded duplicated response/metadata/answer rendering, disclosure/workflow findings, typed adapters, authorization boundaries, staged migration and acceptance checks in question-presentation-plan.md; linked from README. This is a plan, not an implemented shared-component migration.
- Explicit user clarification: actual assessment-taking TCS iON design and the in-exam paper dialog remain unchanged and excluded from the planned reusable app question components.

### 2026-10-29 — Implement shared app question cards and review-focused summaries

- Implemented the approved question presentation plan using the Character Arc design system and Vercel React guidance. Added presentation-only DTOs, a shared QuestionCard frame/disclosure/actions/footer, QuestionView content/metadata/choices/solutions, one AuthorQuestionPreview and a review-specific QuestionReviewSummary. Migrated question bank, builder roster/student preview, picker, form preview/option content, assessment-detail roster, analysis review and heatmap snippets. The actual TCS iON player and in-exam paper dialog have zero file changes.
- User clarified that reuse must deliver visual familiarity and serve each task. Unified the surrounding card frame as well as inner content. Bank cards show topics/reuse/date/Edit; builder cards retain allocation and management; collapsed review now identifies the question with a rich excerpt, explicit outcome, earned/available marks, recorded time and response/accepted-answer comparison. Expanded review avoids repeated metadata and shows full options/explanation. Native disclosure buttons and separate action targets support keyboard use; builder management has tooltips/mobile menu labels, shared-bank content guidance and focus recovery after removal.
- Both former interactive previews now share native radio/checkbox and typed-answer controls, with explicit solution reveal and reset. A memoized content identity key resets practice state without an effect; an indexed topic map and stable review-number map avoid repeated lookups and incorrect question-number search after filtering. Shared display components perform no fetches, navigation, scoring or writes; callers retain authorization. Read-only rendering does not infer solution permission from source DTO fields. Numeric zero, legacy written-answer display, incomplete drafts, rich math/code and non-color answer labels are covered.
- Removed obsolete question-preview.tsx, unused dashboard-metrics-strip.tsx, unused dashboard/index.ts and dead stats/metrics props; converted the dashboard to direct imports. Removed duplicate StudentQuestionCard JSX and obsolete helper/import/style code. Preserved other existing dirty worktree changes and all question/assessment data during focused checks.
- Found and fixed analysis overflow at mobile/tablet: constrained title width, wrapped header/benchmark controls and added min-w-0 at sidebar/workspace/analysis content boundaries. Tables retain their own scroller. Responsive checks wait for sidebar transitions to settle; no clipping workaround or application delay was introduced.
- Verification passed: final TypeScript noEmit, targeted ESLint with no warnings, formatting and diff checks; eight presentation regression tests (33 assertions); focused read-only Playwright checks of builder disclosure, bank and form preview, the user's GATE DA analysis route, 320/390/768/1440px containment, all five question-display kinds, native response controls, explicit reveal/reset/identity reset, numeric zero and no hydration/page errors. Light/dark isolated rich-content fixtures passed at four widths. Actual analysis/bank screenshots were inspected.
- Required final full E2E passed on the completed frame: creation, save/assembly, publish without attempt creation, explicit test run, calculator/answers/submission, analysis, rename/restore, delete cancellation, sharing and anonymous public landing. The suite creates named test fixtures; focused checks did not save the user's existing assessments/questions. One intermediate full rerun timed out waiting for save during development-server/HMR instability; a transient connection refusal was also observed. The server subsequently responded normally and the stable final full run passed. Evidence: scratch/shared-question-e2e-final.log, shared-question-browser.log, shared-question-tests.log, shared-question-typecheck.log, shared-question-lint.log, shared-question-format-check.log and screenshots. Physical-device, assistive-technology and bulk-data testing were not performed.
- Updated question-presentation-plan.md and mock-tests-community-architecture.md with the implementation, explicit exam exclusion, cleanup, usage requirements and verification. Optional move-to-position, Undo and long-roster filters remain future work.

### 2026-10-29 — Application-wide component reuse audit

- Indexed 459 source files and reviewed production import reachability, similarity candidates and caller responsibilities across tools, navigation, forms, settings, auth, editors and skeletons. Documented prioritized consolidation, partial-sharing and keep-separate decisions in component-reuse-audit.md; linked from README. No runtime components were changed or deleted for this audit.
- Identified 17 non-primitive component files with no production import path (approximately 3,347 source lines), mainly superseded Exam Prep tests/settings/syllabus and Mock Tests detail/heatmap branches. These are reference-verified cleanup candidates, not a bundle-savings claim. Noted explicitly that the previously migrated QuestionPaperRoster is not mounted by the live assessment detail page.
- Recommended sharing assessment field sections, pagination presentation, labeled filter selects, settings layout, attempt display parts and pure tool/navigation/date/math helpers. Preserved separate domain controllers, manual records versus CBT attempts, content-format editors, route skeletons, thin scope/DnD wrappers and the TCS iON player.
- Read-only browser probes successfully captured 17 authenticated routes at 1440/390px plus three auth screens. Successful authenticated routes returned 200, had no recorded page-error events and no measured document-width overflow. Base populated subject succeeded on retry; its test-stage deep link timed out. Arc detail/edit lacked a fixture. A later settings/dialog pass failed authentication, so those findings remain source-based. Screenshot instrumentation and blocked-service-worker warnings prevent claiming a clean console/hydration suite. No domain forms submitted or live exam started; full mutation E2E not rerun for documentation-only audit. Evidence: scratch/component-audit-inventory.json, component-audit-browser-complete.json, component-audit-dialogs.log and screenshots.

### 2026-10-29 — Implement approved component consolidation and obsolete-file cleanup

- Rechecked production imports and removed the 17 obsolete business components identified by the audit: old breadcrumbs/sidebar navigation, Exam Prep countdown/settings/chapter/syllabus/test branches and dormant Mock Tests detail/heatmap components. Removed the unused RecommendationsSkeleton export/body. The updated source graph reports no unreachable non-primitive, non-test component files; retained the UI primitive toolkit. Preserved unrelated existing uncommitted changes.
- Shared assessment title/labels/timing/calculator/instructions/benchmark fields, typed values/errors and normalization/validation. NewAssessmentForm and BlueprintFormFields retain separate layouts and create/edit controllers; builder normalization and focusable issue IDs use the same contract. Taxonomy constants are independent of form UI. Rich-editor loading skeletons moved to a leaf module so placeholders no longer statically import Tiptap.
- Consolidated pagination presentation/page windows and labeled filter selects across library/history/bank, preserving local versus URL paging, search parameters, pending status and post-data focus timing. Disabled controls also block modified clicks. Shared settings content/header/navigation/body/panel/footer among global, exam and subject forms, with mobile scrolling, visible focus, 44px navigation/actions and no nested main landmark. Domain schemas/actions/agent-access confirmations remain separate.
- Shared attempt status/result/action presentation across workspace history, paper history and subject-linked assessments. Explicit IST timestamps avoid server/client and cross-surface drift; zero and pending results remain distinct. Kept scheduled plans/manual external results separate. Moved tool icon/category metadata out of card implementations; all navigation/app consumers import the leaf helper. Sidebar/mobile share destination and current-route workspace resolution, with path-boundary/multi-membership regression coverage. Reused canonical date parsing and one bounded KaTeX rendering cache; preserved distinct Markdown/HTML editors and TCS iON player.
- Reassessed optional universal grouped-list/progress abstractions and retained existing domain composition: they would add configuration without consolidating a duplicated responsibility. Dashboard activity badges retain their task-specific metadata rather than being forced into the catalog contract. Updated component-reuse-audit.md with implementation status/intentional separations and mock-tests-community-architecture.md with live presentation boundaries and corrected dormant roster history.
- Final verification passed: TypeScript noEmit, targeted ESLint without warnings, formatting check and diff whitespace checks; 50 focused tests/118 assertions across metadata, builder, question rendering, navigation/pagination, dates and math. Full required Playwright E2E passed creation, Save and continue, assembly/save, publication with zero attempts, explicit test run, calculator/answers/submission, analysis, rename/restore, delete cancellation, sharing and anonymous landing. The suite creates named test fixtures; focused UI probes did not save existing assessments, exams or subjects.
- Final focused Playwright passed 64 visual containment checks: creation, assessment sheet, library, attempts, bank and exam/subject/global settings at 320/390/768/1440px in light/dark. Verified invalid-field focus, candidate editor label, paging all three lists, delayed attempt paging/loading/disabled modified-click behavior, post-data heading focus, settings navigation and Escape closure. Recorded zero page errors/hydration mismatches and inspected representative screenshots. Physical-device/assistive-technology checks and a production build were not performed.
- Verification initially encountered a stopped server, cold-route timeouts and host paging-file/memory exhaustion during parallel browser/compiler work. Ran final browser checks sequentially; standardized E2E route-navigation budgets at 120s without weakening assertions. Temporarily stopped only the verified task-started dev-server tree for the final compiler/lint pass. Restoration detected another workspace server already running on port 3000; confirmed its login route returned HTTP 200. Failed/interrupted E2E retries may leave named test fixtures/attempts. Existing image/font preload and pg deprecation warnings remain outside this refactor.
- Evidence: scratch/component-reuse-{typecheck,lint,format-check,tests,e2e-final,browser-final,scan}.log, component-reuse-browser.json, component-reuse-dialogs.log and component-reuse screenshots. Scratch evidence remains ignored/local.

### 2026-10-29 — Builder header scrolling feedback

- Removed desktop sticky positioning/top offset/overlay backdrop and sticky-only padding from the assessment builder identity/action header. It now scrolls in normal document flow at every breakpoint; the narrow-screen action bar retains its independent behavior. Updated assessment-builder-ux-plan.md.
- Read-only Playwright verified computed position static and the header moving upward by the document's scroll distance at 390/768/1440px with an expanded question, no document-width overflow or page errors. Targeted builder lint passed. No assessment data saved and no full mutation E2E rerun for this class-only follow-up. Evidence: scratch/builder-header-scroll.log, builder-header-lint.log and screenshots.

### 2026-10-29 — Rounded dialog clipping correction

- Fixed the actual shared DialogContent boundary: full-bleed footer backgrounds used negative margins but the popup did not clip them to its rounded outline. Added overflow-hidden to the popup instead of repeating corner patches in individual footers. Added a viewport-height cap and explicit vertical scrolling to SectionDialog so expanded forms stay reachable on small screens; existing full-screen/custom dialog dimensions remain caller-owned.
- Read-only Playwright passed eight light/dark cases at 320/390/768/1440px with a 700px viewport, including a tall expanded section form: popup/footer remained inside viewport, footer did not paint/hit-test through rounded corners and no document-width overflow occurred. Confirmed a nested Select portal in exam settings remained visible/clickable and Escape closed both menu/dialog. No data saved or page errors. Targeted lint and formatting passed; no full mutation-suite rerun for these style-only follow-ups. Evidence: scratch/dialog-corner-check.log, dialog-corner-lint.log, dialog-corner-format.log and screenshots.

### 2026-10-29 — Add questions sheet UX/responsiveness review

- Reviewed picker/caller/shared question presentation, QueryProvider, Sheet, authorized bank action and repository against intended author selection workflow, Character Arc rules and current Web Interface Guidelines. Recorded prioritized findings, caching versus UI-state/memoization distinctions, progressive loading, preview, selection, accessibility, lean data projection and phased acceptance checks in builder-question-picker-ux-plan.md; linked from README. Picker behavior was not changed by this review.
- Read-only browser probe covered 1440x902, 768x1024, 390x844, 320x640, 390x480 and 844x390. Confirmed a short-height failure: landscape results region only 16px, footer bottom y483 below viewport390; short portrait left 73px of results. No measured horizontal document overflow or page errors. Reopen made one further request after debounce and reset list scroll400 to0, while search text survived. Delayed search showed old cards/loading text, aria-busy and no skeleton; no preview controls. Initial focus was the search input. No questions/sections added or saved.
- Recommended existing TanStack Query caching (provider already has60s freshness), scoped normalized query keys/invalidation, same-query scroll restoration, new-query skeletons, compact/short-height-safe controls/footer, shared question disclosure/topic context and later optional batch selection. React.memo alone cannot solve network/state/scroll behavior. Manual physical-keyboard behavior and real multi-page results remain untested; fixture had11 matches and no section selector. Full mutation E2E not rerun for audit documentation. Evidence: scratch/picker-ux-audit.{ts,json,log}, picker-audit-*.png.

### 2026-10-29 — Implement Add questions picker and builder feedback

- Implemented the approved picker workflow using the shared question presentation, native selection, explicit read-only preview/answer-key reveal, topics, single/batch Add and already-added protection. Selection survives filters/pages/close; parent merges once into a valid target section without saving. Create question retains Save/Discard/Stay protection. Compact header/footer and one scrollable body keep results and commands reachable in short portrait/landscape windows; secondary filters collapse at narrow widths and single-page pagination is omitted.
- Reused QueryProvider/TanStack Query with viewer/workspace/normalized-filter/page data keys, 60-second freshness and 5-minute inactive retention. Assessment-scoped UI/selection memory retains filters, scroll, disclosure and selections for 30 minutes away, including SPA creation/back navigation. No question/answer data is persisted to browser storage. Portal attach/data-commit scroll restoration and title initial focus avoid search autofocus resetting the restored position. Search alone is debounced; stale refresh retains cards with Retry, while first/new-query loading uses decorative reduced-motion-aware skeletons. Successful question saves invalidate the workspace bank prefix.
- Added an internal lean builder-bank projection: one matching count plus bounded rows instead of five dashboard counts; default bank statistics, supported kinds, ordering, page size, workspace authorization and Prisma access remain unchanged. Added pure query-key isolation/invalidation tests. Builder now shows a readable 32px publication pill beside its title, separates save/revision information, moves question guidance before the roster and uses Edit details wording. Shared Sheet overlay is transparent blur with semantic popover/80 shell; ordinary dialog overlays retain their existing behavior.
- Focused Playwright passed cache/reopen-without-fetch, restored scroll400, four loading skeletons, preview/key reveal, search limit/debounce/races/empty/reset, failure/Retry, pending selection across controlled multi-page responses, no duplicate additions and local-only batch changes. A separate state probe passed section targeting, create-navigation protection, SPA cache restoration and stale refresh failure retaining cards. Twelve theme/viewport checks covered 320×640,390×844,390×480,768×1024,844×390 and1440×902 in light/dark with footer containment and no document overflow. Landscape results improved from16px to182px; short portrait from73px to332px. Recorded no page/hydration errors. Multi-page testing used authorized rows with controlled result metadata, not database seeding; physical-device/IME testing remains outstanding.
- Required full Playwright E2E passed create, guarded navigation/save/assembly, publication without attempt creation, explicit test run, calculator/answers/submission, analysis, rename/restore, delete cancellation, sharing and anonymous public landing. Typecheck and targeted lint passed before the subsequent viewport-policy change; 21 focused tests/84 assertions passed. Clean restart resolved a transient HMR QueryProvider error without an extra provider workaround. Existing assessments/questions were not saved by focused probes; the full suite creates test fixtures. Updated picker plan, builder plan, architecture and color context. Evidence: scratch/picker-implementation-{browser-final,e2e,tests,typecheck,lint}.log, picker-state-browser.log and responsive screenshots.

### 2026-10-29 — Restrict live assessment taking to larger viewports

- Implemented the user's explicit phone/small-screen restriction for live CBT while retaining mobile authoring, library/community browsing, history and analysis. Shared policy requires1024×600 CSS pixels in both dimensions, with media-query subscription and hydration-safe unknown state. Initial768px visual QA showed clipped exam metadata/footer controls;1024px landscape tablet is the supported minimum. This is viewport capability, not device-name detection or a server authorization boundary.
- Ordinary Start checks before createAttemptAction; builder Test run checks before review and again before any save/start work. Unsupported screens receive a concise explanation without creating an attempt or saving changes. Canonical attempt routes retain their authorized fetch and completed-result redirect. Direct/resume small-screen visits render recovery guidance with a native link and accessible heading focus, without mounting the live player.
- Once entered, an active player remains mounted but hidden/inert on resize. Answers and absolute deadline survive; timed attempts continue counting down and can expire normally. Global shortcuts are disabled. All exam portals unmount immediately outside the allowed viewport rather than retaining clickable exit animations; their parent state is preserved on restoration. Untimed attempts receive appropriate wording. TCS iON question styling, answer persistence, grading, database schema and tool/agent contracts remain unchanged.
- Added threshold/invalid-measurement tests; combined focused tests passed25 tests/99 assertions. Extended the permanent full E2E suite with phone Test run/zero-created-attempt assertions, preserved answers/blocked shortcuts across resize and calculator gating. Replaced its stale calculator-ID selector with the actual accessible switch and asserted enabled state, so calculator coverage is exercised. Added a network-idle hydration wait after its question-form/back navigation before opening the section dialog.
- Required full E2E passed creation, guarded navigation/save/assembly, publication without attempts, phone blocking, explicit supported test run, calculator/resize/answers/submission, analysis, rename/restore, delete cancellation, sharing and anonymous public landing. Evidence: scratch/attempt-display-e2e-final.log. One earlier run clicked the server-rendered builder before hydration; the final run passed after the readiness wait. Host memory pressure required sequential browser/compiler runs and restarting the verified workspace development server with browser-accessible networking. Existing font/image warnings remain outside this change. Focused interrupted checks created only test-fixture attempts, which were subsequently submitted through the UI.
- Final focused Playwright passed phone Start/Test run with zero action requests, mobile community/results, supported landscape tablet start, answer/shortcut/deadline preservation across resize, direct phone visits without mounting the player, tiny320×240 recovery-link reachability, independent width/height boundaries and1024×600 action containment. Verified immediate calculator/instructions/submission portal removal and normal restored submission, heading focus, light/dark gate containment and zero page/hydration errors. The final fixture attempt was submitted; the user's existing assessments/questions were not saved. Earlier test-harness retries corrected portal exit-animation and restored-dialog timing assumptions. Evidence: scratch/attempt-display-browser-final.log, attempt-display-browser.json and screenshots. Physical-device/assistive-technology testing and a production build were not performed.
- Final formatting, full TypeScript noEmit and targeted ESLint (including the player) passed without warnings. The keyboard listener now rebinds current closures with cleanup rather than omitting action dependencies. Updated architecture and builder context with the supported viewport and mobile-management distinction. Static evidence: scratch/attempt-display-{static,typecheck,lint,format}.log.

### 2026-10-29 — Remove redundant question-form back navigation

- Removed Back to Question Bank from the shared new/edit question header, its unused Link/icon imports and header-only destination variable. Flattened the heading wrapper so title/helper text align with the form. Navigation uses the existing global breadcrumbs; Save & return retains its independently resolved bank/builder destination. Updated the question-authoring architecture notes.
- Read-only Playwright passed both new/edit routes at390/768/1440px: no local back link, title/form alignment, authoring-mode controls present, no document overflow and zero page/hydration errors. Inspected the desktop capture; no question data submitted. Formatting, full TypeScript noEmit, targeted ESLint and scoped diff checks passed. A first concurrent lint run exhausted host memory; the sequential rerun with an explicit heap budget passed. No full mutation E2E rerun for this small header-only removal. Evidence: scratch/question-header-{browser,typecheck,lint,format,diff-check}.log and screenshots.

### 2026-10-29 — Replace eager syllabus preload with on-demand discovery

- Removed the latest300-item getTargetableBlocks preload/type from the new/edit question routes and repository. New authoring now loads no syllabus list. Edit authoring uses labels/type/weight/primary from the question's existing authorized targets; locally added targets retain their own minimal metadata independently of result pages. Chips and previews no longer rely on a truncated global lookup. Save payloads still contain only blockId/weight/isPrimary, with no mutation/schema/agent contract changes.
- Added the private getSyllabusPickerPageAction using existing verified workspace/installation context, bounded search/type/cursor validation and Prisma. Each read applies workspace/ACTIVE/unarchived/chapter-topic/title filters before paging, reads31 lean rows, shows30 and anchors the next cursor to the last visible updatedAt/id pair. No OFFSET, total-count query, arbitrary300-item ceiling, raw SQL/RPC or RLS changes. Same-workspace parent titles provide context when available.
- Reused TanStack Query with viewer/workspace/search/type/cursor keys,60-second freshness and5-minute inactive retention. Fetch is enabled only for an open Browse view; search alone is debounced250ms and limited to200 characters. Added four decorative reduced-motion-aware loading skeletons, cached reopening, same-query refresh retention, Retry and honest per-page counts/Prev/Next. Query identity prevents old results replacing a newer search. Linked view keeps selections and weight/primary/removal controls available across filters/pages/close; existing50-target limit is enforced before adding another item.
- Incorporated follow-up height feedback: dialog maximum is min(42rem,100dvh -2rem), with one scrolling body and reachable title/Close/Done. Initial focus targets the title, avoiding automatic mobile search keyboard activation. Existing selection metadata is already fetched with question detail; a redundant selected-ID network request was unnecessary. Updated architecture notes and extended the permanent assessment E2E suite to open the picker, await its authorized data, assert at most30 rendered rows and check the672px cap.
- Focused Playwright passed no preload/request before open, four skeletons, fresh cached reopen without another request, actual cursor paging across two pages, selection/weight/primary preservation, debounced server search and type filtering, empty/reset recovery, network failure/Retry and rejected nonexistent-workspace input without result leakage. Ten light/dark containment checks at320×640,390×844,768×1024,1440×900 and844×390 passed; desktop/mobile captures were inspected. Saved and reopened one explicitly named E2E question, confirming both target labels,35% weight and primary status persisted. No existing question was edited by focused tests. Recorded zero page/hydration errors; evidence: scratch/syllabus-picker-browser.{log,json}, syllabus-picker-*.png. No production-size latency benchmark, physical-device or assistive-technology check was performed.
- Full required assessment E2E passed on the completed implementation, including picker loading/row bound/height, guarded authoring navigation, assembly/save, publishing without attempts, phone blocking, supported test run, calculator/answers/submission, analysis, rename/restore, delete cancellation, sharing and anonymous landing. Focused unit coverage passed23 tests/92 assertions, including cursor ties/workspace filters/lean bounded projection/lookahead/parent scope/cache isolation and selection limits. Final formatting, TypeScript noEmit, targeted ESLint without warnings and scoped diff checks passed. Evidence: scratch/syllabus-picker-{e2e,tests-final,static,typecheck,lint,format,diff-check}.log. Test fixtures remain explicitly named; no bulk syllabus was seeded into the user's workspace. Existing image/font preload warnings are outside this change.
- A final read-only Browse visual pass verified six light/dark layouts at1440×900,390×844 and844×390, including height cap, usable internal scrolling, reachable paging and no document overflow. Inspected desktop/phone Browse captures as well as Linked captures. Evidence: scratch/syllabus-picker-browse-visual.log and syllabus-browse-*.png; no data saved in this pass.

### 2026-10-29 — Remove duplicated bank prompt through usage-specific disclosure

- Planned the bank card around two jobs: collapsed scanning/identification and expanded inspection of complete question/options/authorized key/explanation. Found the bank mounted the compact QuestionSummary above QuestionView's complete prompt when expanded. Changed only the bank composition to supply shared QuestionMetadata as its expanded header, matching existing picker/review usage. Collapsed excerpts/context and the independent Edit link remain. The complete prompt stays in the read-only body with rich content and no expanded line clamp. No new renderer, card variant or hide-stem flag; standalone shared views and the TCS iON player are unchanged. Updated question-presentation-plan.md with the purpose/decision.
- Read-only Playwright passed the actual ACID question's single prompt in collapsed/expanded states, both correct-key labels/explanation, native Enter/Space disclosure, independent Edit activation with navigation prevented for the check, and a longer existing prompt retaining every word after expansion. Ten light/dark cases at320/390/768/1303/1440px passed no document overflow and no expanded prompt clamp. Recorded zero mutations, page errors or hydration mismatches; inspected desktop/phone captures. Existing shared-presentation tests passed8 tests/33 assertions; runner emitted a host-directory EPERM warning after the assertions but exited0. TypeScript noEmit, targeted lint without warnings, formatting and scoped diff checks passed. No full mutation E2E rerun for this small bank-only presentation change. Evidence: scratch/bank-preview-{browser,tests,typecheck,lint,format,diff-check}.log and bank-preview-*.png.

### 2026-10-29 — Give question-bank inspection an explicit reading hierarchy

- Reworked the bank's author inspection around labeled Question, Answer key and Explanation regions. Identity now says Question number and Difficulty; collapsed cards retain the readable prompt excerpt, while expanded cards show the complete prompt once. Coverage, Usage and Updated metadata live in a quieter bottom footer beside the independent Edit link, rather than competing with the question/answer. Numeric accepted answers have a distinct neutral surface; zero remains valid. Choice correctness/explanation still use the shared presentation primitives.
- Added the stateless QuestionInspectionView composition, extracted QuestionAcceptedAnswer and allowed a typography class on QuestionStem. QuestionCard supports an optional bottom footer while preserving the existing default placement. No new response/scoring/fetch logic or alternate rich renderer; standalone previews, authorized solution contracts and the actual TCS iON exam player remain unchanged. Updated question-presentation-plan.md and added focused rendering coverage.
- Read-only Playwright passed the existing numerical and choice questions, ordered labeled regions, single prompt, correct keys, independent Edit/disclosure activation, collapsed excerpt behavior and ten light/dark layouts at 320/390/768/1303/1440px. No document overflow, assessment mutations, page errors or hydration mismatches; desktop/phone captures inspected. Focused presentation tests passed 10 tests/43 assertions; the runner emitted a host-directory EPERM warning after passing and exited0. Evidence: scratch/bank-hierarchy-browser.log and screenshots, bank-hierarchy-tests.log.
- The required full browser E2E suite passed after these changes, including the new bank-inspection stage and existing authoring/picker/save/assembly, publish, phone restriction, supported exam run/calculator/submission, analysis, rename/restore, delete cancellation, Share and anonymous public landing. The suite used its own named fixture. Formatting, full TypeScript noEmit, targeted lint without warnings and scoped diff checks passed. Evidence: scratch/bank-hierarchy-e2e.log, bank-hierarchy-format-final.log, bank-hierarchy-typecheck-final.log and bank-hierarchy-lint-final.log. Existing font/image warnings remain outside this change.

### 2026-10-29 — Review and plan the assessment detail page

- Reviewed the published GATE DA diagnostic paper's whole workspace detail page and Share dialog, plus the existing GATE CSIT draft's long instructions. Preserved the user's approved rounded segmented visual direction. Added assessment-detail-ux-plan.md and linked it from the context index; no assessment-detail runtime changes were made for this review.
- Defined this page as a single-paper overview/control centre for understanding rules/structure, permitted editing/sharing, explicit Start/Resume and personal result review. Planned a compact segmented overview, readable Instructions and structure, and full-width Your attempts with bounded trend and paginated history. Kept the library management-first, public landing distinct and live TCS iON viewport/answer/timer contracts intact.
- Browser-confirmed the selected paper shows configured marks of 50 while its current allocations total 4, with the discrepancy buried below the chart. Long draft instructions are clipped to three lines with no full reading view. Other findings include unconditional penalty copy, missing visibility/inconsistent taxonomy fallback, oversized hero/chart, passive unmapped coverage, tall history rows and Share control labels/selection semantics. Source review found viewer/archived action eligibility issues and a ten-row personal-history cap that also limits active-attempt detection; these conditional states were not claimed as browser-reproduced fixtures.
- Read-only Playwright passed twelve light/dark layout checks at 1471×902, 1024×768, 768×1024, 390×844, 320×640 and 844×390 without document overflow. The graph needs internal mobile horizontal scrolling; hero height grows from 885px desktop to 1275px at 390px and 1460px at 320px. Share stayed within four tested viewport sizes with reachable footer controls; action heights and missing accessible labels remain planned fixes. Confirmed phone Larger screen notice with zero action requests. Inspected desktop/phone/light/dark, sharing and long-instruction captures; zero audit mutations, page errors or hydration mismatches.
- Evidence: scratch/assessment-detail-ux-audit.{ts,json,log} and detail-audit-*.png. Large histories, viewer/archived fixtures, mapped-coverage keyboard checks on the unmapped selected paper, physical devices and assistive technology were not exercised. The plan includes their acceptance matrix and requires the full E2E suite after implementation. This review does not establish formal accessibility/contrast compliance or change scoring, publication, data models, tool actions or security architecture.

### 2026-10-29 — Implement the segmented assessment overview and personal history

- Rebuilt workspace detail as a compact segmented overview, Instructions and structure, and full-width Your attempts. Preserved the approved neutral rounded frame through AssessmentPanel. Incorporated live user feedback: full candidate instructions are inline without a toggle; author/update date and time/revision and type/status/visibility share one wrapping flex row with details left and badges right; all section entries share one continuous segment; marking and targets use clear labeled values instead of an explanatory paragraph alone.
- The primary mark fact now uses actual question allocation totals, with a differing configured target explained separately. Removed invented standard penalties/pacing and official-cutoff implications. The existing grader clamps legacy positive penalties to zero; a browser check caught contradictory helper text for such stored values, and scoringPenaltyRange now applies that same rule without changing stored data or grading. Added regression coverage for uniform, mixed and legacy penalty ranges.
- Added authenticated getAssessmentOverviewAction using verified claims, membership/active installation and a RepeatableRead Prisma transaction. It selects lean metadata plus grouped allocation/section facts, bounded ten-area coverage pages and at most one stable context path per visible area through three same-workspace parent edges. Subject links retain the real Exam Prep route. It does not fetch/serialize question stems, options, solutions or response lists. Active attempt, latest evaluated result and latest ten valid scored attempts are independent personal queries, rather than deductions from the current history page.
- Extended the existing private getAttemptHistoryAction with an optional validated assessment filter, true totals/page bounds, stable startedAt/id ordering, attempt ordinals and elapsed duration. Shared personal scope constrains workspace/user/assessment and related assessment workspace. Removed the obsolete getAssessmentAttempts ten-row read and its unused DTO. History and coverage share UrlPagination for URL state, pending feedback, native navigation and post-page-change heading focus. A matching initial Suspense skeleton, scoped history Retry and sanitized route error fallback cover loading/failure states; Next.js auth/navigation exceptions remain rethrown.
- Explicit presentation capabilities keep draft editing in the builder, hide viewer/archived mutation controls, prevent zero-question Start and replace the new-attempt shortcut when an active attempt exists. Server authorization remains authoritative. Latest-result review is near the overview; optional Score trend belongs with history, fits phone width, preserves stored per-attempt denominators/negative and zero scores, labels mixed totals/current targets and links directly to the corresponding result. Live TCS iON UI, viewport gating, timers, answers and scoring were not modified.
- Simplified Share assessment to labeled native visibility radios, a named copy-permission switch and share-link field, 44px commands and a short-height-safe scrolling body with reachable footer. A new form session per opening/revision resets cancelled edits without effect-driven state copies; origin uses a hydration-safe snapshot. Copy remains disabled for saved-private visibility until settings are saved. Existing revision-aware sharing action/revalidation handles persistence. Removed duplicated classification maps and the unused workspace branch from TestProfileHeroCard; its public acquisition callbacks/cohort facts remain separate and use the same segmented frame/taxonomy constants.
- Focused unit/render coverage passed 18 tests/76 assertions across assessment-overview and question-presentation tests. Read-only Playwright passed twelve light/dark page layouts at 1471×902, 1024×768, 768×1024, 390×844, 320×640 and 844×390 without document or graph overflow; checked inline long instructions, facts/metadata/marking/sections, correct historic scores, draft action eligibility, phone notice and four Share viewport sizes. Cancel/reopen kept saved radio state, named controls were present and footer actions stayed reachable. Zero assessment mutation requests, page errors and hydration mismatches in the focused run; desktop/phone, light/dark, draft and sharing captures inspected.
- Required full assessment E2E passed creation, guarded authoring/picker/save/assembly, publishing without an attempt, phone blocking, supported test run/calculator/answering/submission, analysis, rename/restore, delete cancellation, sharing and anonymous public landing. Added overview effective-mark/inline-instructions/personal-history assertions and checked that saved visibility refreshes in the header and on dialog reopen. The suite used its own named fixture; focused checks did not save the user's existing papers.
- Final formatting, full TypeScript noEmit, targeted ESLint without warnings and scoped diff checks passed. An earlier sandboxed compiler process exited without diagnostics; the final sequential run with an explicit heap budget completed successfully. Initial focused retries corrected a role-based anchor selector and a pagination-row selector in the harness. Evidence: scratch/detail-implementation-{browser.json,browser.log,e2e.log,tests.log,typecheck.log,lint.log,format.log,diff-check.log} and detail-final-*.png. Context index, architecture, detail plan and E2E selector guidance reflect the implementation. No schema/registry/SQL/RPC/RLS changes; no production build, physical-device or assistive-technology certification was performed. Viewer/archived branches have capability tests rather than dedicated persisted browser fixtures.
- Additional read-only browser verification passed real server history paging (ten rows on page two), native Back and heading focus, sibling-query preservation, paper-filtered out-of-range clamping, mobile share-link scrolling and Escape focus return, and the existing draft's bounded syllabus subject link. Zero mutations/page errors. Evidence: scratch/detail-pagination-browser.log. No additional runtime changes followed the successful full E2E/static checks.

### 2026-10-29 — Redesign Score trend around recent-result comparison

- Defined the chart's job before implementation: compare recent scored attempts, inspect the stored result behind each score and open its analysis. Replaced the stretched unlabeled line/benchmark overlay with five latest dated percentage-labeled columns, oldest to newest, and a latest-selected result inspector. The full paginated history remains below and the actual scored-attempt total is disclosed. Current passing/distinction targets retain their separate marking section.
- Added exact stored marks/date/time, percentage-point change versus the previous result shown and one selected Review action. Click/tap/focus, Left/Right/Home/End/Enter/Space and native 44px Prev/Next support inspection. Selection uses an outline and textual identity as well as color; a screen-reader table supplies the same bounded data. Zero results omit the plot; one result is inspectable without implying a trend. Mixed denominators retain an explicit comparison warning; zero/negative/over-100% and fractional results are preserved.
- Used the installed Recharts 3.9 API through existing ChartContainer/tooltip and semantic tokens. A dynamic plot module mounts on expansion with a matching skeleton and scoped error boundary; textual selection/review survives chart rendering failure. A memoized canvas with column selection context preserves keyboard focus during selection. The pure validity/order/percentage/scale/change helpers and authorized personal overview query share SCORE_TREND_LIMIT=5. No database, grading, player, publication, registry or security contract changes were made.
- Focused unit/render regressions passed 25 tests/105 assertions. Read-only Playwright passed the actual 82% (41/50), 50% (2/4), 75% (3/4) sample, +25 percentage-point comparison, tooltip, keyboard/native control bounds, review URL and collapse/reopen. Eight light/dark layouts at 320/390/768/1440px passed five-point target containment and no document/chart overflow; synthetic fixtures covered zero/one/more-than-five, same-day times, zero/negative/over-100% and reduced motion. Normal focused runs had zero page/hydration errors and zero assessment mutations. Desktop/phone/light/dark/negative/actual captures were inspected.
- Axis/direct-label text contrast exceeded 4.5:1 and both column states exceeded 3:1 in light/dark. An intentional throwing ResizeObserver confirmed the scoped render fallback while native inspection/review continued to work; this is not a network-chunk fault test or formal assistive-technology certification. Early focused checks caught and fixed SVG focus loss and sr-only table intrinsic overflow. Float geometry uses a 0.5px measurement tolerance around designed 44px SVG targets. The temporary authenticated synthetic route was removed and Next route types regenerated.
- The development server prefetched a small chart-definition chunk before expansion; code splitting/deferred mounting is verified, zero-prefetch behavior is not claimed. No production build or physical-device test was performed. Updated the detail plan, architecture, context index, E2E guide and dedicated score-trend-ux-plan.md. Focused evidence: scratch/score-trend-browser.{json,log}, score-trend-contrast{.json,-failure.log}, score-trend-tests-final.log and score-trend-*.png.
- The required full browser suite passed authoring/picker/save/assembly, publication without an attempt, phone blocking, supported exam/calculator/answering/submission, analysis, rename/restore, delete cancellation, the single-result score inspector and its review destination, sharing-state refresh, and the actual anonymous public fixture heading/route. Added permanent inspector consistency/no-fabricated-trend assertions and replaced the anonymous screenshot-only wait with an explicit heading/route assertion. The suite used its own named assessment; focused visual checks did not save existing papers. Evidence: scratch/score-trend-e2e-verified.log.
- One initial full run hit ERR_INSUFFICIENT_RESOURCES before the library loaded; only verified workspace Next/PostCSS processes were restarted to release workstation memory. A subsequent run reached the new check and exposed an incorrect hardcoded 100% test expectation while the attempt legitimately earned 50%; the final assertion compares recorded percentage and analysis destination, and the complete rerun passed. Existing font preload warnings remain outside this change. Final formatting, full TypeScript noEmit, targeted ESLint without warnings and scoped diff checks passed; scratch/score-trend-{format,typecheck-final,lint-final,e2e-lint-final}.log record static validation.

### 2026-11-10 — Create Linear Algebra subject test and audit the actual authoring workflow

- Created only the user's requested Linear Algebra — GATE DA Subject Test 1 (`30c56bf7-bd9e-46dc-975e-c37a83ddb7ae`) through the in-app browser UI: Single Subject Test, 90 minutes, 60 marks, scientific calculator enabled and one Linear Algebra section. Authored 30 original questions with worked explanations: 10 MCQ, 10 MSQ and 10 NAT. Each carries 2 marks; MCQ penalty is −0.67 with the rounding disclosed, and MSQ/NAT penalties are zero. Candidate instructions explain independent-practice provenance, scoring, aids, notation and topic scope.
- Verified all 30 distinct roster rows against the authored stems, keys/numerical answers and explanations through UI, checked each section/marks/penalty allocation, then saved. Final builder shows Draft, Saved, Revision 7, 30 questions, 60/60 marks and 90 minutes. Reopened saved metadata to confirm labels, calculator and instructions. Publication review showed 30 questions / 60 marks / 90 minutes; cancelled without publishing or starting an attempt. The deliverable remains a private saved draft. Ambiguous duplicate Linear Algebra chapter search results were not linked.
- Recorded the real end-to-end journey in assessment-authoring-workflow-audit.md, with screenshots and a prioritized fix plan. Confirmed assessment-origin creation is framed as the global bank; Save & return saves the bank question but does not attach it. After all 30 new question saves, only the first manually attached question was in the assessment. Added the remaining 29 through two picker pages (20 + 9), then corrected the default 1-mark allocations individually. Selected section context is lost across creation; repeated authoring clears difficulty/explanation disclosure; builder saves temporarily replace the working canvas. Source review corroborates return-navigation-only use of fromAssessmentId and identifies uncertain-response idempotency retry as a conditional risk, not a reproduced failure.
- Planned a contextual route/controller around the existing shared QuestionForm, coordinated authorized Prisma-first create-and-attach with stable retries/revision handling, visible destination/progress, reusable allocation defaults, clear existing-bank staging, bounded syllabus ancestry and responsive/error/navigation acceptance checks. Linked the audit from the context index and architecture. No runtime, schema, registry, authorization, grading or player changes were made in this session.
- Honored the user's instruction to use this assessment only: no extra assessment fixtures, no direct database/API mutations and no attempts. The fixture-creating full E2E suite was intentionally not run; this was actual UI authoring and a documented audit, not an implementation test pass. Phone/tablet, fault injection, assistive technology and grader execution remain future verification. Evidence: scratch/algebra-workflow-01 through 08 JPGs, gate-da-linear-algebra-created.jpg, gate-da-linear-algebra-30.json, algebra-authoring-progress.json and algebra-verified-roster.json. Scratch evidence remains ignored. Scoped documentation whitespace checks passed.

### 2026-11-10 — Implement contextual assessment question creation and reliable attachment

- Added a full-width assessment-specific question route around the existing QuestionForm, editor, key validation and preview, with assessment breadcrumbs/title, saved roster count/marks and explicit section/scoring controls. A lean authorized context read bounds allocation/default data to 200 rows without loading stems, solutions or the syllabus. Legacy fromAssessmentId creation URLs redirect to this route; ordinary bank authoring stays bank-only. Existing-content editing explains that shared content affects other uses.
- Released Mock Tests 1.1.0 with assessment.create-question and synchronized the TypeScript registry using the existing idempotent script. The authenticated Server Action uses the existing audited/idempotent tool pipeline and one Prisma transaction for question/solution/targets, allocation, revision and completed result. Workspace/installation/agent-access checks, active/non-archived assessment, expected revision, real section, valid marks/penalty, no existing attempts and the 200-question cap guard creation. Compare-and-swap also protects the existing assessment revision bump so an older concurrent builder operation rolls back instead of overwriting a new append. No schema, SQL/RPC/RLS, grading or live player changes.
- Create & add returns to/focuses the saved builder row. Create, add & next updates saved progress, preserves section/type/per-kind score defaults and optional difficulty reuse, clears all answer-bearing fields/targets, retains explanation availability and focuses the new prompt. Expected failures keep editable content; stale revisions refresh context. Uncertain saves retain the operation/key/mode and freeze inputs, including rich editors, until Retry same save resolves the outcome. A bank-form adapter gives existing bank creation/editing the same distinction between expected failures and unknown outcomes. Unsaved question links/Back/reload are guarded.
- Picker creation carries its section and is visible before bank discovery. Existing-bank selection supports explicit batch marks/penalty and still stages additions until Save changes. Builder saves use a React transition and page-level invalidation to retain the working canvas; matching creation/editor skeletons and contextual retry/return recovery were added. Syllabus discovery remains 30 displayed/31 read rows and adds one stable authorized ancestry path of at most three edges. Browser search confirmed the formerly indistinguishable Linear Algebra chapters now show their GATE CSIT/GATE DA exam and Engineering Mathematics subject context.
- Added existing-assessment authoring mode to the required E2E entry point and documented its data boundary. The final run passed section-origin navigation/selection, five viewport layouts (1440×900, 768×1024, 390×844, 320×640, 844×390), command containment, default scores, guarded leaving, clearing/difficulty reuse, progress and lost-response retry with identical payload/idempotency key. Successful-save responses were intercepted to preserve the user's content. A real request with a deliberately missing section was rejected by the registered action before question creation; returning to the builder confirmed the original 30-question roster. Zero page/hydration errors; the intentional aborted response emitted the expected resource error. No new assessment, question, publication or attempt was persisted by these checks; the rejected operation has its normal failed tool-run audit record.
- Focused unit/contract regressions passed 48 tests / 132 assertions across seven files, including destination/revision/authorization/capacity checks, shared transaction propagation, per-kind defaults, allocation validation, manifest contracts, ancestry isolation, bank cache, management and existing answer-revision protections. Full TypeScript noEmit, scoped ESLint without warnings, formatting and whitespace checks completed separately. The normal fixture-creating mutation/grading suite was not run because the user explicitly prohibited extra assessment fixtures. There was no successful persisted create-and-attach browser probe; transaction behavior is covered by the shared transaction boundary tests and the real pre-creation rejection. Physical-device/assistive-technology testing and production build were not performed.
- Early harness retries corrected a fieldset selector, empty-editor newline normalization and a title-vs-aria-label revision selector. Sandbox browser path/network restrictions required the installed Playwright cache and approved localhost execution. Workstation memory pressure caused one lint allocation failure and browser login/screenshot timeouts; only verified workspace Next/PostCSS processes were restarted with a bounded heap, then the scoped browser run passed. Later in-app webview attachment/capture was unavailable, while the automated browser remained verifiable; earlier in-app captures and final headless screenshots record the rendered UI.
- Evidence: scratch/authoring-{tests-final.log,typecheck-final.log,lint-final.log,lint-final-followup.log,e2e-final.log,browser.json,registry-sync.log}, authoring-context-desktop.jpg, authoring-syllabus-context.jpg and authoring-{320,390,768,844,1440}.png. Audit, architecture, context index and E2E guide now describe implemented behavior while preserving the original workflow record. Scratch evidence is ignored; unrelated worktree changes were preserved.

### 2026-11-10 — Redesign assessment builder section groups

- Defined the section's job as grouping questions, showing live question/mark totals, presenting shared candidate instructions and exposing section-scoped authoring. Replaced the stretched input-like collapse pill with a normal title/totals header, explicit collapse control, direct Add questions action and secondary management menu. The title, totals and actions remain available when collapsed; Add questions reopens the group and targets it in the picker. Mobile uses accessible icon controls with tooltips and 44px targets.
- Extracted the presentation-only BuilderQuestionSection around the existing Base UI Collapsible. Labeled inline instructions respect line breaks and are omitted when blank. A separate padded roster segment preserves the shared question cards and gives empty sections an add-content hint. The builder continues to own local state, ordering and persistence; question content, allocations, section dialogs, backend contracts, authorization, grading and the actual exam player are unchanged. No colors were added; semantic card/background/border/foreground tokens implement the existing segmented language.
- The required Playwright entry point passed in a new ASSESSMENT_SECTION_REVIEW_ID mode against only the existing Linear Algebra draft. Covered Space-key collapse, live totals, section-targeted adding from collapsed state, management cancellation/disabled order limits, ten light/dark layouts at 1440×900, 768×1024, 390×844, 320×640 and 844×390, control containment, long/multiline/blank instructions and an unsaved local empty section. The harness blocked mutation-shaped Server Action requests and discarded temporary edits on reload; final Revision 7, 30-question roster and original instructions were unchanged, with zero mutation requests, page errors or hydration mismatches. No assessment, question or attempt was created. The normal fixture-creating suite was not run in accordance with the user's restriction.
- In-app desktop rendering and collapse were inspected, and representative light/mobile and dark/desktop automated screenshots were reviewed. TypeScript noEmit, targeted ESLint without warnings, formatting and scoped whitespace checks passed. The first automated attempt encountered external auth/database connection timeouts; connectivity recovered. Subsequent harness corrections moved aria-controls validation to the mounted/open Base UI panel and waited for the local section dialog's closing animation before querying Add section. An in-app HMR session briefly retained stale component classes; a fresh final load and the complete automated run had matching hydration. No runtime workaround or suppression was added. Production build, physical-device and assistive-technology certification were not performed.
- Evidence: scratch/section-redesign-e2e-verified.log, section-redesign-browser.json, section-redesign-{typecheck-final,lint-final,format-final}.log, section-redesign-{light,dark}-{320,390,768,844,1440}.png and section-redesign-desktop.jpg. Updated builder UX plan, architecture and safe E2E guidance; scratch evidence stays ignored and unrelated worktree changes are preserved.

### 2026-11-10 — Make root font compilation independent of Google Fonts

- Traced the reported DM Sans, Inter and Geist Mono warnings to `app/layout.tsx` using next/font/google. The supplied terminal trace explicitly reports connection failures to fonts.googleapis.com and fallback fonts; it does not indicate corrupted font files. Google font loading already self-hosts for visitors, but its compilation-time download still depends on the external network.
- Switched the existing three families/tokens to next/font/local using pinned normal-style Latin variable WOFF2 assets from @fontsource-variable/{dm-sans,inter,geist-mono}@5.3.0. Vendored only the needed three files (108,316 bytes total) and each unmodified SIL Open Font License; documented provenance and language fallback scope in app/fonts/README.md and the project typography context. Kept weight ranges, preloading and display swap, with adjusted Arial fallback for sans faces and an actual monospace fallback for technical text. No npm dependency, schema, tool, data, color or UI workflow changes.
- Focused Playwright passed a fresh unauthenticated route compilation/load, all three local WOFF2 responses with HTTP 200 and regular/bold FontFaceSet loads. Google Fonts hosts were blocked throughout; no requests to them, page errors or hydration errors occurred. The body resolves to the local Inter family. TypeScript noEmit and targeted ESLint passed; formatting and scoped whitespace checks completed. No application records, fixtures or attempts were created. The fixture-creating assessment suite and production build were not needed for this font-loading-only fix; other scripts/italic faces remain system fallback rather than bundled font coverage.
- Evidence: scratch/font-fix-{browser.json,browser.log,browser.png,typecheck.log,lint.log,format.log}. Package downloads/extraction stayed in ignored scratch with install scripts disabled; package/lockfiles are unchanged. The initial sandboxed registry lookup could not connect; approved registry retrieval succeeded. No TLS, firewall, proxy or security protections were weakened.

### 2026-11-11 — Enforce agent target privacy at trusted dispatch

- Added the shared non-web Exam Prep / Mock Tests target guard after current membership, release and grants checks. It batches direct IDs, reorder arrays, question targets and study contexts into typed active same-workspace visibility predicates, including complete visible exam/subject/chapter/topic ancestry. Scheduled tests, manual results and attempts resolve only for the current actor before their backing targets are checked. Detached visible subjects can still be attached to a visible exam.
- Cascading syllabus deletion cannot remove hidden descendants; agent attempt submission cannot write study evidence to hidden targets. Public/unlisted community cloning remains supported for published, agent-visible, cloning-enabled sources in active workspaces. Creation replay rechecks returned block visibility. Legacy transactional retry normalization composes with the guard; destructive exact retries return only an opaque actor-bound receipt. Web workflows and Goals & Paths feature behavior are unchanged. The dispatcher rejects archived workspace membership and includes the root block type when evaluating read-only constrained grants.
- Privacy regressions passed 20 tests / 32 assertions; combined privacy, legacy replay, MCP route and protocol coverage passed 51 tests / 273 assertions. TypeScript noEmit and scoped ESLint passed (logs: scratch/agent-privacy-typecheck-final.log, agent-privacy-lint.log, agent-access-integration-tests.log). Tests use fake repositories; no user records, attempts, credentials or database schema were changed. Broader release build/browser verification is recorded separately by the coordinating agent. Updated the MCP readiness context with these authorization boundaries.

### 2026-11-11 — Complete MCP agent retry and inventory boundaries

- Added the non-web legacy Exam Prep retry adapter after current membership/release/grants checks. The existing atomic ToolRun/domain transaction and unique installation/key constraint still own write deduplication; exact actor/workspace/action/handler/release/source/canonical-input retries now recover the committed result, including a concurrent winner. Current target/output visibility is checked before ordinary replay. Deleted/detached exact retries return only an opaque completion receipt rather than former private block IDs or cached metadata. Modern st1_/mt1_ reservation and web protocols remain intact; Goals & Paths is unchanged.
- Added manifest-driven attempt.list for the acting user's bounded chronological attempt discovery, optional paper/status/title filtering, immutable startedAt/ID cursors and evaluated-only score summaries. No responses, answers, solutions or arbitrary attempt metadata are selected. Corrected actual read-only declarations for existing roster/analysis/weak-topic actions. Subject inventory now requires visible typed exam ancestry; assessment context IDs are batch-sanitized through full study ancestry. Discovery validates canonical manifest equality as well as release version before advertising tools, matching dispatcher fail-closed behavior.
- Focused MCP/auth/transport/token/privacy/retry/inventory/analysis tests: 82 passed, 401 assertions across 11 files (scratch/mcp-complete-final-tests.log). New code scoped ESLint, Prettier and TypeScript noEmit passed; manifest validator passed all three tools. Tests use injected services and do not create/revoke tokens or mutate assessments/attempts. Current unreleased versions remain Exam Prep 1.12.0 / Mock Tests 1.2.0; root coordinates final registry synchronization, integrated build/browser verification and deployment handoff. Readiness documentation states supported Bearer/custom-header clients and pending OAuth-only/load/interoperability capabilities honestly.

### 2026-11-11 — Redesign the public landing page around connected preparation

- Replaced the abstract centered AI-first pitch with an asymmetric Exam Prep / Assessment hero and an explicit subject → test → evaluated-review example. One local client island composes the existing Base UI Tabs, Button and Badge primitives; the example is labeled illustrative and never reads or writes account data. The three-step study loop, two clear tool roles, optional agent guidance and native FAQ explain actual current behavior. Copy avoids universal AI-client, automatic progress or unsupported privacy claims; it states the custom-header MCP requirements and 1024 × 600 exam-room minimum.
- Kept the existing verified signed-in redirect to Workspace and changed only public metadata in app/page.tsx. The public header matches the requested transparent 24px backdrop blur. Existing fonts and semantic neutral/violet/cyan/success tokens provide the visual system; no image asset, remote font, package, global theme, shared app navbar, data contract or domain behavior changed. Real navigation CTAs use links styled with the shared button variants. A skip link, 44px commands, keyboard tabs and native disclosures preserve accessible navigation.
- Removed the landing tree's Framer Motion Reveal wrappers and made its container a server component. Ordinary sections now render visibly without JavaScript instead of beginning at opacity zero and leaving blank below-fold regions until intersection observation. The scoped anonymous Playwright review passed 12 light/dark layouts at 1440/1024/768/390/320/844px, workflow button/tab/keyboard transitions, all FAQ disclosures, skip-to-content, real sign-in navigation, transparent blur, command bounds/dimensions and no-JavaScript content. There were zero page/hydration errors and zero mutation requests; no signup, login, assessment, question or attempt was created by these checks.
- Scoped ESLint without warnings, formatting and whitespace checks passed. Integrated TypeScript runs reported only concurrently owned browser-diagnostics/PWA-test errors, with no landing errors; the release coordinator owns their correction and the final full build/application E2E gate. Early harness retries corrected manual Base UI tab activation (arrow then Enter), awaited React's selected panel and used actual link semantics for navigation. Representative desktop/light, desktop/dark, small-phone and no-JavaScript captures were visually inspected. Physical assistive-technology certification was not performed.
- Added .AGENTS/project-context/landing-page-design.md and linked it from the context index. Read-only verification entry: npx tsx scripts/e2e-landing-review.ts, with optional LANDING_BASE_URL. Evidence stays ignored under scratch/landing-browser.json, landing-{browser,lint-final,typecheck-final,format-final}.log and landing-{light,dark}-{1440,1024,768,390,320,844}.png, plus landing-hero-390.png and landing-no-js-390.png. The user approved the current design; no further design scope was added before the final release verification/push.

### 2026-11-11 — Prevent private data replay from PWA caches

- Replaced the legacy navigation cache with the versioned `character-arc-public-v2` public-asset/offline-notice cache. The previous worker cached all successful navigations, ignored private/no-store headers and could store the signed-in Workspace redirect under `/`. Navigations now use the network with no-store and never enter Cache API; offline failures return only the generic notice or a plain 503, never a URL-matched private response. RSC, Server Actions, APIs, header-auth requests, signed/query URLs, cross-origin requests and arbitrary uploaded images bypass cache handling. Redirected, private/no-store, personalized and RSC/HTML-as-static responses cannot be cached. Immutable build assets are bounded to 160.
- Worker activation purges only legacy Character Arc caches, preserving unrelated origin caches. Public precaching omits credentials and does not request `/`; optional asset failures do not prevent privacy activation. Production registration uses fresh update checks and handles hydration both before and after window load, with listener cleanup. Development unregisters only the application's own worker and removes only Character Arc caches; it does not force reload or discard a form. The offline page now accurately states that private study pages are unavailable offline and uses a native Retry link that works without hydrated JavaScript. No database, authentication credential, domain-record or assessment mutation was performed.
- Focused PWA regression tests passed 14 tests / 50 assertions, covering legacy/private-root cleanup, post-logout offline replay denial, navigation no-store, all bypass classes, public cache response validation/bounds and registration lifecycle. The real Chromium probe `npx tsx scripts/verify-pwa-cache.ts` passed against an isolated synthetic loopback server: actual precache requests omitted cookies, legacy private caches disappeared, unrelated cache survived, private navigation was not cached, post-logout offline fallback disclosed no private page, immutable JavaScript remained available and offline RSC/signed/API requests had no cache fallback. Zero browser page errors; no real account or application fixtures were used. Bun 1.3.13 reports an incorrect Request.credentials getter, so the VM test captures constructor options and the real browser independently verifies credential omission.
- TypeScript noEmit, scoped ESLint with zero warnings, Prettier and scoped whitespace checks passed after correcting a test fixture's HeadersInit union typing. Evidence: ignored scratch/pwa-cache-tests-final.log, pwa-cache-browser.json/.log, pwa-typecheck-final.log, pwa-lint-final.log and pwa-format-check.log. The dedicated PWA cache security context records the policy and repeatable probe. Root coordinates the required whole-application E2E, final production build and publication; this focused security probe is not a persisted assessment/grading test.

### 2026-11-11 — Connect learning workflows and prepare the coordinated release

- Implemented the approved Exam Prep / Assessment connection with specialized engineering, navigation/design, MCP and browser-review agents. Canonical subject/chapter context uses the existing typed Assessment relation; create/link/unlink, direct Take/Resume/Edit and evaluated Review actions preserve return navigation through builder, shared question authoring and the exam room. Metadata saves preserve omitted context. Reads are authorized and bounded; no parallel attempt/result store, SQL RPC, Edge Function or schema pivot was introduced. External schedules/manual results retain their separate semantics and Goals & Paths feature behavior is preserved.
- Replaced Today with canonical Workspace home, a compatibility dashboard redirect and bounded exam/subject/paper/attempt projections. Home exposes direct subject Tests, assessment library, question bank, community and history. Simplified desktop/mobile navigation, closed the 640–767px navigation gap, retained 44px mobile commands and aligned fixed editor footers. Applied live user feedback: removed the redundant sidebar workspace/profile switcher, added six bounded active-exam links, and reorganized Subject Tests into a title/count/action header plus independent labeled search/Source/Status controls. Resume-first rows separate metadata, command and latest result; shared PaginationControls now owns numeric/Prev/Next navigation and heading focus recovery.
- Verified the reported sidebar tint against actual in-app-browser computed styles and separate production hover/expanded/mobile captures. Navbar and sidebar surfaces are transparent with 24px backdrop blur; containers, pseudo-elements and content inset add no black background, image, filter or shadow. The dark canvas remains visible through transparent glass. Kept explicit background/blur utilities, removed the opaque mobile drawer surface and preserved readable selected/hover/focus states. Earlier class-only attempts were superseded by direct rendered-layer inspection; no arbitrary light wash or global canvas recoloring was added.
- Hardened shared session verification with current matching Supabase user checks, a root cookie-refresh Proxy, private/no-store protected responses, safe return destinations and evaluated-only solution access in both web and tool repositories. Initial personal-workspace provisioning alone seeds installations/default grants transactionally; existing sign-ins no longer reactivate tools or rewrite denied/constrained grants. Known auth transport/429/5xx failures fail closed with recoverable errors/503 instead of being treated as proof of logout. Added redacted opt-in auth diagnostics, settings read failure/Retry handling, unavailable key metadata and stale-request protection. Invalid/deleted/mismatched identities still lose access.
- MCP now uses stateless header-authenticated Streamable HTTP, current membership/role and trusted release/grant checks. Deprecated memory-backed SSE is retired. Added bounded agent-visible inventories, exact stable-key retries, typed ancestor/target privacy and actor-owned attempt discovery; live attempt answer keys remain unavailable. Owner-only hash-backed key creation reveals secrets once. A maintenance dry run found three legacy recoverable display prefixes; conditional Prisma transactions masked those three fields and a repeat scan found zero, without altering hashes, ownership, permissions or revocation state. No key was created, rotated or revoked.
- Read-only DB metadata inspection found two public tables without RLS. The fixed, scoped isolation command enabled RLS on mcp_tokens and tool_run_payloads; a final check confirms all 41 public tables have RLS and zero policies. No application records or custom SQL functions/triggers/policies changed. Scoped Prisma registry synchronization upgraded only Exam Prep 1.12.0 and Mock Tests 1.2.0, including the corrected read contracts; Goals & Paths was not synchronized. Prisma 7 migrations.seed now binds the registry command in prisma.config.ts, and the scoped seed path was executed successfully. The owned pg pool now closes on Prisma disconnect so maintenance commands terminate promptly.
- Patched runtime dependencies (Next 16.4.6, Tiptap 3.33.1, Sharp 0.35.5 and Zod 4.6.7), generated Prisma 7.10.1, refreshed both dependency locks and verified installed non-optional packages match the npm lock. Production audit reports zero vulnerabilities; 13 development-only CLI/lint advisories remain documented rather than forcing a breaking downgrade. Added Node 22 configuration, a pinned-actions CI workflow, environment validation/example and deployment/security commands. Removed live test-login literals from nine browser scripts, deleted the obsolete password-reset helper without execution and required explicit mutation opt-in for fixture/benchmark scripts. Local secrets, generated clients, scratch screenshots/logs and coordination files stay ignored. Previously committed login credentials still require rotation before public exposure; Git history is not rewritten.
- The frozen source passed npm run verify: Prisma schema, three manifests, full TypeScript, application ESLint and 557 isolated tests / 1843 assertions. Focused MCP/privacy/retry coverage passed 82 / 401; auth recovery 13 / 32; PWA privacy 14 / 50. Unit isolation prevents cross-file module mocks from contaminating other tests. The pre-landing optimized Node 22.23.4 production build and its atomic required Playwright journey passed; source changes for landing/auth recovery/PWA are followed by a new final build and browser gate recorded below.
- Browser review uses only existing assessments, including the current Published Revision 8 / 30-question Linear Algebra paper and existing DBMS subject records. No assessment/question/attempt fixtures, saved edits or publications were created. Workspace/home QA passed 24 cases; subject filters/pagination/gating/navigation passed 16 light/dark viewport cases; live MCP checks verified cookie-only/foreign-workspace denial, stateless initialize, 62 discovered tools across two pages and bounded exam/paper/attempt reads with normal read ToolRun audits only. A settings redirect during one run was not reproduced with valid cookies in an instrumented passing run; the user also confirmed concurrent in-app logout and the SDK defaults to global sign-out. The initial direct-user probe incorrectly called native Response.status and mislabeled its own TypeError as a network error; that evidence is retracted and the harness corrected. Auth safeguards were not relaxed.
- Updated the context index and dedicated subject integration, installation lifecycle, Workspace navigation, MCP readiness, color/E2E and release-readiness documentation. Landing and PWA-specific decisions/tests are recorded in their adjacent entries. The user subsequently approved the landing and authorized committing/pushing the verified work to the existing GitHub main branch. Application hosting/deployment remains separate; no force push or history rewrite is planned.

### 2026-11-11 — Final frozen-source production gate and GitHub preparation

- Final npm run verify passed schema validation, all three tool manifests, TypeScript, application ESLint and 557 isolated tests / 1843 assertions across 73 files. The final optimized build passed under Node 22.23.4 / Next 16.4.6 with Prisma generation, TypeScript, all 16 static pages and the dynamic route inventory; no type/build checks were disabled. Logs: scratch/release-push-verify.log and release-push-build.log.
- The mandatory Playwright entrypoint passed on that exact production artifact with the existing-assessment read-only mode, DBMS review and controlled settings failure recovery. Verified subject create/link inspection and cancellation, contextual builder/question returns, current Published Revision 8 / 30-question preservation, 16 theme/viewport cases, reusable pagination focus, filters, exam navigation and phone gate. One deliberately intercepted settings read returned 503, showed Retry with key actions blocked, then a real authorized reload restored data without logout, key changes or domain mutations. Unexpected page/hydration errors and mutation attempts were zero. The corrected native auth probe returned 200 with matching identity, present cookies and an unexpired token; no credentials/IDs were saved.
- Final anonymous landing review passed 12 light/dark layouts, preview controls, keyboard tabs, native FAQ, skip/navigation and no-JavaScript visibility. Production MCP unauthenticated boundaries passed all four checks; earlier real header-authenticated discovery/inventory checks remain valid. Final landing and recovery captures were visually inspected. Evidence: scratch/release-final-frozen-e2e.log, release-workflow-browser.json, release-settings-recovery-browser.json, release-final-landing-review.log, landing-browser.json and release-final-mcp-boundaries.log.
- Reviewed staged source, documentation, local licensed fonts, tests and CI. Scanned 324 added/modified files against local secret values and credential patterns: no matches. No scratch/screenshots/logs, environment secrets, generated Prisma clients or installed dependencies are staged; the placeholder .env.example is intentional. Staged whitespace checks passed. Existing main and origin/main were synchronized before commit preparation. The user explicitly authorized pushing the verified release; no force push, remote history rewrite or hosting deployment is part of that action.

### 2026-12-12 — Study workspace, exam detail and mobile navigation

- Redesigned Workspace around the next study action, scheduled practice and the latest evaluated assessment. Study plans and the practice library use existing authorized records and direct routes.
- Made exam details stream the header separately from recommendations, reduced the query dependency chain and sent compact subject summaries to the browser. Restored the flat exam header with a compact date and countdown layout. Kept the Clock and Weeks controls.
- Restored the day-progress sweep and caption motion, stabilized breadcrumb sizing and styled mobile navigation and the More sheet as inset frosted surfaces. Collapsed sidebar labels release pointer events so nearby destinations can be clicked.
- Added a reversible Goals & Paths availability check for web access and MCP. Assessment instructions share a renderer for rich-editor content and Markdown with nested lists.
- The full assessment browser journey reached scoring and result review against the fixture. Its anonymous public-share step still encounters the existing sign-in redirect. Hosted PostgreSQL validation is tracked separately.

## 2026-12-13 — Production architecture and native learning modules

Started from the merged assessment reliability baseline. Restricted author-only reads, upgraded the single-answer revision contract, separated learner and organizer workspace ownership for shared practice, and prepared bounded worker execution on Vercel. The product amendment makes Exam Prep and Assessments native in personal workspaces. Existing module IDs, routes, grants, and canonical state transitions carry forward. See the engineering validation and handoff files for verification and remaining gates.

### 2026-12-14 — Ambient Spatial UI engineering

Implemented scope-specific material and reduced-motion policies, responsive
tablet navigation, fixed exam and recommendation geometry, independent
subject Tests loading, and accessible assessment heatmap filtering. Kept
published result and receipt states distinct on Workspace, deferred the
builder's detail form, and reused ordered section projections. Added the
[design handbook](./design-system.md) and reproducible browser regressions.
The [engineering validation](../engineering/VALIDATION.md) records fixture
scope and measured behavior.

### 2026-12-14 — Self-contained Codex Cloud development

Added a pinned native Supabase development path with loopback PostgreSQL, Auth, and private Storage. The Cloud wrapper scopes local secrets, runs the authoritative Prisma migrations and RLS checks, and seeds the GATE CSE workspace, assessment states, and grading queue. The private HTTP Preview uses a development-only same-origin Auth route. The exam room now waits for its own aborted Web Lock during a remount and still blocks a second tab. See `scripts/cloud-fixture/README.md` for lifecycle and verification commands.

### 2026-12-14 — Assessment entry and exam-room controls

Added a pre-start instructions screen for candidate starts and builder test runs, with acknowledgement required before the web action creates an attempt. The exam-room header puts the paper title and timer first and groups the tools with section navigation. Final submission sits below the question palette and opens the existing review and confirmation. The Playwright suite passed acknowledgement, cancellation, action placement at 1024 and 1440 CSS px, and the submission-to-scorecard flow.

### 2026-12-14 — Segmented exam room and untimed entry

Added a dedicated exam entry route with a candidate start screen and full-paper instructions. Checking the acknowledgement enables final start. The attempt and timer begin after confirmation. Builder test runs use the existing save-or-discard navigation flow for unsaved edits. The timed room uses a dark paper ribbon, square section tabs, an inline countdown and a pale-blue question palette with its own Submit footer. The browser regression verifies the candidate identity, absence of a countdown during entry, separate footer actions at 1024 and 1440 px, and submission through to the scorecard.

### 2026-12-14 — Exam section navigation and Question Paper legibility

Removed the generic masthead and repeated section metadata. The square section tabs scroll with arrows when their titles exceed the available width. Arrows leave the current question in place. The light Question Paper dialog sets CBT colors at its portal, keeps long text and formulas readable, and groups questions under section headings. The Cloud fixture Playwright journey passed, including arrow visibility at 1024 and 1680 px, section switching, paper filtering and jump navigation, and the scorecard. A final focused Chromium check verified formula contrast and the removal of repeated section text in the dialog.

### 2026-12-14 — Compact exam toolbar and live instructions

The charcoal toolbar places the yellow paper title on the left and Instructions
and Question Paper on the right. Live Instructions reuses the entry instructions
in the question column. The active countdown continues, answer shortcuts pause,
and Escape returns focus to Instructions with the current answer intact. The
Cloud fixture browser regression verified the control layout at 1024 and 1440 px,
the live reference, access to Question Paper, and submission. A focused Chromium
capture verified the preview server's compiled toolbar colors after a
development server restart.

### 2026-12-14 — Unified Settings and AI Connections

Moved workspace, exam, and subject Settings into one host with contextual entry,
focus restoration, and a responsive index or split view. The shared footer tracks
one entity draft, supports cancellation and save-and-continue, and preserves
drafts across section and viewport changes. Existing exam and subject server
actions receive complete entity drafts. People, developer keys, and the tool
inventory load independently from account and workspace identity.

AI Connections uses the deployment capability and existing authorization grant
actions. Developer keys and tool inventory have a separate destination. Consent
shows the signed-in account and the requested access. The public OAuth discovery
URL returned 404, so hosted provider round trips remain a staging check. The
fixture browser verified developer key creation, authentication, and denial
after revocation with the generated secret kept out of the evidence.

Chromium and WebKit passed the responsive overlay suite on the local fixture.
The Settings journey covered nine viewports, failed-save recovery, contextual
focus, and persistence. The assessment and mobile Exam Prep browser journeys
passed. Before-and-after captures and the footer recording are in ignored
`scratch/` output.

### 2026-12-15 — Phase 1 independent review corrections

Protected manifest CI now supports verified pre-ledger history. Hosted operator
tools share explicit Supabase target identity and strict TLS configuration.
Dispatched native and MCP actions recheck authorization in Serializable
transactions. Replay binds to the credential and rechecks community visibility.
Registry staging preserves shared metadata and inactive pointer recovery requires
an explicit, fingerprint-bound compare-and-set. PostgreSQL race integration and
authenticated browser regression are recorded in [the handoff](./phase-1-handoff.md).

### 2026-12-15 — Phase 1 hosted rollout closure and production verification

Phase 1 hosted verification closed on `main` at commit
`1b8b2e3334874d66328dad27aae5b03f8aa11e2d` (with GitHub Actions run
`49565185010` and Vercel production deployment `4sd6uXRbnh5vTcsgKeqdRjTFxKZZ`
completing cleanly):

- **Registry and OAuth interoperability:** Pre-deployment and post-deployment
  read-only production audits passed against project `vrgnqdiwmuutbwjefjuw`
  with strict Supabase CA TLS verification, confirming canonical
  `core.exam-prep` (`1.12.0`) and `core.mock-tests` (`1.4.0`), preserved
  `12`/`20`/`63` authorization profiles, independent ChatGPT verification of all
  `20` available MCP tools with authenticated reads across both active modules,
  and all six native application smoke tests passing.
- **Worker scheduler and health:** Production `ASSESSMENT_WORKER_SECRET` is
  configured; authenticated `/api/internal/assessment-worker` health reported
  `1` completed `GRADE` job, `0` stale leases, and `0` expired attempts;
  Supabase `pg_cron`, `pg_net`, and Vault are active at 10-second intervals with
  `10` consecutive Cron executions and `10` consecutive HTTP `200` responses
  without timeouts or errors.
- **Database and API security screening:** `anon` and `authenticated` cannot
  read decrypted Vault secrets; `net`, `vault`, and `cron` schemas are not
  exposed via the Data API (only `public` and `graphql_public` are exposed);
  no unexpected custom database login roles or exposed views were found; exposed
  RPC screening returned only `rls_auto_enable` (verified as an ordinary
  RLS-enabling event trigger).
- **Preserved operational and security considerations:** Provider-only OAuth
  revocation synchronization, fresh end-to-end OAuth authorization flow
  verification, managed `pg_net` request queue permissions (documented residual
  platform risk with no evidence of credential exposure identified), and ongoing
  worker invocation monitoring and resource consumption. Mock Tests `1.4.1`
  activation and capability expansion remain deferred to Phase 2A.

### 2026-12-15 — Free-tier assessment worker optimization (pending production cutover)

Implemented the two-tier assessment worker trigger optimization on
`perf/free-tier-worker-optimization`:

- **Immediate post-commit wake-up:** Added
  [worker-wakeup.ts](../../lib/tools/mock-tests/worker-wakeup.ts) and wired
  `createAttemptSubmitExecutor` in
  [mock-tests-handlers.ts](../../lib/tools/mock-tests-handlers.ts) so fresh
  committed `IN_PROGRESS -> SUBMITTED` transitions (native web and MCP) register
  a Next.js `after()` callback calling the authenticated
  `/api/internal/assessment-worker` endpoint using trusted environment origins
  (`NEXT_PUBLIC_SITE_URL` / preview `VERCEL_URL` / local loopback only) and
  best-effort per-instance burst coalescing. Idempotent replays,
  already-submitted attempts, rolled-back transactions, and missing/isolated
  configs never dispatch or break submission receipts.
- **Conditional 30-second recovery polling & history retention:** Added
  [worker-scheduler.ts](../../lib/tools/mock-tests/worker-scheduler.ts),
  integrated [verify-worker-optimization-fixture.ts](../../scripts/verify-worker-optimization-fixture.ts)
  into the existing PostgreSQL 17 CI job (reusing the CI build artifact on an
  isolated temporary database), and documented pre-cutover capture, `cron.alter_job`
  cutover and rollback (`10 seconds`), 7-day completed-history retention, and
  watermarked idle monitoring in
  [the worker deployment guide](./assessment-worker-deployment.md). Production
  `pg_cron` cutover remained pending at the time of implementation and was
  subsequently completed on hosted production (see closure entry below).

### 2026-12-15 — Free-tier assessment worker operational closure

- **Operator-reported production verification (baseline `6ec6c91`):** Following
  PR #12 merge into `main` (`6ec6c910babef296daf7191c23aa3a5920289298`), the
  owner confirmed that the free-tier worker optimization deployment is live, the
  `30 seconds` conditional `pg_cron` scheduler and 7-day completed-history
  retention job are configured in hosted production, and a real native
  assessment completed end-to-end with evaluated results.
- **Recorded operational limitations:** Live production `cron.job_run_details`,
  watermarked idle `net._http_response` delta counts, and the initial 7-day
  cleanup run were not directly queried from local session tooling (production
  credentials stay strictly operator-only) and remain under ongoing SQL Editor
  and Vercel Hobby Observability monitoring as documented in
  [the worker deployment guide](./assessment-worker-deployment.md#free-tier-optimization-rollout--remaining-limitations-6ec6c91).
  Phase 2A authorization changes remain deferred pending explicit approval.

### 2026-12-15 — Assessment completion & receipt experience (`feat/assessment-completion-experience`)

- **Confirmation & in-dialog submitting transition:** Extracted
  [attempt-submission-dialog.tsx](../../components/tools/mock-tests/attempt-submission-dialog.tsx)
  and updated [attempt-player.tsx](../../components/tools/mock-tests/attempt-player.tsx)
  to replace the legacy square `bg-white`/`slate-*` dialog and remove the
  redundant full-screen `"Generating diagnostic scorecard"` overlay. Uses
  Character Arc's Ambient glass dialog (`DialogContent` flex layout with
  pinned header/footer and scrollable `DialogBody`), displays assessment title,
  live deadline timer / expiry banner, overall completion bar, separated
  5-category palette counts without double counting, honest
  `syncing_answers -> confirming_submission` state feedback, strict modal lock
  across in-flight/unconfirmed/deadline states, top-of-body revision conflict /
  offline warnings with `"Reload saved attempt"` / `"Use server answers"`
  recovery, and preserved `"Submit Test"` selectors.
- **Unified receipt & coalesced polling:** Added
  [submission-receipt-view.tsx](../../components/tools/mock-tests/submission-receipt-view.tsx)
  and refined
  [submission-status.tsx](../../components/tools/mock-tests/submission-status.tsx),
  [unconfirmed-answer-notice.tsx](../../components/tools/mock-tests/unconfirmed-answer-notice.tsx),
  and [analysis/page.tsx](../../app/(app)/workspace/[workspaceSlug]/assessments/attempts/[attemptId]/analysis/page.tsx)
  to resolve Exam Prep `returnTo` (`Subject tests`) and shared-assessment
  breadcrumbs before the `!analysis` receipt branch, display all five
  canonical states without internal worker jargon or sensitive failure strings,
  format submitted and `releaseAt` timestamps timezone-safely via
  `useSyncExternalStore`, surface local draft warnings in semantic amber styling,
  cancel stale fetches via `AbortController`, halt polling on `available` and
  `failed` states, avoid waking pre-release `scheduled` receipts early, and
  coalesce `visibilitychange`/`online`/`offline` updates cleanly without
  refresh storms before transitioning straight into `AnalysisScorecard`.
- **Verification:** Covered by unit/component tests in
  [assessment-completion-experience.test.tsx](../../tests/tools/assessment-completion-experience.test.tsx),
  full `npm run verify`, and isolated PGlite + Playwright browser verification
  (desktop light/dark, `1024x600` compact player viewport, tablet `768x1024`,
  mobile `390x844`, `prefers-reduced-motion: reduce`, keyboard `Tab`/`Escape`
  focus & lock checks, revision conflict recovery, deadline expiry, unconfirmed
  draft clearing, offline reconnect, scheduled zero premature wakeups, and
  live queued-to-evaluated transition).

### 2026-12-16 — Assessment completion milestone closure & non-blocking UX backlog

- **Empty transition analysis root cause confirmed (fixture-only):** Investigated
  why the earlier `after-transition-to-analysis-desktop.png` capture rendered
  `EVALUATED` with `0 Questions` and `0 / 0` marks while
  `after-analysis-evaluated-light-desktop.png` rendered 5 questions and `6 / 10`.
  Confirmed in [repository.ts](../../lib/tools/definitions/mock-tests/repository.ts#L1051)
  that `getAttemptAnalysis` builds `questions` from `attempt.responses.map(...)`,
  and the isolated PGlite harness (`capture.ts`) had seeded `AttemptResponse`
  rows only when initial `status === "EVALUATED"` rather than for
  `attemptQueuedId` before updating `status` mid-run. Updating `capture.ts`
  to seed all 5 `AttemptResponse` rows (`4` answered, `1` skipped) and score
  them during the queued-to-evaluated transition verified `5 Questions`,
  `8 / 10` marks, `80%`, `Distinction target met`, and `Detailed Solution & Answer Key`
  end-to-end with zero source changes.
- **Merged production verification (`main` @ `3aa67c67ad30708c6260d17d7951e0c7faf653a2`):**
  PR #13 merged into `main`; post-merge GitHub Actions (`Application checks` /
  `verify`, run `49624324538`) completed `success`; Vercel `Production`
  deployment (`8578164545`, `https://character-kh0zv7549-harshit-raj-sharmas-projects.vercel.app`)
  completed `success`; and public production endpoints on
  `https://www.characterarc.xyz` (`/login` and
  `/.well-known/oauth-protected-resource/api/mcp`) returned HTTP `200` with
  `bom1` Vercel headers.
- **Recorded non-blocking future UX refinements (deferred; milestone closed):**
  - Compact confirmation breakdown on short viewports.
  - Simplified in-dialog processing presentation after confirmation.
  - Stronger completion-focused visual hierarchy on receipt pages.
  - Distinguish network unavailability from server errors.
