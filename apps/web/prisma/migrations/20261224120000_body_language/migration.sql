-- The camera percentages over time and what lowered the posture score. The totals already have their own columns.
ALTER TABLE "session_analytics" ADD COLUMN "body_language" JSONB;
