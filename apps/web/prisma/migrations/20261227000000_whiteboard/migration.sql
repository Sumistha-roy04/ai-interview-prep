-- The board is kept as data, not as a file somewhere. Nothing has written to this column before.
ALTER TABLE "turns" RENAME COLUMN "whiteboard_snapshot_url" TO "board_snapshot";
ALTER TABLE "turns" ALTER COLUMN "board_snapshot" TYPE JSONB USING to_jsonb("board_snapshot");

ALTER TABLE "reports" ADD COLUMN "board" JSONB;
