"""Conversations API — talk to the CEO (delegates work) or any employee agent."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.orchestrator import agent_conversation_reply, run_owner_instruction
from app.db import get_db
from app.models import Conversation, ConversationMessage, Employee, User
from app.security import CurrentUser
from app.services.audit import audit
from app.services.task_queue import submit

router = APIRouter(prefix="/api/conversations", tags=["conversations"])


class ConversationCreate(BaseModel):
    title: str = "New conversation"
    kind: str = Field(default="owner_ceo", pattern="^(owner_ceo|direct_employee|group)$")
    employee_id: int | None = None


class MessageCreate(BaseModel):
    content: str = Field(min_length=1)


def _conv_out(c: Conversation, db: Session) -> dict:
    msgs = db.execute(
        select(ConversationMessage).where(ConversationMessage.conversation_id == c.id)
        .order_by(ConversationMessage.created_at)
    ).scalars().all()
    return {
        "id": c.id, "title": c.title, "kind": c.kind, "status": c.status,
        "participant_employee_ids": c.participant_employee_ids,
        "created_at": c.created_at.isoformat(),
        "messages": [
            {"id": m.id, "role": m.role, "content": m.content, "meta": m.meta,
             "author_employee_id": m.author_employee_id,
             "created_at": m.created_at.isoformat()}
            for m in msgs
        ],
    }


@router.get("")
def list_conversations(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    rows = db.execute(select(Conversation).order_by(Conversation.updated_at.desc())
                      ).scalars().all()
    return [{"id": c.id, "title": c.title, "kind": c.kind, "status": c.status,
             "updated_at": c.updated_at.isoformat()} for c in rows]


@router.post("", status_code=201)
def create_conversation(body: ConversationCreate, user: CurrentUser,
                        db: Annotated[Session, Depends(get_db)]):
    participants: list[int] = []
    if body.kind == "owner_ceo":
        # CEO = VC-001, else anyone with CEO-ish title, else first hired employee
        ceo = (db.execute(select(Employee).where(Employee.employee_code == "VC-001"))
               .scalar_one_or_none())
        if not ceo:
            ceo = (db.execute(select(Employee)
                              .where(Employee.title.ilike("%chief executive%"))
                              .limit(1)).scalar_one_or_none())
        if not ceo:
            ceo = db.execute(select(Employee).order_by(Employee.id).limit(1)
                             ).scalar_one_or_none()
        if ceo:
            participants = [ceo.id]
    elif body.employee_id:
        if not db.get(Employee, body.employee_id):
            raise HTTPException(404, "Employee not found")
        participants = [body.employee_id]
    c = Conversation(company_id=1, title=body.title, kind=body.kind,
                     created_by_user_id=user.id, participant_employee_ids=participants)
    db.add(c)
    audit(db, action="conversation.created", actor=user, entity_type="conversation",
          detail={"kind": body.kind}, commit=True)
    db.refresh(c)
    return _conv_out(c, db)


@router.get("/{conversation_id}")
def get_conversation(conversation_id: int, user: CurrentUser,
                     db: Annotated[Session, Depends(get_db)]):
    c = db.get(Conversation, conversation_id)
    if not c:
        raise HTTPException(404, "Conversation not found")
    return _conv_out(c, db)


@router.post("/{conversation_id}/messages", status_code=201)
def post_message(conversation_id: int, body: MessageCreate, user: CurrentUser,
                 db: Annotated[Session, Depends(get_db)]):
    """Send a message; the target agent replies. CEO instructions may spawn real tasks."""
    c = db.get(Conversation, conversation_id)
    if not c:
        raise HTTPException(404, "Conversation not found")

    user_msg = ConversationMessage(conversation_id=c.id, role="user", content=body.content)
    db.add(user_msg)

    # choose target employee (same fallback rules as conversation creation)
    target: Employee | None = None
    if c.kind == "owner_ceo":
        target = (db.execute(select(Employee).where(Employee.employee_code == "VC-001"))
                  .scalar_one_or_none())
        if not target:
            target = (db.execute(select(Employee)
                                 .where(Employee.title.ilike("%chief executive%"))
                                 .limit(1)).scalar_one_or_none())
        if not target:
            target = db.execute(select(Employee).order_by(Employee.id).limit(1)
                                ).scalar_one_or_none()
    elif c.participant_employee_ids:
        target = db.get(Employee, c.participant_employee_ids[0])

    history = [
        {"role": m.role, "content": m.content}
        for m in db.execute(select(ConversationMessage)
                            .where(ConversationMessage.conversation_id == c.id)
                            .order_by(ConversationMessage.created_at)).scalars().all()
    ]

    meta: dict = {}
    if c.kind == "owner_ceo" and _looks_like_work_order(body.content):
        # run the full orchestration pipeline as a queued job (verified execution)
        outcome = submit(run_owner_instruction, db, user, body.content,
                         conversation=c, job_name="owner_instruction")
        result = (outcome.get("result") or {}) if outcome.get("mode") == "inproc" else {}
        if outcome.get("mode") != "inproc":
            reply = "Instruction queued for execution."
        else:
            reply = (result.get("reply") or result.get("report")
                     or (f"Execution failed: {outcome.get('error')}"
                         if outcome.get("error") else None)
                     or "Instruction processed — no report was produced.")
        meta = {"orchestration": _safe_meta(outcome)}
    else:
        reply = agent_conversation_reply(db, user, target, history, body.content,
                                         conversation_id=c.id) if target else \
            "No employee target configured for this conversation."
        meta = {"agent_employee_id": target.id if target else None}

    assistant_msg = ConversationMessage(
        conversation_id=c.id, role="assistant", content=reply or "",
        author_employee_id=target.id if target else None, meta=meta,
    )
    db.add(assistant_msg)
    c.title = c.title if c.title != "New conversation" else body.content[:80]
    db.commit()
    db.refresh(assistant_msg)
    return {"id": assistant_msg.id, "role": "assistant", "content": assistant_msg.content,
            "meta": meta}


def _looks_like_work_order(text: str) -> bool:
    t = text.lower()
    keys = ("do ", "create", "build", "run ", "execute", "prepare", "start", "launch",
            "develop", "write a plan", "assign", "أعد", "نفذ", "أنشئ", "قم ب", "اكتب خطة")
    return any(k in t for k in keys)


def _safe_meta(outcome: dict) -> dict:
    if not isinstance(outcome, dict):
        return {}
    merged = dict(outcome)
    if isinstance(outcome.get("result"), dict):
        merged.update(outcome["result"])
    return {k: merged.get(k) for k in
            ("mode", "subtasks_created", "report_id", "correlation_id",
             "engine", "duration_ms", "errors", "error") if k in merged}


# ── chat management: delete + export ────────────────────────────────────────
from app.security import RequireManager


@router.delete("/{conversation_id}")
def delete_conversation(conversation_id: int, user: RequireManager,
                        db: Annotated[Session, Depends(get_db)]):
    c = db.get(Conversation, conversation_id)
    if not c:
        raise HTTPException(404, "Conversation not found")
    db.query(ConversationMessage).filter(
        ConversationMessage.conversation_id == c.id).delete(synchronize_session=False)
    audit(db, action="conversation.deleted", actor=user, entity_type="conversation",
          entity_id=c.id, detail={"title": c.title}, commit=True)
    db.delete(c)
    db.commit()
    return {"ok": True, "id": conversation_id}


@router.get("/{conversation_id}/export")
def export_conversation(conversation_id: int, user: CurrentUser,
                        db: Annotated[Session, Depends(get_db)]):
    """Export one chat as portable JSON (save/backup)."""
    from datetime import datetime, timezone
    c = db.get(Conversation, conversation_id)
    if not c:
        raise HTTPException(404, "Conversation not found")
    msgs = db.execute(
        select(ConversationMessage)
        .where(ConversationMessage.conversation_id == c.id)
        .order_by(ConversationMessage.created_at)
    ).scalars().all()
    return {
        "format": "virtual-company/conversation",
        "version": 1,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "conversation": {"id": c.id, "title": c.title, "kind": c.kind,
                         "status": c.status, "created_at": c.created_at.isoformat()},
        "messages": [{"role": m.role, "content": m.content,
                      "author_employee_id": m.author_employee_id,
                      "meta": m.meta, "created_at": m.created_at.isoformat()}
                     for m in msgs],
    }
