-- AlterTable
ALTER TABLE "profiles" ALTER COLUMN "timezone" SET DEFAULT 'Asia/Kolkata';

-- Backfill existing default UTC profiles to IST (Asia/Kolkata)
UPDATE "profiles" SET "timezone" = 'Asia/Kolkata' WHERE "timezone" = 'UTC';
