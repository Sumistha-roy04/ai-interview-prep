-- Safe: the questions table has never held data (no deployment yet), so NOT NULL bank_id needs no backfill.
-- DropIndex
DROP INDEX "questions_company_mode_round_type_difficulty_idx";

-- AlterTable
ALTER TABLE "interview_sessions" ADD COLUMN     "difficulty" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "question_ids" TEXT[];

-- AlterTable
ALTER TABLE "questions" DROP COLUMN "company_mode",
ADD COLUMN     "bank_id" TEXT NOT NULL,
ADD COLUMN     "companies" "CompanyMode"[],
ADD COLUMN     "follow_ups" TEXT[];

-- CreateIndex
CREATE UNIQUE INDEX "questions_bank_id_key" ON "questions"("bank_id");

-- CreateIndex
CREATE INDEX "questions_round_type_difficulty_idx" ON "questions"("round_type", "difficulty");


ALTER TABLE "interview_sessions" ADD CONSTRAINT "interview_sessions_difficulty_range" CHECK ("difficulty" BETWEEN 1 AND 5);
