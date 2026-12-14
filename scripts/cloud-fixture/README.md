# Character Arc in Codex Cloud

This development environment runs PostgreSQL 17, Supabase Auth, Storage, and the Supabase gateway as native Linux processes. Next.js and the assessment worker use the same isolated database. The setup targets the Debian x86-64 Cloud image. The pinned Supabase CLI is 3.6.0, with PostgreSQL 17.12.0.006-r0, Auth v2.199.0-r0, and Storage v1.106.5-r0.

## First start

In the Cloud environment, configure an owner-only HTTP Preview on port 3000. Run the following in the Cloud terminal from the Character Arc checkout. Use the exact preview URL from the environment, or leave the variable unset for workstation-local access inside Cloud.

```bash
cd /workspace/Character-Arc
export CHARACTER_ARC_PREVIEW_URL='https://YOUR-ENVIRONMENT--3000--preview.chatgpt.site/'
bash scripts/cloud-fixture/install.sh
bash scripts/cloud-fixture/prepare.sh
bash scripts/cloud-fixture/seed.sh
```

The CLI stack owner writes port metadata under the agent’s own `~/.supabase`. Use the Cloud terminal or the outer executor permission when starting, stopping, or resetting the native stack from a sandboxed Codex tool. Service data, downloaded artifacts, and private credentials are stored under `/workspace/.character-arc-runtime`. The preview origin is remembered on this machine after startup.

The first start downloads the archive versions from Supabase's official S3 mirror over verified HTTPS using the Cloud network proxy. A temporary loopback HTTP server gives those archives to the pinned CLI, which verifies their release hashes before extraction. Once dependencies and archives are present, startup can reuse them.

Start the application and grading worker in separate Cloud terminals.

```bash
bash scripts/cloud-fixture/run.sh npm run dev -- --hostname 0.0.0.0 --port 3000
bash scripts/cloud-fixture/run.sh npm run assessment:worker
```

Open your private Cloud preview and sign in at `/login` as `character-arc-cloud-fixture@example.com`. The workspace includes a GATE CSE plan, a timed practice attempt, a submitted practice awaiting release, a graded diagnostic, and a paper available to start. The second account, `character-arc-reviewer@example.com`, has its own workspace and editor access to the learner’s workspace. Read the generated development password from the Cloud terminal when you need it.

```bash
bash scripts/cloud-fixture/run.sh node -p 'process.env.E2E_USER_PASSWORD'
# For the reviewer, read FIXTURE_REVIEWER_PASSWORD instead.
```

The preview exposes the Next.js app. Browser Supabase Auth calls use the same app origin under `/api/local-supabase/auth/v1`. The route permits the browser Auth operations and does not forward preview cookies or add privileged credentials. PostgreSQL and the Supabase gateway listen on loopback. Question images use the application’s authorized upload and download routes and a private Storage bucket.

Local email accounts can sign in and sign up. The minimal stack automatically confirms local email signups. Google OAuth and email delivery for verification or password recovery require additional provider or mail setup. It does not run PostgREST, Realtime, Studio, analytics, Edge Functions, a connection pooler, or image transformation. Character Arc uses Prisma for app data and its Next.js endpoint for MCP.

## Commands

| Operation | Command |
| --- | --- |
| Install locked dependencies and generate Prisma | `bash scripts/cloud-fixture/install.sh` |
| Start the local Supabase services | `bash scripts/cloud-fixture/native.sh start` |
| Apply migrations and sync the first-party registry | `bash scripts/cloud-fixture/prepare.sh migrate` |
| Ensure services, migrate, and configure the accounts and bucket | `bash scripts/cloud-fixture/prepare.sh` |
| Seed plans, question bank, attempts, and results | `bash scripts/cloud-fixture/seed.sh` |
| Start Next.js with hot reload | `bash scripts/cloud-fixture/run.sh npm run dev -- --hostname 0.0.0.0 --port 3000` |
| Start background grading | `bash scripts/cloud-fixture/run.sh npm run assessment:worker` |
| Check Auth, Storage, and Prisma connectivity | `bash scripts/cloud-fixture/native.sh status` |
| Stop local Supabase and retain data | `bash scripts/cloud-fixture/native.sh stop` |
| Reset and reseed the native stack | `bash scripts/cloud-fixture/native.sh reset --confirm` |

