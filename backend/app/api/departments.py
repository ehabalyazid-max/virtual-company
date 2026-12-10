"""Departments API (incl. floor data for the 3D world)."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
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
