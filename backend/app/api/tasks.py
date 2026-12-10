"""Tasks API: full lifecycle per spec §7 (create, assign, deps, priority, due,
progress, files, comments, history, review)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import (
    Approval, Employee, Project, Task, TaskAssignment, TaskComment, TaskDependency,
    TaskEvent, User,
)
from app.security import CurrentUser, RequireManager
from app.services.audit import audit
from app.services.rbac import check_transition, ensure_can_modify_task

router = APIRouter(prefix="/api/tasks", tags=["tasks"])

VALID_PRIORITIES = {"low", "medium", "high", "critical"}


def _next_code(db: Session) -> str:
    n = len(db.execute(select(Task.id)).scalars().all())
    return f"TSK-{n + 1:04d}"


def _out(t: Task, db: Session) -> dict[str, Any]:
    assignee = db.get(Employee, t.assignee_employee_id) if t.assignee_employee_id else None
    deps = db.execute(select(TaskDependency).where(TaskDependency.task_id == t.id)).scalars().all()
    return {
        "id": t.id, "code": t.code, "title": t.title, "description": t.description,
        "status": t.status, "priority": t.priority, "progress": t.progress,
        "project_id": t.project_id, "department_id": t.department_id,
        "parent_task_id": t.parent_task_id,
        "assignee": {"id": assignee.id, "name": assignee.name, "title": assignee.title,
                     "code": assignee.employee_code, "status": assignee.status}
        if assignee else None,
        "assignee_employee_id": t.assignee_employee_id,
        "creator_user_id": t.creator_user_id, "creator_employee_id": t.creator_employee_id,
        "due_date": t.due_date.isoformat() if t.due_date else None,
        "started_at": t.started_at.isoformat() if t.started_at else None,
        "completed_at": t.completed_at.isoformat() if t.completed_at else None,
        "requires_approval": t.requires_approval,
        "attempts": t.attempts, "max_retries": t.max_retries,
        "budget_tokens": t.budget_tokens, "tokens_used": t.tokens_used,
        "timeout_seconds": t.timeout_seconds,
        "result_summary": t.result_summary,
        "depends_on": [d.depends_on_task_id for d in deps],
        "created_at": t.created_at.isoformat(), "updated_at": t.updated_at.isoformat(),
    }


# ---------- create ----------
class TaskCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: str = ""
    project_id: int | None = None
    department_id: int | None = None
    assignee_employee_id: int | None = None
    priority: str = "medium"
    due_date: datetime | None = None
    parent_task_id: int | None = None
    requires_approval: bool = False
    depends_on: list[int] = []
    budget_tokens: int = 50_000


@router.post("", status_code=201)
def create_task(body: TaskCreate, user: CurrentUser,
                db: Annotated[Session, Depends(get_db)]):
    if body.priority not in VALID_PRIORITIES:
        raise HTTPException(422, f"priority must be one of {sorted(VALID_PRIORITIES)}")
    t = Task(
        company_id=1, code=_next_code(db), title=body.title, description=body.description,
        project_id=body.project_id, department_id=body.department_id,
        assignee_employee_id=body.assignee_employee_id,
        creator_user_id=user.id, priority=body.priority, due_date=body.due_date,
        parent_task_id=body.parent_task_id, requires_approval=body.requires_approval,
        budget_tokens=body.budget_tokens,
        status="Assigned" if body.assignee_employee_id else "Pending",
    )
    db.add(t)
    db.flush()
    for dep_id in body.depends_on:
        if not db.get(Task, dep_id):
            raise HTTPException(422, f"dependency task {dep_id} not found")
        db.add(TaskDependency(task_id=t.id, depends_on_task_id=dep_id))
    if body.assignee_employee_id:
        db.add(TaskAssignment(task_id=t.id, employee_id=body.assignee_employee_id))
    db.add(TaskEvent(task_id=t.id, event_type="created",
                     actor=user.display_name or user.email,
                     payload={"priority": t.priority}))
    audit(db, action="task.created", actor=user, entity_type="task", entity_id=t.id,
          detail={"code": t.code, "title": t.title})
    db.commit()
    db.refresh(t)
    return _out(t, db)


# ---------- list/filter ----------
@router.get("")
def list_tasks(
    user: CurrentUser, db: Annotated[Session, Depends(get_db)],
    status: str | None = None, priority: str | None = None,
    project_id: int | None = None, assignee_employee_id: int | None = None,
    overdue: bool = False, q: str | None = None, limit: int = 200,
):
    stmt = select(Task)
    if status:
        stmt = stmt.where(Task.status == status)
    if priority:
        stmt = stmt.where(Task.priority == priority)
    if project_id:
        stmt = stmt.where(Task.project_id == project_id)
    if assignee_employee_id:
        stmt = stmt.where(Task.assignee_employee_id == assignee_employee_id)
    if q:
        stmt = stmt.where(Task.title.ilike(f"%{q}%"))
    tasks = db.execute(stmt.order_by(Task.updated_at.desc()).limit(limit)).scalars().all()
    if overdue:
        now = _utcnow()
        tasks = [t for t in tasks if t.due_date and t.due_date < now
                 and t.status not in ("Completed", "Cancelled")]
    return [_out(t, db) for t in tasks]


@router.get("/{task_id}")
def get_task(task_id: int, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    t = db.get(Task, task_id)
    if not t:
        raise HTTPException(404, "Task not found")
    out = _out(t, db)
    out["comments"] = [
        {"id": c.id, "body": c.body,
         "author": (db.get(User, c.author_user_id).display_name
                    if c.author_user_id and db.get(User, c.author_user_id)
                    else (db.get(Employee, c.author_employee_id).name
                          if c.author_employee_id else "system")),
         "created_at": c.created_at.isoformat()}
        for c in db.execute(select(TaskComment).where(TaskComment.task_id == t.id)
                            .order_by(TaskComment.created_at)).scalars().all()
    ]
    out["events"] = [
        {"id": e.id, "event_type": e.event_type, "actor": e.actor,
         "payload": e.payload, "created_at": e.created_at.isoformat()}
        for e in db.execute(select(TaskEvent).where(TaskEvent.task_id == t.id)
                            .order_by(TaskEvent.created_at)).scalars().all()
    ]
    return out


# ---------- update ----------
class TaskUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    status: str | None = None
    priority: str | None = None
    progress: int | None = Field(default=None, ge=0, le=100)
    due_date: datetime | None = None
    assignee_employee_id: int | None = None
    result_summary: str | None = None


@router.patch("/{task_id}")
def update_task(task_id: int, body: TaskUpdate, user: CurrentUser,
                db: Annotated[Session, Depends(get_db)]):
    t = db.get(Task, task_id)
    if not t:
        raise HTTPException(404, "Task not found")
    ensure_can_modify_task(user, user and (db.get(Employee, user.employee_id)
                                           if user.employee_id else None), t)
    data = body.model_dump(exclude_unset=True)

    if "status" in data and data["status"]:
        check_transition(t.status, data["status"])
        new_status = data["status"]
        # Sensitive: completing a task that requires approval must pass the gate
        if new_status == "Completed" and t.requires_approval and user.role != "owner":
            pending = db.execute(select(Approval).where(
                Approval.entity_type == "task", Approval.entity_id == t.id,
                Approval.status == "pending")).first()
            if pending:
                raise HTTPException(409, "Task requires owner approval before completion")
        if new_status == "In Progress" and not t.started_at:
            t.started_at = _utcnow()
        if new_status == "Completed":
            t.completed_at = _utcnow()
            t.progress = 100
            # verify: a completed task must carry a result summary (no fake completion)
            final_summary = data.get("result_summary", t.result_summary)
            if not (final_summary and final_summary.strip()):
                raise HTTPException(
                    422, "Cannot mark Completed without a verified result_summary")
        if new_status == "Failed":
            emp = db.get(Employee, t.assignee_employee_id) if t.assignee_employee_id else None
            if emp:
                m = emp.performance_metrics
                m["tasks_failed"] = m.get("tasks_failed", 0) + 1
                emp.performance_metrics = m
        if new_status == "Completed" and t.assignee_employee_id:
            emp = db.get(Employee, t.assignee_employee_id)
            m = emp.performance_metrics
            m["tasks_completed"] = m.get("tasks_completed", 0) + 1
            done = m["tasks_completed"]
            failed = m.get("tasks_failed", 0)
            m["success_rate"] = round(100.0 * done / max(1, done + failed), 1)
            emp.performance_metrics = m
        db.add(TaskEvent(task_id=t.id, event_type="status", actor=user.display_name or user.email,
                         payload={"from": t.status, "to": new_status}))

    if "progress" in data and data["progress"] is not None:
        db.add(TaskEvent(task_id=t.id, event_type="progress",
                         actor=user.display_name or user.email,
                         payload={"progress": data["progress"]}))

    if "assignee_employee_id" in data and data["assignee_employee_id"] is not None:
        if not db.get(Employee, data["assignee_employee_id"]):
            raise HTTPException(422, "assignee not found")
        old = t.assignee_employee_id
        if old != data["assignee_employee_id"]:
            db.add(TaskAssignment(task_id=t.id, employee_id=data["assignee_employee_id"],
                                  assignment_role="owner"))
            db.add(TaskEvent(task_id=t.id, event_type="assigned",
                             actor=user.display_name or user.email,
                             payload={"from": old, "to": data["assignee_employee_id"]}))
            if t.status == "Pending":
                t.status = "Assigned"

    for k, v in data.items():
        if k in ("title", "description", "priority", "due_date", "progress",
                 "assignee_employee_id", "result_summary", "status"):
            setattr(t, k, v)

    audit(db, action="task.updated", actor=user, entity_type="task", entity_id=t.id,
          detail={"fields": list(data.keys())})
    db.commit()
    db.refresh(t)
    return _out(t, db)


# ---------- comments ----------
class CommentBody(BaseModel):
    body: str = Field(min_length=1)


@router.post("/{task_id}/comments", status_code=201)
def add_comment(task_id: int, body: CommentBody, user: CurrentUser,
                db: Annotated[Session, Depends(get_db)]):
    t = db.get(Task, task_id)
    if not t:
        raise HTTPException(404, "Task not found")
    c = TaskComment(task_id=t.id, author_user_id=user.id, body=body.body)
    db.add(c)
    db.add(TaskEvent(task_id=t.id, event_type="comment",
                     actor=user.display_name or user.email, payload={"comment_id": c.id}))
    db.commit()
    db.refresh(c)
    return {"id": c.id, "body": c.body, "created_at": c.created_at.isoformat()}


# ---------- dependencies ----------
class DependencyBody(BaseModel):
    depends_on_task_id: int


@router.post("/{task_id}/dependencies", status_code=201)
def add_dependency(task_id: int, body: DependencyBody, user: RequireManager,
                   db: Annotated[Session, Depends(get_db)]):
    t = db.get(Task, task_id)
    dep = db.get(Task, body.depends_on_task_id)
    if not t or not dep:
        raise HTTPException(404, "Task not found")
    if t.id == dep.id or dep.id == t.id:
        raise HTTPException(422, "Task cannot depend on itself")
    # cycle check
    seen = {t.id}
    stack = [dep.id]
    while stack:
        cur = stack.pop()
        if cur in seen:
            raise HTTPException(409, "Dependency would create a cycle")
        seen.add(cur)
        rows = db.execute(select(TaskDependency).where(TaskDependency.task_id == cur)).scalars().all()
        stack.extend(r.depends_on_task_id for r in rows)
    db.add(TaskDependency(task_id=t.id, depends_on_task_id=dep.id))
    db.add(TaskEvent(task_id=t.id, event_type="dependency_added",
                     actor=user.email, payload={"depends_on": dep.id}))
    db.commit()
    return {"ok": True}


# ---------- files (attachments metadata) ----------
class AttachmentBody(BaseModel):
    filename: str
    content_type: str = "application/octet-stream"
    size_bytes: int = 0
    note: str = ""


@router.post("/{task_id}/attachments", status_code=201)
def attach_file(task_id: int, body: AttachmentBody, user: CurrentUser,
                db: Annotated[Session, Depends(get_db)]):
    """Registers file metadata against the task (storage hook for future blob store)."""
    t = db.get(Task, task_id)
    if not t:
        raise HTTPException(404, "Task not found")
    db.add(TaskEvent(task_id=t.id, event_type="attachment_added",
                     actor=user.display_name or user.email,
                     payload=body.model_dump()))
    db.commit()
    return {"ok": True, "filename": body.filename,
            "note": "metadata recorded; blob storage not configured (dev mode)"}


# ---------- history ----------
@router.get("/{task_id}/events")
def task_events(task_id: int, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    if not db.get(Task, task_id):
        raise HTTPException(404, "Task not found")
    rows = db.execute(select(TaskEvent).where(TaskEvent.task_id == task_id)
                      .order_by(TaskEvent.created_at)).scalars().all()
    return [{"id": e.id, "event_type": e.event_type, "actor": e.actor,
             "payload": e.payload, "created_at": e.created_at.isoformat()} for e in rows]
