"""Governance models: Approval workflow + append-only AuditLog."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, event
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.org import utcnow

APPROVAL_STATUSES = ("pending", "approved", "rejected")


class Approval(Base):
    """Human-in-the-loop gate: sensitive operations wait for the owner."""
    __tablename__ = "approvals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), default=1)
    entity_type: Mapped[str] = mapped_column(String(32))  # task|policy|external_message|financial|record_delete|ledger
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    requested_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    requested_by_employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)
    decided_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    decision_note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AuditLog(Base):
    """APPEND-ONLY. No update/delete from application code (enforced below + no API)."""
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), default=1)
    actor_type: Mapped[str] = mapped_column(String(16))   # user|agent|system
    actor_id: Mapped[str] = mapped_column(String(64), default="")
    actor_name: Mapped[str] = mapped_column(String(120), default="")
    action: Mapped[str] = mapped_column(String(64), index=True)
    entity_type: Mapped[str] = mapped_column(String(48), default="")
    entity_id: Mapped[str] = mapped_column(String(64), default="")
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    ip: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)


# --- DB-level immutability guard (also mirrored by app-level rules) ---
@event.listens_for(AuditLog, "before_update")
def _block_audit_update(mapper, connection, target):  # noqa: ANN001
    raise PermissionError("AuditLog is append-only: updates are forbidden.")


@event.listens_for(AuditLog, "before_delete")
def _block_audit_delete(mapper, connection, target):  # noqa: ANN001
    raise PermissionError("AuditLog is append-only: deletes are forbidden.")
