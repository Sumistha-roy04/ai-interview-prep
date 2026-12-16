from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Comma-separated list of web origins allowed to call this service.
    cors_origins: str = "http://localhost:3000"
    tts_provider: str = "kokoro"
    kokoro_voice: str = "af_heart"
    kokoro_model_dir: str = "models"
    max_tts_chars: int = 600

    # Week 3 (live voice loop). Leave empty until then.
    deepgram_api_key: str = ""
    groq_api_key: str = ""
    livekit_url: str = ""
    livekit_api_key: str = ""
    livekit_api_secret: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
