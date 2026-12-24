# Interview Room

[![CI](https://github.com/sumistha-roy04/ai-interview-prep/actions/workflows/ci.yml/badge.svg)](https://github.com/sumistha-roy04/ai-interview-prep/actions/workflows/ci.yml)

Practise a job interview out loud with a 3D interviewer who listens, follows up and cuts in when you ramble. When it ends, every answer is scored, with what was missing and a stronger version. Built for students preparing for software roles.

| Office | Video call |
| --- | --- |
| ![Office room](docs/interviewer-office.jpg) | ![Video-call room](docs/interviewer-call.jpg) |

| Choose the interview | Read the analysis (sample answers) |
| --- | --- |
| ![Interview setup](docs/interview-setup.jpg) | ![Interview analysis](docs/report.jpg) |

## What it does

- **Live voice interview** with a lip-synced interviewer. She waits for you to finish, asks about what you actually said, and can be interrupted. A 5-minute version needs no account.
- **Six rounds**: behavioral, technical, HR, managerial, live coding with a real editor and tests, and system design on a shared whiteboard she can see. 230 questions, in Google, Microsoft, Amazon and startup styles, in English or Hindi.
- **Scored analysis**: seven criteria per answer, pace, filler words, pauses and tone, plus eye contact, posture and fidgeting measured in your own browser. Replay the interview with weak answers next to stronger ones.
- **Resume tools**: score and line rewrites, an ATS check, a builder with PDF export, a job match, and interviews about your own projects.
- **Keeping at it**: dashboard, readiness per company, a daily study plan, a mock room for two people, and a share card.

Each of these is described in [docs/features.md](docs/features.md).

## Engineering worth a look

- **Real-time voice**: speech recognition, model and speech synthesis all stream, and the reply is spoken sentence by sentence while the model is still writing. Interrupting cancels it mid-word (`services/voice/app/session.py`).
- **Scheduling speech**: one sentence of synthesis uses every CPU core, so sentences are made one at a time, the one needed soonest first. That took 5 interviews at once from a 4.1 s wait with gaps in the middle of replies to 2.9 s with none (`services/voice/app/speech_queue.py`, [load test](#load-test)).
- **Scores you can trust more**: the model judges each criterion, and code works out the totals. A wrong or off-topic answer is capped however well it was delivered (`services/voice/app/evaluation.py`).
- **Models that can't invent**: resume and job quotes are checked against the source, and anything that isn't there is dropped. Hidden instructions in a resume are removed first (`services/voice/app/untrusted.py`).
- **Camera stays private**: MediaPipe runs in a web worker that can't call other sites. Only percentages are saved.
- **Coding rounds**: Python and JavaScript run in the browser, Java and C++ in a Judge0 sandbox, all from one description of each problem.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    Room["3D room, lip-sync<br/>Three.js + TalkingHead"]
    Body["Camera measures<br/>MediaPipe worker"]
    Run["Code runner<br/>Pyodide / JS worker"]
  end
  subgraph Web["Web app: Next.js"]
    API["Pages and API"]
  end
  subgraph Voice["Voice service: FastAPI"]
    Session["Interview session<br/>pacing, barge-in"]
    TTS["Speech queue<br/>Kokoro"]
    Score["Scoring"]
  end
  Room <-- "WebSocket: mic audio in, speech and word times out" --> Session
  Room <-- "HTTPS" --> API
  Session --> TTS
  Session --> STT["Deepgram<br/>speech to text"]
  Session --> LLM["Groq<br/>language models"]
  Score --> LLM
  API --> Score
  API --> DB[("Supabase<br/>Postgres, sign-in, recordings")]
  Session --> Judge["Judge0<br/>Java and C++"]
```

```
apps/web          Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 4 + shadcn/ui
  └─ 3D avatar    Three.js + @met4citizen/talkinghead, loaded client-side only
  └─ auth         Supabase Auth via @supabase/ssr, session refresh in src/proxy.ts
  └─ data         Prisma 7 + @prisma/adapter-pg on Supabase Postgres (pgvector for JD matching)
services/voice    Python 3.13 + FastAPI
  └─ POST /tts    text -> WAV + word timings for TalkingHead lip-sync (Kokoro 82M int8)
  └─ runner       coding rounds: candidate code + generated tests -> browser worker or Judge0 -> results per test
  └─ WS /session  live interview: PCM16 mic in -> Deepgram STT -> Groq LLM (streamed)
                  -> sentence-by-sentence Kokoro TTS -> speech + word timings out; barge-in; latency metrics
  └─ WS /peer     two people: call setup between the browsers, one Deepgram stream each, notes for the interviewer
```

## Run it locally

Requirements: Node 22+, Python 3.12+.

```bash
# 1. Voice service (first request downloads the ~120 MB Kokoro model into services/voice/models)
cd services/voice
cp .env.example .env           # add DEEPGRAM_API_KEY and GROQ_API_KEY for live interviews (never commit .env)
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --port 8000

# 2. Web app, in another terminal
cd apps/web
cp .env.example .env.local     # fill in Supabase values, or leave blank to skip sign-in
npm install
npm run dev
```

Open http://localhost:3000/interview/room, press **Join interview** and allow the camera and mic. Headphones work best.

### Supabase setup (sign-in + database)

1. Create a free project at supabase.com.
2. Copy the project URL and publishable key (Project Settings > API) into `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Copy the pooled connection string (port 6543) into `DATABASE_URL` and the direct one (port 5432) into `DIRECT_URL`.
4. Set `INTERVIEW_TOKEN_SECRET` to a random 32+ character string, then run `npm run db:migrate` and `npm run db:seed` in `apps/web` to create the tables and load the question bank.
5. Under Authentication > URL Configuration add `http://localhost:3000/auth/callback` (and your Vercel URL later) as redirect URLs. Enable the Google and GitHub providers under Authentication > Providers.

## Tests

```bash
cd apps/web && npm test && npm run lint && npm run typecheck
cd services/voice && python -m pytest -q
```

### Load test

```bash
cd services/voice && python -m loadtest.run 1 5 8
```

This holds several interviews at once against the real service: real WebSockets, turn-taking and speech synthesis, with stand-ins for Deepgram and Groq that answer after about as long as the real ones, so it costs nothing. The wait is what a candidate feels, from their last word to the interviewer's first sound, including the second of silence that ends a turn. On 4 CPU cores:

| Interviews at once | Typical wait | 95% within | Pauses inside a reply |
| --- | --- | --- | --- |
| 1 | 2.3 s | 2.3 s | none |
| 5, answers of 10 to 20 s | 2.3 s | 3.2 s | none |
| 5, answers of 3 to 6 s (the hardest case) | 2.9 s | 4.1 s | none |

```mermaid
xychart-beta
  title "Typical wait in seconds: 1 interview, 5 with long answers, 5 with short answers"
  x-axis ["1 at once", "5 at once, long", "5 at once, short"]
  y-axis "Seconds" 0 --> 5
  bar [2.3, 2.3, 2.9]
```

Before sentences were queued, 5 interviews waited 4.1 s and some replies stopped for up to 2.9 s in the middle. These are short runs, so treat them as a guide.

### What has and hasn't been tested

The whole app has been used end to end in a browser, signed in and as a guest, with stand-ins for Deepgram, Groq and Supabase sign-in on a local Postgres. Unit tests cover both services and run on every push. Live interviews, resume reading and scoring have also been tried with the real services during development. The newest parts (job match, replay uploads, whiteboard reading, resume rewrites, Hindi, the peer room, voice feedback) haven't yet, and nor have Safari or real phones.

## Deploy

- **Web:** import the repo on Vercel, set the root directory to `apps/web`, and add the env vars from `.env.example`.
- **Voice service:** deploy `services/voice` with its Dockerfile to Railway, Render or Fly.io, then set `CORS_ORIGINS` to your Vercel URL and `NEXT_PUBLIC_VOICE_SERVICE_URL` on Vercel to the service URL. Set `SERVICE_SECRET` to the same random string on both, so only your web app can request an analysis. Set `TRUSTED_PROXIES=1` on Railway, Render or Fly.io: without it the service can't tell visitors apart, and only the limits for everyone together apply. The other limits are in `services/voice/.env.example`.
- **Error reports (optional):** create a free Sentry project and set `SENTRY_DSN` for the voice service and `NEXT_PUBLIC_SENTRY_DSN` for the web app, before building it.

## How it was built, week by week

| Week | Milestone |
| --- | --- |
| 1 | Foundations: repo, auth, schema, CI, avatar lip-sync spike ✅ |
| 2 | Office and video-call rooms, avatar states (idle, listening, thinking, speaking) ✅ |
| 3 | Live voice loop: streaming STT, LLM, TTS, barge-in, latency logging ✅ |
| 4 | Question bank, company modes, interview script, saved transcripts ✅ |
| 5 | Resume upload, resume-aware questions, resume score and bullet rewrite ✅ |
| 6 | Report, voice analytics, dashboard ✅ (public launch still to come) |
| 7 | Live coding round: editor, code runner, hint ladder, code snapshots ✅ |
| 8 | Body language in the report, stress mode, adaptive difficulty ✅ |
| 9 | Interview replay, JD match, ATS check ✅ |
| 10 | Readiness per company, study plan with daily tasks ✅ |
| 11 | System design whiteboard ✅ |
| 12 | Resume builder with PDF export, share card ✅ |
| 13 | Hindi interviews, mock room for two people ✅ |
| 14 | 5-minute guest interview, limits, hidden-instruction protection, load test, privacy page, error reports ✅ |

## Credits

- [TalkingHead](https://github.com/met4citizen/TalkingHead) by Mika Suominen (MIT).
- Interviewer characters converted from the [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) (MIT, licence in `apps/web/public/avatars/LICENSE.txt`).
- [Excalidraw](https://github.com/excalidraw/excalidraw) whiteboard (MIT).
- [MediaPipe](https://github.com/google-ai-edge/mediapipe) face and pose landmarkers by Google (Apache 2.0).
- [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0) via [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT).