Stop Next.js and the worker before resetting. Reset removes the named native stack’s local database, Auth users, and uploaded blobs. It rebuilds the stack, reapplies migrations, and reseeds the data. Do not use this command to discard work you want to keep. Starting or reseeding without reset retains existing records. After moving to a different preview origin, stop the native stack, set the new origin, run preparation, and restart the app.

## Database and verification

Supabase bootstraps its platform schemas, roles, extensions, and Auth and Storage migrations. Character Arc creates a separate `character_arc_fixture` database in that local cluster. It runs the checked-in Prisma migrations in order, verifies schema parity, enables the repository’s RLS hardening, and synchronizes the tool registry. There are no checked-in Supabase SQL migrations to replay. The app’s canonical provisioning and exam-prep services populate the demo syllabus. Assessment publications use the production snapshot code and submitted attempts use the grading queue. Auth identities, passwords, and application records are synthetic.

The wrapper requires the dedicated loopback database, direct URL, and API origin before executing commands. It supplies the local publishable and server-side Storage keys and clears hosted AI Gateway, MCP, and alternative Supabase service-role bindings. Keep generated state and logs private.

Use the installed system Chromium, or install the matching Playwright Chromium using `node_modules/.bin/playwright install chromium` if the image lacks Chromium. Run browser and MCP mutation checks only against this local fixture.

```bash
bash scripts/cloud-fixture/run.sh node --import tsx scripts/cloud-fixture/verify-preview.ts --forwarded-preview
bash scripts/cloud-fixture/run.sh node --import tsx scripts/cloud-fixture/verify-preview.ts
bash scripts/cloud-fixture/run.sh env E2E_ALLOW_MUTATIONS=1 node --import tsx scripts/e2e-syllabus-progress-review.ts
bash scripts/cloud-fixture/run.sh env E2E_ALLOW_MUTATIONS=1 node --import tsx scripts/verify-mcp-fixture-workflow.ts
bash scripts/cloud-fixture/run.sh env E2E_ALLOW_MUTATIONS=1 npm run test:e2e
```

The forwarded-preview check exercises the running app with the preview host and HTTPS origin using browser request interception. To exercise Codex’s outer authorization, open the actual preview in the signed-in owner’s browser.

## Measured on the Cloud image

The tested machine ran Debian 13 x86-64 with glibc 2.41, a cgroup quota of 2 CPU cores and 8 GiB RAM, and a 7.9 GiB workspace filesystem. The managed rootless Docker daemon responded and ran the saved Auth fixture. Creating a second full-size Storage container exhausted writable disk with Docker’s VFS driver, so the development setup uses the native stack.

The first native stack bootstrap from locally downloaded archives took about 24 seconds. A new project using the prepared cache took about 16 seconds including the app database, all 16 migrations, schema diff, RLS check, account provisioning, and registry sync. The first Next.js login route took about 11 seconds to compile and respond. Initial browser checks used the image’s Chromium with one headless browser at a time.

The native CLI and compressed archives used about 278 MiB. The extracted runtime used about 597 MiB. The locked app dependencies took about 1.5 GiB, the Node/npm/Bun toolchain 580 MiB, and the warmed Next.js development build about 153 MiB. A 31-second active browser sample averaged 1.81 CPU cores across the cgroup and reached 7.19 GiB including page cache and the pre-existing scratch fixture. In that sample the browser process tree peaked at about 885 MiB and the Next.js tree at about 2.7 GiB summed RSS. Shared pages can be counted in more than one process. Run browser suites sequentially on the 8 GiB profile.

After the browser exited, a 13-second idle sample averaged 0.38 CPU cores and reached 6.09 GiB cgroup memory including cache. Summed RSS was about 934 MiB for Supabase, 2.2 GiB for warmed Next.js and 137 MiB for the worker. About 1.6 GiB of workspace disk remained.
