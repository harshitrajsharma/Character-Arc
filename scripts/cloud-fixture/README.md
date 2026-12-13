# Character Arc Cloud fixture

Use the fixture when the cloud runtime cannot connect directly to the hosted PostgreSQL test database. Run the environment install script first to provision Node, npm, Bun, dependencies, and Prisma Client. The fixture uses Docker Compose and the existing `prisma/migrations` and tool registry.

```bash
cd /workspace/Character-Arc
bash scripts/cloud-fixture/prepare.sh
bash scripts/cloud-fixture/run.sh npm run dev -- --hostname 127.0.0.1 --port 3200
```

Start the assessment worker in a separate shell against the same fixture database.
It finalizes timed attempts and grades confirmed submissions independently of the web process.

```bash
bash scripts/cloud-fixture/run.sh npm run assessment:worker
```

`prepare.sh` starts a dedicated PostgreSQL database, Supabase Auth, and an Auth gateway. PostgreSQL and the gateway bind to loopback. The script generates private credentials under `/workspace/.character-arc-runtime/fixture`, replays the checked-in migrations, applies the repository's RLS hardening, synchronizes the first-party tool registry, and verifies a synthetic account. The first browser sign-in provisions the account's workspace through the application. Repeating preparation retains that account and database.

The assessment and attempt indexes are included in the migrations. Preparation checks schema parity with `prisma migrate diff`. A fixture created with the former index helper can record migration `20261213064000_assessment_query_indexes` as applied after verifying both existing index definitions against its SQL. Fresh fixtures apply the migration normally.

`run.sh` scopes the fixture credentials to one child command. It sets the app and E2E origins to loopback and clears hosted storage, AI Gateway, and agent-key credentials in that process. Use the cloud environment's original shell configuration for checks that require hosted services.

From another shell, with the fixture server running:

```bash
cd /workspace/Character-Arc
mkdir -p scratch
bash scripts/cloud-fixture/run.sh npm run verify
bash scripts/cloud-fixture/run.sh env LANDING_BASE_URL=http://127.0.0.1:3200 node --import tsx scripts/e2e-landing-review.ts
bash scripts/cloud-fixture/run.sh env TEST_BASE_URL=http://127.0.0.1:3200 node --import tsx scripts/verify-mcp-endpoint.ts
bash scripts/cloud-fixture/run.sh node --import tsx scripts/verify-authenticated-mcp-browser.ts
```

Use Playwright tracing, Chromium DevTools Protocol, or `node --cpu-prof` for profiling. Use the placeholder build command from the environment start skill for production build verification. The fixture does not run the hosted REST or storage services.
