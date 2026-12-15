# Phase 1 review corrections

Working tree on `codex/capability-phase-1-release-safety`, reviewed HEAD `70561ba`. Leave changes uncommitted. No hosted data, releases, PR or deployment operations.

- Implemented the protected Git ledger bootstrap and shared operator target checks. Full history distinguishes pre-ledger bases from a deletion. Remote tooling requires an explicit Supabase project ref, verifies the direct or session endpoint and SQL database name, and accepts an explicit PEM CA with strict TLS.
- Next implement transactional dispatch and replay binding, immutable shared metadata checks, inactive pointer recovery, and CI fixtures. Verify the pre-ledger base `feb2d81`, protected post-ledger base `70561ba`, and disposable PostgreSQL/browser suites.
- Verification pending. Use `PATH=/workspace/.character-arc-runtime/node_modules/.bin:$PATH` for the repository Node and Bun versions.

## Runtime and release changes

- Dispatch now injects an internal transaction guard into the Exam Prep, Mock Tests and agent read handlers. It locks existing policy rows, reruns the canonical evaluator and checks resource access in the same Serializable transaction. The initial dispatch decision remains a preflight. Retry paths perform current checks in a new guarded transaction.
- Existing idempotency keys stay stable. Stored actor/action/input bindings now also enforce credential source and identity. Community starts recheck current shared-paper eligibility before replay. Cross-release retries verify the old exact artifact and the reviewed release pair.
- Registry staging inserts additive metadata and rejects incompatible changes to shared storage shapes. Activation and rollback verify the corresponding metadata. Explicit inactive recovery compares source state, ID, version and fingerprint and preserves inactivity and grants.
- Authenticated local release fixture passed its existing regression sequence. Initial isolated unit suite had one updated legacy replay mock expectation to correct, now fixed. Extended race, rejection, and CI-equivalent suites are pending.

## Verification milestone

- Local PostgreSQL and authenticated JSON-RPC passed concurrent release staging and activation, historical fingerprint recovery, cross-credential denial, shared-paper revocation and replay, OAuth epoch/provider revocation and membership/grant races, same-key contention, active attempts, queued grading and receipt rollback. The adapter surfaces raw PostgreSQL serialization conflicts as Prisma P2010 with the SQLSTATE nested in its cause. The transaction wrapper now retries these from a fresh authorization snapshot.
- Full Playwright browser suite and authenticated browser MCP smoke passed against the loopback app. The latter used a verified browser bearer and exercised paged discovery and bounded reads.
- Added a PostgreSQL 17 service and disposable release fixture to CI. Full local verify and the optimized build are in progress. The hosted TLS path is covered by target/configuration tests and has not been connected to a hosted database.

## Review dispositions

