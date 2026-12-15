import { prisma } from "@/lib/prisma"

export const ASSESSMENT_WORKER_CRON_JOB_NAME = "character-arc-assessment-worker"
export const ASSESSMENT_WORKER_RETENTION_JOB_NAME =
  "character-arc-assessment-worker-cron-cleanup"
export const ASSESSMENT_WORKER_RECOVERY_INTERVAL = "30 seconds"
export const ASSESSMENT_WORKER_PREVIOUS_INTERVAL = "10 seconds"
export const ASSESSMENT_WORKER_HISTORY_RETENTION_DAYS = 7

type RawQueryExecutor = Pick<typeof prisma, "$queryRaw" | "$queryRawUnsafe">

/**
 * Canonical indexed readiness predicate mirroring `submission.ts` (`selectExpired`)
 * and `grading-jobs.ts` (`claimGradingJob`).
 *
 * Uses three independent `EXISTS` subselects with `STABLE` `statement_timestamp()`
 * so each branch maps directly onto an existing composite B-tree index without
 * suppressing independent work lanes while another job lease is active.
 */
export const ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL = `EXISTS (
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
)`

export const ASSESSMENT_WORKER_ELIGIBILITY_QUERY_SQL = `SELECT (${ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL}) AS "eligible"`

export const ASSESSMENT_WORKER_CONDITIONAL_DISPATCH_SQL = `DO $cron$
BEGIN
  IF ${ASSESSMENT_WORKER_ELIGIBILITY_PREDICATE_SQL.replace(/\n/g, "\n  ")}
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
$cron$;`

export const ASSESSMENT_WORKER_CUTOVER_SQL = `SELECT cron.schedule(
  '${ASSESSMENT_WORKER_CRON_JOB_NAME}',
  '${ASSESSMENT_WORKER_RECOVERY_INTERVAL}',
  $schedule$
${ASSESSMENT_WORKER_CONDITIONAL_DISPATCH_SQL}
  $schedule$
);`

export const ASSESSMENT_WORKER_ROLLBACK_SQL = `SELECT cron.schedule(
  '${ASSESSMENT_WORKER_CRON_JOB_NAME}',
  '${ASSESSMENT_WORKER_PREVIOUS_INTERVAL}',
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
);`

export const ASSESSMENT_WORKER_RETENTION_DELETE_SQL = `DELETE FROM cron.job_run_details AS run_log
USING cron.job AS job_def
WHERE run_log.jobid = job_def.jobid
  AND job_def.jobname IN (
    '${ASSESSMENT_WORKER_CRON_JOB_NAME}',
    '${ASSESSMENT_WORKER_RETENTION_JOB_NAME}'
  )
  AND COALESCE(run_log.end_time, run_log.start_time) < statement_timestamp() - interval '${ASSESSMENT_WORKER_HISTORY_RETENTION_DAYS} days';`

export const ASSESSMENT_WORKER_RETENTION_SCHEDULE_SQL = `SELECT cron.schedule(
  '${ASSESSMENT_WORKER_RETENTION_JOB_NAME}',
  '17 3 * * *',
  $cleanup$
${ASSESSMENT_WORKER_RETENTION_DELETE_SQL}
  $cleanup$
);`

export const ASSESSMENT_WORKER_RETENTION_UNSCHEDULE_SQL = `SELECT cron.unschedule('${ASSESSMENT_WORKER_RETENTION_JOB_NAME}');`

export type WorkerEligibilityBreakdown = {
  eligible: boolean
  pendingWork: boolean
  staleLease: boolean
  expiredAttempt: boolean
}

/**
 * Evaluates whether any actionable worker work currently exists in PostgreSQL
 * using the canonical three-branch indexed readiness predicate.
 */
export async function checkAssessmentWorkerEligibility(
  db: RawQueryExecutor = prisma
): Promise<boolean> {
  const [row] = await db.$queryRawUnsafe<Array<{ eligible: boolean }>>(
    ASSESSMENT_WORKER_ELIGIBILITY_QUERY_SQL
  )
  return Boolean(row?.eligible)
}

/**
 * Breaks down which independent eligibility predicate(s) matched for verification
 * and read-only diagnostics without modifying PostgreSQL state.
 */
export async function inspectAssessmentWorkerEligibility(
  db: RawQueryExecutor = prisma
): Promise<WorkerEligibilityBreakdown> {
  const [row] = await db.$queryRaw<Array<WorkerEligibilityBreakdown>>`
    SELECT
      (
        EXISTS (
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
      ) AS "eligible",
      EXISTS (
        SELECT 1
        FROM public.assessment_grading_jobs
        WHERE status = 'PENDING'::public.assessment_job_status
          AND available_at <= statement_timestamp()
      ) AS "pendingWork",
      EXISTS (
        SELECT 1
        FROM public.assessment_grading_jobs
        WHERE status = 'RUNNING'::public.assessment_job_status
          AND lease_until <= statement_timestamp()
      ) AS "staleLease",
      EXISTS (
        SELECT 1
        FROM public.attempts
        WHERE status = 'in_progress'::public.attempt_status
          AND deadline_at <= statement_timestamp()
      ) AS "expiredAttempt"
  `
  return (
    row ?? {
      eligible: false,
      pendingWork: false,
      staleLease: false,
      expiredAttempt: false,
    }
  )
}
