"""Task queue: in-process runner for dev/sandbox, Celery for production.
The interface is identical — switching is a config flag (QUEUE_BACKEND)."""
from __future__ import annotations

import logging
import traceback
from typing import Any, Callable

from app.config import settings

logger = logging.getLogger("vc.queue")

# In-process job registry (dev): real executions are synchronous + logged.
INPROC_HISTORY: list[dict[str, Any]] = []


def submit(fn: Callable[..., Any], *args: Any, job_name: str = "job", **kwargs: Any) -> dict:
    """Submit a unit of work. Returns {"mode": ..., "result": ...} or {"mode": "queued"}."""
    if settings.queue_backend == "celery":
        try:
            from app.workers.celery_app import celery_app
            async_result = celery_app.send_task("vc.run_callable",
                                                args=[fn.__module__, fn.__name__,
                                                      args, kwargs])
            return {"mode": "celery", "task_id": async_result.id}
        except Exception as exc:
            logger.warning("celery unavailable (%s) — falling back to inproc", exc)

    # inproc: execute inline (deterministic for tests & sandbox)
    entry = {"job": job_name, "status": "running"}
    try:
        result = fn(*args, **kwargs)
        entry.update(status="done")
        INPROC_HISTORY.append(entry)
        return {"mode": "inproc", "result": result}
    except Exception as exc:
        entry.update(status="failed", error=str(exc))
        INPROC_HISTORY.append(entry)
        logger.error("job %s failed: %s\n%s", job_name, exc, traceback.format_exc())
        return {"mode": "inproc", "error": str(exc)}


def history() -> list[dict[str, Any]]:
    return INPROC_HISTORY[-100:]
