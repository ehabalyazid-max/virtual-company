"""FastAPI application factory."""
from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import init_db

logging.basicConfig(level=logging.DEBUG if settings.debug else logging.INFO)


def create_app() -> FastAPI:
    app = FastAPI(
        title="VIRTUAL COMPANY API",
        version="1.0.0",
        description="3D AI Corporate Simulation — backend API",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    from app.api import (
        admin, approvals, audit, auth, browser as browser_api, conversations,
        departments, employees, memory, meetings, overview, projects, reports,
        settings as settings_api, tasks, world,
    )

    for router in (
        auth.router, overview.router, departments.router, employees.router,
        projects.router, tasks.router, approvals.router, conversations.router,
        meetings.router, reports.router, memory.router, audit.router,
        settings_api.router, world.router, browser_api.router, admin.router,
    ):
        app.include_router(router)

    @app.get("/api/health")
    def health():
        from app.config import settings as s
        provider = s.ai_provider
        try:
            # resolve the RUNTIME provider (DB-active > env default) so health
            # reflects what actually answers — not just the env fallback.
            from app.ai.registry import get_provider
            from app.db import SessionLocal
            db = SessionLocal()
            try:
                provider = get_provider(db).name
            finally:
                db.close()
        except Exception:
            pass
        return {
            "status": "ok",
            "environment": s.environment,
            "queue": s.queue_backend,
            "tools_mode": s.tools_mode,
            "ai_provider": provider,
        }

    @app.on_event("startup")
    def _startup():
        init_db()

    return app


app = create_app()
