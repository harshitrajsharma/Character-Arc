ALTER TABLE "attempts" ADD COLUMN "answer_revision" INTEGER NOT NULL DEFAULT 0;

UPDATE "attempts"
SET "answer_revision" = ("metadata"->>'answerRevision')::integer
WHERE jsonb_typeof("metadata"->'answerRevision') = 'number'
  AND "metadata"->>'answerRevision' ~ '^[1-9][0-9]*$'
  AND pg_input_is_valid("metadata"->>'answerRevision', 'integer');
