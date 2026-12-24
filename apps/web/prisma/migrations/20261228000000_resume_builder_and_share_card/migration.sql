-- Resumes written in the builder. The PDF is made on request, so only the content is stored.
CREATE TABLE "resume_drafts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "resume_id" UUID,
    "title" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "resume_drafts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "resume_drafts_user_id_updated_at_idx" ON "resume_drafts"("user_id", "updated_at" DESC);
CREATE INDEX "resume_drafts_resume_id_idx" ON "resume_drafts"("resume_id");
ALTER TABLE "resume_drafts" ADD CONSTRAINT "resume_drafts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "resume_drafts" ADD CONSTRAINT "resume_drafts_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- What a public report card shows besides the scores. share_slug and is_public have been here since the first migration.
ALTER TABLE "reports"
    ADD COLUMN "share_name" TEXT,
    ADD COLUMN "share_strengths" BOOLEAN NOT NULL DEFAULT false;

-- Same rule as the other tables: no access through Supabase's REST API.
ALTER TABLE "resume_drafts" ENABLE ROW LEVEL SECURITY;
