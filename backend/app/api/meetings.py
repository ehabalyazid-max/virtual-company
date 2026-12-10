"""Meetings API."""
from __future__ import annotations

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Employee, Meeting
from app.security import CurrentUser, RequireManager
from app.services.audit import audit

router = APIRouter(prefix="/api/meetings", tags=["meetings"])


class MeetingCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    meeting_type: str = "team"
    scheduled_at: datetime | None = None
    duration_minutes: int = 30
    organizer_employee_id: int | None = None
    attendee_employee_ids: list[int] = []
    agenda: str = ""
    related_project_id: int | None = None


def _out(m: Meeting, db: Session) -> dict:
    org = db.get(Employee, m.organizer_employee_id) if m.organizer_employee_id else None
    return {
        "id": m.id, "title": m.title, "meeting_type": m.meeting_type,
        "scheduled_at": m.scheduled_at.isoformat() if m.scheduled_at else None,
        "duration_minutes": m.duration_minutes,
        "organizer": {"id": org.id, "name": org.name} if org else None,
        "attendees": [
            {"id": a.id, "name": a.name, "title": a.title}
            for a in (db.get(Employee, i) for i in (m.attendee_employee_ids or [])) if a
        ],
        "agenda": m.agenda, "minutes": m.minutes, "status": m.status,
        "related_project_id": m.related_project_id,
        "created_at": m.created_at.isoformat(),
    }


@router.get("")
def list_meetings(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    rows = db.execute(select(Meeting).order_by(Meeting.scheduled_at.desc().nullslast())
                      ).scalars().all()
    return [_out(m, db) for m in rows]


@router.post("", status_code=201)
def create_meeting(body: MeetingCreate, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    m = Meeting(company_id=1, **body.model_dump())
    db.add(m)
    audit(db, action="meeting.created", actor=user, entity_type="meeting",
          detail={"title": m.title}, commit=True)
    db.refresh(m)
    return _out(m, db)


@router.post("/{meeting_id}/minutes", status_code=201)
def save_minutes(meeting_id: int, body: dict, user: RequireManager,
                 db: Annotated[Session, Depends(get_db)]):
    m = db.get(Meeting, meeting_id)
    if not m:
        raise HTTPException(404, "Meeting not found")
    m.minutes = body.get("minutes", m.minutes)
    m.status = body.get("status", m.status)
    audit(db, action="meeting.minutes_saved", actor=user, entity_type="meeting",
          entity_id=m.id, commit=True)
    return {"ok": True}
