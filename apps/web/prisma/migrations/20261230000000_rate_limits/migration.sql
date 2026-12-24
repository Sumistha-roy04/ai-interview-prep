-- How often someone has done something lately, to stop one person or script using up the shared model quota. Keys are
-- scrambled, and rows expire. Until this table exists the app counts in memory.
CREATE TABLE "rate_limits" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resets_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "rate_limits_resets_at_idx" ON "rate_limits"("resets_at");

-- Same rule as the other tables: no access through Supabase's REST API.
ALTER TABLE "rate_limits" ENABLE ROW LEVEL SECURITY;
