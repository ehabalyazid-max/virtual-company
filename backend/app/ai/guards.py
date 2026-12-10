"""Agent safety guards: loop prevention, retries, budgets, timeouts, escalation (spec §5)."""
from __future__ import annotations

import time
from dataclasses import dataclass, field

from app.config import settings


class GuardExceeded(Exception):
    def __init__(self, kind: str, message: str):
        self.kind = kind
        super().__init__(message)


@dataclass
class TaskBudget:
    """Per-task execution budget — enforced at every step."""
    task_id: int | None = None
    max_tokens: int = settings.max_tokens_per_task
    max_retries: int = settings.max_task_retries
    max_seconds: float = settings.max_task_runtime_seconds
    max_a2a_hops: int = settings.max_a2a_hops
    max_tool_iterations: int = 3

    tokens_used: int = 0
    attempts: int = 0
    started_at: float = field(default_factory=time.monotonic)

    def charge(self, tokens_in: int, tokens_out: int) -> None:
        self.tokens_used += max(0, tokens_in) + max(0, tokens_out)
        if self.tokens_used > self.max_tokens:
            raise GuardExceeded(
                "budget",
                f"Task {self.task_id}: token budget exceeded "
                f"({self.tokens_used} > {self.max_tokens})",
            )

    def tick(self) -> None:
        elapsed = time.monotonic() - self.started_at
        if elapsed > self.max_seconds:
            raise GuardExceeded(
                "timeout",
                f"Task {self.task_id}: runtime exceeded {self.max_seconds}s",
            )

    def retry(self) -> bool:
        """Returns True if another attempt is allowed."""
        self.attempts += 1
        return self.attempts <= self.max_retries

    def check_hop(self, hop: int) -> None:
        if hop > self.max_a2a_hops:
            raise GuardExceeded(
                "loop",
                f"Agent communication loop detected: hop {hop} > {self.max_a2a_hops}",
            )


# global registry so the API can surface guard events
GUARD_EVENTS: list[dict] = []


def record_guard_event(kind: str, detail: str, task_id: int | None = None) -> None:
    GUARD_EVENTS.append({"kind": kind, "detail": detail, "task_id": task_id})
    if len(GUARD_EVENTS) > 500:
        del GUARD_EVENTS[: len(GUARD_EVENTS) - 500]
