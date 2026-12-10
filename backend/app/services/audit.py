"""Append-only audit writer — every sensitive action lands here."""
from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AuditLog, User


def audit(
    db: Session,
    *,
    action: str,
    actor: User | None = None,
    actor_type: str | None = None,
    actor_name: str | None = None,
    entity_type: str = "",
    entity_id: str | int = "",
    detail: dict[str, Any] | None = None,
    ip: str = "",
    commit: bool = False,
) -> AuditLog:
    if actor is not None:
        atype = actor_type or "user"
        aid = str(actor.id)
        aname = actor.display_name or actor.email
    else:
        atype = actor_type or "system"
        aid = actor_name or "system"
        aname = actor_name or "system"
    entry = AuditLog(
        actor_type=atype, actor_id=aid, actor_name=aname,
        action=action, entity_type=entity_type, entity_id=str(entity_id),
        detail=detail or {}, ip=ip,
    )
    db.add(entry)
    if commit:
        db.commit()
        db.refresh(entry)
    return entry
