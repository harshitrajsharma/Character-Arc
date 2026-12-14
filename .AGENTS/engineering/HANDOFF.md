# Handoff

## Ambient Spatial UI Phase II

PR #6 merged into `main`. Continue Phase II in [draft PR #7](https://github.com/harshitrajsharma/Character-Arc/pull/7) with the shared overlay viewport and original protected compositions. The [browser guide](../project-context/e2e-testing-guide.md#responsive-overlays-and-mobile-exam-prep) contains the fixture commands. Use the [validation record](VALIDATION.md) for the current evidence and the [backlog](BACKLOG.md#phase-ii-continuation) for remaining frontend acceptance checks. Keep hardware/device results separate from viewport and keyboard emulation.

## Assessment foundations

Work from `/workspace/Character-Arc` on `codex/assessment-production-foundations`, based on the merged assessment reliability release. Use `bash scripts/cloud-fixture/run.sh` for isolated PostgreSQL, Auth, Chromium and the pinned toolchain. Use the hosted test identity only for genuine integration verification. Its Auth endpoint was reachable, while native database connections timed out on 5432 and 6543.

See [backlog](BACKLOG.md), [validation](VALIDATION.md), [worker deployment](../project-context/assessment-worker-deployment.md), [publication architecture](../project-context/mock-tests-community-architecture.md#immutable-assessment-publications), and [OAuth deployment](../project-context/mcp-oauth-deployment.md). Do not enable the scheduler or OAuth against production without authorization. The local profiles validate the changed database and application paths and do not establish production throughput or external client interoperability.

Continue with scheduled community sessions on top of the fixed result-release job. Session admission must pin a publication and enforce the earlier of its hard deadline and individual duration. Decide who may join and how retries and intentional abandonment count. Before exposing scheduled sessions, verify the publication cannot be entered through ordinary practice, cloned with confidential keys, or reviewed through images and analysis ahead of release. Reuse the deferred result phase to hold aggregate scores and evidence while retaining a stable receipt. Confirm every score and evidence surface respects the release boundary, including home, study evidence, public rankings and MCP. Preserve legacy practice results and failed-job recovery throughout the rollout.
