"""Security: PBKDF2 password hashing, JWT tokens, RBAC dependencies."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import Employee, User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

PBKDF2_ITERATIONS = 390_000  # OWASP-recommended floor for PBKDF2-HMAC-SHA256

ROLE_RANK = {"employee": 1, "manager": 2, "owner": 3}


# ---------- password hashing (never store plaintext) ----------
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iters, salt_hex, hash_hex = stored.split("$")
        if algo != "pbkdf2":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), int(iters))
        return hmac.compare_digest(dk.hex(), hash_hex)
    except (ValueError, TypeError):
        return False


# ---------- JWT ----------
def create_access_token(user: User) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_expire_minutes)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> dict:
    return jwt.decode(token, settings.secret_key, algorithms=[settings.jwt_algorithm])


# ---------- dependencies ----------
def get_current_user(
    token: Annotated[str, Depends(oauth2_scheme)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    cred_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_token(token)
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise cred_exc from None
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise cred_exc
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_current_employee(user: CurrentUser, db: Annotated[Session, Depends(get_db)]) -> Employee | None:
    if user.employee_id:
        return db.get(Employee, user.employee_id)
    return None


def require_role(min_role: str):
    def checker(user: CurrentUser) -> User:
        if ROLE_RANK.get(user.role, 0) < ROLE_RANK[min_role]:
            raise HTTPException(status_code=403, detail=f"Requires role >= {min_role}")
        return user
    return checker


RequireManager = Annotated[User, Depends(require_role("manager"))]
RequireOwner = Annotated[User, Depends(require_role("owner"))]


def has_permission(user: User, employee: Employee | None, permission: str) -> bool:
    """RBAC check: owner passes everything; others need the permission code."""
    if user.role == "owner":
        return True
    if employee and permission in (employee.permissions or []):
        return True
    if user.role == "manager" and permission.startswith("read:"):
        return True
    return False


def require_permission(permission: str):
    def checker(
        user: CurrentUser,
        db: Annotated[Session, Depends(get_db)],
    ) -> User:
        emp = db.get(Employee, user.employee_id) if user.employee_id else None
        if not has_permission(user, emp, permission):
            raise HTTPException(status_code=403, detail=f"Missing permission: {permission}")
        return user
    return checker
