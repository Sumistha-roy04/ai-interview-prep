-- Study plans. Both tables have existed since the first migration, but nothing has written to them before this one.

-- One plan per student: making a new one replaces the old one.
DROP INDEX "study_plans_user_id_idx";
ALTER TABLE "study_plans"
    ADD COLUMN "company" "CompanyMode" NOT NULL DEFAULT 'general',
    ADD COLUMN "days" INTEGER NOT NULL DEFAULT 14,
    ADD COLUMN "daily_minutes" INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN "interview_date" DATE,
    ADD COLUMN "built_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX "study_plans_user_id_key" ON "study_plans"("user_id");

-- Ticks are kept in task_completions, so they outlive the plan and still count towards the streak.
ALTER TABLE "study_tasks"
    DROP COLUMN "done",
    ALTER COLUMN "topic" DROP NOT NULL,
    ADD COLUMN "position" INTEGER NOT NULL,
    ADD COLUMN "kind" TEXT NOT NULL,
    ADD COLUMN "round_type" "RoundType",
    ADD COLUMN "difficulty" INTEGER,
    ADD COLUMN "minutes" INTEGER NOT NULL;
DROP INDEX "study_tasks_plan_id_day_idx";
CREATE UNIQUE INDEX "study_tasks_plan_id_day_position_key" ON "study_tasks"("plan_id", "day", "position");
