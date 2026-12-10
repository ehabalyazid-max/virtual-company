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


# ── admin: hire / fire / update permissions ─────────────────────────────────
from app.ai.tools.registry import TOOLS
from app.security import hash_password


class HireBody(BaseModel):
    name: str
    title: str = ""
    department_id: int
    manager_id: int | None = None
    skills: list[str] = []
    job_description: str = ""
    username: str | None = None   # optional login for this employee
    password: str | None = None


def _next_code(db: Session) -> str:
    codes = db.execute(select(Employee.employee_code)).scalars().all()
    nums = []
    for c in codes:
        try:
            nums.append(int(c.split("-")[-1]))
        except Exception:
            pass
    return f"VC-{(max(nums) + 1) if nums else 1:03d}"


@router.post("", status_code=201)
def hire_employee(body: HireBody, user: RequireManager,
                  db: Annotated[Session, Depends(get_db)]):
    """Hire an employee agent — full tool access by default; the owner can
    narrow permissions later via PATCH."""
    if not body.name.strip():
        raise HTTPException(status_code=422, detail="name is required")
    dept = db.get(Department, body.department_id)
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found — create one first")
    if body.manager_id and not db.get(Employee, body.manager_id):
        raise HTTPException(status_code=404, detail="Manager not found")

    # free desk slot on the (single) floor
    count = len(db.execute(select(Employee.id)).scalars().all())
    desk = {"floor": 0,
            "x": -15 + (count % 8) * 4.2,
            "z": -7 + (count // 8) * 4.5}

    e = Employee(
        company_id=1, employee_code=_next_code(db), name=body.name.strip(),
        title=body.title.strip() or "Specialist",
        department_id=dept.id, manager_id=body.manager_id,
        job_description=body.job_description,
        system_instructions=(f"You are {body.name.strip()}, {body.title or 'Specialist'} "
                             f"at VIRTUAL COMPANY. Follow company policies; escalate "
                             f"sensitive actions to the owner."),
        skills=body.skills, allowed_tools=sorted(TOOLS.keys()),
        permissions=["read:all", "write:tasks", "write:reports", "write:memory",
                     "write:meetings", "request:approval"],
        status="available", desk_position=desk,
    )
    db.add(e)
    db.flush()

    login = None
    if body.username:
        uname = body.username.strip().lower()
        email = uname if "@" in uname else f"{uname}@virtualcompany.internal"
        if db.execute(select(User).where((User.username == uname) | (User.email == email))
                      ).scalar_one_or_none():
            raise HTTPException(status_code=409, detail="Username already taken")
        if not body.password:
            raise HTTPException(status_code=422, detail="password required with username")
        u = User(company_id=1, email=email, username=uname,
                 password_hash=hash_password(body.password), role="employee",
                 display_name=e.name, employee_id=e.id)
        db.add(u)
        login = {"username": uname, "email": email}

    audit(db, action="employee.hired", actor=user, entity_type="employee",
          entity_id=e.employee_code, detail={"name": e.name, "dept": dept.name},
          commit=True)
    out = _emp_out(e, dept, None)
    out["login"] = login
    return out


class EmployeeUpdate(BaseModel):
    title: str | None = None
    department_id: int | None = None
    manager_id: int | None = None
    skills: list[str] | None = None
    permissions: list[str] | None = None
    allowed_tools: list[str] | None = None
    job_description: str | None = None


@router.patch("/{employee_id}")
def update_employee(employee_id: int, body: EmployeeUpdate, user: RequireManager,
                    db: Annotated[Session, Depends(get_db)]):
    """Assign/limit permissions, tools, department, manager — owner decides."""
    e = db.get(Employee, employee_id)
    if not e:
        raise HTTPException(status_code=404, detail="Employee not found")
    changes: dict[str, Any] = {}
    if body.title is not None:
        e.title = body.title; changes["title"] = body.title
    if body.department_id is not None:
        if not db.get(Department, body.department_id):
            raise HTTPException(status_code=404, detail="Department not found")
        e.department_id = body.department_id; changes["department_id"] = body.department_id
    if body.manager_id is not None:
        e.manager_id = body.manager_id or None; changes["manager_id"] = e.manager_id
    if body.skills is not None:
        e.skills = body.skills; changes["skills"] = body.skills
    if body.permissions is not None:
        e.permissions = body.permissions; changes["permissions"] = body.permissions
    if body.allowed_tools is not None:
        e.allowed_tools = body.allowed_tools; changes["allowed_tools"] = body.allowed_tools
    if body.job_description is not None:
        e.job_description = body.job_description
    audit(db, action="employee.updated", actor=user, entity_type="employee",
          entity_id=e.id, detail=changes, commit=True)
    dept = db.get(Department, e.department_id)
    manager = db.get(Employee, e.manager_id) if e.manager_id else None
    return _emp_out(e, dept, manager)


@router.delete("/{employee_id}")
def fire_employee(employee_id: int, user: RequireManager,
                  db: Annotated[Session, Depends(get_db)]):
    """Remove an employee agent and clean up their references."""
    from sqlalchemy import update as sa_update
    e = db.get(Employee, employee_id)
    if not e:
        raise HTTPException(status_code=404, detail="Employee not found")
    try:
        db.execute(sa_update(Task).where(Task.assignee_employee_id == e.id)
                   .values(assignee_employee_id=None))
        db.execute(sa_update(Task).where(Task.creator_employee_id == e.id)
                   .values(creator_employee_id=None))
        db.execute(sa_update(Employee).where(Employee.manager_id == e.id)
                   .values(manager_id=None))
        # task assignments + login
        from app.models import TaskAssignment, ConversationMessage
        db.query(TaskAssignment).filter(TaskAssignment.employee_id == e.id).delete(
            synchronize_session=False)
        db.query(User).filter(User.employee_id == e.id).delete(synchronize_session=False)
        db.execute(sa_update(ConversationMessage)
                   .where(ConversationMessage.author_employee_id == e.id)
                   .values(author_employee_id=None))
        audit(db, action="employee.fired", actor=user, entity_type="employee",
              entity_id=e.employee_code, detail={"name": e.name})
        db.delete(e)
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=409,
                            detail=f"Cannot remove employee: {type(exc).__name__}: {exc}")
    return {"ok": True, "id": employee_id}
