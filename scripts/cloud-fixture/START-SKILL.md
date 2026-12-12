---
name: character-arc-start
description: Start and verify Character Arc in its Codex Cloud development environment.
---

Run commands from `/workspace/Character-Arc`. Use the installed toolchain in each new shell:

```bash
cd /workspace/Character-Arc
export PATH="/workspace/.character-arc-runtime/node_modules/.bin:$PATH"
export npm_config_cache=/workspace/.character-arc-runtime/npm-cache
export NODE_USE_ENV_PROXY=1 NEXT_TELEMETRY_DISABLED=1
export E2E_BASE_URL=http://127.0.0.1:3000
if command -v chromium >/dev/null 2>&1; then
  export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$(command -v chromium)"
fi
```

When the hosted PostgreSQL pooler is unreachable by native TCP, use the checked-in isolated fixture. Prepare it only when needed and keep its environment scoped to the fixture commands:

```bash
bash scripts/cloud-fixture/prepare.sh
bash scripts/cloud-fixture/run.sh npm run dev -- --hostname 127.0.0.1 --port 3200
```

With the fixture running, verify it from a separate shell:

```bash
mkdir -p scratch
bash scripts/cloud-fixture/run.sh env LANDING_BASE_URL=http://127.0.0.1:3200 node --import tsx scripts/e2e-landing-review.ts
bash scripts/cloud-fixture/run.sh env TEST_BASE_URL=http://127.0.0.1:3200 node --import tsx scripts/verify-mcp-endpoint.ts
bash scripts/cloud-fixture/run.sh node --import tsx scripts/verify-authenticated-mcp-browser.ts
bash scripts/cloud-fixture/run.sh npm run verify
```

The fixture uses checked-in Prisma migrations, repository RLS hardening, and a synthetic Supabase Auth account. Keep generated credentials under `/workspace/.character-arc-runtime/fixture` private. Hosted REST, storage, and AI Gateway checks use the existing cloud environment configuration in a separate shell.

Start the development server in its own terminal. Wait for HTTP 200 from `/` before running browser checks.

```bash
npm run dev -- --hostname 0.0.0.0 --port 3000
```

Use the configured Cloud credentials. Keep them out of terminal output, source files, and browser artifacts. The Auth and REST APIs use HTTPS. Prisma needs direct PostgreSQL connectivity to the configured pooler on ports 6543 and 5432. The HTTP allowlist alone cannot establish that path. If Cloud logs warn about `Asia/Calcutta`, use `TZ=Asia/Kolkata` for commands that need India time.

Run these checks on demand from a shell with the same setup:

```bash
curl -fsS -o /dev/null -w 'Landing HTTP %{http_code}\n' http://127.0.0.1:3000/
npm run check:env
npm run verify
mkdir -p scratch
./node_modules/.bin/tsx scripts/e2e-landing-review.ts
./node_modules/.bin/tsx scripts/verify-mcp-endpoint.ts
node --import tsx scripts/verify-authenticated-mcp-browser.ts
```

The landing and authenticated MCP review scripts must include the `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` support included in the reviewed repository changes to use the system browser. Use the provisioned E2E account and workspace for authenticated checks. The MCP browser verifier issues bounded tool reads that create normal audit records. For the assessment release review, set `RELEASE_REVIEW=1` and `E2E_EXISTING_ASSESSMENT_ID` to an authorized existing assessment, then run `npm run test:e2e`. Run the fixture-writing suite only in a dedicated disposable test environment. Do not run database migrations, registry synchronization, or production-data writes as part of startup.

To verify the production build without a live database, use the CI build placeholders:

```bash
npm run db:generate
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build DIRECT_URL='' \
  NEXT_PUBLIC_SITE_URL=https://build.invalid \
  NEXT_PUBLIC_SUPABASE_URL=https://build.invalid \
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_build_placeholder \
  SUPABASE_SECRET_KEY='' SUPABASE_SERVICE_ROLE_KEY='' AI_GATEWAY_API_KEY='' \
  node ./node_modules/next/dist/bin/next build
```

Use Playwright tracing and Chromium DevTools Protocol for browser profiling, and `node --cpu-prof` for Node profiling. Keep authenticated traces private. Commit focused changes on a task branch and use the normal Codex GitHub or `gh` workflow for an authorized pull request.
