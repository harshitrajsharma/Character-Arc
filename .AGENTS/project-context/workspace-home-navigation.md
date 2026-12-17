# Workspace home and navigation — updated 2026-12-12

## Purpose and information architecture

Workspace is the single authenticated starting point for studying and managing
assessments. It answers what the learner can do now, what practice is coming
up and what they can learn from their latest completed assessment. Study plans
and the practice library support those decisions.

`/workspace` resolves the authorized personal workspace (or first membership)
and redirects to the canonical `/workspace/[workspaceSlug]`. Saved `/dashboard`
links redirect through that resolver. Signed-in landing, default safe auth next,
brand navigation and confirmation fallback use Workspace. Explicit deep links
continue to work. No workspace ID is inferred from untrusted client state.

## Home composition (Daily Study Cockpit — updated 2026-12-17)

1. **Top Exam Switcher & AI Connections Header** (`components/workspace/workspace-cockpit-header.tsx`): Grounded `Workspace` eyebrow + workspace name heading, human-friendly AI status pill (`AI connected` / `Connect AI`) opening the `"mcp"` AI Connections panel via `SettingsContext`, `All exams →` navigation, and a URL-addressable segmented exam switcher (`?exam=<examId>`) shown when two or more active non-archived exams exist (up to 10).
2. **Urgent Live CBT Banner (conditional)**: Rendered above the fold when `activeAttempt` exists, showing deadline/timer state and a primary `Resume test →` CTA for non-`VIEWER` members (read-only notice for `VIEWER`).
3. **Exam Horizon / Overall Card** (`components/workspace/exam-horizon-card.tsx`): Single edge-to-edge divided surface (`rounded-2xl border-border bg-card`) displaying target date/countdown status, syllabus counts, weighted SVG overall mastery ring, and a hairline-divided 4-stage `Stage readiness` spectrum (**Learn** cyan, **Revise** neon, **Practice** amber, **Test** violet) directly on `bg-card` so light-mode progress tracks keep clear contrast.
4. **Recommended Next (protected reuse)**: Verbatim `<ExamSubjectRecommendations />` rendered full-width outside the `max-w-6xl px-4 md:px-6 xl:px-10` container so `.exam-recommendations` / `.exam-recommendation-heading` gutters align with `exam-prep/[id]`, fed by `generateExamSubjectRecommendations({ subjects, now })` (`asOf: now.toISOString()`).
5. **Two-Column Operational Body** (`components/workspace/workspace-cockpit-body.tsx`):
   - Left (`lg:col-span-7`): **Today's Study Queue** (deterministic priority queue from latest evaluated attempt, active-exam `getWeakTopics`, and canonical recommendations/unlearned topics with accessible client session checkoff and mobile two-line wrapping) + **AI Study Assistant** (`AiCopilotCard`: 4 exam-aware workflow tabs in plain study language, editable `<Textarea>` with Reset, primary `Copy prompt` CTA, and compact `Open in` ChatGPT/Claude `url-prefill` + Gemini `clipboard-handoff` triggers via `lib/mcp/oauth/assistant-onboarding.ts`).
   - Right (`lg:col-span-5`): **Test Trajectory** (integrated divider-separated 3-col Average/Best/Attempts KPI strip, interactive SVG trajectory chart with Y-axis `%` guides and date-labeled X-axis selectors across `2+` released `EVALUATED` attempts oldest→newest or clean single-attempt summary without empty SVG chrome, Selected Attempt Inspector, `pendingSubmission` grading receipt link, Question bank & Attempt history shortcuts) + **Upcoming Tests** (active-exam prioritized scheduled checkpoints, falling back workspace-wide, linking via `subjectTestsHref`; omitted along with Study Queue when Exam Prep has no active exam).
