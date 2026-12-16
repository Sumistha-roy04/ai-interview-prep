-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateEnum
CREATE TYPE "RoundType" AS ENUM ('behavioral', 'coding', 'system_design');

-- CreateEnum
CREATE TYPE "CompanyMode" AS ENUM ('google', 'microsoft', 'amazon', 'startup', 'general');

-- CreateEnum
CREATE TYPE "Persona" AS ENUM ('normal', 'stress');

-- CreateEnum
CREATE TYPE "Speaker" AS ENUM ('ai', 'user');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('created', 'live', 'ended', 'scored', 'failed');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "target_role" TEXT,
    "target_companies" TEXT[],
    "language" TEXT NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resumes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "file_url" TEXT NOT NULL,
    "parsed_text" TEXT,
    "parsed_json" JSONB,
    "ats_text" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resume_reviews" (
    "id" UUID NOT NULL,
    "resume_id" UUID NOT NULL,
    "overall_score" INTEGER NOT NULL,
    "section_scores" JSONB NOT NULL,
    "suggestions" JSONB NOT NULL,
    "rewritten_bullets" JSONB,
    "model" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resume_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_descriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "company" TEXT,
    "title" TEXT,
    "raw_text" TEXT NOT NULL,
    "embedding" vector(1536),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_descriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jd_matches" (
    "id" UUID NOT NULL,
    "resume_id" UUID NOT NULL,
    "jd_id" UUID NOT NULL,
    "fit_score" INTEGER NOT NULL,
    "missing_skills" TEXT[],
    "tailored_questions" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "jd_matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL,
    "company_mode" "CompanyMode" NOT NULL,
    "round_type" "RoundType" NOT NULL,
    "topic" TEXT NOT NULL,
    "difficulty" INTEGER NOT NULL,
    "prompt" TEXT NOT NULL,
    "rubric" JSONB NOT NULL,
    "model_answer" TEXT,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interview_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "resume_id" UUID,
    "jd_id" UUID,
    "company_mode" "CompanyMode" NOT NULL DEFAULT 'general',
    "round_type" "RoundType" NOT NULL DEFAULT 'behavioral',
    "persona" "Persona" NOT NULL DEFAULT 'normal',
    "language" TEXT NOT NULL DEFAULT 'en',
    "avatar_id" TEXT NOT NULL,
    "scene" TEXT NOT NULL DEFAULT 'office',
    "status" "SessionStatus" NOT NULL DEFAULT 'created',
    "started_at" TIMESTAMPTZ,
    "ended_at" TIMESTAMPTZ,
    "recording_url" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interview_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "turns" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "speaker" "Speaker" NOT NULL,
    "text" TEXT NOT NULL,
    "start_ms" INTEGER NOT NULL,
    "end_ms" INTEGER NOT NULL,
    "question_id" UUID,
    "code_snapshot" TEXT,
    "whiteboard_snapshot_url" TEXT,

    CONSTRAINT "turns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "turn_scores" (
    "turn_id" UUID NOT NULL,
    "rubric_scores" JSONB NOT NULL,
    "overall" INTEGER NOT NULL,
    "feedback" TEXT NOT NULL,
    "model_answer" TEXT,
    "is_weak" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "turn_scores_pkey" PRIMARY KEY ("turn_id")
);

-- CreateTable
CREATE TABLE "session_analytics" (
    "session_id" UUID NOT NULL,
    "wpm" DOUBLE PRECISION,
    "filler_count" INTEGER,
    "filler_words" JSONB,
    "avg_pause_ms" INTEGER,
    "eye_contact_pct" DOUBLE PRECISION,
    "posture_score" DOUBLE PRECISION,
    "smile_pct" DOUBLE PRECISION,
    "nervousness_score" DOUBLE PRECISION,

    CONSTRAINT "session_analytics_pkey" PRIMARY KEY ("session_id")
);

-- CreateTable
CREATE TABLE "reports" (
    "session_id" UUID NOT NULL,
    "overall_score" INTEGER NOT NULL,
    "summary" TEXT NOT NULL,
    "strengths" TEXT[],
    "improvements" TEXT[],
    "readiness_by_company" JSONB,
    "share_slug" TEXT,
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("session_id")
);

-- CreateTable
CREATE TABLE "study_plans" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "weak_topics" TEXT[],
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_tasks" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "day" INTEGER NOT NULL,
    "topic" TEXT NOT NULL,
    "task" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "study_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "peer_rooms" (
    "id" UUID NOT NULL,
    "host_id" UUID NOT NULL,
    "guest_id" UUID,
    "livekit_room" TEXT NOT NULL,
    "session_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "peer_rooms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "resumes_user_id_idx" ON "resumes"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "resumes_user_id_version_key" ON "resumes"("user_id", "version");

