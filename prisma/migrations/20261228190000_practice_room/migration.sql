-- CreateEnum
CREATE TYPE "practice_session_status" AS ENUM ('active', 'completed');

-- CreateEnum
CREATE TYPE "practice_session_source" AS ENUM ('user', 'agent');

-- CreateTable
CREATE TABLE "practice_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "source" "practice_session_source" NOT NULL DEFAULT 'user',
    "status" "practice_session_status" NOT NULL DEFAULT 'active',
    "question_ids" JSONB NOT NULL DEFAULT '[]',
    "filters" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "practice_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_practice_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "session_id" UUID,
    "is_correct" BOOLEAN NOT NULL,
    "time_spent_seconds" INTEGER,
    "answer_payload" JSONB NOT NULL DEFAULT '{}',
    "occurred_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_practice_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "practice_sessions_workspace_id_user_id_status_created_at_idx" ON "practice_sessions"("workspace_id", "user_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "question_practice_logs_workspace_id_user_id_question_id_occ_idx" ON "question_practice_logs"("workspace_id", "user_id", "question_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "question_practice_logs_workspace_id_user_id_is_correct_occu_idx" ON "question_practice_logs"("workspace_id", "user_id", "is_correct", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "question_practice_logs_session_id_occurred_at_idx" ON "question_practice_logs"("session_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_practice_logs" ADD CONSTRAINT "question_practice_logs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_practice_logs" ADD CONSTRAINT "question_practice_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_practice_logs" ADD CONSTRAINT "question_practice_logs_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_practice_logs" ADD CONSTRAINT "question_practice_logs_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "practice_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Deny-by-default RLS
ALTER TABLE "practice_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "question_practice_logs" ENABLE ROW LEVEL SECURITY;
