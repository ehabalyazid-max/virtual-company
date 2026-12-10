"""Projects API."""
from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Employee, Project, Task, User
from app.security import CurrentUser, RequireManager
from app.services.audit import audit

router = APIRouter(prefix="/api/projects", tags=["projects"])


class ProjectCreate(BaseModel):
    name: str = Field(min_length=3, max_length=160)
    description: str = ""
    lead_employee_id: int | None = None
    due_date: datetime | None = None
    budget_tokens: int = 500_000


def _next_code(db: Session) -> str:
    n = (db.execute(select(Project.id)).scalars().all())
    return f"PRJ-{len(n) + 1:03d}"


def _out(p: Project, tasks: list[Task] | None = None) -> dict[str, Any]:
    return {
        "id": p.id, "code": p.code, "name": p.name, "description": p.description,
        "status": p.status, "progress": p.progress,
        "lead_employee_id": p.lead_employee_id,
        "start_date": p.start_date.isoformat() if p.start_date else None,
        "due_date": p.due_date.isoformat() if p.due_date else None,
        "budget_tokens": p.budget_tokens, "tokens_used": p.tokens_used,
        "task_count": len(tasks) if tasks is not None else None,
        "created_at": p.created_at.isoformat(),
    }


@router.get("")
def list_projects(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    projects = db.execute(select(Project).order_by(Project.created_at.desc())).scalars().all()
    return [_out(p) for p in projects]


@router.post("", status_code=201)
def create_project(body: ProjectCreate, user: RequireManager,
                   db: Annotated[Session, Depends(get_db)]):
    p = Project(
        company_id=1, code=_next_code(db), name=body.name, description=body.description,
        lead_employee_id=body.lead_employee_id, due_date=body.due_date,
        budget_tokens=body.budget_tokens, created_by_user_id=user.id,
        status="planning",
    )
    db.add(p)
    db.flush()
    audit(db, action="project.created", actor=user, entity_type="project", entity_id=p.id,
          detail={"code": p.code, "name": p.name})
    db.commit()
    db.refresh(p)
    return _out(p, [])


@router.get("/{project_id}")
def get_project(project_id: int, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    p = db.get(Project, project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    tasks = db.execute(select(Task).where(Task.project_id == p.id)).scalars().all()
    out = _out(p, tasks)
    out["tasks"] = [
        {"id": t.id, "code": t.code, "title": t.title, "status": t.status,
         "priority": t.priority, "progress": t.progress,
         "assignee_employee_id": t.assignee_employee_id}
        for t in tasks
    ]
    return out
