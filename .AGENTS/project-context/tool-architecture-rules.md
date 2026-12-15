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

Publication can be scoped using `--tool=core.mock-tests --version=1.4.1`. An explicitly authorized remote operator uses `--target=remote-db --confirm`, one tool/version and a verified-TLS `CHARACTER_ARC_RELEASE_DATABASE_URL`. Remote operations use no implicit environment file or application connection URL. Staging R1 does not promote it for fresh installations. The preferred Mock Tests release remains 1.4.0 during the bridge phase.

### Controlled activation and rollback

- Before any pointer changes, verify the running build, web and worker compatibility, and drain incompatible revisions. Use `mcp:audit` for current pointer, canonical match and effective discovery, and verify raw protocol pages in a disposable fixture. The operator must verify serving revisions outside the CLI.
- After explicit approval, set the dedicated release database URL and use `npm run db:change-tool-release -- --target local-db --confirm --workspace WORKSPACE_UUID --installation INSTALLATION_UUID --expect 1.4.0 --version 1.4.1` in the disposable fixture. An approved hosted run selects `remote-db` with hostname and certificate validation. The CLI targets one active installation and never creates or reactivates one. It compares current status, old pointer and row timestamp, verifies both exact trusted artifacts and commits the pointer and receipt together. Existing grants are untouched.
- To restore that pointer while a compatible build is still serving, use `npm run db:change-tool-release -- --target local-db --confirm --workspace WORKSPACE_UUID --installation INSTALLATION_UUID --rollback RECEIPT_UUID`. The receipt must match the current state and previous exact published artifact. Preserve the registry run and its payload through the rollback window. A changed or missing receipt requires a fresh review. Receipts record the database role, exact prior and new release IDs and version, operation and timestamp. They contain no connection URL or credential.
- Only the explicitly tested Mock Tests 1.4.0 ↔ 1.4.1 pair supports automatic pointer changes in this phase. No application build or Vercel workflow runs registry synchronization or activation automatically.

### Historical same-version drift

Commit `b328bf8` changed Mock Tests `assessment.publish` without incrementing 1.4.0. It added the `resultReleaseAt` and `revealSolutions` inputs and updated the action description. The bridge trusts the exact reviewed post-change 1.4.0 artifact and a distinct 1.4.1 recovery release with its same handler contract. It rejects a pre-change 1.4.0 row even if the release number matches. Rows at 1.2.0 or 1.3.0 are outside this bridge. Production state is unverified.

For an unsupported or drifted pointer, record the exact installed row, fingerprint and deployed application/worker revisions using read-only diagnostics. Preserve the historical artifact and its `ToolRun` references. Stage the corrected contract under a new version. Use a separately reviewed controlled cutover with a compatible recovery build and a one-installation compare-and-set remediation based on the observed row and verified fingerprint. Rehearse against isolated data with existing attempts, pending jobs and grants. Never amend the old published row or make one version accept two manifests. The standard activation command deliberately refuses an unsupported or drifted source pointer. Validate the new effective catalog and in-flight assessment behavior before admitting traffic.

## 4. Backend Execution Logic
Keep tool actions in server-side domain services called by web entry points, MCP, and authorized workers. Use Prisma transactions for related mutations and enforce applicable workspace membership, role, resource and action permissions in the application layer. Web entry points establish identity through verified claims. MCP checks its verified principal, trusted installation, grants, and resource-level agent access. Do not use `supabase.rpc(...)` for domain execution.

## 5. User Provisioning
User setup is handled lazily in the application layer, avoiding fragile SQL database triggers.
- **Location:** `lib/auth/provision.ts` (`ensureUserProvisioned`)
- **Rule:** Do NOT use `on_auth_user_created` postgres triggers. The application guarantees the user has a Profile and a Personal Workspace by running the provisioning transaction upon session verification.
