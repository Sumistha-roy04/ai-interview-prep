-- Pauses, the wait before answering and tone, for the report. Pace and filler words already have columns.
ALTER TABLE "session_analytics" ADD COLUMN "voice" JSONB;
