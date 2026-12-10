"""World API — data feed for the 3D building (positions, statuses, floors)."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Department, Employee, Task
from app.security import CurrentUser

router = APIRouter(prefix="/api/world", tags=["world"])


@router.get("")
def world_state(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    """Everything the 3D scene needs: departments (rooms), employees (agents), live statuses."""
    depts = db.execute(
        select(Department).order_by(Department.floor, Department.sort_order)
    ).scalars().all()
    emps = db.execute(select(Employee).where(Employee.is_active.is_(True))).scalars().all()
    tasks = db.execute(select(Task)).scalars().all()

    task_by_emp: dict[int, Task | None] = {}
    for t in tasks:
        if t.assignee_employee_id and t.status in ("Assigned", "In Progress",
                                                   "Waiting for Approval"):
            task_by_emp[t.assignee_employee_id] = t

    return {
        "floors": [
            {"index": 0, "name": "Ground Floor", "labels": ["Reception", "Customer Service",
                                                            "Sales", "Operations"]},
            {"index": 1, "name": "Floor 1", "labels": ["Accounting", "Finance",
                                                       "Marketing", "Human Resources"]},
            {"index": 2, "name": "Floor 2", "labels": ["Executive", "CEO Office", "COO Office",
                                                       "CFO Office", "Meeting Rooms", "Board Room"]},
        ],
        "departments": [
            {"id": d.id, "code": d.code, "name": d.name, "floor": d.floor,
             "description": d.description}
            for d in depts
        ],
        "employees": [
            {
                "id": e.id, "code": e.employee_code, "name": e.name, "title": e.title,
                "department_id": e.department_id,
                "department": next((d.name for d in depts if d.id == e.department_id), None),
                "status": e.status,
                "desk_position": e.desk_position or {"floor": 0, "x": 0, "z": 0},
                "avatar_variant": e.avatar_variant or "soldier",
                "current_task": (
                    {"id": task_by_emp[e.id].id, "code": task_by_emp[e.id].code,
                     "title": task_by_emp[e.id].title, "status": task_by_emp[e.id].status,
                     "progress": task_by_emp[e.id].progress}
                    if task_by_emp.get(e.id) else None
                ),
                "metrics": e.performance_metrics,
            }
            for e in emps
        ],
        "seeded": True,
    }
