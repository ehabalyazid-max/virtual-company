"""Reports API — generated reports from agents + system aggregates."""
from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Department, Employee, Project, Report, Task
from app.security import CurrentUser
from app.services.audit import audit

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.get("")
def list_reports(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    rows = db.execute(select(Report).order_by(Report.created_at.desc())).scalars().all()
    out = []
    for r in rows:
        gen = db.get(Employee, r.generated_by_employee_id) if r.generated_by_employee_id else None
        out.append({
            "id": r.id, "title": r.title, "kind": r.kind, "summary": r.summary,
            "content": r.content, "generated_by": gen.name if gen else "system",
            "created_at": r.created_at.isoformat(),
        })
    return out


class ReportRequest(BaseModel):
    kind: str = Field(default="tasks", pattern="^(tasks|department|project|custom)$")
    department_id: int | None = None
    project_id: int | None = None
    title: str = ""


@router.post("", status_code=201)
def generate_report(body: ReportRequest, user: CurrentUser,
                    db: Annotated[Session, Depends(get_db)]):
    """Aggregates real data — no fabricated numbers."""
    if body.kind == "tasks":
        tasks = db.execute(select(Task)).scalars().all()
        by_status: dict[str, int] = {}
        for t in tasks:
            by_status[t.status] = by_status.get(t.status, 0) + 1
        overdue = sum(1 for t in tasks
                      if t.due_date and t.due_date < __import__("datetime").datetime.utcnow()
                      and t.status not in ("Completed", "Cancelled"))
        content: dict[str, Any] = {"by_status": by_status, "total": len(tasks),
                                   "overdue": overdue}
        summary = (f"{len(tasks)} tasks — " +
                   ", ".join(f"{k}: {v}" for k, v in sorted(by_status.items())))
    elif body.kind == "department":
        d = db.get(Department, body.department_id) if body.department_id else None
        emps = db.execute(select(Employee)).scalars().all()
        if d:
            emps = [e for e in emps if e.department_id == d.id]
        tasks = db.execute(select(Task)).scalars().all()
        if d:
            tasks = [t for t in tasks if t.department_id == d.id or (
                t.assignee_employee_id and any(e.id == t.assignee_employee_id for e in emps))]
        content = {
            "department": d.name if d else "All",
            "headcount": len(emps),
            "tasks_total": len(tasks),
            "tasks_completed": sum(1 for t in tasks if t.status == "Completed"),
            "tasks_failed": sum(1 for t in tasks if t.status == "Failed"),
            "employees": [{"name": e.name, "title": e.title, "status": e.status,
                           "metrics": e.performance_metrics} for e in emps],
        }
        summary = f"{content['department']}: {len(emps)} staff, {len(tasks)} tasks"
    elif body.kind == "project":
        p = db.get(Project, body.project_id) if body.project_id else None
        tasks = db.execute(select(Task).where(Task.project_id == p.id)).scalars().all() if p else []
        content = {
            "project": p.name if p else "?", "progress": p.progress if p else 0,
            "tasks_total": len(tasks),
            "tasks_completed": sum(1 for t in tasks if t.status == "Completed"),
            "budget_tokens": p.budget_tokens if p else 0,
            "tokens_used": p.tokens_used if p else 0,
        }
        summary = f"Project {content['project']}: {content['progress']}% complete"
    else:
        content, summary = {}, "custom"

    r = Report(company_id=1, title=body.title or f"Report — {body.kind}",
               kind=body.kind, content=content, summary=summary,
               generated_by_employee_id=user.employee_id, generated_for_user_id=user.id,
               related_project_id=body.project_id)
    db.add(r)
    audit(db, action="report.generated", actor=user, entity_type="report",
          detail={"kind": body.kind, "title": r.title})
    db.commit()
    db.refresh(r)
    return {"id": r.id, "title": r.title, "summary": summary, "content": content,
            "created_at": r.created_at.isoformat()}


@router.get("/{report_id}")
def get_report(report_id: int, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    r = db.get(Report, report_id)
    if not r:
        raise HTTPException(404, "Report not found")
    return {"id": r.id, "title": r.title, "kind": r.kind, "summary": r.summary,
            "content": r.content, "created_at": r.created_at.isoformat()}
