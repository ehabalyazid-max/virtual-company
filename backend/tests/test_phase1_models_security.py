"""Phase 1 tests: models, seed integrity, password hashing, audit immutability."""
from __future__ import annotations

import pytest
from sqlalchemy import select

from app.models import (
    Approval, AuditLog, CompanyMemory, Department, Employee, KnowledgeDocument,
    Task, TaskEvent, User,
)
from app.security import (
    create_access_token, decode_token, hash_password, verify_password,
)


def test_seed_creates_15_employees(db):
    from seed import seed
    seed()
    emps = db.execute(select(Employee)).scalars().all()
    assert len(emps) == 15
    codes = {e.employee_code for e in emps}
    assert codes == {f"VC-{i:03d}" for i in range(1, 16)}


def test_seed_hierarchy_and_departments(db):
    ceo = db.execute(select(Employee).where(Employee.employee_code == "VC-001")).scalar_one()
    assert ceo.manager_id is None and ceo.title == "Chief Executive Officer"
    # everyone except CEO has a manager
    others = db.execute(select(Employee).where(Employee.employee_code != "VC-001")).scalars().all()
    assert all(e.manager_id is not None for e in others)
    floors = {d.code: d.floor for d in db.execute(select(Department)).scalars().all()}
    assert floors["SALES"] == 0 and floors["FINANCE"] == 1 and floors["EXECUTIVE"] == 2


def test_employee_agent_config_complete(db):
    """Every employee must carry full agent configuration (per spec §4)."""
    for e in db.execute(select(Employee)).scalars().all():
        assert e.system_instructions, e.name
        assert e.skills and e.allowed_tools and e.permissions, e.name
        assert e.desk_position and "floor" in e.desk_position, e.name
        assert e.performance_metrics is not None


def test_password_hashing_roundtrip():
    h = hash_password("S3cure!Pass")
    assert "S3cure!Pass" not in h
    assert verify_password("S3cure!Pass", h)
    assert not verify_password("wrong", h)
    assert not verify_password("S3cure!Pass", "garbage")


def test_jwt_roundtrip(db):
    from seed import seed
    seed()
    user = db.execute(select(User).where(User.email == "ehab.galal@smell-smile.com")).scalar_one()
    token = create_access_token(user)
    payload = decode_token(token)
    assert int(payload["sub"]) == user.id and payload["role"] == "owner"


def test_audit_log_is_append_only(db):
    from seed import seed
    seed()
    log = db.execute(select(AuditLog).limit(1)).scalar_one()
    log.action = "tampered"
    with pytest.raises(PermissionError):
        db.commit()
    db.rollback()
    db.delete(log)
    with pytest.raises(PermissionError):
        db.commit()
    db.rollback()


def test_policies_flagged_and_knowledge_acl(db):
    from seed import seed
    seed()
    policies = db.execute(select(CompanyMemory).where(CompanyMemory.is_policy.is_(True))).scalars().all()
    assert len(policies) >= 3
    restricted = db.execute(
        select(KnowledgeDocument).where(KnowledgeDocument.visibility == "restricted")
    ).scalar_one()
    assert restricted.allowed_employee_ids  # ACL list present


def test_task_status_machine_values(db):
    from seed import seed
    seed()
    statuses = {t.status for t in db.execute(select(Task)).scalars().all()}
    assert statuses <= {
        "Pending", "Assigned", "In Progress", "Waiting for Approval",
        "Under Review", "Completed", "Failed", "Cancelled",
    }
    assert "Waiting for Approval" in statuses and "Failed" in statuses


def test_task_events_recorded(db):
    from seed import seed
    seed()
    events = db.execute(select(TaskEvent)).scalars().all()
    assert len(events) >= 6  # one per seeded task


def test_approval_gate_exists(db):
    from seed import seed
    seed()
    ap = db.execute(select(Approval).where(Approval.status == "pending")).scalars().all()
    assert ap and ap[0].entity_type == "financial"
