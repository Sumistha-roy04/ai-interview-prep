# Interview Room

An AI mock-interview platform: a lip-synced 3D interviewer runs a FAANG-style interview by voice in a virtual office, then you get a scored report, voice analytics and resume feedback.

> Status: **week 1 of 14** (foundations + avatar spike). The MVP goes live at week 6.

![Week 1 avatar spike](docs/week1-avatar-spike.png)

## What works today

- **Avatar spike** at `/interview/spike`: a 3D interviewer (TalkingHead + Three.js) says a greeting with lip-sync. Audio comes from the Python voice service (Kokoro TTS, free, runs on CPU); if that service isn't running, the browser's own voice is used with approximate sync.
- **Sign-in** with Google, GitHub or an email magic link (Supabase Auth), and a protected `/dashboard`.
- **Database schema** for every planned feature (14 tables, Prisma 7), with an initial migration that adds range checks and turns on row-level security.
- **CI** on GitHub Actions: lint, typecheck, unit tests and build for the web app; pytest for the voice service.

## Architecture

```
apps/web          Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 4 + shadcn/ui
  └─ 3D avatar    Three.js + @met4citizen/talkinghead, loaded client-side only
  └─ auth         Supabase Auth via @supabase/ssr, session refresh in src/proxy.ts
  └─ data         Prisma 7 + @prisma/adapter-pg on Supabase Postgres (pgvector for JD matching)
services/voice    Python 3.13 + FastAPI
  └─ POST /tts    text -> WAV + word timings for TalkingHead lip-sync (Kokoro 82M int8)
                  week 3 adds LiveKit Agents: Deepgram STT, Groq/Gemini LLM, streaming TTS, barge-in
```

## Run it locally

Requirements: Node 22+, Python 3.12+.

```bash
# 1. Voice service (first request downloads the ~120 MB Kokoro model into services/voice/models)
cd services/voice
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --port 8000

# 2. Web app, in another terminal
cd apps/web
cp .env.example .env.local     # fill in Supabase values, or leave blank to skip sign-in
npm install
npm run dev
```

Open http://localhost:3000/interview/spike and press **Say hello**.

### Supabase setup (sign-in + database)

1. Create a free project at supabase.com.
2. Copy the project URL and publishable key (Project Settings > API) into `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Copy the pooled connection string (port 6543) into `DATABASE_URL` and the direct one (port 5432) into `DIRECT_URL`.
4. Run `npm run db:migrate` in `apps/web` to create the tables.
5. Under Authentication > URL Configuration add `http://localhost:3000/auth/callback` (and your Vercel URL later) as redirect URLs. Enable the Google and GitHub providers under Authentication > Providers.

## Tests

```bash
cd apps/web && npm test && npm run lint && npm run typecheck
cd services/voice && python -m pytest -q
```

## Deploy

- **Web:** import the repo on Vercel, set the root directory to `apps/web`, and add the env vars from `.env.example`.
- **Voice service:** deploy `services/voice` with its Dockerfile to Railway, Render or Fly.io, then set `CORS_ORIGINS` to your Vercel URL and `NEXT_PUBLIC_VOICE_SERVICE_URL` on Vercel to the service URL.

## Roadmap

| Week | Milestone |
| --- | --- |
| 1 | Foundations: repo, auth, schema, CI, avatar lip-sync spike ✅ |
| 2 | Office and video-call rooms, avatar states (idle, listening, thinking, speaking) |
| 3 | Live voice loop: streaming STT, LLM, TTS, barge-in, latency logging |
| 4 | Question bank, company modes, interview script |
| 5 | Resume upload, analyzer, bullet rewrite, resume-aware questions |
| 6 | Report, voice analytics, dashboard, launch |
| 7–14 | Coding round, body language, stress mode, replay, JD match, ATS, study plan, whiteboard, resume builder, share card, Hindi, peer mode, hardening |

## Credits

- [TalkingHead](https://github.com/met4citizen/TalkingHead) by Mika Suominen (MIT).
- Default avatar `mpfb.glb` from the TalkingHead repo, made with Blender + MPFB, CC0.
- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0) via [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT).
