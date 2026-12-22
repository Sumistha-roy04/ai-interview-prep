-- CreateEnum
CREATE TYPE "DriveStatus" AS ENUM ('interested', 'applied', 'shortlisted', 'closed');

-- CreateTable
CREATE TABLE "placement_drives" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "company" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "key_date" DATE,
    "url" TEXT,
    "status" "DriveStatus" NOT NULL DEFAULT 'interested',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "placement_drives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_completions" (
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "task_key" TEXT NOT NULL,
    "completed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_completions_pkey" PRIMARY KEY ("user_id","day","task_key")
);

-- CreateIndex
CREATE INDEX "placement_drives_user_id_key_date_idx" ON "placement_drives"("user_id", "key_date");

-- AddForeignKey
ALTER TABLE "placement_drives" ADD CONSTRAINT "placement_drives_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_completions" ADD CONSTRAINT "task_completions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Same rule as the other tables: no access through Supabase's REST API.
ALTER TABLE "placement_drives" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "task_completions" ENABLE ROW LEVEL SECURITY;