-- CreateIndex
CREATE INDEX "resume_reviews_resume_id_idx" ON "resume_reviews"("resume_id");

-- CreateIndex
CREATE INDEX "job_descriptions_user_id_idx" ON "job_descriptions"("user_id");

-- CreateIndex
CREATE INDEX "jd_matches_jd_id_idx" ON "jd_matches"("jd_id");

-- CreateIndex
CREATE UNIQUE INDEX "jd_matches_resume_id_jd_id_key" ON "jd_matches"("resume_id", "jd_id");

-- CreateIndex
CREATE INDEX "questions_company_mode_round_type_difficulty_idx" ON "questions"("company_mode", "round_type", "difficulty");

-- CreateIndex
CREATE INDEX "interview_sessions_user_id_created_at_idx" ON "interview_sessions"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "turns_question_id_idx" ON "turns"("question_id");

-- CreateIndex
CREATE UNIQUE INDEX "turns_session_id_seq_key" ON "turns"("session_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "reports_share_slug_key" ON "reports"("share_slug");

-- CreateIndex
CREATE INDEX "study_plans_user_id_idx" ON "study_plans"("user_id");

-- CreateIndex
CREATE INDEX "study_tasks_plan_id_day_idx" ON "study_tasks"("plan_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "peer_rooms_livekit_room_key" ON "peer_rooms"("livekit_room");

-- CreateIndex
CREATE UNIQUE INDEX "peer_rooms_session_id_key" ON "peer_rooms"("session_id");

-- CreateIndex
CREATE INDEX "peer_rooms_host_id_idx" ON "peer_rooms"("host_id");

-- CreateIndex
CREATE INDEX "peer_rooms_guest_id_idx" ON "peer_rooms"("guest_id");

-- AddForeignKey
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resume_reviews" ADD CONSTRAINT "resume_reviews_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_descriptions" ADD CONSTRAINT "job_descriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jd_matches" ADD CONSTRAINT "jd_matches_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jd_matches" ADD CONSTRAINT "jd_matches_jd_id_fkey" FOREIGN KEY ("jd_id") REFERENCES "job_descriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_sessions" ADD CONSTRAINT "interview_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_sessions" ADD CONSTRAINT "interview_sessions_resume_id_fkey" FOREIGN KEY ("resume_id") REFERENCES "resumes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_sessions" ADD CONSTRAINT "interview_sessions_jd_id_fkey" FOREIGN KEY ("jd_id") REFERENCES "job_descriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "turns" ADD CONSTRAINT "turns_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "turns" ADD CONSTRAINT "turns_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "turn_scores" ADD CONSTRAINT "turn_scores_turn_id_fkey" FOREIGN KEY ("turn_id") REFERENCES "turns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_analytics" ADD CONSTRAINT "session_analytics_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_tasks" ADD CONSTRAINT "study_tasks_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "study_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peer_rooms" ADD CONSTRAINT "peer_rooms_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peer_rooms" ADD CONSTRAINT "peer_rooms_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "peer_rooms" ADD CONSTRAINT "peer_rooms_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "interview_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Hand-written additions -------------------------------------------------------

ALTER TABLE "questions" ADD CONSTRAINT "questions_difficulty_range" CHECK ("difficulty" BETWEEN 1 AND 5);
ALTER TABLE "resume_reviews" ADD CONSTRAINT "resume_reviews_score_range" CHECK ("overall_score" BETWEEN 0 AND 100);
ALTER TABLE "jd_matches" ADD CONSTRAINT "jd_matches_fit_range" CHECK ("fit_score" BETWEEN 0 AND 100);
ALTER TABLE "reports" ADD CONSTRAINT "reports_score_range" CHECK ("overall_score" BETWEEN 0 AND 100);
ALTER TABLE "turn_scores" ADD CONSTRAINT "turn_scores_overall_range" CHECK ("overall" BETWEEN 0 AND 100);
ALTER TABLE "turns" ADD CONSTRAINT "turns_time_order" CHECK ("end_ms" >= "start_ms");

-- Supabase exposes the public schema over its REST API. The app talks to Postgres through
-- Prisma (as the table owner, which bypasses RLS), so lock the REST path down by default:
-- RLS on, no policies = no access with the publishable key.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','resumes','resume_reviews','job_descriptions','jd_matches','questions',
    'interview_sessions','turns','turn_scores','session_analytics','reports','study_plans','study_tasks','peer_rooms']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
