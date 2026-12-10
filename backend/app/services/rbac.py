"""RBAC helpers + task status state machine rules."""
from __future__ import annotations

from fastapi import HTTPException

from app.models import Employee, User

# Allowed status transitions (spec §7 status machine)
TRANSITIONS: dict[str, set[str]] = {
    "Pending": {"Assigned", "Cancelled", "In Progress"},
    "Assigned": {"In Progress", "Cancelled", "Pending"},
    "In Progress": {"Waiting for Approval", "Under Review", "Failed", "Cancelled", "Completed"},
    "Waiting for Approval": {"Under Review", "In Progress", "Cancelled", "Failed"},
    "Under Review": {"Completed", "In Progress", "Failed", "Cancelled"},
    "Completed": set(),
    "Failed": {"Assigned", "Pending", "Cancelled"},
    "Cancelled": set(),
}

SENSITIVE_STATUSES = {"Completed", "Waiting for Approval"}


def check_transition(current: str, new: str) -> None:
    if new == current:
        return
    if new not in TRANSITIONS.get(current, set()):
        raise HTTPException(
            status_code=409,
            detail=f"Illegal task transition: {current} → {new}",
        )


def can_modify_task(user: User, employee: Employee | None, task_creator_user_id: int | None,
                    task_assignee_id: int | None) -> bool:
    if user.role == "owner":
        return True
    if user.role == "manager":
        return True
    # employee: only own tasks
    if employee and task_assignee_id == employee.id:
        return True
    if task_creator_user_id == user.id:
        return True
    return False


def ensure_can_modify_task(user: User, employee: Employee | None, task) -> None:  # noqa: ANN001
    if not can_modify_task(user, employee, task.creator_user_id, task.assignee_employee_id):
        raise HTTPException(status_code=403, detail="Not allowed to modify this task")
