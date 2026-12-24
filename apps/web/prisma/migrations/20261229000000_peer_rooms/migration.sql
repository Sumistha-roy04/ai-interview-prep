-- Mock interviews between two people. Nothing has written to peer_rooms before.
ALTER TABLE "peer_rooms" RENAME COLUMN "livekit_room" TO "code";
ALTER INDEX "peer_rooms_livekit_room_key" RENAME TO "peer_rooms_code_key";

ALTER TABLE "peer_rooms"
  ADD COLUMN "host_role" TEXT NOT NULL DEFAULT 'interviewer',
  ADD COLUMN "host_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "guest_name" TEXT,
  ADD COLUMN "company_mode" "CompanyMode" NOT NULL DEFAULT 'general',
  ADD COLUMN "round_type" "RoundType" NOT NULL DEFAULT 'behavioral',
  ADD COLUMN "difficulty" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN "notes" JSONB,
  ADD COLUMN "scorecard" JSONB,
  ADD COLUMN "private_notes" TEXT;

ALTER TABLE "peer_rooms" ADD CONSTRAINT "peer_rooms_host_role" CHECK ("host_role" IN ('interviewer', 'candidate'));
ALTER TABLE "peer_rooms" ADD CONSTRAINT "peer_rooms_difficulty_range" CHECK ("difficulty" BETWEEN 1 AND 5);
ALTER TABLE "peer_rooms" ADD CONSTRAINT "peer_rooms_language" CHECK ("language" IN ('en', 'hi'));
ALTER TABLE "peer_rooms" ADD CONSTRAINT "peer_rooms_two_people" CHECK ("guest_id" IS NULL OR "guest_id" <> "host_id");
