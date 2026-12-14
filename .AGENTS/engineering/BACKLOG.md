# Engineering backlog

- P0 fixture acceptance passed. Current MCP authorization, bounded discovery, and a real mutation with concurrent idempotent replay were exercised. OAuth, third-party interoperability, and deployment-wide limits need hosted access and an integration environment.
- P1 tab-specific reads and exam graph query work shipped. Local measurements are recorded; mixed warm timings and development compilation prevent a broad latency claim. Measure end-to-end production navigation when native hosted PostgreSQL access is available.
- P2 fixture acceptance passed for the workspace home, persisted sidebar, current navigation destinations, and mobile access. Expand coverage with populated assessment/attempt workflows.
- P3 verified retained route keys, back/forward, truncation, and mobile reduced-motion navigation. Additional rapid-input and error-state coverage remains.
- Delivery checks passed for type checking, runtime lint, unit tests, fixture browser checks and the production build. Keep hosted acceptance open until the configured database is reachable.

## Product UI and navigation

- The shared breadcrumb controller and its Chromium regression are the baseline for the product-wide UI/UX pass. New dynamic routes should register their own canonical pathname. Links with resolved destination data should provide it through the shared navigation primitives.
- Validate new product surfaces with authenticated history and loading transitions, including a trace of common ancestor identity. Keep chapter and topic focus within the existing subject route.

## Assessment reliability release

| Priority | Acceptance | Status |
| --- | --- | --- |
| P0 | Candidate ownership and current workspace and installation permissions | Passed scoped read tests and authenticated MCP workflow. |
| P0 | Durable answer drafts, revision acknowledgement, and safe manual finalization | Passed real browser offline, reload, cross-tab, and lost-response checks. |
| P0 | Authoritative deadline and one durable grade job per attempt | Passed boundary tests, unattended browser finalization, load sweeps, lease recovery and operator requeue. |
| P1 | Lower answer request volume, lean exam room and bounded grading work | Production fixture timings and fault-injection evidence recorded. |
| P1 | Topic checklist rapid edit reconciliation, rollback and reload consistency | Passed deterministic unit and desktop/mobile Chromium checks. |
| P2 | Canonical MCP submission receipt and graded result retrieval | Verified over real authenticated HTTP with committed answer and receipt replay. |
| P3 | Restore anonymous community sharing while retaining private paper and attempt boundaries | Passed full browser suite and direct route checks. |
| P4 | Hosted application verification and scheduled load on deployment infrastructure | Local fixture results establish the tested workload only. Hosted PostgreSQL access and a supervised worker runtime remain external prerequisites. |

## Production and native module continuation

| Priority | Acceptance | State |
| --- | --- | --- |
| P0 | Authoring confidentiality, resource-scoped shared practice and revision enforcement in web and MCP | Passed isolated Chromium authoring-denial and real MCP cross-workspace grading, ownership and revision tests. |
| P0 | Bounded hosted grading, automatic deadlines, queue health and recovery | Protected loopback HTTP worker verified. Activate and verify the Vercel/Supabase scheduler in authorized staging. |
| P1 | Native provisioning and navigation | Native navigation and normal use passed Chromium. Provisioning tests cover absent installations, existing grants and concurrent initialization. |
| P1 | Immutable publication and historical provenance | Passed authenticated publication, republishing and original-grade checks. Legacy attempts retain their current association. |
| P1 | Fixed-time result release and solution policy | Passed local PostgreSQL, MCP and Chromium checks for held scores, deferred evidence, policy inheritance and solution redaction. Verify the scheduler in authorized staging. |
| P1 | Scheduled assessment sessions | Pending availability windows, eligibility, attempt limits and a hard cohort deadline. Reuse the existing engine and result-release phase. |
| P1 | Pool and admission tuning, production profile | Validated initial budgets and local 65-question waves. The 500-candidate receipt target remains open. Verify a production-like HTTPS load and actual hosted connection limits. |
| P1 | Learner overview, Exam Prep, navigation and checklist performance | Preserve existing measured behaviour. Profile representative real routes before larger changes. |
| P2 | MCP interoperability and explicit cross-workspace learning evidence mapping | Preserve shared services and current protocol. Validate actual external clients and authorize any future mapping explicitly. |
| P1 | Universal MCP OAuth and developer-key coexistence | Supabase OAuth metadata disabled or unavailable in the configured hosted project. Implemented gated provider integration and workspace consent. Signature, scope and metadata tests pass. Verify live provider flow and actual external clients after staging HTTPS configuration. |

## Ambient Spatial UI

| Area | Implementation and follow-up |
| --- | --- |
| Shared shell | The tablet rail keeps stable content width, supports explicit overlay expansion, and keeps the desktop preference. Compare enlarged text and native zoom separately. Test longer workspace labels and alternate platform text settings on real devices. |
| Protected exam layout | Countdown placeholder and final numerals share geometry. The recommendation track uses CSS for viewport-wide sizing and shared loading alignment. Continue to preserve centered gutters, independent scrolling and protected subject cards. |
| Materials and motion | Scoped fallbacks cover shell, dock and representative Base UI overlays while preserving normal backdrop sampling. Browser coverage establishes Chromium observed behavior. WebKit and physical device preference coverage remain open. |
| Subject loading | Linked assessments stream behind Tests boundaries. Verify chapter and subject views with populated syllabuses, test scheduling, rapid edits and recovery across a slower hosted connection. |
| Authoring performance | Boundary and roster work are reduced. Further server, RSC payload and hydration attribution needs a large mathematical paper on a repeatable reference machine. Current lab runs cannot certify general responsiveness. |
| Assessment presentation | The heatmap exposes section state, keeps canonical numbering and uses accessible verdict pairs. Workspace shows the canonical submission processing state and keeps released scores distinct. Preserve comprehensive grading and publication coverage. |
| Product refinement | Continue full learner journeys with real authorized data, including active study plans, Question bank, search, Settings and AI connections. Keep functional shortcomings tied to observed workflows. |
| Hosted verification | Native TCP from this runtime is refused on Supabase ports 5432 and 6543 even though IPv4 DNS resolves. Verify the same focused read-only browser checks and performance measurements from an authorized host with native access. |

### Phase II continuation

| Area | State and next verification |
| --- | --- |
| Bounded overlays | Shared viewport, safe-area gutters, nested focus restoration, and scrolling are in PR #7. Investigate WebKit route fetch errors. Expand physical iOS and Android coverage for soft keyboards, screen readers, zoom and orientation. |
| Product journeys | Continue with mobile question authoring, dense result analysis, return-to-study evidence and first-time onboarding. Reuse the isolated end-to-end suites and real browser interactions. |
| Mathematical authoring | Builder defers offscreen formula rendering. Attribute server queries, browser hydration and editor initialization independently in a larger controlled comparison. Retain the interactive measurements in the profile. |
| Hosted integration | IPv4 DNS resolves. Phase II observed connection refusal on 5432 and a timeout on 6543. Hosted app and browser verification still require a runtime with native database reachability. |
