"""Settings API: company settings + AI provider switching (owner-only, no secrets stored)."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings as app_settings
from app.db import get_db
from app.models import ProviderConfig, Setting, User
from app.security import CurrentUser, RequireOwner
from app.services.audit import audit


async def settings_gate(
    x_settings_password: Annotated[str | None, Header()] = None,
) -> None:
    """Settings area is locked behind its own password (owner request)."""
    if x_settings_password != app_settings.settings_password:
        raise HTTPException(status_code=401,
                            detail="Settings locked — X-Settings-Password required")


router = APIRouter(prefix="/api/settings", tags=["settings"],
                   dependencies=[Depends(settings_gate)])

KNOWN_PROVIDERS = {"mock", "ollama", "openai", "anthropic", "arena"}


@router.get("")
def get_settings_api(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    rows = db.execute(select(Setting)).scalars().all()
    providers = db.execute(select(ProviderConfig)).scalars().all()
    active = next((p for p in providers if p.is_active), None)
    return {
        "settings": {r.key: r.value for r in rows},
        "ai": {
            "active_provider": active.provider if active else app_settings.ai_provider,
            "active_model": active.model if active else app_settings.ai_model,
            "available_providers": sorted(KNOWN_PROVIDERS),
            "providers": [
                {"provider": p.provider, "base_url": p.base_url, "model": p.model,
                 "is_active": p.is_active}
                for p in providers
            ],
            # keys are env-managed; presence flags only (never the values)
            "keys_configured": {
                "openai": bool(app_settings.openai_api_key),
                "anthropic": bool(app_settings.anthropic_api_key),
                "ollama": True,
            },
        },
        "security": {
            "tools_mode": app_settings.tools_mode,
            "environment": app_settings.environment,
            "queue_backend": app_settings.queue_backend,
            "max_a2a_hops": app_settings.max_a2a_hops,
            "max_task_retries": app_settings.max_task_retries,
        },
    }


class ProviderSwitch(BaseModel):
    provider: str
    model: str = ""


@router.put("/ai-provider")
def switch_provider(body: ProviderSwitch, owner: RequireOwner,
                    db: Annotated[Session, Depends(get_db)]):
    """Owner hot-switches the AI provider — no rebuild required (spec §2/§5)."""
    if body.provider not in KNOWN_PROVIDERS:
        raise HTTPException(422, f"provider must be one of {sorted(KNOWN_PROVIDERS)}")
    _key_for = {"openai": app_settings.openai_api_key,
                "anthropic": app_settings.anthropic_api_key,
                "arena": app_settings.arena_api_key}
    if body.provider in _key_for and not _key_for[body.provider]:
        raise HTTPException(409, f"{body.provider} API key not configured in backend env")
    row = db.execute(select(ProviderConfig).where(
        ProviderConfig.provider == body.provider)).scalar_one_or_none()
    if not row:
        row = ProviderConfig(provider=body.provider, base_url="", model=body.model)
        db.add(row)
    if body.model:
        row.model = body.model
    db.execute(ProviderConfig.__table__.update().values(is_active=False))
    row.is_active = True
    db.execute(Setting.__table__.update().where(Setting.key == "ai.provider")
               .values(value={"provider": body.provider, "model": row.model}))
    audit(db, action="settings.ai_provider_switched", actor=owner,
          entity_type="provider", entity_id=body.provider,
          detail={"model": row.model}, commit=True)
    return {"provider": body.provider, "model": row.model, "is_active": True}
