-- AlterTable
ALTER TABLE "attempts" ADD COLUMN     "version_id" UUID;

-- CreateTable
CREATE TABLE "assessment_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "revision" BIGINT NOT NULL,
    "title" TEXT NOT NULL,
    "duration_minutes" INTEGER,
    "instructions" TEXT,
    "blueprint" JSONB NOT NULL,
    "benchmarks" JSONB NOT NULL,
    "grading_rules" JSONB NOT NULL,
    "published_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_version_questions" (
    "version_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "section" TEXT,
    "marks" DECIMAL(8,2) NOT NULL,
    "negative_marks" DECIMAL(8,2) NOT NULL,
    "kind" "question_kind" NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "content" JSONB NOT NULL,

    CONSTRAINT "assessment_version_questions_pkey" PRIMARY KEY ("version_id","question_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assessment_versions_assessment_id_revision_key" ON "assessment_versions"("assessment_id", "revision");

-- CreateIndex
CREATE INDEX "assessment_version_questions_question_id_idx" ON "assessment_version_questions"("question_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_version_questions_version_id_position_key" ON "assessment_version_questions"("version_id", "position");

-- CreateIndex
CREATE INDEX "attempts_version_id_idx" ON "attempts"("version_id");

-- AddForeignKey
ALTER TABLE "assessment_versions" ADD CONSTRAINT "assessment_versions_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("block_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_version_questions" ADD CONSTRAINT "assessment_version_questions_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "assessment_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_version_questions" ADD CONSTRAINT "assessment_version_questions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "assessment_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

