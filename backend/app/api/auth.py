"""Auth API: login (JSON) + current user profile."""
from __future__ import annotations

import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Employee, User
from app.security import CurrentUser, create_access_token, verify_password
from app.services.audit import audit

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    # username (e.g. "ehabmgalyazid") OR email — both accepted
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def _emailish(cls, v: str) -> str:
        # accepts an email OR a plain username (letters/digits/._-)
        v = v.strip().lower()
        if "@" in v:
            if "." not in v.split("@")[-1]:
                raise ValueError("invalid email format")
        elif not re.fullmatch(r"[a-z0-9._-]{3,64}", v):
            raise ValueError("invalid username format")
        return v


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    display_name: str
    employee_id: int | None = None


class ProfileResponse(BaseModel):
    id: int
    email: str
    role: str
    display_name: str
    employee_id: int | None
    permissions: list[str] = []
    employee_code: str | None = None
    title: str | None = None
    department: str | None = None


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Annotated[Session, Depends(get_db)]):
    ident = body.email.lower()
    user = db.execute(
        select(User).where((User.email == ident) | (User.username == ident))
    ).scalar_one_or_none()
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        try:
            audit(db, action="auth.login_failed", actor_name=body.email,
                  detail={"email": body.email}, commit=True)
        except Exception:
            # best-effort: never block the auth response (e.g. bootstrap DB
            # with no company row yet — FK would reject the audit entry)
            db.rollback()
        raise HTTPException(status_code=401, detail="Invalid credentials")
    audit(db, action="auth.login", actor=user, commit=True)
    return TokenResponse(
        access_token=create_access_token(user),
        role=user.role,
        display_name=user.display_name or user.email,
        employee_id=user.employee_id,
    )


@router.get("/me", response_model=ProfileResponse)
def me(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    emp: Employee | None = db.get(Employee, user.employee_id) if user.employee_id else None
    return ProfileResponse(
        id=user.id, email=user.email, role=user.role,
        display_name=user.display_name, employee_id=user.employee_id,
        permissions=list(emp.permissions) if emp else (["*"] if user.role == "owner" else []),
        employee_code=emp.employee_code if emp else None,
        title=emp.title if emp else None,
        department=emp.department.name if emp and emp.department else None,
    )
