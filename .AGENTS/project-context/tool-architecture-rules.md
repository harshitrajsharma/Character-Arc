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

## 3. Database Synchronization (The "Seed")
We do NOT use a traditional `seed.ts` file filled with dummy data or hardcoded inserts. Instead, we use a dynamic Synchronization Script.
- **Location:** `lib/tools/sync-registry.ts`
- **How it works:** The script calls `listFirstPartyToolManifests()`, iterates over every registered tool, and idempotently `upserts` its definitions, `BlockTypes`, and `BlockRelationTypes` into the Prisma database.
- **Execution:** `prisma.config.ts` maps `migrations.seed` to `bun run db:sync-registry` for Prisma 7. Run it explicitly using `npx prisma db seed` or the direct package command. Prisma 7 no longer automatically seeds during migrate dev/reset; never reset a user's database to synchronize the registry. Repeated `--tool=core.exam-prep --tool=core.mock-tests` arguments support a scoped release sync and validate unknown keys before writes. Importing the module does not execute its CLI. The default unfiltered seed still synchronizes all registered definitions, without creating demo user data.

## 4. Backend Execution Logic
Keep tool actions in server-side domain services called by web entry points, MCP, and authorized workers. Use Prisma transactions for related mutations and enforce applicable workspace membership, role, resource and action permissions in the application layer. Web entry points establish identity through verified claims. MCP checks its verified principal, trusted installation, grants, and resource-level agent access. Do not use `supabase.rpc(...)` for domain execution.

## 5. User Provisioning
User setup is handled lazily in the application layer, avoiding fragile SQL database triggers.
- **Location:** `lib/auth/provision.ts` (`ensureUserProvisioned`)
- **Rule:** Do NOT use `on_auth_user_created` postgres triggers. The application guarantees the user has a Profile and a Personal Workspace by running the provisioning transaction upon session verification.
