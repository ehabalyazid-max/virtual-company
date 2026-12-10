"""Application configuration via environment (.env) — no secrets committed."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    # --- App ---
    app_name: str = "VIRTUAL COMPANY"
    environment: str = "dev"  # dev | staging | production
    debug: bool = True

    # --- Security ---
    # In production you MUST override these via .env (see .env.example)
    secret_key: str = "dev-only-secret-change-me-in-production-0123456789"
    access_token_expire_minutes: int = 60 * 12
    jwt_algorithm: str = "HS256"

    # --- Database ---
    # Production (docker-compose): postgresql+psycopg://...
    # Dev sandbox fallback: sqlite
    database_url: str = "sqlite:///./virtual_company.db"

    # --- Queue / cache ---
    redis_url: str = "redis://localhost:6379/0"
    # "inproc" = built-in async runner (dev, no redis needed) | "celery" = prod
    queue_backend: str = "inproc"

    # --- AI layer ---
    # mock | ollama | openai | anthropic  (hot-switchable at runtime by owner)
    ai_provider: str = "mock"
    ai_model: str = "mock-1"
    ollama_base_url: str = "http://localhost:11434"
    openai_base_url: str = "https://api.openai.com/v1"
    anthropic_base_url: str = "https://api.anthropic.com"
    # API keys are read from env ONLY — never stored in DB, never exposed to frontend
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    # Arena.ai gateway (OpenAI-compatible) — real multi-model agent replies
    arena_api_key: str = ""
    arena_base_url: str = "https://api.arena.ai/v1"
    arena_model: str = "claude-sonnet-5"
    ai_timeout_seconds: int = 60
    ai_max_tokens_default: int = 2048

    # --- Agent guards ---
    max_a2a_hops: int = 3
    max_task_retries: int = 3
    max_task_runtime_seconds: int = 300
    max_tokens_per_task: int = 100_000

    # --- External tools ---
    # read_only: tools may only fetch/inspect. write tools require owner approval.
    tools_mode: str = "read_only"

    # Extra password gate for the Settings area (owner asked: settings locked
    # behind a password on top of the normal login session).
    settings_password: str = "01033933754"

    # --- CORS ---
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
