"""Settings area requires its own password (owner request)."""
from __future__ import annotations

H = lambda t: {"Authorization": f"Bearer {t}"}  # noqa: E731
PWD = {"X-Settings-Password": "01033933754"}


def test_settings_locked_without_password(client, owner_token):
    r = client.get("/api/settings", headers=H(owner_token))
    assert r.status_code == 401


def test_settings_open_with_password(client, owner_token):
    r = client.get("/api/settings", headers={**H(owner_token), **PWD})
    assert r.status_code == 200
    assert "ai" in r.json()


def test_wrong_settings_password(client, owner_token):
    r = client.get("/api/settings",
                   headers={**H(owner_token), "X-Settings-Password": "nope"})
    assert r.status_code == 401
