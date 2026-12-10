"""Memory API: shared company memory (policy-protected) + RAG knowledge search with ACL (spec §8)."""
from __future__ import annotations

import re
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import CompanyMemory, Decision, Employee, KnowledgeDocument, User
from app.security import CurrentUser, RequireOwner
from app.services.audit import audit

router = APIRouter(prefix="/api/memory", tags=["memory"])


# ---------- shared company memory ----------
@router.get("/company")
def company_memory(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    rows = db.execute(select(CompanyMemory).order_by(CompanyMemory.category, CompanyMemory.key)
                      ).scalars().all()
    return [{
        "id": r.id, "key": r.key, "category": r.category, "title": r.title,
        "content": r.content, "is_policy": r.is_policy, "version": r.version,
        "updated_by": r.updated_by, "updated_at": r.updated_at.isoformat(),
    } for r in rows]


class MemoryBody(BaseModel):
    key: str = Field(min_length=2, max_length=120)
    category: str = "fact"
    title: str = ""
    content: str = Field(min_length=1)
    is_policy: bool = False


@router.post("/company", status_code=201)
def upsert_memory(body: MemoryBody, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    """Creating/updating POLICIES requires the OWNER (spec §8)."""
    if body.is_policy and user.role != "owner":
        raise HTTPException(403, "Only the owner can create or modify company policies")
    row = db.execute(select(CompanyMemory).where(CompanyMemory.key == body.key)).scalar_one_or_none()
    if row:
        if row.is_policy and user.role != "owner":
            raise HTTPException(403, "Policy entries are owner-only")
        row.content = body.content
        row.title = body.title or row.title
        row.category = body.category
        row.version += 1
        row.updated_by = user.display_name or user.email
        action = "memory.policy_updated" if row.is_policy else "memory.updated"
    else:
        row = CompanyMemory(key=body.key, category=body.category, title=body.title,
                            content=body.content, is_policy=body.is_policy,
                            updated_by=user.display_name or user.email)
        db.add(row)
        action = "memory.policy_created" if body.is_policy else "memory.created"
    audit(db, action=action, actor=user, entity_type="company_memory", entity_id=body.key,
          detail={"is_policy": body.is_policy})
    db.commit()
    db.refresh(row)
    return {"id": row.id, "key": row.key, "version": row.version}


# ---------- RAG search (permission-aware) ----------
def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9؀-ۿ]{2,}", text.lower())


def search_knowledge(db: Session, query: str, employee: Employee | None,
                     top_k: int = 5, is_owner: bool = False) -> list[dict[str, Any]]:
    """Keyword-scoring retrieval with ACL filtering (company/department/restricted).
    The owner bypasses ACLs (they own the knowledge)."""
    q_tokens = set(_tokenize(query))
    if not q_tokens:
        return []
    docs = db.execute(select(KnowledgeDocument)).scalars().all()
    allowed: list[KnowledgeDocument] = []
    if is_owner:
        allowed = list(docs)
    for d in ([] if is_owner else docs):
        if d.visibility == "company":
            allowed.append(d)
        elif d.visibility == "department" and employee and d.department_id == employee.department_id:
            allowed.append(d)
        elif d.visibility == "restricted" and employee and employee.id in (d.allowed_employee_ids or []):
            allowed.append(d)
        # otherwise: denied (no leak, not even existence)
    scored = []
    for d in allowed:
        toks = _tokenize(d.title + " " + d.content + " " + " ".join(d.tags or []))
        if not toks:
            continue
        score = sum(1 for t in toks if t in q_tokens)
        # light title boost
        score += 2 * sum(1 for t in q_tokens if t in d.title.lower())
        if score > 0:
            scored.append((score, d))
    scored.sort(key=lambda x: -x[0])
    out = []
    for score, d in scored[:top_k]:
        snippet = d.content[:400] + ("…" if len(d.content) > 400 else "")
        out.append({"id": d.id, "title": d.title, "score": score,
                    "snippet": snippet, "tags": d.tags, "visibility": d.visibility})
    return out


@router.post("/search")
def rag_search(body: dict, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    query = (body.get("query") or "").strip()
    employee = db.get(Employee, user.employee_id) if user.employee_id else None
    return {"query": query,
            "results": search_knowledge(db, query, employee,
                                        is_owner=user.role == "owner")}


# ---------- decisions ----------
@router.get("/decisions")
def list_decisions(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    from app.models import Decision as D
    rows = db.execute(select(D).order_by(D.created_at.desc()).limit(100)).scalars().all()
    return [{"id": d.id, "title": d.title, "context": d.context, "outcome": d.outcome,
             "decided_by": d.decided_by, "created_at": d.created_at.isoformat()} for d in rows]


@router.post("/decisions", status_code=201)
def create_decision(body: dict, user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    d = Decision(title=body.get("title", ""), context=body.get("context", ""),
                 outcome=body.get("outcome", ""),
                 decided_by=user.role if user.role == "owner" else f"user:{user.id}")
    db.add(d)
    audit(db, action="decision.recorded", actor=user, entity_type="decision",
          detail={"title": d.title})
    db.commit()
    db.refresh(d)
    return {"id": d.id}
