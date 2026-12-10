"""Departments API (incl. floor data for the 3D world)."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Department, Employee
from app.security import CurrentUser

router = APIRouter(prefix="/api/departments", tags=["departments"])


@router.get("")
def list_departments(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    depts = db.execute(
        select(Department).order_by(Department.floor, Department.sort_order)
    ).scalars().all()
    emps = db.execute(select(Employee)).scalars().all()
    out = []
    for d in depts:
        members = [e for e in emps if e.department_id == d.id]
        out.append({
            "id": d.id, "code": d.code, "name": d.name, "floor": d.floor,
            "description": d.description, "sort_order": d.sort_order,
            "employee_count": len(members),
            "employees": [
                {"id": e.id, "code": e.employee_code, "name": e.name,
                 "title": e.title, "status": e.status}
                for e in members
            ],
        })
    return out


# ── admin CRUD (owner/manager) ──────────────────────────────────────────────
from pydantic import BaseModel

from app.security import RequireManager
from app.services.audit import audit


class DepartmentCreate(BaseModel):
    name: str
    code: str = ""
    floor: int = 0
    description: str = ""


@router.post("", status_code=201)
def create_department(body: DepartmentCreate, user: RequireManager,
                      db: Annotated[Session, Depends(get_db)]):
    code = (body.code or body.name.upper().replace(" ", "_")[:12]).strip()
    exists = db.execute(select(Department).where(Department.code == code)
                        ).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=409, detail=f"Department code {code} already exists")
    max_sort = db.execute(select(Department.sort_order)).scalars().all()
    d = Department(company_id=1, code=code, name=body.name.strip(),
                   floor=body.floor, description=body.description,
                   sort_order=(max(max_sort) + 1) if max_sort else 1)
    db.add(d)
    audit(db, action="department.created", actor=user, entity_type="department",
          entity_id=code, detail={"name": d.name, "floor": d.floor}, commit=True)
    return {"id": d.id, "code": d.code, "name": d.name, "floor": d.floor}


@router.delete("/{department_id}")
def delete_department(department_id: int, user: RequireManager,
                      db: Annotated[Session, Depends(get_db)]):
    d = db.get(Department, department_id)
    if not d:
        raise HTTPException(status_code=404, detail="Department not found")
    members = db.execute(select(Employee).where(Employee.department_id == d.id)
                         ).scalars().all()
    if members:
        raise HTTPException(
            status_code=409,
            detail=f"Department has {len(members)} employee(s) — move or remove them first")
    audit(db, action="department.deleted", actor=user, entity_type="department",
          entity_id=d.id, detail={"name": d.name}, commit=True)
    db.delete(d)
    db.commit()
    return {"ok": True, "id": department_id}
