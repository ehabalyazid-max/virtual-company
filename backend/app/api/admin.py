"""Admin data API: full-company EXPORT / IMPORT (owner-only, portable JSON)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.db import Base, get_db
from app.models import User
from app.security import RequireOwner
from app.services.audit import audit

router = APIRouter(prefix="/api/admin", tags=["admin"])

SKIP_TABLES = {"alembic_version"}


def _included_tables():
    return [t for t in Base.metadata.sorted_tables if t.name not in SKIP_TABLES]


def _serialize_row(mapping) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in dict(mapping).items():
        if isinstance(v, datetime):
            v = v.isoformat()
        out[k] = v
    return out


@router.get("/export")
def export_company(user: RequireOwner, db: Annotated[Session, Depends(get_db)]):
    """Everything: departments, employees, users (incl. logins), tasks, chats,
    approvals, reports, memory, knowledge, audit, settings… — one JSON."""
    data: dict[str, list] = {}
    for table in _included_tables():
        rows = db.execute(select(table)).all()  # Row objects (table select)
        data[table.name] = [_serialize_row(r._mapping) for r in rows]
    audit(db, action="admin.export", actor=user, entity_type="company",
          entity_id=1, detail={"tables": len(data)}, commit=True)
    return {
        "format": "virtual-company/export",
        "version": 1,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "data": data,
    }


class ImportBody(BaseModel):
    data: dict[str, list]
    mode: str = "replace"  # replace = wipe + restore (only supported mode)


@router.post("/import")
def import_company(body: ImportBody, user: RequireOwner,
                   db: Annotated[Session, Depends(get_db)]):
    """Replace company data with an exported snapshot (transactional).
    Keeps alembic version; restores every table present in the payload."""
    payload = body.data or {}
    known = {t.name for t in _included_tables()}
    unknown = set(payload) - known
    if unknown:
        raise HTTPException(status_code=422, detail=f"unknown tables: {sorted(unknown)}")
    try:
        # children-first deletes (sorted_tables is parents-first → reverse)
        for table in reversed(_included_tables()):
            if table.name in payload:
                db.execute(table.delete())
        # parents-first inserts
        from datetime import datetime as _dt
        from sqlalchemy import DateTime as _DateTime
        for table in _included_tables():
            rows = payload.get(table.name) or []
            if not rows:
                continue
            cleaned = []
            for r in rows:
                row_out: dict[str, Any] = {}
                for c in table.columns:
                    if c.name not in r:
                        continue
                    v = r[c.name]
                    # JSON carries datetimes as ISO strings — restore objects
                    if isinstance(c.type, _DateTime) and isinstance(v, str) and v:
                        try:
                            v = _dt.fromisoformat(v)
                        except ValueError:
                            pass
                    row_out[c.name] = v
                cleaned.append(row_out)
            if cleaned:
                db.execute(table.insert(), cleaned)
        # keep Postgres identity sequences in sync with restored ids
        if db.get_bind().dialect.name == "postgresql":
            for table in _included_tables():
                if table.name not in payload or not payload[table.name]:
                    continue
                pk = table.primary_key.columns
                if len(pk) == 1:
                    pk_name = list(pk)[0].name
                    db.execute(text(
                        f"SELECT setval(pg_get_serial_sequence('{table.name}', "
                        f"'{pk_name}'), COALESCE((SELECT MAX({pk_name}) FROM "
                        f"{table.name}), 1), true)"))
        db.flush()
        audit(db, action="admin.import", actor=user, entity_type="company",
              entity_id=1, detail={"tables": [k for k, v in payload.items() if v]},
              commit=True)
    except HTTPException:
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=409,
                            detail=f"Import failed: {type(exc).__name__}: {exc}")
    return {"ok": True, "tables_restored": {k: len(v) for k, v in payload.items() if v}}
