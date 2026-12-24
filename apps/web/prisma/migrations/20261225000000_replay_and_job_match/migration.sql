-- Replay: recording_url holds the file's path in the private "recordings" bucket. The offset lines video time up with the transcript.
ALTER TABLE "interview_sessions" ADD COLUMN "recording_offset_ms" INTEGER;

-- Job match: what the posting asks for and what the resume shows for each point. The questions live in resume_questions.
ALTER TABLE "jd_matches" RENAME COLUMN "tailored_questions" TO "requirements";
ALTER TABLE "resume_questions" ADD COLUMN "jd_id" UUID;
CREATE INDEX "resume_questions_jd_id_idx" ON "resume_questions"("jd_id");
ALTER TABLE "resume_questions" ADD CONSTRAINT "resume_questions_jd_id_fkey" FOREIGN KEY ("jd_id") REFERENCES "job_descriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "resume_questions" DROP CONSTRAINT "resume_questions_kind";
ALTER TABLE "resume_questions" ADD CONSTRAINT "resume_questions_kind" CHECK ("kind" IN ('project', 'skill', 'experience', 'education', 'job'));

-- Recordings go straight from the browser to Supabase Storage, so its rules decide who can touch them: each person only
-- reaches the folder named after their own user id. Skipped on a plain Postgres, which has no storage.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('recordings', 'recordings', false, 52428800, ARRAY['video/webm', 'video/mp4'])
  ON CONFLICT (id) DO NOTHING;

  CREATE POLICY "Own recordings: add" ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'recordings' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
  CREATE POLICY "Own recordings: watch" ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'recordings' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
  CREATE POLICY "Own recordings: delete" ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'recordings' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
END $$;