6. **Jump into a subject (protected reuse)**: Full-width 3-column grid rendering top 6 subjects using verbatim `<SubjectCard />` mapped via `getSubjectOverview(subject)` alongside a `View all X subjects →` link.
7. **Uninstalled / Empty & Loading States**: Setup guidance when Exam Prep/Assessments are missing, create-exam onboarding when 0 active exams exist, `prefers-reduced-motion` handling on workflow scroll, and a full-bleed-matched semantic Cockpit route skeleton in `app/(app)/workspace/[workspaceSlug]/loading.tsx` reusing `<ExamSubjectRecommendationsSkeleton />`.

## Data and authorization

`lib/workspaces/workspace-home.ts` reuses verified workspace identity and active
installation reads, then runs independent bounded Prisma projections in
parallel. Exam and paper rows are scoped to their active installation and
workspace; subject edges/endpoints are constrained to the same workspace and
the registered exam-to-subject relation/type. Archived exam states and archived
blocks are excluded. Attempt reads additionally scope to the current user; a
separate take-one active lookup prevents an older ongoing test from disappearing
behind newer completed attempts. Schedule reads use the active exam-prep
installation, current user, workspace, and the user's configured timezone.
The home queries summary fields for exams, tests and attempts.

The UI hides creation/edit commands for VIEWER, while canonical destinations
retain their own server authorization. No mutation, SQL/RPC, schema, registry or
grading contract is introduced. Missing tools get setup guidance and catalog
access instead of dead tool links. Route skeletons match the home geometry and
the workspace error boundary offers a retry without discarding saved data.

## Sidebar and mobile navigation

- Desktop omits the workspace/profile switcher at the user's request. Account
  identity remains in the global app bar, and the sidebar header contains only
  the collapse control. A bounded Active exams group exposes up to six recent
  active, non-archived exams from the current authorized workspace/installation;
  the main Exam Prep link still opens the full inventory. Exam links show the
  selected state throughout their subject routes and remain labeled by tooltips
  in the collapsed rail. No syllabus trees are fetched for navigation.
  Workspace, Exam Prep and Assessments are direct destinations. Question bank,
  Community and Attempt history are visible in a separate assessment-library
  group. Other active tools can appear in the lower-priority group. Goals &
  Paths is paused and filtered from installed destinations and the catalog.
  Its route returns not found. The pause also applies to MCP discovery and
  invocation. Existing data remains available for restoration through
  `lib/tools/availability.ts`. Catalog and workspace settings live in the footer.
- Collapsed rail controls have labels/tooltips and the selected destination has
  `aria-current`. Workspace is active on its home only; a subject/tool path does
  not simultaneously mark the Workspace home as selected.
- Mobile prioritizes Workspace, Exam Prep, Assessments and More, filtered by
  installed tools. More includes workspace switching, other tools, catalog,
  settings, appearance and sign-out. Commands have 44px minimum targets and long
  workspace labels remain contained.
- Bottom navigation remains available below 768px, matching the existing mobile
  sidebar breakpoint. App content bottom padding uses the same breakpoint. This
  closes the former 640–767px gap with neither sidebar nor bottom navigation.
  Assessment/footer integration offsets are maintained by the release root.
- Navbar/search/menus resolve the workspace in the current route rather than
  always acting on the first membership. Workspace switching encodes slugs and
  shows the actual current workspace; misleading unimplemented shortcut labels
  have been removed.

## Removed obsolete code

The Today-only hero, metric strip, quick actions, Arc grid and dashboard data
aggregator had no remaining consumers after both home routes were replaced.
They were removed, along with the duplicate sidebar workspace-tree component.
The compatibility route remains; no Goals & Paths tool code or user data was
deleted.

## Navigation and top-bar motion

Exam Detail has a prefetchable loading state. Its authorized heading renders
ahead of recommendations and subjects. The server calculates recommendations
and progress, and the browser receives subject-card summaries. Primary
workspace links use Next.js partial route prefetching. The day progress highlight sweeps
across the track, and the caption fades and slides on hover or keyboard focus.
Reduced-motion preferences disable the animated sweep and caption movement.

