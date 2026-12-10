"""SQLAlchemy engine / session factory — driver-agnostic (PostgreSQL prod, SQLite dev)."""
from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


def _make_engine() -> Engine:
    kwargs: dict = {"future": True, "pool_pre_ping": True}
    if settings.is_sqlite:
        kwargs["connect_args"] = {"check_same_thread": False}
    else:
        kwargs["pool_size"] = 10
        kwargs["max_overflow"] = 20
    # Supabase shared pooler (transaction mode) does not support prepared
    # statements — disable psycopg's implicit prepare threshold (serverless-safe).
    if "pooler.supabase.com" in settings.database_url:
        kwargs["connect_args"] = {"prepare_threshold": 0, "connect_timeout": 10}
        kwargs.pop("pool_size", None)
        kwargs.pop("max_overflow", None)
    eng = create_engine(settings.database_url, **kwargs)
    if settings.is_sqlite:
        @event.listens_for(eng, "connect")
        def _fk_on(dbapi_conn, _):  # pragma: no cover - sqlite specifics
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()
    return eng


engine = _make_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)


class Base(DeclarativeBase):
    pass


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create tables (dev/test). Production uses Alembic migrations."""
    from app import models  # noqa: F401  (register all models)

    if settings.is_sqlite:
        Base.metadata.create_all(bind=engine)
