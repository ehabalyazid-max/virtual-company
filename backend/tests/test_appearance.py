"""Employee appearance — swappable 3D character variant API."""
from __future__ import annotations

H = lambda t: {"Authorization": f"Bearer {t}"}  # noqa: E731


def test_world_exposes_avatar_variant(client, owner_token):
    r = client.get("/api/world", headers=H(owner_token))
    assert r.status_code == 200
    emps = r.json()["employees"]
    assert emps, "seed employees expected"
    for e in emps:
        assert e.get("avatar_variant") in {
            "soldier", "executive", "engineer", "casual", "formal", "creative"}


def test_owner_swaps_appearance(client, owner_token):
    r = client.put("/api/employees/1/appearance", json={"variant": "engineer"},
                   headers=H(owner_token))
    assert r.status_code == 200, r.text
    assert r.json()["avatar_variant"] == "engineer"
    # persisted → world reflects it
    w = client.get("/api/world", headers=H(owner_token)).json()
    e1 = next(e for e in w["employees"] if e["id"] == 1)
    assert e1["avatar_variant"] == "engineer"


def test_invalid_variant_rejected(client, owner_token):
    r = client.put("/api/employees/1/appearance", json={"variant": "dragon"},
                   headers=H(owner_token))
    assert r.status_code == 422


def test_staff_cannot_swap_appearance(client, employee_token):
    r = client.put("/api/employees/1/appearance", json={"variant": "casual"},
                   headers=H(employee_token))
    assert r.status_code == 403


def test_audit_trail_written(client, owner_token):
    client.put("/api/employees/2/appearance", json={"variant": "formal"},
               headers=H(owner_token))
    r = client.get("/api/audit?limit=50", headers=H(owner_token))
    assert r.status_code == 200
    actions = [a["action"] for a in r.json()]
    assert "employee.appearance_changed" in actions
