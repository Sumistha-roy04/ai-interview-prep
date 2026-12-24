from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Comma-separated list of web origins allowed to call this service.
    cors_origins: str = "http://localhost:3000"
    tts_provider: str = "kokoro"
    kokoro_voice: str = "af_heart"
    kokoro_model_dir: str = "models"
    max_tts_chars: int = 600

    # Live voice loop (week 3). Without both keys the web app falls back to the scripted demo.
    deepgram_api_key: str = ""
    deepgram_model: str = "nova-3"
    # For Hindi interviews. "multi" follows people who switch between Hindi and English; "hi" expects only Hindi.
    deepgram_hindi_language: str = "multi"
    # Pause (ms) that ends a phrase, and the gap (ms) after the last word that ends the turn.
    # 1 s rather than 0.7 s: people pause mid-answer, and every false end of turn costs an LLM request.
    endpointing_ms: int = 1000
    utterance_end_ms: int = 1200
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    groq_fallback_model: str = "openai/gpt-oss-20b"
    # Tried after the fallback when both are rate limited, and used for mid-answer interjection checks so they
    # don't eat into the quota the interviewer's replies need. Empty to disable.
    groq_spare_model: str = "qwen/qwen3.8-27b"
    # Looks at pictures of the whiteboard in system design rounds. It has to accept images.
    groq_vision_model: str = "qwen/qwen3.8-27b"
    # The interviewer may cut in mid-answer when the candidate is clearly off track (uses the fallback model).
    interjections_enabled: bool = True
    # Shared with the web server (same name there) for its own calls, like scoring. Leave empty when both run on
    # one computer: then only direct calls from that computer are accepted.
    service_secret: str = ""
    # Limits (see limits.py). A visitor's limit has room for a few people sharing one address, as in a college lab.
    max_interviews: int = 8  # at once
    max_interviews_per_client: int = 4
    interview_starts_per_hour: int = 30  # per visitor
    daily_interview_minutes: int = 600  # speech recognition is paid by the minute
    # How many proxies of your own stand in front of this service: 1 on Railway, Render or Fly.io, 0 on your computer.
    trusted_proxies: int = 0
    max_session_minutes: int = 15
    interview_minutes: int = 10
    quick_interview_minutes: int = 5  # the short one for a first try
    # Writing and testing code takes longer than talking.
    coding_interview_minutes: int = 25
    # So does drawing a design.
    design_interview_minutes: int = 25

    # Where Java and C++ code runs, and the final check of any language: Judge0's public server by default, or your own. The public one is shared and rate
    # limited. Empty turns it off;
    # Python and JavaScript still run in the candidate's browser.
    judge0_url: str = "https://ce.judge0.com"
    judge0_api_key: str = ""

    # Error reports go to Sentry when this is set. Transcripts and resumes are never included (see monitoring.py).
    sentry_dsn: str = ""

    @property
    def live_enabled(self) -> bool:
        return bool(self.deepgram_api_key and self.groq_api_key)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
