# Engineering backlog

- P0 fixture acceptance passed. Current MCP authorization, bounded discovery, and a real mutation with concurrent idempotent replay were exercised. OAuth, third-party interoperability, and deployment-wide limits need hosted access and an integration environment.
- P1 tab-specific reads and exam graph query work shipped. Local measurements are recorded; mixed warm timings and development compilation prevent a broad latency claim. Measure end-to-end production navigation when native hosted PostgreSQL access is available.
- P2 fixture acceptance passed for the workspace home, persisted sidebar, current navigation destinations, and mobile access. Expand coverage with populated assessment/attempt workflows.
- P3 verified retained route keys, back/forward, truncation, and mobile reduced-motion navigation. Additional rapid-input and error-state coverage remains.
- Delivery checks passed for type checking, runtime lint, unit tests, fixture browser checks and the production build. Keep hosted acceptance open until the configured database is reachable.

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
| P0 | Authoring confidentiality, resource-scoped shared practice and revision enforcement in web and MCP | Implementation in this branch. Verify real browser role boundaries and worker-graded cross-workspace attempts. |
| P0 | Bounded hosted grading, automatic deadlines, queue health and recovery | Node route prepared. Verify loopback HTTP and actual authorized Vercel/Supabase scheduler before release. |
| P1 | Native provisioning and navigation | Repair only absent records. Verify first-login and existing-workspace journeys. |
| P1 | Immutable publication, shared sessions, release policy and historical provenance | Pending. Scheduled assessments must pin a version and protect every score/solution read, including cloning and image grants. |
| P1 | Pool and admission tuning, production profile | Runtime budgets implemented. 65-question local measurement pending. Confirm hosted pool settings, region, cost, and latency. |
| P1 | Learner overview, Exam Prep, navigation and checklist performance | Preserve existing measured behaviour. Profile representative real routes before larger changes. |
| P2 | MCP interoperability and explicit cross-workspace learning evidence mapping | Preserve shared services and current protocol. Validate actual external clients and authorize any future mapping explicitly. |
| P1 | Universal MCP OAuth and developer-key coexistence | Supabase OAuth metadata disabled or unavailable in the configured hosted project. Implement gated provider integration, consent, scoped principal, resource audience and independent protocol tests. Verify external clients after staging HTTPS configuration. |
