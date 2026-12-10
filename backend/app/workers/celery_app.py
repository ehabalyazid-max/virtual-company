"""Celery app — production worker (activated via docker-compose only).
Dev/sandbox uses the in-process queue; this module is import-safe without Redis."""
from __future__ import annotations

from app.config import settings

try:
    from celery import Celery

    celery_app = Celery("virtual_company", broker=settings.redis_url,
                        backend=settings.redis_url)
    celery_app.conf.task_track_started = True

    @celery_app.task(name="vc.run_callable")
    def run_callable(module: str, name: str, args: tuple, kwargs: dict):
        import importlib

        mod = importlib.import_module(module)
        fn = getattr(mod, name)
        return fn(*args, **kwargs)

except Exception:  # pragma: no cover - celery not installed / no redis
    celery_app = None  # type: ignore
