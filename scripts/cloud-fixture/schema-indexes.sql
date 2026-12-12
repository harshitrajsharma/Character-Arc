-- These two indexes are in schema.prisma and absent from the current migration history.
BEGIN;
CREATE INDEX IF NOT EXISTS "assessments_status_published_at_idx"
  ON "public"."assessments"("status", "published_at");
CREATE INDEX IF NOT EXISTS "attempts_assessment_id_status_idx"
  ON "public"."attempts"("assessment_id", "status");
COMMIT;
