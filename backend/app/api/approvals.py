"""Approvals API — human-in-the-loop gate for sensitive operations (spec §9)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Approval, Employee, Task, User
from app.security import CurrentUser, RequireOwner
from app.services.audit import audit

router = APIRouter(prefix="/api/approvals", tags=["approvals"])

SENSITIVE_TYPES = {"task", "policy", "external_message", "financial", "record_delete", "ledger"}


class ApprovalRequest(BaseModel):
    entity_type: str = Field(pattern="^(task|policy|external_message|financial|record_delete|ledger)$")
    entity_id: int | None = None
    title: str = Field(min_length=3, max_length=200)
    description: str = ""
    payload: dict = {}


@router.get("")
def list_approvals(user: CurrentUser, db: Annotated[Session, Depends(get_db)],
                   status: str | None = None):
    stmt = select(Approval)
    if status:
        stmt = stmt.where(Approval.status == status)
    rows = db.execute(stmt.order_by(Approval.created_at.desc())).scalars().all()
    out = []
    for a in rows:
        req = db.get(Employee, a.requested_by_employee_id) if a.requested_by_employee_id else None
        dec = db.get(User, a.decided_by_user_id) if a.decided_by_user_id else None
        out.append({
            "id": a.id, "entity_type": a.entity_type, "entity_id": a.entity_id,
            "title": a.title, "description": a.description, "payload": a.payload,
            "status": a.status,
            "requested_by": req.name if req else "system",
            "decided_by": dec.display_name if dec else None,
            "decision_note": a.decision_note,
            "created_at": a.created_at.isoformat(),
            "decided_at": a.decided_at.isoformat() if a.decided_at else None,
        })
    return out


@router.post("", status_code=201)
def request_approval(body: ApprovalRequest, user: CurrentUser,
                     db: Annotated[Session, Depends(get_db)]):
    """Any employee/user may REQUEST. Only the owner decides."""
    if body.entity_type not in SENSITIVE_TYPES:
        raise HTTPException(422, "Unsupported entity_type")
    emp = db.get(Employee, user.employee_id) if user.employee_id else None
    a = Approval(
        company_id=1, entity_type=body.entity_type, entity_id=body.entity_id,
        title=body.title, description=body.description, payload=body.payload,
        requested_by_user_id=user.id, requested_by_employee_id=emp.id if emp else None,
    )
    db.add(a)
    # link task to approval gate
    if body.entity_type == "task" and body.entity_id:
        t = db.get(Task, body.entity_id)
        if t:
            t.requires_approval = True
            if t.status in ("In Progress", "Assigned"):
                t.status = "Waiting for Approval"
    audit(db, action="approval.requested", actor=user, entity_type="approval",
          entity_id=a.id, detail={"title": a.title, "entity_type": a.entity_type})
    db.commit()
    db.refresh(a)
    return {"id": a.id, "status": a.status}


class DecisionBody(BaseModel):
    decision: str = Field(pattern="^(approved|rejected)$")
    note: str = ""


@router.post("/{approval_id}/decision")
def decide(approval_id: int, body: DecisionBody, owner: RequireOwner,
           db: Annotated[Session, Depends(get_db)]):
    a = db.get(Approval, approval_id)
    if not a:
        raise HTTPException(404, "Approval not found")
    if a.status != "pending":
        raise HTTPException(409, f"Already decided: {a.status}")
    a.status = body.decision
    a.decision_note = body.note
    a.decided_by_user_id = owner.id
    a.decided_at = datetime.now(timezone.utc).replace(tzinfo=None)

    # propagate to linked task
    if a.entity_type == "task" and a.entity_id:
        t = db.get(Task, a.entity_id)
        if t:
            if body.decision == "approved":
                t.status = "Under Review"
                t.requires_approval = False
            else:
                t.status = "In Progress"  # back to work
            from app.models import TaskEvent
            db.add(TaskEvent(task_id=t.id, event_type="approval_decision",
                             actor=owner.display_name or owner.email,
                             payload={"decision": body.decision, "note": body.note}))

    audit(db, action=f"approval.{body.decision}", actor=owner, entity_type="approval",
          entity_id=a.id, detail={"title": a.title, "note": body.note}, commit=True)
    return {"id": a.id, "status": a.status}
