-- AlterEnum
ALTER TYPE "assessment_job_phase" ADD VALUE 'RELEASE';

-- AlterTable
ALTER TABLE "assessment_versions" ADD COLUMN     "result_release_at" TIMESTAMPTZ(3),
ADD COLUMN     "reveal_solutions" BOOLEAN NOT NULL DEFAULT true;

