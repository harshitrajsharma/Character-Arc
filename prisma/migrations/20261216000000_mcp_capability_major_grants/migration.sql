-- CreateEnum
CREATE TYPE "mcp_grant_model" AS ENUM ('legacy_compat', 'capability_grants');

-- AlterTable
ALTER TABLE "mcp_tokens"
ADD COLUMN "purpose" TEXT,
ADD COLUMN "profile_key" TEXT,
ADD COLUMN "grant_model" "mcp_grant_model" NOT NULL DEFAULT 'legacy_compat',
ADD COLUMN "capability_grants" JSONB,
ADD COLUMN "grant_version" UUID NOT NULL DEFAULT gen_random_uuid(),
ADD COLUMN "min_runtime_floor" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "expires_at" TIMESTAMPTZ(3),
ADD COLUMN "rotated_from_id" UUID;

-- AlterTable
ALTER TABLE "mcp_connections"
ADD COLUMN "purpose" TEXT,
ADD COLUMN "grant_model" "mcp_grant_model" NOT NULL DEFAULT 'legacy_compat',
ADD COLUMN "capability_grants" JSONB,
ADD COLUMN "min_runtime_floor" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "expires_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "mcp_tokens_workspace_id_grant_model_idx" ON "mcp_tokens"("workspace_id", "grant_model");

-- CreateIndex
CREATE INDEX "mcp_tokens_rotated_from_id_idx" ON "mcp_tokens"("rotated_from_id");

-- CreateIndex
CREATE INDEX "mcp_connections_workspace_id_grant_model_idx" ON "mcp_connections"("workspace_id", "grant_model");

-- AddForeignKey
ALTER TABLE "mcp_tokens"
ADD CONSTRAINT "mcp_tokens_rotated_from_id_fkey"
FOREIGN KEY ("rotated_from_id") REFERENCES "mcp_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;