| Finding | Resolution |
| --- | --- |
| P0 | No P0 reported. |
| P1.1 Protected base | [Ledger validator](../../scripts/lib/protected-release-ledger.ts) requires full Git history and an existing ancestor. It recognizes pre-ledger history and rejects a deleted ledger, changed fingerprints, and an unavailable base. CI exercises both pre- and post-ledger bases. |
| P1.2 Hosted targeting | [Shared database client](../../lib/tools/release-database.ts) checks an independently supplied project ref, TLS endpoint and database name before any operator mutation. [Audit](../../scripts/audit-mcp-capabilities.ts), staging, activation and rollback use it. The audit retains a read-only snapshot transaction. |
| P1.3 Authorization race | [Dispatcher](../../lib/tools/execute-tool-action.ts) locks current policy rows and reuses the effective evaluator through [the guarded transaction](../../lib/tools/action-transaction.ts) in both modules. Resource checks and protected read/write effects use the same snapshot. |
| P1.4 Community replay | [Action access](../../lib/tools/agent-action-access.ts) checks live paper status, distribution, workspace, archive and applicable agent access before a receipt is read. |
| P2.1 Credential and release binding | [Run binding](../../lib/tools/run-binding.ts) keeps historical keys to prevent duplicate effects, rejects a different credential and verifies reviewed release transitions. Deletes/detaches can replay only an opaque receipt. OAuth uses the durable connection ID and evaluates the current grant epoch. |
| P2.2 Shared metadata | [Release metadata](../../lib/tools/release-metadata.ts) permits additive dependencies, rejects incompatible shared metadata and checks it during activation or rollback. |
| P2.3 Inactive pointer restoration | [Release activation](../../lib/tools/release-activation.ts) provides an explicit CAS recovery against the observed source ID, version, fingerprint and inactive status. The separate owner operation re-enables an installation without reseeding grants. |
| P2.4 Database integration | [CI](../../.github/workflows/ci.yml) brings up PostgreSQL 17, migrates and stages it, then exercises the [integration fixture](../../scripts/verify-tool-release-fixture.ts) against the built app. The fixture tests raw MCP, authorization races, visibility revocation, CAS activation, shared metadata, recovery, retries, pinned attempts and queued grading. |
| P3.1 Credential race and errors | The committing transaction checks local revocation, the OAuth epoch and the provider-revoked marker. Dispatcher reports unavailable for disabled installations before checking the expected version. |
| P3.2 Recommendation audit | Recommendations read and write their audit record in the same guarded snapshot and use SHA-256 for new read audits. The historical manifest output footprint stays frozen. It describes no domain writes by this handler, and changing it requires a new reviewed manifest release. Existing legacy write hash formats are retained. |

## Handoff for second review

- Updated the [operator rollout and rollback procedure](./tool-architecture-rules.md#hosted-rollout-sequence) and the [MCP runtime contract](./mcp-production-readiness.md#mutation-retry-behavior).
- Local hosted-like verification uses a fresh disposable PostgreSQL 17 cluster and the optimized Next.js build. The connected environment remains loopback-only. The external OAuth provider and hosted certificate chain were not exercised. No GitHub CI run was triggered because this assignment leaves changes uncommitted.
- Before accepting the correction, review the working tree and rerun the CI job after pushing. Consider how production observes provider-only revocations outside Character Arc. No expansion of capability scope, activation of 1.4.1, or Phase 2 work is part of this handoff.

## Recorded checks

- `npm run verify` passed with `CHARACTER_ARC_RELEASE_BASE=feb2d8187578bb1fd8f4976305743d1c161b3d46`. It ran 647 passing tests. The two targeted TLS configuration tests also passed after the default endpoint port was pinned.
- `npm run tools:validate` passed using the ledger introduction commit and reviewed Phase 1 commit as protected bases. An unavailable base failed as intended.
- `npm audit --omit=dev --audit-level=low` reported zero vulnerabilities. `npm run build` passed with CI's placeholder environment.
- `prisma migrate deploy`, `npm run db:sync-registry`, optimized `next start` and `tsx scripts/verify-tool-release-fixture.ts` passed using the fresh loopback PostgreSQL 17 fixture. The final expanded fixture also verified protected question, analysis and weak-topic reads.
- `npm run mcp:audit` healthy synthetic and local database modes both reported 12 OAuth Read-only, 20 OAuth Read & Write and 63 developer-key tools for the owner. This count comparison is separate from the live developer-key JSON-RPC and real browser-bearer results.
- `tsx scripts/verify-authenticated-mcp-browser.ts` passed for local browser-bearer verification. `npm run test:e2e` passed for the native assessment workflow.
- `git diff --check` passed. Work is uncommitted on `codex/capability-phase-1-release-safety` at reviewed base `70561bab7e923f0afe64dacf0053dcf0f691482c`.

## Closure status

Phase 1 was merged to `main` (`1b8b2e3334874d66328dad27aae5b03f8aa11e2d`) and closed after hosted production verification; see [the project log](./PROJECT_LOGS.md), [the OAuth verification record](./mcp-oauth-deployment.md#verification-status), and [the worker verification record](./assessment-worker-deployment.md).
