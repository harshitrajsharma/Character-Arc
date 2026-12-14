# Validation

## Global breadcrumb presentation

- Authenticated Chromium tested assessment details and analysis in both directions. In the 1440 × 900 fixture, the old forward width sampled at 522 → 280 → 515 px and the old return at 515 → 243 → 522 px. The new runs transitioned between 522 and 515 px with just the two valid trails and no overlapping labels.
- The frame regression checks common ancestor item and link identity, delayed RSC responses, authoring, the Exam Prep overview, subjects, Question Bank, browser Back and Forward, reduced motion, rapid Review and Edit, missing resources and workspace switching. The result link anticipates Analysis before the delayed URL commit.
- A controlled synthetic rename confirmed that the analysis metadata replaces the anticipated paper label with the pinned title while preserving the same link node. Returning to the paper restored the current title.
- A deliberately interrupted RSC request recovered through the App Router's document fallback. A compatibility redirect settled on the authorized Exam Prep page. A denied workspace showed the unavailable state with no prior entity labels. The full assessment browser suite and existing workspace, mobile, sidebar and top-bar checks also passed.
- Reproduce these workflows with [the browser guide](../project-context/e2e-testing-guide.md#global-breadcrumb-navigation). The recordings compare the same fixture assessment and evaluated attempt.

## Earlier product engineering

- Baseline browser measurement completed with no uncaught page exceptions. See [baseline](BASELINE.md).
- `git apply --reverse --check` matched the preserved environment patch before the cloud setup checkpoint.
- `npm run verify` passed Prisma validation, tool manifests, TypeScript, runtime lint and 564 tests. Scoped lint also passed for edited scripts. Broad lint had a previously recorded baseline of 48 errors and six warnings outside the mission changes.
- The production build using the checked-in start skill's CI placeholders exited 0. TypeScript and static generation of 16 pages passed.
- `scripts/e2e-navigation-review.ts` passed desktop/mobile checks, sidebar reload persistence, stable parent breadcrumb, long title truncation, exam-to-subject navigation, and tab/browser history. Synthetic screenshots were visually inspected.
- `scripts/verify-authenticated-mcp-browser.ts` passed browser sign-in, settings, authentication boundaries and three bounded inventory tools. `scripts/verify-mcp-fixture-workflow.ts` discovered 67 tools on two pages, created and found an exam and subject, and proved concurrent same-key mutation produced only one record.
- On request, the updated dev server was also started with the remote Supabase variables. The test account received a browser session. The hosted workspace returned HTTP 500 and the Prisma query failed with `EAI_AGAIN`. The local fixture remained the basis of authenticated product validation.
- The protocol work was checked against the official 2025-11-25 Streamable HTTP and tools specifications. The fixture harness is a real HTTP integration check. Third-party client and hosted testing remain separate gates.

## Live assessment and durable grading

- The new grading migration applied on PostgreSQL 17 in the loopback fixture. The isolation audit passed for all 42 public tables with RLS enabled and zero policies. The Mock Tests 1.3.0 registry synchronized locally.
- The optimized Next.js production build passed. The authenticated MCP workflow discovered 63 tools across two pages, created and published a synthetic paper, submitted a revisioned answer batch, replayed the committed receipt, and read the worker-graded answer through the actual HTTP MCP endpoint.
- Chromium verified distinct answers and grades for two authenticated candidates. Six numeric keystrokes made one save request per candidate, and navigation after the response acknowledgement made zero requests. Both graded attempts persisted all 40 expected evidence records.
- Browser fault injection verified a response lost after the answer commit, a local draft recovered after an offline reload, a second tab blocked from writing the same local draft, and a response lost after submission committed. The original submit receipt replayed without duplicate grading or evidence. With the exam document closed at the deadline, the worker finalized and graded the saved answer. On return, the receipt alerted the candidate to the unconfirmed offline draft.
- The full authenticated Chromium suite passed through authoring, attempting, grading and sharing. Anonymous public paper landing returned HTTP 200, private and unknown papers returned 404, and the anonymous attempt room redirected to login.
- The checklist browser review passed rapid mobile toggles, a failed request and rollback, and persisted state after reload. Six measured saves had median visible feedback of 114 ms, acknowledgement of 333 ms and a 226-byte response body. None invalidated the route.

### Submission load on the loopback fixture

The load driver dispatched synchronized phases through the authorized application dispatcher with synthetic post-authentication principals. It used an isolated PostgreSQL database, 20 questions per attempt, two vCPUs, a pool capped at 20 connections and four grading loops. The driver paused grading during receipt collection to test durability independently of the worker. Receipt p95 covers dispatcher work and waiting for a commit. Grade p95 runs from each stored receipt to its persisted grade and includes waiting behind the paused worker. Separate Chromium and HTTP MCP checks exercised the real authentication and request path at smaller scale.

| Candidates | Manual receipts | Deadline receipts | Receipt p95 | Grade available p95 | Grades and evidence per second | Evidence rows |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 40 | 10 | 0.78 s | 2.20 s | 28.7 | 1,000 |
| 100 | 80 | 20 | 1.18 s | 1.43 s | 41.2 | 2,000 |
| 250 | 200 | 50 | 2.83 s | 3.04 s | 44.3 | 5,000 |
| 500 | 400 | 100 | 5.03 s | 5.97 s | 43.4 | 10,000 |
| 1,000 | 800 | 200 | 9.76 s | 11.19 s | 42.9 | 20,000 |

The final mixed matrix recorded zero first-pass failures across starts, saves and manual submissions. It checked the exact answer and grade for every attempt, one job per receipt, and one evidence row per question and candidate. The 1,000 tier peaked at 20 open connections, including idle ones, and 12 active acceptance transactions. Audited manual acceptance p95 was 69 ms. PostgreSQL counted 21,958 start statements, 25,958 save statements, 17,558 manual submission statements and 27,987 grade and evidence statements. The final evidence phase reached p95 in 22.76 seconds. The benchmark proved an expired lease could be reclaimed, a stale claimant could no longer process the job, and the operator could requeue terminally failed evidence without duplicating a grade.

An earlier shared-machine pass before the admission gate needed 500 same-key start retries in the 500 tier and 59 save retries in the 1,000 tier. The new run changed the application gate and reduced concurrent tooling, so the latency comparison includes both effects. Hosted HTTP throughput remains unmeasured.

A separate 1,000-candidate all-manual wave confirmed 1,000 receipts with zero first-pass failures. Receipt p95 was 12.32 seconds, including 73 ms p95 in the audited acceptance transaction. Grade p95 was 13.43 seconds and evidence completion p95 was 25.74 seconds. Four grading loops completed 42.6 attempts per second including evidence. PostgreSQL persisted 20,000 distinct evidence rows. Two simultaneous saves from one attempt advanced exactly one revision. A stale save racing a manual submission could not alter the frozen answers.

Run the browser harness only against the isolated fixture with the web build and worker started. The optional argument accepts `--offline-reload`, `--lost-save-response`, `--lost-submission-response`, or `--unattended-deadline`.

```bash
bash scripts/cloud-fixture/run.sh env E2E_BASE_URL=http://127.0.0.1:3201 E2E_ALLOW_MUTATIONS=1 node --import tsx scripts/benchmark-assessment-fixture.ts 2 20
bash scripts/cloud-fixture/run.sh env E2E_BASE_URL=http://127.0.0.1:3201 E2E_ALLOW_MUTATIONS=1 node --import tsx scripts/verify-mcp-fixture-workflow.ts
bash scripts/cloud-fixture/run.sh env E2E_ALLOW_MUTATIONS=1 ASSESSMENT_BENCHMARK_DB_SUFFIX=review node --import tsx scripts/benchmark-assessment-submissions.ts
bash scripts/cloud-fixture/run.sh env E2E_ALLOW_MUTATIONS=1 ASSESSMENT_BENCHMARK_DB_SUFFIX=manual_review ASSESSMENT_BENCHMARK_ALL_MANUAL=1 node --import tsx scripts/benchmark-assessment-submissions.ts 1000
```

## Production foundation matrix

The isolated dispatcher benchmark used 65 numeric questions, a configured 180-minute duration, three synchronized answer batches per candidate, four grading lanes and a 20-connection process pool. Expiry is induced on fixture attempts. Actual candidates did not sit for 180 minutes. This workload excludes hosted HTTP, Auth and question-paper transfer. The observer and other cloud tooling share the machine. A perfect synthetic wave is not a production capacity claim.

| Candidates | Start p95 | Three-batch sync p95 | Manual receipt p95 | Grade p95 | Evidence p95 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 2.24 s | 7.38 s | 1.05 s | 3.71 s | 5.89 s |
| 100 | 2.01 s | 8.94 s | 1.04 s | 1.66 s | 4.10 s |
| 250 | 3.14 s | 12.93 s | 2.30 s | 3.16 s | 8.42 s |
| 500 | 6.29 s | 26.94 s | 5.21 s | 5.97 s | 20.71 s |

All 900 synthetic candidates saved responses and received a manual or automatic receipt. Each received one correct persisted grade and exactly 65 evidence rows. There were zero first-pass start, save or receipt failures. At 500, 400 candidates submitted manually and 100 expired. The manual phase used 8,758 measured SQL statements. The run confirms correctness with contention, and exceeds the 3-second receipt target. The end-to-end three-batch burst is not equivalent to normal-load acknowledgement for one batch.

Hosted API sign-in with the configured E2E account returned HTTP 200. DNS resolved both configured PostgreSQL endpoints to IPv4. Native TCP on 5432 and 6543 and `SELECT 1` through each configured URL timed out. Hosted workspace, grade processing and capacity remain unverified.

The production-build Chromium suite completed through authenticated authoring, version publication, calculator, two answers, resize protection, submission, analysis and public sharing. A separate real browser and HTTP MCP run verified native navigation, starting in a different learner workspace without membership in the author's workspace, single-answer and submission revision fences, viewer denial on all three solution-bearing author routes, scoped grading and redacted cross-workspace analysis. The protected HTTP worker rejected missing credentials and an ordinary user token and drained a confirmed submission. An MCP mutation test published new allocations while an earlier attempt was open and confirmed the earlier attempt kept its version and original grade. The latest schema has 45 public tables with RLS and zero policies.

The first benchmark with pinned publications overlapped Chromium and builds on the same two-vCPU host. At 500 candidates it produced 494 receipts, all of which had one correct grade and exactly one set of evidence. Manual receipt p95 was 12.24 seconds and grade availability p95 was 22.09 seconds. Answer synchronization recorded 251 admission-pressure failures and six revision conflicts in that run. The replay driver subsequently retained stable keys for every batch, including retries after a partially acknowledged three-batch sequence. The server also narrowed the pinned answer-validation query to kinds and option identities. The contention run exposes a capacity gap and is not a controlled before-and-after claim.

### Fixed-time release verification

- `npm run verify` passed 602 tests, type checking and runtime lint on the timed-release build. The production build passed. All 16 migrations were applied to the isolated fixture with no Prisma schema difference and 45 public tables passing deny-by-default isolation.
- The authenticated Chromium suite passed draft creation, publication, numerical entry, resize protection, reload with a marked response and position restored, submission, analysis, and public sharing. A separate browser read confirmed the earlier publication serialized its worked explanation, while the timed publication with solution visibility disabled withheld the explanation from the response.
- Authenticated MCP verified an earlier 1-mark publication kept its score after a 5-mark revision. The newer attempt retained its receipt and private per-question grade while the aggregate, detailed analysis, and learning evidence were held. After release, the database showed the correct score, one evidence row and redacted solutions. Republishing without a change preserved the previous visibility policy.
- The protected HTTP worker, with the local supervised worker paused during the check, rejected unauthenticated and ordinary user requests, accepted overlapping authenticated invocations, graded a cross-workspace attempt and completed an expired attempt without a browser submit.

### 500-candidate current revision

The quiet loopback run used the pinned 65-question publication, a 180-minute configured duration, three synchronized answer batches per candidate, a 20-connection pool and four grading lanes. All 500 candidates obtained durable receipts on the first pass, including 400 manual and 100 expired attempts. The harness checked 500 correct, unique grades, exactly 32,500 evidence rows and recovery of a crashed claim. There were zero first-pass start, answer or manual receipt failures.

| Measurement | p95 |
| --- | ---: |
| Attempt start | 8.07 s |
| Three synchronized answer batches | 30.08 s |
| Manual submission receipt | 5.01 s |
| Audited submission transaction | 86 ms |
| Grade available from receipt | 5.45 s |
| Evidence complete from receipt | 17.01 s |

The manual phase issued 8,358 SQL statements. The 3-second receipt target remains open. The synchronized three-batch burst does not establish normal-load, single-batch acknowledgement latency. This post-authentication dispatcher run leaves hosted HTTP, question-paper downloads and deployed database capacity unmeasured.

```bash
bash scripts/cloud-fixture/run.sh env E2E_ALLOW_MUTATIONS=1 E2E_BASE_URL=http://127.0.0.1:3207 ASSESSMENT_BENCHMARK_DB_SUFFIX=releasequiet65 ASSESSMENT_BENCHMARK_QUESTIONS=65 ASSESSMENT_BENCHMARK_VERSIONED=1 node --import tsx scripts/benchmark-assessment-submissions.ts 500
```

## Ambient Spatial UI engineering

- The production build compiled and passed type checking and static generation.
  The underlying breadcrumb controller is the `a57463c` baseline. Routine
  themes keep their existing compositing values.
- Production-mode Chromium on the isolated fixture captured exam widths of
  1440, 1280, 1024, 768 and 390 CSS px without document overflow. Earlier
  peaks were 1444, 1300 and 1060 px at the first three viewports. At 390 px,
  a 200% root-size probe reduced the peak from 458 px to 390 px. Chrome's
  native Page Zoom setting was also tested separately at 200%. The CSS
  viewport and document both measured 400 px, with device pixel ratio 2.
- The accessible heatmap uses ordinary-text contrast pairs. Computed
  correct/incorrect/skipped ratios were 5.18/4.77/5.84 in light mode and
  8.01/6.89/5.68 in dark mode. Chromium exercised keyboard section
  selection and returned to the canonical question order. The synthetic
  paper uses noncontiguous ordinals and a real section named ALL.
- Learning rendered with a visible Tests fallback while the isolated
  assessment query was held behind a short transaction lock. After
  release, the Tests panel recovered and rendered its heading. The
  builder's deferred details form opened and rendered in the same browser
  workflow.
- Three same-machine production samples decoded 1,562,561 bytes of initial
  builder JavaScript before and 1,547,928 bytes after. Median heading and
  font readiness was 1,156 ms before and 1,140 ms after, with overlapping
  sample ranges. The data supports a 14,633-byte reduction and lower
  grouping work. Long tasks remain and these samples do not establish a
  readiness latency gain.
- Hosted pooler DNS resolved to three IPv4 records during this pass.
  Native TCP returned `ECONNREFUSED` on ports 5432 and 6543. Screenshots and
  performance measurements use the isolated fixture. Reproduction is in
  the [frontend browser guide](../project-context/e2e-testing-guide.md#frontend-foundations-and-protected-surfaces).
- `npm run verify` passed Prisma and manifest validation, TypeScript, runtime
  lint, and 607 automated tests. Chromium passed the original breadcrumb
  continuity, history, reduced-motion and recovery checks and the full
  assessment authoring, calculator, journal reload, finalization, result,
  sharing and anonymous discovery workflow.
- A populated syllabus completed six measured checklist saves with zero route
  invalidations. Rapid mobile changes and failed-write recovery passed in the
  same isolated review. Authenticated MCP settings, secret masking, discovery,
  authorization boundaries and three bounded inventory reads passed.

### Ambient Spatial UI Phase II

- Chromium at 667×320 reproduced offscreen search and subject creation on the Phase I build. Search spanned y = −48 to 369 px and subject creation y = −151 to 471 px. Both panels spanned y = 16 to 304 px in Phase II. The subject action was reachable, and search regained focus on dismissal. The normal glass retained its computed 40 px backdrop blur.
- The isolated production-build overlay test covered 320×568, 390×844, 667×320, 820×1180 and 1440×900. It verified nested Settings and bank controls, an assessment confirmation, orientation changes with an unsaved draft, touch scrolling inside a sharing dialog with a locked page, a short simulated keyboard viewport, reduced motion and reduced transparency. At native 200% Chromium browser zoom the viewport and document were both 400 CSS px wide, and search stayed inside the visible rectangle. The keyboard simulation exercises viewport geometry only.
- Chromium at 390×844 created an exam with no target score and a subject with no summary, added a chapter and topic, saved learning, revision and practice, and opened chapter Tests. The same journey switched to 667×320, scheduled a subject test and confirmed it was present after reload.
- Playwright WebKit completed 17 bounds and interaction checks after giving the mobile dock scroll clearance. Its strict page-error assertion still flagged same-origin Next.js route fetch failures. A second diagnostic drained tracked RSC requests before each document navigation and still recorded nine page errors. The cause of those fetch failures and physical device behavior remain open.
- The production build and `npm run verify` passed with 607 tests. The full assessment browser suite covered draft authoring, publication, response reload, submission, results and sharing. Prior Phase II Chromium runs passed breadcrumb continuity and three authenticated MCP reads.
- The mathematical profile used a 48-question draft with 96 formulas and actual roster expansion and editor input. In three samples each, the initial rendered formula count fell from 96 to 8 and scrolling to the last question rendered its math. Median roster readiness was 2.69 s in the eager build, 2.90 s in the first deferred build and 3.16 s in the final confirmation run. Median editor readiness was 2.14 s, 1.82 s and 2.30 s, respectively. The run-to-run variation and overlapping ranges leave a latency improvement unproven. The reduction in eager formula rendering was reproduced on the final build.
- Hosted Supabase DNS resolved three IPv4 records. This runtime received `ECONNREFUSED` on port 5432 and timed out on 6543 during the Phase II probe. Browser and profiling data came from the disposable fixture.
