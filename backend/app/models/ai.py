"""AI models: conversations, messages, execution logs, agent-to-agent messages."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models.org import utcnow


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), default=1)
    title: Mapped[str] = mapped_column(String(200), default="New conversation")
    kind: Mapped[str] = mapped_column(String(24), default="owner_ceo")
    # owner_ceo | direct_employee | group
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    participant_employee_ids: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(16), default="open")  # open|closed
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    messages: Mapped[list["ConversationMessage"]] = relationship(
        back_populates="conversation", cascade="all, delete-orphan"
    )


class ConversationMessage(Base):
    __tablename__ = "conversation_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"))
    role: Mapped[str] = mapped_column(String(16))          # user|assistant|system|agent
    author_employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)
    content: Mapped[str] = mapped_column(Text)
    meta: Mapped[dict] = mapped_column(JSON, default=dict)  # tool calls, tokens, task refs
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    conversation: Mapped[Conversation] = relationship(back_populates="messages")


class ExecutionLog(Base):
    """Ground truth of agent/tool runs — a task is never 'done' without a verified log."""
    __tablename__ = "execution_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), default=1)
    task_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id"), nullable=True)
    conversation_id: Mapped[int | None] = mapped_column(ForeignKey("conversations.id"), nullable=True)
    agent_employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)
    provider: Mapped[str] = mapped_column(String(32), default="mock")
    model: Mapped[str] = mapped_column(String(80), default="")
    step: Mapped[str] = mapped_column(String(40), default="chat")  # chat|tool|plan|report
    tool_name: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tool_args: Mapped[dict] = mapped_column(JSON, default=dict)
    tool_result: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(16), default="ok")  # ok|error
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    tokens_in: Mapped[int] = mapped_column(Integer, default=0)
    tokens_out: Mapped[int] = mapped_column(Integer, default=0)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class AgentMessage(Base):
    """Agent-to-agent communication with hop guard (anti loop)."""
    __tablename__ = "agent_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    correlation_id: Mapped[str] = mapped_column(String(40), index=True)  # ties messages of one workflow
    task_id: Mapped[int | None] = mapped_column(ForeignKey("tasks.id"), nullable=True)
    hop: Mapped[int] = mapped_column(Integer, default=0)                # max = settings.max_a2a_hops
    from_employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    to_employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    message_type: Mapped[str] = mapped_column(String(24), default="request")
    # request | result | help_request | escalation | notification
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(16), default="sent")  # sent|delivered|rejected_loop
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ProviderConfig(Base):
    """Runtime AI provider settings (NO API KEYS — keys live in backend env only)."""
    __tablename__ = "provider_configs"
    __table_args__ = (UniqueConstraint("provider",),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    provider: Mapped[str] = mapped_column(String(32))     # mock|ollama|openai|anthropic
    base_url: Mapped[str] = mapped_column(String(255), default="")
    model: Mapped[str] = mapped_column(String(80), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)
