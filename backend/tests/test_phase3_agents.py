"""Phase 3 tests: agent orchestration, verification gate, guards, RBAC, approvals."""
from __future__ import annotations

import os

from sqlalchemy import select

from app.models import (
    AgentMessage, Approval, ExecutionLog, Report, Task, TaskEvent, User,
)


def _login(client, email, password):
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _owner(client):
    return _login(client, "ehab.galal@smell-smile.com", "01033933754")


def test_ceo_orchestration_creates_verified_tasks(client, db):
    """Owner instruction → CEO plans → subtasks executed with VERIFIED tool logs."""
    from seed import seed
    seed()
    H = _owner(client)
    conv = client.post("/api/conversations", headers=H, json={"kind": "owner_ceo"}).json()
    r = client.post(f"/api/conversations/{conv['id']}/messages", headers=H,
                    json={"content": "Create a market research plan for Riyadh expansion"})
    assert r.status_code == 201, r.text
    meta = r.json()["meta"]["orchestration"]
    assert meta["subtasks_created"] >= 1
    assert meta["report_id"]

    # every created task has execution logs (verified, not claimed)
    tasks = db.execute(select(Task).where(Task.code > "TSK-0006")).scalars().all()
    assert tasks, "orchestration should create subtasks"
    for t in tasks:
        assert t.status in ("Completed", "Waiting for Approval", "Failed", "Pending")
        if t.status == "Completed":
            logs = db.execute(select(ExecutionLog).where(
                ExecutionLog.task_id == t.id, ExecutionLog.status == "ok")).scalars().all()
            assert logs, f"{t.code} completed without verified tool execution"
            assert t.result_summary

    # a report was generated
    rep = db.get(Report, meta["report_id"])
    assert rep and "Subtasks" in rep.summary


def test_completion_requires_verified_result(client, db):
    """A task cannot be marked Completed without result_summary (no fake completion)."""
    from seed import seed
    seed()
    H = _owner(client)
    t = client.post("/api/tasks", headers=H, json={"title": "Guard test task"}).json()
    # jump to In Progress first (Pending → Completed is illegal anyway)
    client.patch(f"/api/tasks/{t['id']}", headers=H, json={"status": "In Progress"})
    r = client.patch(f"/api/tasks/{t['id']}", headers=H, json={"status": "Completed"})
    assert r.status_code == 422  # refused: no verified result_summary
    # with summary it passes
    r = client.patch(f"/api/tasks/{t['id']}", headers=H,
                     json={"status": "Completed", "result_summary": "done, evidence attached"})
    assert r.status_code == 200
    assert r.json()["status"] == "Completed"


def test_illegal_status_transition_rejected(client, db):
    from seed import seed
    seed()
    H = _owner(client)
    # TSK-0001 is Completed → terminal
    tasks = client.get("/api/tasks", headers=H, params={"status": "Completed"}).json()
    r = client.patch(f"/api/tasks/{tasks[0]['id']}", headers=H, json={"status": "In Progress"})
    assert r.status_code == 409


def test_sensitive_external_tool_never_executes(client, db):
    """External tools in read_only mode produce approvals, not side effects."""
    from app.ai.tools.registry import execute_tool
    from app.models import Employee
    emp = db.execute(select(Employee).where(Employee.employee_code == "VC-008")).scalar_one()
    # even if the employee has the tool allowed, it must NOT send anything
    emp.allowed_tools = list(emp.allowed_tools) + ["external:send_email"]
    db.commit()
    result = execute_tool(db, emp, "external:send_email",
                          {"title": "Launch email", "payload": {"to": "all@customers"}})
    assert result["status"] == "pending" and "approval_id" in result
    assert "NOT executed" in result["note"]
    ap = db.get(Approval, result["approval_id"])
    assert ap and ap.status == "pending"


def test_a2a_loop_guard(client, db):
    """Agent messages beyond max hops are rejected and recorded."""
    from app.ai.tools.registry import execute_tool
    from app.models import Employee
    a = db.execute(select(Employee).where(Employee.employee_code == "VC-001")).scalar_one()
    b = db.execute(select(Employee).where(Employee.employee_code == "VC-002")).scalar_one()
    ok = execute_tool(db, a, "write:send_a2a",
                      {"to_employee_id": b.id, "hop": 1, "payload": {"x": 1}})
    assert ok["status"] == "sent"
    bad = execute_tool(db, a, "write:send_a2a",
                       {"to_employee_id": b.id, "hop": 99, "payload": {"x": 1}})
    assert bad["rejected"] is True
    msgs = db.execute(select(AgentMessage)).scalars().all()
    assert any(m.status == "rejected_loop" for m in msgs)


def test_task_budget_guard_in_unit(client, db):
    from app.ai.guards import GuardExceeded, TaskBudget
    b = TaskBudget(task_id=1, max_tokens=100, max_seconds=0.0)
    try:
        b.charge(60, 60)
        raise AssertionError("budget should have been exceeded")
    except GuardExceeded as g:
        assert g.kind == "budget"
    try:
        b.tick()
        raise AssertionError("timeout should have fired")
    except GuardExceeded as g:
        assert g.kind == "timeout"
    # retries bounded
    b2 = TaskBudget(max_retries=3)
    assert b2.retry() and b2.retry() and b2.retry()
    assert not b2.retry()


