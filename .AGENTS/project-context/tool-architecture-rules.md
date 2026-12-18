# Tool Architecture & Data Layer Rules

This document defines the implementation rules for creating, registering, and syncing tools. Product scope and cross-interface domain rules are defined in the [product and architecture standards](./product-and-architecture.md#architectural-principles).

PostgreSQL is the persistent source of truth for domain records. Version-controlled TypeScript manifests define the tool registry. Keep business logic in shared server-side TypeScript services that use Prisma. Do not write custom PostgreSQL triggers or RPCs for business logic or manually edit SQL migrations.

## 1. Tool Manifests (The Source of Truth)
Every tool must define its entire configuration (metadata, block types, relation types, and actions) in a static TypeScript manifest file. 
- **Location:** `lib/tools/definitions/[tool-name]/manifest.ts`
- **Format:** Must use `parseToolManifest` from `@/lib/tools/contracts` to ensure type-safety.
- **Why:** This ensures that configuration lives in version control and is strongly typed. Do not hardcode block definitions into the database directly.

## 2. Tool Registry
Once a manifest is created, it must be registered in the central tool registry.
- **Location:** `lib/tools/registry.ts`
- **Action:** Import the manifest and add it to the `firstPartyManifests` Map. This exposes the tool to the rest of the application via `listFirstPartyToolManifests()`.

## 3. Database publication and activation

`npm run db:sync-registry` is the local fixture/Prisma seed publication command. It stages trusted artifacts and dependencies in a serializable transaction. It preserves definition enablement, installation pointers, status, identity and grants. Existing versions can only be published with identical canonical content and schema version. A conflicting stored manifest aborts publication. The Git fingerprint ledger locks canonical manifest, module-owned capability declaration and binding metadata for each version. Run `npm run tools:validate` to check it. CI also compares the checked-in ledger with its trusted base commit.

Publication can be scoped using `--tool=core.mock-tests --version=1.4.1`. An explicitly authorized remote operator supplies `--target=remote-db --confirm --project-ref=REF`, one tool/version and `CHARACTER_ARC_RELEASE_DATABASE_URL` (or runs the interactive helper `npm run db:sync-registry:remote`, which masks URL input on a TTY, infers or prompts for the 20-char `projectRef`, strips accidental surrounding quotes from optional CA file paths, validates with `releaseDatabaseConfig`, requires typing the exact `projectRef`, and stages sequentially without changing installed pointers). Add `--ca=PATH` for the trusted Supabase PEM. A direct hostname or the session pooler’s tenant-qualified username must identify the expected project. The SQL database name must also match the URL. The client verifies the certificate and hostname throughout. Remote operations use no implicit environment file or application connection URL. Existing shared block kinds, ownership, storage schema versions, relation endpoints and cardinality must match. Staging may insert dependencies and never updates existing block or relation metadata. Shared labels remain as published. Incompatible changes require an independently reviewed data migration and cutover. Activation and rollback verify the relevant shared metadata. Default new-workspace provisioning in `firstPartyManifests` uses `core.exam-prep@1.16.0` and `core.mock-tests@1.7.0` (while keeping all prior immutable releases in `releaseArtifacts`).

### Controlled activation and rollback

- Before any pointer changes, verify the running build, web and worker compatibility, and drain incompatible revisions. Use `mcp:audit` for current pointer, canonical match and effective discovery, and verify raw protocol pages in a disposable fixture. The operator must verify serving revisions outside the CLI.
- After explicit approval, set the dedicated release database URL and use `npm run db:change-tool-release -- --target local-db --confirm --workspace WORKSPACE_UUID --installation INSTALLATION_UUID --expect 1.4.0 --version 1.4.1` in the disposable fixture. An approved hosted run selects `remote-db --project-ref REF` and can add `--ca PATH`. Alternatively, for controlled multi-workspace promotion after staging latest releases with `npm run db:sync-registry:remote`, run `npm run db:promote-releases:remote` (masked TTY input, workspace inspection, promote-all or single-workspace selection, `projectRef` confirmation, per-installation `Serializable` transaction via `changeInstalledRelease`, and full receipt logging). Normal activation targets one active installation. The CLI never creates or reactivates an installation. It compares current status, old pointer and row timestamp, verifies both exact trusted artifacts and commits the pointer and receipt together. Existing grants are untouched.
- To restore that pointer while a compatible build is still serving, use `npm run db:change-tool-release -- --target local-db --confirm --workspace WORKSPACE_UUID --installation INSTALLATION_UUID --rollback RECEIPT_UUID`. The receipt must match the current state and previous exact published artifact. Preserve the registry run and its payload through the rollback window. A changed or missing receipt requires a fresh review. Receipts record the database role, exact prior and new release IDs and version, operation and timestamp. They contain no connection URL or credential.
- Automatic pointer activation and rollback in `changeInstalledRelease` authorize strictly via the reviewed `canChangeInstalledRelease` allowlist in `lib/tools/registry.ts` (including `core.mock-tests` `1.4.0 <-> 1.4.1`, `1.4.0 <-> 1.6.0`, `1.4.1 <-> 1.6.0`, `1.5.0 <-> 1.6.0`, `1.4.0 <-> 1.7.0`, `1.4.1 <-> 1.7.0`, `1.5.0 <-> 1.7.0`, `1.6.0 <-> 1.7.0` and `core.exam-prep` `1.12.0 <-> 1.14.0`, `1.13.0 <-> 1.14.0`, `1.12.0 <-> 1.15.0`, `1.13.0 <-> 1.15.0`, `1.14.0 <-> 1.15.0`, `1.12.0 <-> 1.16.0`, `1.13.0 <-> 1.16.0`, `1.14.0 <-> 1.16.0`, `1.15.0 <-> 1.16.0`), canonical manifest fingerprint equality, and schema version checks—supporting approved cross-handler-version bridges while blocking unreviewed jumps (`1.12.0 -> 1.13.0`, `1.4.0 -> 1.5.0`). No application build or Vercel workflow runs registry synchronization or activation automatically.

### Historical same-version drift

Commit `b328bf8` changed Mock Tests `assessment.publish` without incrementing 1.4.0. It added the `resultReleaseAt` and `revealSolutions` inputs and updated the action description. The bridge trusts the exact reviewed post-change 1.4.0 artifact and a distinct 1.4.1 recovery release with its same handler contract. It rejects a pre-change 1.4.0 row even if the release number matches. Rows at 1.2.0 or 1.3.0 are outside this bridge. The independent operator reported that production now serves the exact reviewed 1.4.0 release and the expected 20 OAuth tools. The correction branch did not independently inspect or change hosted state.

For an unsupported or drifted pointer, record the exact installed row, fingerprint and deployed application/worker revisions using read-only diagnostics. Preserve the historical artifact and its `ToolRun` references. Stage the corrected contract under a new version. Use a separately reviewed controlled cutover with a compatible recovery build and a one-installation compare-and-set remediation based on the observed row and verified fingerprint. Rehearse against isolated data with existing attempts, pending jobs and grants. Never amend the old published row or make one version accept two manifests. The standard activation command deliberately refuses an unsupported or drifted source pointer. Validate the new effective catalog and in-flight assessment behavior before admitting traffic.

### Inactive historical installations

For an explicitly approved inactive recovery, add `--recover-inactive DISABLED` (or `REMOVED`), `--expect-release-id UUID`, and `--expect-fingerprint SHA256` to the targeted pointer command. Supply the current historical version with `--expect` and the reviewed exact published target with `--version`. The canonical manifest fingerprint, pointer, timestamp, workspace and inactive status bind the operation. The receipt preserves the historical pointer. The operation leaves all grants and the inactive status in place. The workspace owner can re-enable the installation separately under the normal owner checks. Automated rollback applies to exact compatible active pairs and refuses recovery receipts. Correcting an inactive recovery requires a separately reviewed operation instead of restoring an unsupported artifact with the rollback command.

### Hosted rollout sequence

1. After review and CI, compare the installed 1.4.0 artifact and effective tools against a read-only production snapshot. Use the explicit project ref and trusted CA. Keep snapshot evidence separate from raw MCP tool discovery.
2. Deploy a reviewed build and matching workers that trust the installed exact 1.4.0 artifact. Keep installations pinned to 1.4.0, and verify authenticated discovery and normal attempts while serving revisions overlap.
3. If that deployment fails, roll back to a serving build that trusts 1.4.0. Keep the installed pointer through rollout and rollback. The current correction work does not authorize staging or activating 1.4.1 in production.
4. For a separately approved future bridge, verify both application revisions and workers against both exact artifacts and shared metadata, then stage without moving pointers. Drain incompatible revisions, use a targeted CAS canary with a stored receipt, and verify live catalog, pinned attempts, and pending grading. Roll pointers back using verified receipts before reverting to an app build that trusts only the older artifact. Refresh external discovery after server verification.

## 4. Backend Execution Logic
Keep tool actions in server-side domain services called by web entry points, MCP, and authorized workers. Use Prisma transactions for related mutations and enforce applicable workspace membership, role, resource and action permissions in the application layer. Web entry points establish identity through verified claims. MCP checks its verified principal, trusted installation, grants, and resource-level agent access. Do not use `supabase.rpc(...)` for domain execution.

## 5. User Provisioning
User setup is handled lazily in the application layer, avoiding fragile SQL database triggers.
- **Location:** `lib/auth/provision.ts` (`ensureUserProvisioned`)
- **Rule:** Do NOT use `on_auth_user_created` postgres triggers. The application guarantees the user has a Profile and a Personal Workspace by running the provisioning transaction upon session verification.
