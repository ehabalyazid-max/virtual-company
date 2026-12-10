"""Dashboard overview API."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Approval, AuditLog, Employee, Project, Report, Task
from app.security import CurrentUser

router = APIRouter(prefix="/api/overview", tags=["overview"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


@router.get("")
def overview(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    emps = db.execute(select(Employee)).scalars().all()
    tasks = db.execute(select(Task)).scalars().all()

    by_status: dict[str, int] = {}
    for t in tasks:
        by_status[t.status] = by_status.get(t.status, 0) + 1

    now = _utcnow()
    overdue = [t for t in tasks
               if t.due_date and t.due_date < now and t.status not in ("Completed", "Cancelled")]

    recent = db.execute(
        select(AuditLog).order_by(AuditLog.created_at.desc()).limit(15)
    ).scalars().all()

    return {
        "company": {"name": "VIRTUAL COMPANY"},
        "employees": {
            "total": len(emps),
            "active": sum(1 for e in emps if e.is_active),
            "available": sum(1 for e in emps if e.status == "available"),
            "busy": sum(1 for e in emps if e.status == "busy"),
            "needs_intervention": sum(1 for e in emps if e.status == "needs_intervention"),
            "offline": sum(1 for e in emps if e.status == "offline"),
        },
        "tasks": {
            "total": len(tasks),
            "new": by_status.get("Pending", 0) + by_status.get("Assigned", 0),
            "in_progress": by_status.get("In Progress", 0),
            "completed": by_status.get("Completed", 0),
            "failed": by_status.get("Failed", 0),
            "cancelled": by_status.get("Cancelled", 0),
            "awaiting_approval": by_status.get("Waiting for Approval", 0),
            "under_review": by_status.get("Under Review", 0),
            "overdue": len(overdue),
            "by_status": by_status,
        },
        "projects": {
            "total": db.execute(select(func.count(Project.id))).scalar_one(),
            "active": db.execute(select(func.count(Project.id)).where(Project.status == "active")).scalar_one(),
        },
        "approvals_pending": db.execute(
            select(func.count(Approval.id)).where(Approval.status == "pending")
        ).scalar_one(),
        "reports_total": db.execute(select(func.count(Report.id))).scalar_one(),
        "activity": [
            {
                "id": a.id, "action": a.action, "actor": a.actor_name,
                "actor_type": a.actor_type, "entity_type": a.entity_type,
                "entity_id": a.entity_id, "created_at": a.created_at.isoformat(),
                "is_seed": bool(a.detail.get("is_seed")),
            }
            for a in recent
        ],
        "generated_at": now.isoformat(),
    }
