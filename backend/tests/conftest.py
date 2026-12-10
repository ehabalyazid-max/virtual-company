"""Pytest fixtures — isolated SQLite DB per test session."""
from __future__ import annotations

import os
import tempfile

import pytest

# Configure env BEFORE importing app modules
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(
    tempfile.mkdtemp(prefix="vc_test_"), "test.db"
)
os.environ["AI_PROVIDER"] = "mock"
os.environ["QUEUE_BACKEND"] = "inproc"
os.environ["SECRET_KEY"] = "test-secret-key-not-for-production"


@pytest.fixture(scope="session")
def db():
    from app.db import Base, engine, SessionLocal
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    yield session
    session.close()


@pytest.fixture()
def app(db):
    from app.main import create_app

    application = create_app()
    application.dependency_overrides[__import__("app.db", fromlist=["get_db"]).get_db] = lambda: db
    return application


@pytest.fixture()
def client(app):
    from fastapi.testclient import TestClient

    with TestClient(app) as c:
        yield c


@pytest.fixture()
def owner_token(client) -> str:
    r = client.post("/api/auth/login",
                    json={"email": "owner@virtualcompany.test", "password": "Owner!Demo123"})
    if r.status_code != 200:  # seed not yet run → seed now
        from seed import seed
        seed()
        r = client.post("/api/auth/login",
                        json={"email": "owner@virtualcompany.test", "password": "Owner!Demo123"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture()
def coo_token(client) -> str:
    from seed import seed  # noqa: F401
    r = client.post("/api/auth/login",
                    json={"email": "coo@virtualcompany.test", "password": "Staff!Demo123"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


@pytest.fixture()
def employee_token(client) -> str:
    from seed import seed  # noqa: F401
    r = client.post("/api/auth/login",
                    json={"email": "creator@virtualcompany.test", "password": "Staff!Demo123"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]
