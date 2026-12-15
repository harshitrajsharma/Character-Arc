# Native learning modules

Exam Prep and Assessments are Character Arc's built-in learning modules. Workspace identity, settings, navigation and MCP connectivity remain platform capabilities. Goals & Paths remains paused. The modules continue to use the first-party registry, existing installation IDs, versioned manifests, grants, audit records and canonical domain handlers. MCP exposes individual operations using the existing tool names.

The [product and architecture standards](./product-and-architecture.md) govern manual and agent workflows for both modules. This document describes their provisioning and implementation contracts.

## Provisioning and compatibility

Personal workspace creation provisions both native modules and their initial grants in the ownership transaction. During cold verified-user provisioning, a legacy personal workspace owned by its creator receives only missing native installation rows. Existing rows of any status keep their release reference, configuration and grants. Explicitly disabled or removed rows stay disabled until the owner chooses **Restore access**. Navigation visibility remains independent of authorization.

A unique workspace/definition constraint and `createManyAndReturn` with `skipDuplicates` handle races with another initializer or explicit restoration. Defaults are seeded only for newly inserted installations, in the same transaction. The populated workspace path performs no membership or tool writes. A missing or disabled registry definition is never fabricated or enabled. If a trusted release is missing, retry provisioning after registry synchronization. Optional capabilities are never installed by this path.

Existing workspace, `/tools` and native catalog URLs remain valid. Bookmarked native catalog details open the authorized workspace module when available. The feature overview provides owner recovery for explicitly disabled modules. Ordinary navigation leads straight to the workspace, Exam Prep or Assessments. Community remains an Assessments destination. Workspace home uses the learner's actual schedule, attempts, results and saved exams. Shared practice attempts can appear beside personal practice in the learner's history without granting membership in the organizer's workspace.

## Execution categories

- Learner interactions use bounded, revision-aware assessment synchronization and entity-scoped checklist reconciliation.
- Domain operations keep trusted manifest input, permission and audit checks for web and MCP.
- Background operations keep PostgreSQL leases, job state and canonical grading/evidence work. Native feature availability does not change any resource authorization checks.
