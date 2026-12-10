"""Employees API: list/detail + owner-only status control."""
from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Department, Employee, Task, User
from app.security import CurrentUser, RequireManager, RequireOwner
from app.services.audit import audit

router = APIRouter(prefix="/api/employees", tags=["employees"])

# Swappable 3D character variants (frontend renders each; "soldier" = GLB rig).
VALID_VARIANTS = {"soldier", "executive", "engineer", "casual", "formal", "creative"}


def _emp_out(e: Employee, dept: Department | None, manager: Employee | None) -> dict[str, Any]:
    return {
        "id": e.id, "employee_code": e.employee_code, "name": e.name, "title": e.title,
        "department": dept.name if dept else None, "department_code": dept.code if dept else None,
        "floor": dept.floor if dept else None,
        "manager": {"id": manager.id, "name": manager.name, "title": manager.title} if manager else None,
        "job_description": e.job_description,
        "skills": e.skills, "allowed_tools": e.allowed_tools, "permissions": e.permissions,
        "status": e.status, "current_task_id": e.current_task_id,
        "performance_metrics": e.performance_metrics,
        "desk_position": e.desk_position,
        "avatar_variant": e.avatar_variant or "soldier",
        "is_active": e.is_active,
        "has_login": bool(e.user),
    }


@router.get("")
def list_employees(
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
    department_id: int | None = None,
    status: str | None = None,
    q: str | None = None,
):
    stmt = select(Employee)
    if department_id:
        stmt = stmt.where(Employee.department_id == department_id)
    if status:
        stmt = stmt.where(Employee.status == status)
    if q:
        like = f"%{q}%"
        stmt = stmt.where((Employee.name.ilike(like)) | (Employee.title.ilike(like)))
    emps = db.execute(stmt.order_by(Employee.employee_code)).scalars().all()
    depts = {d.id: d for d in db.execute(select(Department)).scalars().all()}
    return [_emp_out(e, depts.get(e.department_id),
                     db.get(Employee, e.manager_id) if e.manager_id else None)
            for e in emps]


@router.get("/{employee_id}")
def get_employee(employee_id: int, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    e = db.get(Employee, employee_id)
    if not e:
        raise HTTPException(status_code=404, detail="Employee not found")
    dept = db.get(Department, e.department_id)
    manager = db.get(Employee, e.manager_id) if e.manager_id else None
    tasks = db.execute(
        select(Task).where(Task.assignee_employee_id == e.id)
        .order_by(Task.updated_at.desc()).limit(20)
    ).scalars().all()
    out = _emp_out(e, dept, manager)
    out["recent_tasks"] = [
        {"id": t.id, "code": t.code, "title": t.title, "status": t.status,
         "priority": t.priority, "progress": t.progress}
        for t in tasks
    ]
    out["direct_reports"] = [
        {"id": r.id, "name": r.name, "title": r.title, "status": r.status}
        for r in db.execute(select(Employee).where(Employee.manager_id == e.id)).scalars().all()
    ]
    return out


class StatusBody(BaseModel):
    status: str  # available|busy|offline|needs_intervention


VALID_STATUSES = {"available", "busy", "offline", "needs_intervention"}


@router.patch("/{employee_id}/status")
def set_status(employee_id: int, body: StatusBody, owner: RequireOwner,
               db: Annotated[Session, Depends(get_db)]):
    """Owner-only manual override of an employee status."""
    if body.status not in VALID_STATUSES:
        raise HTTPException(status_code=422, detail=f"status must be one of {sorted(VALID_STATUSES)}")
    e = db.get(Employee, employee_id)
    if not e:
        raise HTTPException(status_code=404, detail="Employee not found")
    old = e.status
    e.status = body.status
    audit(db, action="employee.status_changed", actor=owner, entity_type="employee",
          entity_id=e.id, detail={"from": old, "to": body.status}, commit=True)
    return {"id": e.id, "status": e.status}


class AppearanceBody(BaseModel):
    variant: str


@router.put("/{employee_id}/appearance")
def set_appearance(employee_id: int, body: AppearanceBody, actor: RequireManager,
                   db: Annotated[Session, Depends(get_db)]):
    """Owner/manager swaps the employee's 3D character variant (hot, no rebuild)."""
    if body.variant not in VALID_VARIANTS:
        raise HTTPException(status_code=422,
                            detail=f"variant must be one of {sorted(VALID_VARIANTS)}")
    e = db.get(Employee, employee_id)
    if not e:
        raise HTTPException(status_code=404, detail="Employee not found")
    old = e.avatar_variant or "soldier"
    e.avatar_variant = body.variant
    audit(db, action="employee.appearance_changed", actor=actor, entity_type="employee",
          entity_id=e.id, detail={"from": old, "to": body.variant}, commit=True)
    return {"id": e.id, "avatar_variant": e.avatar_variant}