The app-shell breadcrumb controller owns the presented trail. Authorized server
pages register their canonical pathname and breadcrumb segments. A page
unmount leaves the previous committed hierarchy available for related routes.
Breadcrumb links can provide authorized label hints, including paper identity
on attempt routes. App Router remains responsible for navigation and resource
access. The page registration always replaces the hint when the real
destination is available, including after a rename or for a historical result
with a pinned paper title.

The controller keeps the last 16 registered routes in memory within the active
workspace of the signed-in user. It clears that history on a workspace change.
Unknown destinations display a loading status with established ancestors.
Not-found and error boundaries replace speculative metadata with an unavailable
status. Link completion, browser history and actual pathname changes cancel
stale intent. A short expiry also clears an intent that never settles. Chapters
and topics use focus and stage within a subject route. Query-only navigation
keeps the subject hierarchy intact.

Segment keys use their canonical route or an explicit resource identity shared
by paper and builder. The pill and active capsule keep their existing design.
The list releases removed segments immediately, fades in new labels and animates
one pill size change without stacking two sets of labels. Reduced motion
disables the size and opacity animation. See [the review guide](e2e-testing-guide.md)
for frame-based browser checks.

## Earlier verification

Focused navigation and render tests cover installed destinations, workspace
selection/active-route boundaries, direct subject/builder/results links, zero
scores, VIEWER commands, missing-tool setup and existing-attempt continuation.
The release root owns integrated TypeScript, production build and browser QA,
including 320/390/640/767/768/desktop widths, both themes, expanded/collapsed
sidebar and the mobile More menu. Final exact results belong in PROJECT_LOGS.md.

Focused verification completed: `bun test tests/tools/workspace-home.test.tsx
tests/tools/component-reuse.test.tsx` passed 14 tests / 61 assertions. Scoped
ESLint across the touched TS/TSX files passed with zero warnings, and the
scoped Prettier check passed. Evidence is in ignored
`scratch/workspace-{tests,lint,format-check}.log`. No browser fixture or persisted
user-data mutation was performed by this workstream.

Read-only Playwright QA completed on 2026-11-11 using the configured existing
account and matching Chromium 1254. All 24 light/dark viewport/sidebar cases
passed: 1440×900, 1024×768, 768×1024, 767×900, 640×900, 390×844, 320×640 and
844×390, with both rail states at desktop widths. Verified canonical dashboard
redirect, direct subject-test shortcuts, no Today link, no document overflow or
out-of-bounds commands, reachable short-height sidebar footer, mobile navigation
and 44px targets, contained More dialog/current workspace link, actual switcher
selection, clock mode toggle and keyboard search-to-Question-bank navigation.
Mutation-shaped Server Action POSTs were blocked; none were attempted. No page
or hydration errors occurred. Desktop/full-page, phone, tablet, short landscape
and More captures were visually inspected. Initial harness-only corrections
removed a transpiler helper from browser evaluation and used the command
palette's actual option role. Browser cache replacement during the dependency
upgrade briefly required system Chrome; the final pass used matching Chromium.
Evidence: `scratch/release-home-browser.{json,log}`, `release-home-*.png` and
`workspace-{lint-final,format-check-final}.log`. No new assessment, question,
publication, test attempt or user-record change was made.

QA-driven navigation polish adds direct Question bank, Community and Attempt
history commands to global search. The clock now shows AM/PM only in 12-hour
mode, avoiding invalid combinations such as 23:59 PM. Two available exam cards
share two columns rather than leaving a third desktop column empty.

## Compact exam header and mobile navigation

The exam title, date and detail controls share a compact header with the existing
countdown. The timer and display controls sit together when space permits and
wrap on narrow screens. Countdown typography and the Clock and Weeks modes
use the same components and preference storage.

Below 768px the bottom navigation and More sheet use an inset frosted surface.
The dock respects device safe areas, retains 44px targets and leaves clearance
for sticky assessment actions. The surface has an opaque fallback for
reduced-transparency preferences. The More sheet keeps its dialog semantics,
keyboard dismissal and focus restoration.
