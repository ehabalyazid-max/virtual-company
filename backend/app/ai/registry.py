"""Provider registry — hot-switchable at runtime (owner) without rebuild."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.providers.base import AIProvider
from app.ai.providers.http_providers import (AnthropicProvider, ArenaProvider,
                                             OllamaProvider, OpenAICompatProvider)
from app.ai.providers.mock import MockProvider
from app.config import settings
from app.models import ProviderConfig, Setting

_FACTORIES: dict[str, type[AIProvider]] = {
    "mock": MockProvider,
    "ollama": OllamaProvider,
    "openai": OpenAICompatProvider,
    "anthropic": AnthropicProvider,
    "arena": ArenaProvider,
}


def get_provider(db: Session | None = None, name: str | None = None) -> AIProvider:
    """Resolve active provider: explicit name > DB setting > env default."""
    resolved = name
    model = ""
    if resolved is None and db is not None:
        row = db.execute(select(ProviderConfig).where(ProviderConfig.is_active.is_(True))
                         ).scalar_one_or_none()
        if row:
            resolved, model = row.provider, row.model
        else:
            st = db.execute(select(Setting).where(Setting.key == "ai.provider")).scalar_one_or_none()
            if st and st.value.get("provider"):
                resolved, model = st.value.get("provider"), st.value.get("model", "")
    resolved = resolved or settings.ai_provider
    if resolved not in _FACTORIES:
        resolved = "mock"
    factory = _FACTORIES[resolved]
    if resolved == "ollama":
        return OllamaProvider(model=model or None)
    if resolved == "openai":
        return OpenAICompatProvider(model=model or None)
    if resolved == "anthropic":
        return AnthropicProvider(model=model or None)
    if resolved == "arena":
        return ArenaProvider(model=model or None)
    return factory()


def available_providers() -> list[str]:
    return sorted(_FACTORIES)
