-- CreateIndex
CREATE INDEX "assessments_status_published_at_idx" ON "assessments"("status", "published_at");

-- CreateIndex
CREATE INDEX "attempts_assessment_id_status_idx" ON "attempts"("assessment_id", "status");

