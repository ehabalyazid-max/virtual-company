"""Organization models: Company, Department, Employee, User (auth)."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Company(Base):
    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(160), default="VIRTUAL COMPANY")
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Riyadh")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    departments: Mapped[list["Department"]] = relationship(back_populates="company")


class Department(Base):
    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("company_id", "code"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), default=1)
    code: Mapped[str] = mapped_column(String(32))          # RECEPTION, SALES...
    name: Mapped[str] = mapped_column(String(120))
    floor: Mapped[int] = mapped_column(Integer, default=0)  # 0 | 1 | 2
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    company: Mapped[Company] = relationship(back_populates="departments")
    employees: Mapped[list["Employee"]] = relationship(back_populates="department")


class Employee(Base):
    __tablename__ = "employees"
    __table_args__ = (UniqueConstraint("company_id", "employee_code"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), default=1)
    employee_code: Mapped[str] = mapped_column(String(16))   # VC-001 ...
    name: Mapped[str] = mapped_column(String(120))
    title: Mapped[str] = mapped_column(String(120))
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id"))
    manager_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)

    # --- AI agent configuration ---
    job_description: Mapped[str] = mapped_column(Text, default="")
    system_instructions: Mapped[str] = mapped_column(Text, default="")
    skills: Mapped[list] = mapped_column(JSON, default=list)
    allowed_tools: Mapped[list] = mapped_column(JSON, default=list)   # tool names
    permissions: Mapped[list] = mapped_column(JSON, default=list)     # RBAC permission codes

    # --- Runtime state ---
    status: Mapped[str] = mapped_column(String(24), default="available")
    # available | busy | offline | needs_intervention
    current_task_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    performance_metrics: Mapped[dict] = mapped_column(
        JSON,
        default=lambda: {
            "tasks_completed": 0, "tasks_failed": 0,
            "success_rate": 100.0, "avg_quality_score": 0.0, "tokens_used": 0,
        },
    )
    desk_position: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # 3D world anchor
    # 3D character appearance — swappable at runtime without touching app logic:
    # "soldier" = GLB rig (public/models/*.glb), others = procedural style variants.
    avatar_variant: Mapped[str] = mapped_column(String(40), default="soldier")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    department: Mapped[Department] = relationship(back_populates="employees")
    manager: Mapped["Employee | None"] = relationship(remote_side=[id], back_populates="direct_reports")
    direct_reports: Mapped[list["Employee"]] = relationship(back_populates="manager")
    user: Mapped["User | None"] = relationship(back_populates="employee", uselist=False)


class User(Base):
    """Login account. role: owner | manager | employee."""
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), default=1)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    # optional login username (e.g. "ehabmgalyazid") — login accepts either
    username: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255))   # PBKDF2-HMAC-SHA256, never plaintext
    role: Mapped[str] = mapped_column(String(16), default="employee")  # owner|manager|employee
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)
    display_name: Mapped[str] = mapped_column(String(120), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    employee: Mapped[Employee | None] = relationship(back_populates="user")
