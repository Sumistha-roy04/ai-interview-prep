-- Answer evaluation: interview-level scores and structured feedback per answer. All scores are 0 to 100;
-- null means the criterion didn't apply.
ALTER TABLE "reports"
  ADD COLUMN "accuracy" INTEGER,
  ADD COLUMN "confidence" INTEGER,
  ADD COLUMN "communication" INTEGER,
  ADD COLUMN "relevance" INTEGER,
  ADD COLUMN "unscored_answers" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "reports" ADD CONSTRAINT "reports_parts_range" CHECK (
  "accuracy" BETWEEN 0 AND 100 AND "confidence" BETWEEN 0 AND 100
  AND "communication" BETWEEN 0 AND 100 AND "relevance" BETWEEN 0 AND 100
);

ALTER TABLE "turn_scores"
  ADD COLUMN "question" TEXT,
  ADD COLUMN "topic" TEXT,
  ADD COLUMN "details" JSONB;

CREATE INDEX "turn_scores_topic_idx" ON "turn_scores"("topic");
