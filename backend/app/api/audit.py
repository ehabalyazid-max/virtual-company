"""Audit log API — strictly read-only (spec §9)."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import AuditLog
from app.security import CurrentUser, RequireManager

router = APIRouter(prefix="/api/audit", tags=["audit"])


@router.get("")
def list_audit(user: RequireManager, db: Annotated[Session, Depends(get_db)],
               action: str | None = None, limit: int = 200, offset: int = 0):
    stmt = select(AuditLog)
    if action:
        stmt = stmt.where(AuditLog.action.like(f"%{action}%"))
    rows = db.execute(stmt.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
                      .offset(offset).limit(min(limit, 500))).scalars().all()
    return [{
        "id": r.id, "actor_type": r.actor_type, "actor_name": r.actor_name,
        "actor_id": r.actor_id, "action": r.action, "entity_type": r.entity_type,
        "entity_id": r.entity_id, "detail": r.detail, "created_at": r.created_at.isoformat(),
        "is_seed": bool(r.detail.get("is_seed")),
    } for r in rows]


@router.delete("/{audit_id}")
def delete_blocked(audit_id: int, user: CurrentUser):
    """Deletion of audit records is never allowed — by anyone, including the owner."""
    raise HTTPException(status_code=405, detail="Audit log is append-only; deletion is forbidden")
