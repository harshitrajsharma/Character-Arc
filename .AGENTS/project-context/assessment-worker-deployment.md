# Assessment worker deployment

The application and worker run the same monolith and use the existing PostgreSQL grading table. Submission commits a receipt and durable job together. The Node route at `/api/internal/assessment-worker` runs up to five deadline batches of 100 and up to 40 job claims per lane. It stops starting work after 20 seconds and awaits each in-flight operation. Vercel caps the request at 60 seconds. Invocations may overlap. PostgreSQL skips held locks and fences individual claims, so overlapping invocations cannot grade an attempt twice. Grade and evidence have separate retry phases. A missing tick leaves the work eligible for the next tick.

## Deployment prerequisites

1. Set the Vercel project to Node 22 and enable Fluid Compute. `vercel.json` selects Mumbai (`bom1`) for the configured South Asia pooler. Verify the actual Supabase and Vercel regions in the two dashboards. Adjust the committed region before deploying to a different Supabase region.
2. Configure `DATABASE_URL` with the TLS transaction-pooler connection on port 6543. Use `DIRECT_URL` for an approved migration client, normally session pooler port 5432 or direct native PostgreSQL. Set the existing Supabase Auth/storage and application origins from `.env.example`. Run `npm run check:env -- --production` with the target variables injected. Keep deployment and test credentials separate.
3. Set a distinct `ASSESSMENT_WORKER_SECRET` generated from at least 32 random bytes. Store it as a server-only Vercel variable. Never share it with MCP or the browser. Use `DATABASE_POOL_MAX=4`, `ASSESSMENT_REQUEST_CONCURRENCY=3` and `ASSESSMENT_GRADING_CONCURRENCY=2` initially. These are per process or per invocation, so the aggregate grows with Vercel instances and overlapping calls. Verify the actual Supavisor client limit, PostgreSQL connections and web/worker headroom before raising them.
4. The production Vercel build applies checked-in Prisma migrations using `DIRECT_URL`. Registry synchronization is a separate release operation. Coordinate the authorized `core.mock-tests` update and build activation to avoid old and new builds serving against incompatible installed releases. Verify migration status, grants, and the effective tool inventory before routing production traffic. See the [registry release audit](./mcp-capability-audit.md#f-release-lifecycle-and-failure-modes) for current behavior and rollback risks.
5. On the approved deployment, request the worker health route with the dedicated bearer. `GET` reports phase/status counts, stale leases, expired attempts and the oldest pending age. Confirm a request without the worker secret returns 404. Queue and HTTP logs should carry status and durations only. Enable alerts for failed jobs, repeatedly stalled leases, growing pending age, repeated 5xx and expired attempts surviving several ticks.

## Scheduler

Character Arc uses a two-tier worker trigger designed for Vercel Hobby and Supabase Free without Redis or external queues:

1. **Immediate post-commit wake-up:** After `executeMockTestsAttemptSubmit` commits an `IN_PROGRESS -> SUBMITTED` transition cleanly (web `submitAttemptAction` or MCP `attempt.submit`, never idempotent replays or rolled-back/already-closed calls), `scheduleAssessmentWorkerWakeUp()` registers a Next.js `after()` callback that sends an authenticated `POST` to `/api/internal/assessment-worker` using `ASSESSMENT_WORKER_SECRET` and trusted server configuration (`NEXT_PUBLIC_SITE_URL` in production, isolated `VERCEL_URL` in preview, loopback-only locally). Best-effort per-instance coalescing deduplicates concurrent burst wake-ups without distributed locks, and any wake-up failure leaves the submission receipt intact because recovery polling handles missed triggers.
2. **Conditional recovery polling (30-second interval):** Enable `pg_cron` and `pg_net` through the authorized Supabase dashboard and store the application worker endpoint and bearer in Vault under `character_arc_worker_url` and `character_arc_worker_secret`. Avoid placing secrets in SQL history or source. The cron job runs every `30 seconds` (`86,400` idle DB checks/month instead of `259,200`) and performs three separate indexed `EXISTS` checks (`assessment_grading_jobs` `PENDING` with `available_at <= statement_timestamp()` covering `GRADE`/`EVIDENCE`/`RELEASE` and backoff retries; `RUNNING` with `lease_until <= statement_timestamp()` covering stale leases; and `attempts` `'in_progress'` with `deadline_at <= statement_timestamp()` covering expired timed exams) before calling `net.http_post`. When idle, no Vault secrets are decrypted and no HTTP requests are queued. Healthy in-flight `RUNNING` leases do not block independent eligible work lanes.

**Latency trade-off for `30 seconds` recovery polling:** Interactive manual and MCP submissions register an immediate `after()` wake-up so grading starts promptly after commit rather than waiting for the scheduler tick, while unattended expired timed attempts, scheduled `RELEASE` timestamps (`resultReleaseAt`), exponential-backoff retries, and `30s` stale-lease recovery can wait up to ~30 seconds before dispatch (plus bounded worker execution time).

### Production cutover SQL (`30 seconds` conditional dispatch)

```sql
SELECT cron.schedule(
  'character-arc-assessment-worker',
  '30 seconds',
  $schedule$
DO $cron$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.assessment_grading_jobs
    WHERE status = 'PENDING'::public.assessment_job_status
      AND available_at <= statement_timestamp()
  )
  OR EXISTS (
    SELECT 1
    FROM public.assessment_grading_jobs
    WHERE status = 'RUNNING'::public.assessment_job_status
      AND lease_until <= statement_timestamp()
  )
  OR EXISTS (
    SELECT 1
    FROM public.attempts
    WHERE status = 'in_progress'::public.attempt_status
      AND deadline_at <= statement_timestamp()
  )
  THEN
    PERFORM net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'character_arc_worker_url'),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'character_arc_worker_secret'),
        'Content-Type', 'application/json'
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 55000
    );
  END IF;
END
$cron$;
  $schedule$
);
```

### Cron history retention (`7 days`, worker-scoped)

```sql
SELECT cron.schedule(
  'character-arc-assessment-worker-cron-cleanup',
  '17 3 * * *',
  $cleanup$
DELETE FROM cron.job_run_details AS run_log
USING cron.job AS job_def
WHERE run_log.jobid = job_def.jobid
  AND job_def.jobname IN (
    'character-arc-assessment-worker',
    'character-arc-assessment-worker-cron-cleanup'
  )
  AND COALESCE(run_log.end_time, run_log.start_time) < statement_timestamp() - interval '7 days';
  $cleanup$
);
```

### Rollback SQL (restore original `10 seconds` unconditional dispatch)

```sql
SELECT cron.schedule(
  'character-arc-assessment-worker',
  '10 seconds',
  $schedule$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'character_arc_worker_url'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'character_arc_worker_secret'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $schedule$
);

-- Optional cleanup job removal if rolling back retention as well:
SELECT cron.unschedule('character-arc-assessment-worker-cron-cleanup');
```

Before enabling traffic, verify repeated HTTP success in the scheduler logs. In an authorized integration environment, create a timed attempt, close the browser, confirm deadline finalization, check grading and check phase recovery after skipping a tick. Verify the HTTP route on the chosen Vercel plan and environment. Preview Deployment Protection can block scheduler or preview `after()` requests, so use an approved environment configuration with a reachable protected worker route and preserve the `30 seconds` scheduler as recovery backup. Use the dedicated bearer even when another deployment gate is enabled.

Supabase documents second-based scheduling on PostgreSQL 15.1.1.61 and newer and recommends up to eight concurrent cron jobs, each under ten minutes. Vercel Cron uses GET and the documented frequency is daily for Hobby and once per minute for Pro and Enterprise. Those cadences cannot meet the 30-second grade visibility target without another trigger. Vercel Pro lists a USD 20 monthly base with metered compute. Supabase Pro lists USD 25 monthly with compute credits and metered resources. Actual plan, credit, invocation and compute costs depend on the deployment. Use the existing supervised CLI worker when a qualified recurring HTTPS scheduler is unavailable. Turn off one execution mode before enabling the other during rollout unless load tests justify the combined concurrency.

### Free-tier monitoring

Monitor both control planes after cutover:

- **Vercel Hobby (`Observability` / `Logs`):** Confirm `/api/internal/assessment-worker` receives zero requests during idle windows and processes only submitted attempts, expiries, releases, and retries without unexpected 5xx responses or Fluid Compute spikes.
- **Supabase Free (`Reports` / `SQL Editor`):** Track database size, `pg_stat_database` CPU/disk read metrics, active Supavisor client count (`DATABASE_POOL_MAX=4`), `cron.job_run_details` row count for `character-arc-assessment-worker`, `net.http_request_queue` / `net._http_response` queue cleanliness, and periodic authenticated `GET /api/internal/assessment-worker` health (`oldestPendingMs`, `staleLeases`, `expiredAttempts`, and `FAILED` job counts).

- [Supabase Cron](https://supabase.com/docs/guides/cron) and [HTTP scheduling](https://supabase.com/docs/guides/cron/quickstart)
- [Supabase PostgreSQL connections](https://supabase.com/docs/guides/database/connecting-to-postgres) and [pricing](https://supabase.com/pricing)
- [Vercel Cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing), [function duration](https://vercel.com/docs/functions/configuring-functions/duration), [regions](https://vercel.com/docs/regions) and [pricing](https://vercel.com/pricing)

## Recovery and safe validation

The worker retries bounded failures and reclaims expired leases. After identifying and addressing a terminal failure, an authorized operator with native PostgreSQL access can run `npm run assessment:worker -- --retry-job <attempt-id>`. A failed evidence phase retains its committed grade. Check monitoring and the candidate receipt after requeue. Keep the old worker available for rollback while verifying the new scheduler. Update or remove the scheduled call first when changing execution mode.

For hosted acceptance, inject the authorized Supabase test variables on an environment with native TCP access. Run `npm run check:env`, check `SELECT 1` using `DATABASE_URL` and `DIRECT_URL`, and run `E2E_ALLOW_MUTATIONS=0 node --import tsx scripts/verify-authenticated-mcp-browser.ts` against the authorized app. Test prefabricated assessment rooms and authorized MCP reads with the existing test account. Use a separate authorized disposable test database for deadline mutations, sweeps and load tests.

The standalone Prisma index migration `20261213064000_assessment_query_indexes` adds the two declared assessment indexes to fresh databases. Check whether either index was previously installed out of band. If both exist and match the migration's index definitions, record the migration as applied under the standard Prisma pre-existing-schema procedure. Stop and reconcile any partial or different definitions before deployment. Schedule ordinary index creation away from peak assessment traffic because it takes a table write lock.

A timed result release uses the same durable job phases, leases and retries. PostgreSQL's time enforces the release timestamp. A worker version capable of handling the `RELEASE` phase must be active wherever fixed-time result publication is enabled. Stop older workers before coordinating the application and registry cutover. Any held result remains private until the configured time and successful processing.

## Production closure verification (15 December 2026)

Verified on hosted production at `main` commit `1b8b2e3334874d66328dad27aae5b03f8aa11e2d`:

- **Worker secret & health endpoint:** Production `ASSESSMENT_WORKER_SECRET` is configured; authenticated `GET /api/internal/assessment-worker` returned `1` completed `GRADE` job, `0` stale leases, and `0` expired attempts.
- **Scheduler health:** Supabase `pg_cron`, `pg_net`, and Vault are configured with a 10-second worker schedule; `10` consecutive Cron executions succeeded and `10` consecutive HTTP responses returned `200` without timeouts or errors.
- **Schema & role screening:** `anon` and `authenticated` cannot read decrypted Vault secrets; `net`, `vault`, and `cron` schemas are not exposed via the Data API (only `public` and `graphql_public` are exposed); no unexpected custom database login roles or exposed views were identified; exposed RPC screening returned only `rls_auto_enable` (ordinary RLS-enabling event trigger).
- **Documented residual risks & ongoing monitoring:** Managed `pg_net` request queue permissions remain a documented residual platform risk with no evidence of credential exposure identified; continue monitoring 10-second worker invocation frequency, database pool usage, and function compute consumption.
