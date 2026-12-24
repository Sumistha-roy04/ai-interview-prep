-- Snapshots now also hold the language, test results and hints. Nothing has written to this column before.
ALTER TABLE "turns" ALTER COLUMN "code_snapshot" TYPE JSONB USING to_jsonb("code_snapshot");

ALTER TABLE "reports" ADD COLUMN "coding" JSONB;
