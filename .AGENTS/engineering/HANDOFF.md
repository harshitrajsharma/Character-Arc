# Handoff

Work from `/workspace/Character-Arc` on `codex/character-arc-assessment-reliability`. Wrap commands with `bash scripts/cloud-fixture/run.sh` to use its isolated credentials, browser, and toolchain. The assessed production build uses port 3201 and the local worker runs separately.

Read the [backlog](BACKLOG.md) and [validation record](VALIDATION.md) before selecting another task. Follow the [worker and rollout instructions](../project-context/mock-tests-community-architecture.md#durable-assessment-submission-and-grading) for the approved release process. The worker needs a supervised process with native PostgreSQL connectivity. The grading migration was applied only on isolated local databases. Hosted verification remains open pending an approved native route to the existing test database. Use Prisma `SELECT 1`, then verify hosted sign-in, workspace loading, MCP and the worker in an authorized integration environment.