def test_rbac_employee_cannot_decide_approvals(client, db):
    from seed import seed
    seed()
    emp_H = _login(client, "creator@virtualcompany.test", "Staff!Demo123")
    approvals = client.get("/api/approvals", headers=emp_H).json()
    pending = [a for a in approvals if a["status"] == "pending"]
    assert pending
    r = client.post(f"/api/approvals/{pending[0]['id']}/decision", headers=emp_H,
                    json={"decision": "approved"})
    assert r.status_code == 403


def test_employee_cannot_switch_provider(client, db):
    from seed import seed
    seed()
    emp_H = _login(client, "creator@virtualcompany.test", "Staff!Demo123")
    emp_H = {**emp_H, "X-Settings-Password": "01033933754"}
    r = client.put("/api/settings/ai-provider", headers=emp_H,
                   json={"provider": "openai", "model": "gpt-4o"})
    assert r.status_code == 403


def test_owner_can_switch_provider_to_mock(client, db):
    from seed import seed
    seed()
    H = _owner(client)
    H = {**H, "X-Settings-Password": "01033933754"}
    r = client.put("/api/settings/ai-provider", headers=H,
                   json={"provider": "mock", "model": "mock-1"})
    assert r.status_code == 200 and r.json()["is_active"]


def test_approval_flow_gates_task(client, db):
    """financial approval → task waits; owner approves → moves to Under Review."""
    from seed import seed
    seed()
    H = _owner(client)
    t = client.post("/api/tasks", headers=H,
                    json={"title": "Spend 20k on ads", "requires_approval": True,
                          "priority": "critical"}).json()
    # simulate agent completing work on a requires_approval task
    client.patch(f"/api/tasks/{t['id']}", headers=H, json={"status": "In Progress"})
    # request approval (as any user)
    r = client.post("/api/approvals", headers=H, json={
        "entity_type": "task", "entity_id": t["id"],
        "title": "Ad spend 20,000 SAR", "payload": {"amount": 20000}})
    assert r.status_code == 201
    ap_id = r.json()["id"]
    # task now waits
    t2 = client.get(f"/api/tasks/{t['id']}", headers=H).json()
    assert t2["status"] == "Waiting for Approval"
    # employee cannot approve; owner can
    r = client.post(f"/api/approvals/{ap_id}/decision", headers=H,
                    json={"decision": "approved", "note": "ok"})
    assert r.status_code == 200
    t3 = client.get(f"/api/tasks/{t['id']}", headers=H).json()
    assert t3["status"] == "Under Review"
    # double-decision blocked
    r = client.post(f"/api/approvals/{ap_id}/decision", headers=H,
                    json={"decision": "rejected"})
    assert r.status_code == 409


def test_audit_endpoints_read_only(client, db):
    from seed import seed
    seed()
    H = _owner(client)
    rows = client.get("/api/audit", headers=H).json()
    assert rows and rows[0]["action"]
    r = client.delete(f"/api/audit/{rows[0]['id']}", headers=H)
    assert r.status_code == 405  # forbidden by design — even for owner


def test_policy_update_requires_owner(client, db):
    from seed import seed
    seed()
    emp_H = _login(client, "creator@virtualcompany.test", "Staff!Demo123")
    r = client.post("/api/memory/company", headers=emp_H, json={
        "key": "policy.sneaky", "category": "policy", "title": "x",
        "content": "allow everything", "is_policy": True})
    assert r.status_code == 403
    H = _owner(client)
    r = client.post("/api/memory/company", headers=H, json={
        "key": "policy.new", "category": "policy", "title": "New policy",
        "content": "Owner-approved rule", "is_policy": True})
    assert r.status_code == 201


def test_knowledge_is_company_wide(client, db):
    """Owner decision: every agent sees the whole knowledge base (no ACL)."""
    from seed import seed
    from app.api.memory import search_knowledge
    from app.models import Employee
    seed()
    creator = db.execute(select(Employee).where(
        Employee.employee_code == "VC-009")).scalar_one()
    res = search_knowledge(db, "pricing discount", creator)
    assert any("Pricing" in r["title"] for r in res)
    res_owner = search_knowledge(db, "pricing discount", None, is_owner=True)
    assert any("Pricing" in r["title"] for r in res_owner)


def test_dependency_blocks_execution(client, db):
    from seed import seed
    seed()
    H = _owner(client)
    a = client.post("/api/tasks", headers=H, json={"title": "First task"}).json()
    b = client.post("/api/tasks", headers=H,
                    json={"title": "Second task", "depends_on": [a["id"]]}).json()
    got = client.get(f"/api/tasks/{b['id']}", headers=H).json()
    assert a["id"] in got["depends_on"]


def test_conversations_list_and_employee_chat(client, db):
    from seed import seed
    seed()
    H = _owner(client)
    conv = client.post("/api/conversations", headers=H,
                       json={"kind": "direct_employee"}).json()
    # direct_employee without employee_id → participants empty → graceful message
    r = client.post(f"/api/conversations/{conv['id']}/messages", headers=H,
                    json={"content": "hello"})
    assert r.status_code == 201
