-- Resume-based interviews: the uploaded file, questions written from it, and which answer belongs to which.
ALTER TYPE "RoundType" ADD VALUE IF NOT EXISTS 'resume';

-- Files live in resume_files, not at a URL.
ALTER TABLE "resumes" ALTER COLUMN "file_url" DROP NOT NULL;
ALTER TABLE "resumes" ADD COLUMN "file_name" TEXT NOT NULL DEFAULT 'resume';

CREATE TABLE "resume_files" (
    "resume_id" UUID NOT NULL,
    "mime_type" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "resume_files_pkey" PRIMARY KEY ("resume_id")
);

CREATE TABLE "resume_questions" (
    "id" UUID NOT NULL,
    "bank_id" TEXT NOT NULL,
    "resume_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "difficulty" INTEGER NOT NULL,
    "prompt" TEXT NOT NULL,
    "claim" TEXT NOT NULL,
    "concern" TEXT,
    "verify" TEXT[],
    "strong_answer" TEXT[],
    "follow_ups" TEXT[],
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resume_questions_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "turns" ADD COLUMN "resume_question_id" UUID;

CREATE UNIQUE INDEX "resume_questions_bank_id_key" ON "resume_questions"("bank_id");
CREATE INDEX "resume_questions_resume_id_idx" ON "resume_questions"("resume_id");
CREATE INDEX "turns_resume_question_id_idx" ON "turns"("resume_question_id");

ALTER TABLE "resume_files" ADD CONSTRAINT "resume_files_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "resume_questions" ADD CONSTRAINT "resume_questions_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "turns" ADD CONSTRAINT "turns_resume_question_id_fkey" FOREIGN KEY ("resume_question_id") REFERENCES "resume_questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "resume_questions" ADD CONSTRAINT "resume_questions_difficulty_range" CHECK ("difficulty" BETWEEN 1 AND 5);
ALTER TABLE "resume_questions" ADD CONSTRAINT "resume_questions_kind" CHECK ("kind" IN ('project', 'skill', 'experience', 'education'));

-- As for every other table: no access through Supabase's REST API.
ALTER TABLE "resume_files" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "resume_questions" ENABLE ROW LEVEL SECURITY;
