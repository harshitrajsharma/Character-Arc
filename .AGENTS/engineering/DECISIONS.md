# Decisions

- Reuse system Chromium, the existing fixture, and the pinned Node toolchain. Preserve security checks and avoid cross-user caching.
- Keep the global breadcrumb design and let the app shell coordinate pending navigation, the committed pathname and authorized page metadata. Animate only the changes between valid trails. Scope recent metadata to the signed-in user and active workspace.
- Load tab-specific Assessments data only when that tab is active. Keep the recent-attempt resume affordance available across tabs.
- Keep fixture support in a separate Git checkpoint so product changes can be reviewed independently.

- Make the workspace a study home with a single next action, an upcoming schedule and the latest evaluated result. Keep library navigation alongside study context.
- Pause Goals & Paths through a code-level availability check. Preserve the tool definition, routes and existing workspace records so the feature can return later.
- Stream exam recommendations and subjects after the authorized exam header. Keep full curriculum and attempt evidence on the server and pass only card summaries to the browser.

- Freeze the existing paper duration at the attempt start. Legacy attempts derive a deadline from their original start and the available duration. The answer-write transaction checks server time after locking the owned attempt; receipt at the deadline or later rejects the edit.
- Use one ordered browser queue and a revision on the attempt. Journal pending drafts and exact in-flight batches in IndexedDB. Batch and submit use the canonical tool dispatcher for web and MCP. Durable audit keys bind the request to its original result.
- Commit the answer freeze, audit receipt and grading job together. Use a bounded PostgreSQL worker and a separate evidence phase. The worker and browser delegate finalization to the same freeze operation. Persist deadlines in an indexed timestamp and preserve a single durable job per attempt.
- Bound hot assessment requests to 12 concurrent operations per application process after fixture saturation exposed admission timeouts. Use the dedicated revision column for candidate inventory. Keep the worker and browser on the same PostgreSQL assertions without weakening permission checks.
- Keep the complete candidate-safe paper in memory so question navigation does not depend on a new network request. Load the room outside the workspace shell and omit solution fields.
- Return committed topic progress to the browser after a checklist write. Reconcile per-topic edits and retain chapter identities. Structural syllabus changes still refresh their routes.

## Production and native modules

- Treat Exam Prep and Assessments as native. Transactionally create absent native installations only for a verified personal workspace owner. Explicitly disabled or removed records require owner restoration. Preserve configuration, grants, provenance and MCP names.
- Store community practice attempts and responses in the candidate's personal workspace. Resolve the paper in its authoring workspace. No implicit syllabus ID mapping, workspace membership, shared answer key, leaderboard publication or cross-workspace evidence writes are granted by participation.
- Run the existing PostgreSQL worker through a protected, bounded Vercel Node route. PostgreSQL retains all job state and fencing. Supabase Cron can schedule recovery and deadline work on a qualified project. Retain the supervised Bun worker for environments where that is the approved deployment mode.
- Keep 20 connections for the existing local benchmark profiles. Start Vercel instances with four connections and admit at most three assessment requests per process by default. Measure aggregate pool multiplication on the actual deployment before increasing limits.
- Snapshot grading-relevant inputs and evidence targets at explicit publication, with a stable attempt-to-version link. Preserve legacy attempts without inventing historical versions. Keep solutions and internal option identities in the server-side view.
- Keep a fixed UTC release and solution visibility on each immutable publication. Omitted publish settings inherit the latest policy. Grade before release when a worker is available, and publish totals and enable evidence in a separate fenced transaction when PostgreSQL time reaches the release timestamp.
- Delegate OAuth registration, PKCE, code exchange and refresh to Supabase Auth. A signed token hook assigns a canonical MCP audience and active grant version. Keep the approval scope and revocation state in PostgreSQL. Preserve the existing developer-key flow and audit the credential that executed a tool run.
