"""
Configuration management using Pydantic Settings v2.
Loads environment variables from .env file and validates types.
"""
from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "Voice RX V2"
    app_version: str = "2.0.0"
    environment: str = Field(default="development", pattern="^(development|staging|production)$")
    debug: bool = False
    log_level: str = Field(default="INFO", pattern="^(DEBUG|INFO|WARNING|ERROR|CRITICAL)$")

    # FastAPI
    host: str = "0.0.0.0"
    port: int = 8000
    workers: int = 1

    # Groq API (LLM + Whisper). Optional at startup; dictation returns 503 without a key.
    groq_api_key: str = ""
    groq_api_base: str = "https://api.groq.com/openai/v1"
    groq_llm_model: str = Field(default="openai/gpt-oss-120b")
    groq_whisper_model: str = Field(default="whisper-large-v3-turbo")
    groq_timeout_seconds: float = Field(default=30.0, ge=1.0, le=120.0)
    groq_max_retries: int = Field(default=2, ge=0, le=5)

    # Supabase (PostgreSQL with RLS)
    # All optional: without them the app runs with persistence disabled.
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_schema: str = "public"
    supabase_db_url: str = ""  # optional direct Postgres DSN for the asyncpg pool

    # Database connection pool
    db_pool_size: int = Field(default=10, ge=1, le=50)
    db_max_overflow: int = Field(default=20, ge=0, le=50)
    db_pool_timeout: float = Field(default=30.0, ge=1.0, le=60.0)
    db_pool_recycle: int = Field(default=3600, ge=300)

    # Groq LLM Model Parameters
    groq_temperature: float = Field(default=0.0, ge=0.0, le=2.0)
    groq_max_tokens: int = Field(default=4096, ge=256, le=8192)
    groq_top_p: float = Field(default=0.95, ge=0.0, le=1.0)
    groq_response_format: str = "json_object"

    # Prompt Engineering
    groq_system_prompt_version: str = "v2.1-clinical-extraction"

    # Logging
    log_format: str = "json"

    # Security
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expiration_minutes: int = Field(default=60, ge=5, le=1440)

    # Rate limiting
    rate_limit_requests: int = Field(default=100, ge=10)
    rate_limit_window_seconds: int = Field(default=60, ge=10)

    # Groq specific retry/timeout for LLM calls
    groq_llm_timeout: float = Field(default=45.0, ge=5.0, le=120.0)
    groq_whisper_timeout: float = Field(default=60.0, ge=10.0, le=180.0)

    # Retry with exponential backoff
    groq_retry_base_delay: float = 1.0
    groq_retry_max_delay: float = 30.0

    # FHIR Validation
    fhir_validation_strict: bool = True
    fhir_self_correction_enabled: bool = True
    fhir_self_correction_max_attempts: int = 1

    # Structured logging
    log_json_format: bool = True

    # Rate limiting
    rate_limit_enabled: bool = True

    # CORS
    cors_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:5173",
        ]
    )
    cors_allow_credentials: bool = True
    cors_allow_methods: list[str] = Field(default_factory=lambda: ["GET", "POST", "PUT", "DELETE", "OPTIONS"])
    cors_allow_headers: list[str] = Field(
        default_factory=lambda: ["X-Doctor-ID", "Content-Type", "Authorization", "X-Request-ID"]
    )

    # Helpers -----------------------------------------------------------------
    @staticmethod
    def _is_real(value: str) -> bool:
        v = (value or "").strip().lower()
        if not v:
            return False
        placeholders = ("your_", "your-", "gsk_your", "changeme", "<")
        return not any(p in v for p in placeholders)

    @property
    def ai_configured(self) -> bool:
        return self._is_real(self.groq_api_key)

    @property
    def supabase_configured(self) -> bool:
        return self._is_real(self.supabase_url) and self._is_real(self.supabase_service_role_key)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Cached settings instance for dependency injection."""
    return Settings()


# Export for convenience
settings = get_settings()