ALTER TABLE "attempts" ADD COLUMN "deadline_at" TIMESTAMPTZ(3);

UPDATE "attempts" AS attempt
SET "deadline_at" = CASE
  WHEN jsonb_typeof(attempt."metadata"->'deadlineAt') = 'null' THEN NULL
  WHEN jsonb_typeof(attempt."metadata"->'deadlineAt') = 'string'
    AND pg_input_is_valid(attempt."metadata"->>'deadlineAt', 'timestamp with time zone')
    THEN (attempt."metadata"->>'deadlineAt')::timestamptz
  ELSE attempt."started_at" + make_interval(mins => assessment."duration_minutes")
END
FROM "assessments" AS assessment
WHERE attempt."assessment_id" = assessment."block_id" AND attempt."status" = 'in_progress';

CREATE INDEX "attempts_status_deadline_at_id_idx" ON "attempts" ("status", "deadline_at", "id");

CREATE TYPE "assessment_job_status" AS ENUM ('PENDING', 'RUNNING', 'COMPLETE', 'FAILED');
CREATE TYPE "assessment_job_phase" AS ENUM ('GRADE', 'EVIDENCE');

CREATE TABLE "assessment_grading_jobs" (
  "attempt_id" UUID NOT NULL,
  "auto_submitted" BOOLEAN NOT NULL DEFAULT false,
  "submission_run_id" UUID,
  "evidence_payload" JSONB,
  "phase" "assessment_job_phase" NOT NULL DEFAULT 'GRADE',
  "status" "assessment_job_status" NOT NULL DEFAULT 'PENDING',
  "failures" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lease_until" TIMESTAMPTZ(3),
  "claim_token" UUID,
  "last_error" TEXT,
  "completed_at" TIMESTAMPTZ(3),
  CONSTRAINT "assessment_grading_jobs_pkey" PRIMARY KEY ("attempt_id"),
  CONSTRAINT "assessment_grading_jobs_attempt_id_fkey" FOREIGN KEY ("attempt_id")
    REFERENCES "attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "assessment_grading_jobs_status_available_at_attempt_id_idx"
  ON "assessment_grading_jobs" ("status", "available_at", "attempt_id");
CREATE INDEX "assessment_grading_jobs_status_lease_until_idx"
  ON "assessment_grading_jobs" ("status", "lease_until");

ALTER TABLE "assessment_grading_jobs" ENABLE ROW LEVEL SECURITY;
