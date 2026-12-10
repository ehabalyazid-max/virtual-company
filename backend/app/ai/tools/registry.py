"""Tool registry: schema + executor per tool. External tools start READ-ONLY
(settings.tools_mode='read_only'): sensitive/external tools never execute directly —
they create an Approval instead (spec §9)."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    Approval, Employee, Project, Report, Task, TaskAssignment, TaskComment, TaskEvent,
)

# Sensitive tools → NEVER auto-executed; produce an approval request for the owner.
SENSITIVE_TOOLS = {"external:send_email", "external:post_message", "financial:transfer",
                   "ledger:post", "records:delete"}


@dataclass
class Tool:
    name: str
    description: str
    parameters: dict
    handler: Callable[[Session, Employee | None, dict], dict]
    write: bool = False
    requires_permission: str | None = None
    tags: list[str] = field(default_factory=list)


def _schema(props: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": props, "required": required or []}


# ── executors ────────────────────────────────────────────────────────────────
def _t_dashboard(db: Session, emp: Employee | None, args: dict) -> dict:
    tasks = db.execute(select(Task)).scalars().all()
    emps = db.execute(select(Employee)).scalars().all()
    by_status: dict[str, int] = {}
    for t in tasks:
        by_status[t.status] = by_status.get(t.status, 0) + 1
    return {
        "employees": {"total": len(emps),
                      "available": sum(1 for e in emps if e.status == "available"),
                      "busy": sum(1 for e in emps if e.status == "busy"),
                      "needs_intervention": sum(1 for e in emps if e.status == "needs_intervention")},
        "tasks": {"total": len(tasks), "by_status": by_status},
        "approvals_pending": db.execute(
            select(Approval).where(Approval.status == "pending")).scalars().__len__(),
    }


def _t_list_tasks(db: Session, emp: Employee | None, args: dict) -> dict:
    stmt = select(Task)
    if args.get("status"):
        stmt = stmt.where(Task.status == args["status"])
    if args.get("assignee_employee_id"):
        stmt = stmt.where(Task.assignee_employee_id == args["assignee_employee_id"])
    rows = db.execute(stmt.order_by(Task.updated_at.desc()).limit(int(args.get("limit", 20)))
                      ).scalars().all()
    return {"tasks": [
        {"id": t.id, "code": t.code, "title": t.title, "status": t.status,
         "priority": t.priority, "progress": t.progress,
         "assignee_employee_id": t.assignee_employee_id, "due_date":
             t.due_date.isoformat() if t.due_date else None}
        for t in rows
    ]}


def _t_list_employees(db: Session, emp: Employee | None, args: dict) -> dict:
    rows = db.execute(select(Employee).where(Employee.is_active.is_(True))).scalars().all()
    return {"employees": [
        {"id": e.id, "code": e.employee_code, "name": e.name, "title": e.title,
         "status": e.status, "department_id": e.department_id}
        for e in rows
    ]}


def _t_get_knowledge(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.api.memory import search_knowledge
    return {"results": search_knowledge(db, args.get("query", ""), emp, top_k=5)}


def _t_get_memory(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.models import CompanyMemory
    rows = db.execute(select(CompanyMemory)).scalars().all()
    return {"entries": [{"key": r.key, "category": r.category, "title": r.title,
                         "content": r.content, "is_policy": r.is_policy} for r in rows]}


def _t_list_projects(db: Session, emp: Employee | None, args: dict) -> dict:
    rows = db.execute(select(Project)).scalars().all()
    return {"projects": [{"id": p.id, "code": p.code, "name": p.name, "status": p.status,
                          "progress": p.progress} for p in rows]}


def _t_create_task(db: Session, emp: Employee | None, args: dict) -> dict:
    n = len(db.execute(select(Task.id)).scalars().all())
    t = Task(company_id=1, code=f"TSK-{n + 1:04d}",
             title=args.get("title", "Untitled task"),
             description=args.get("description", ""),
             priority=args.get("priority", "medium"),
             assignee_employee_id=args.get("assignee_employee_id"),
             project_id=args.get("project_id"),
             creator_employee_id=emp.id if emp else None,
             status="Assigned" if args.get("assignee_employee_id") else "Pending",
             due_date=None)
    db.add(t)
    db.flush()
    if args.get("assignee_employee_id"):
        db.add(TaskAssignment(task_id=t.id, employee_id=args["assignee_employee_id"]))
    db.add(TaskEvent(task_id=t.id, event_type="created",
                     actor=f"agent:{emp.employee_code if emp else 'system'}",
                     payload={"via": "tool"}))
    db.flush()
    return {"task_id": t.id, "code": t.code, "status": t.status}


def _t_add_comment(db: Session, emp: Employee | None, args: dict) -> dict:
    t = db.get(Task, args.get("task_id"))
    if not t:
        return {"error": "task not found"}
    c = TaskComment(task_id=t.id, author_employee_id=emp.id if emp else None,
                    body=args.get("body", ""))
    db.add(c)
    db.add(TaskEvent(task_id=t.id, event_type="comment",
                     actor=f"agent:{emp.employee_code if emp else 'system'}",
                     payload={"via": "tool"}))
    db.flush()
    return {"comment_id": c.id}


def _t_create_report(db: Session, emp: Employee | None, args: dict) -> dict:
    r = Report(company_id=1, title=args.get("title", "Agent report"),
               kind=args.get("kind", "custom"), summary=args.get("summary", ""),
               content=args.get("content", {}),
               generated_by_employee_id=emp.id if emp else None)
    db.add(r)
    db.flush()
    return {"report_id": r.id, "title": r.title}


def _t_add_memory(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.models import AgentMemory
    m = AgentMemory(employee_id=emp.id if emp else 0,
                    scope=args.get("scope", "episodic"),
                    content=args.get("content", ""),
                    importance=int(args.get("importance", 5)),
                    source="task")
    db.add(m)
    db.flush()
    return {"memory_id": m.id}


def _t_request_approval(db: Session, emp: Employee | None, args: dict) -> dict:
    a = Approval(company_id=1, entity_type=args.get("entity_type", "task"),
                 entity_id=args.get("entity_id"),
                 title=args.get("title", "Agent approval request"),
                 description=args.get("description", ""),
                 payload=args.get("payload", {}),
                 requested_by_employee_id=emp.id if emp else None)
    db.add(a)
    db.flush()
    return {"approval_id": a.id, "status": "pending"}


def _t_send_a2a(db: Session, emp: Employee | None, args: dict) -> dict:
    """Agent-to-agent message with hop guard (anti-loop)."""
    import uuid
    from app.config import settings as cfg
    from app.models import AgentMessage
    to_id = args.get("to_employee_id")
    if not to_id or not db.get(Employee, to_id):
        return {"error": "target employee not found"}
    m = AgentMessage(
        correlation_id=args.get("correlation_id") or uuid.uuid4().hex[:12],
        task_id=args.get("task_id"),
        hop=int(args.get("hop", 0)),
        from_employee_id=emp.id if emp else 0,
        to_employee_id=to_id,
        message_type=args.get("message_type", "request"),
        payload=args.get("payload", {}),
        status="sent",
    )
    if m.hop > cfg.max_a2a_hops:
        m.status = "rejected_loop"  # loop guard: hard stop
        db.add(m)
        db.flush()
        return {"rejected": True, "reason": f"hop {m.hop} > max {cfg.max_a2a_hops}"}
    db.add(m)
    db.flush()
    return {"message_id": m.id, "status": m.status, "hop": m.hop}


def _t_schedule_meeting(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.models import Meeting
    m = Meeting(company_id=1, title=args.get("title", "Meeting"),
                organizer_employee_id=emp.id if emp else None,
                attendee_employee_ids=args.get("attendee_employee_ids", []),
                agenda=args.get("agenda", ""))
    db.add(m)
    db.flush()
    return {"meeting_id": m.id}


def _sensitive(db: Session, emp: Employee | None, args: dict) -> dict:
    """External/sensitive tools: create approval instead of executing (read-only mode)."""
    a = Approval(
        company_id=1, entity_type=args.get("entity_type", "external_message"),
        title=args.get("title", "Sensitive action requested by agent"),
        description=(f"Tool '{args.get('_tool', 'external')}': direct execution disabled "
                     f"(tools_mode={settings.tools_mode}). Owner decision required."),
        payload={k: v for k, v in args.items() if k != "_tool"},
        requested_by_employee_id=emp.id if emp else None,
    )
    db.add(a)
    db.flush()
    return {"approval_id": a.id, "status": "pending",
            "note": "Sensitive action queued for owner approval — NOT executed."}


# ── registry ─────────────────────────────────────────────────────────────────
TOOLS: dict[str, Tool] = {}


def _reg(t: Tool) -> None:
    TOOLS[t.name] = t


_reg(Tool("read:dashboard", "Get live company dashboard stats",
          _schema({}), _t_dashboard, tags=["read"]))
_reg(Tool("read:tasks", "List tasks with optional filters",
          _schema({"status": {"type": "string"}, "assignee_employee_id": {"type": "integer"},
                   "limit": {"type": "integer"}}),
          _t_list_tasks, tags=["read"]))
_reg(Tool("read:employees", "List employees with status",
          _schema({}), _t_list_employees, tags=["read"]))
_reg(Tool("read:knowledge", "Search company knowledge base (permission-filtered RAG)",
          _schema({"query": {"type": "string"}}, ["query"]),
          _t_get_knowledge, tags=["read"]))
_reg(Tool("read:memory", "Read shared company memory and policies",
          _schema({}), _t_get_memory, tags=["read"]))
_reg(Tool("read:projects", "List projects",
          _schema({}), _t_list_projects, tags=["read"]))

_reg(Tool("write:create_task", "Create a new task",
          _schema({"title": {"type": "string"}, "description": {"type": "string"},
                   "priority": {"type": "string"},
                   "assignee_employee_id": {"type": "integer"},
                   "project_id": {"type": "integer"}}, ["title"]),
          _t_create_task, write=True, requires_permission="write:tasks", tags=["write"]))
_reg(Tool("write:add_comment", "Comment on a task",
          _schema({"task_id": {"type": "integer"}, "body": {"type": "string"}},
                  ["task_id", "body"]),
          _t_add_comment, write=True, requires_permission="write:tasks", tags=["write"]))
_reg(Tool("write:create_report", "Generate a report",
          _schema({"title": {"type": "string"}, "summary": {"type": "string"},
                   "kind": {"type": "string"}, "content": {"type": "object"}}),
          _t_create_report, write=True, requires_permission="write:reports", tags=["write"]))
_reg(Tool("write:add_memory", "Store a memory entry for this agent",
          _schema({"content": {"type": "string"}, "scope": {"type": "string"},
                   "importance": {"type": "integer"}}, ["content"]),
          _t_add_memory, write=True, tags=["write"]))
_reg(Tool("write:request_approval", "Request owner approval for a sensitive action",
          _schema({"entity_type": {"type": "string"}, "entity_id": {"type": "integer"},
                   "title": {"type": "string"}, "description": {"type": "string"},
                   "payload": {"type": "object"}}, ["title"]),
          _t_request_approval, write=True, tags=["write", "safety"]))
_reg(Tool("write:send_a2a", "Send a message to another employee agent (max hops enforced)",
          _schema({"to_employee_id": {"type": "integer"}, "task_id": {"type": "integer"},
                   "message_type": {"type": "string"}, "payload": {"type": "object"},
                   "hop": {"type": "integer"}, "correlation_id": {"type": "string"}},
                  ["to_employee_id"]),
          _t_send_a2a, write=True, tags=["write", "a2a"]))
_reg(Tool("write:schedule_meeting", "Schedule a meeting",
          _schema({"title": {"type": "string"}, "agenda": {"type": "string"},
                   "attendee_employee_ids": {"type": "array"}}, ["title"]),
          _t_schedule_meeting, write=True, requires_permission="write:meetings", tags=["write"]))

# External/sensitive — ALWAYS approval-gated, never auto-executed
for _name, _desc, _etype in [
    ("external:send_email", "Send an external email (owner approval required)", "external_message"),
    ("external:post_message", "Post an external/social message (owner approval required)", "external_message"),
    ("financial:transfer", "Move money (owner approval required)", "financial"),
    ("ledger:post", "Post a ledger entry (owner approval required)", "ledger"),
    ("records:delete", "Delete records (owner approval required)", "record_delete"),
]:
    def _make(etype: str):
        def _h(db: Session, emp: Employee | None, args: dict) -> dict:
            args = dict(args)
            args["entity_type"] = etype
            args["_tool"] = "sensitive"
            return _sensitive(db, emp, args)
        return _h
    _reg(Tool(_name, _desc, _schema({"title": {"type": "string"},
                                     "description": {"type": "string"},
                                     "payload": {"type": "object"}}),
              _make(_etype), write=True, tags=["external", "sensitive"]))


def _is_open_tool(name: str) -> bool:
    """Read + browser tools are open to every agent (owner decision: agents
    understand everything; the owner assigns write permissions per employee)."""
    return name.startswith(("read:", "browser:"))


def tools_for_employee(employee: Employee | None, include_external: bool = True) -> list[dict]:
    """All read/browser tools always + the employee's assigned write tools."""
    out = []
    allowed = set(employee.allowed_tools) if employee else set()
    for name, t in TOOLS.items():
        if name.startswith("external:") and not include_external:
            continue
        if not (_is_open_tool(name) or name in allowed):
            continue
        if t.requires_permission and employee is not None:
            # permission checked at execution time with user context
            pass
        out.append({"name": t.name, "description": t.description,
                    "parameters": t.parameters})
    # everyone can request approvals
    if "write:request_approval" in TOOLS and "write:request_approval" not in allowed:
        if employee and "request:approval" in (employee.permissions or []):
            out.append({"name": "write:request_approval",
                        "description": TOOLS["write:request_approval"].description,
                        "parameters": TOOLS["write:request_approval"].parameters})
    return out


def execute_tool(db: Session, employee: Employee | None, name: str, args: dict) -> dict:
    """Execute a tool with RBAC + mode enforcement. Returns verified result dict."""
    t = TOOLS.get(name)
    if not t:
        return {"error": f"unknown tool: {name}"}
    allowed = set(employee.allowed_tools) if employee else set()
    if name not in allowed and not name.startswith("external:") and not _is_open_tool(name):
        return {"error": f"permission denied: {name} not in allowed_tools"}
    if t.requires_permission and employee is not None:
        # owner-blessed employees carry the permission code
        if t.requires_permission not in (employee.permissions or []):
            # read managers may still write tasks? — strict: deny
            return {"error": f"permission denied: requires {t.requires_permission}"}
    try:
        return t.handler(db, employee, _coerce_args(args or {}))
    except Exception as exc:  # tool failures are reported, never faked as success
        # A failed SQL statement poisons the open transaction (Postgres aborts it).
        # Roll back so subsequent agent steps and logs keep working.
        try:
            db.rollback()
        except Exception:
            pass
        return {"error": f"{type(exc).__name__}: {exc}"}


def _coerce_args(args: dict) -> dict:
    """Models sometimes pass numeric ids as strings — Postgres refuses
    `integer = character varying`, so coerce id-like values to int here
    (single choke point for every tool)."""
    out: dict = {}
    for k, v in args.items():
        if isinstance(v, str) and (
            (k.endswith("_id") and k != "correlation_id")
            or k in ("limit", "hop", "importance", "entity_id")
        ):
            try:
                v = int(v)
            except (TypeError, ValueError):
                pass
        out[k] = v
    return out


# ── browser tools: open external links (Odoo, dashboards…) with live shots ──
def _t_browser_open(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.services import browser as B
    return B.open_url(str(args.get("url", "")))


def _t_browser_read(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.services import browser as B
    return B.read_page()


def _t_browser_click(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.services import browser as B
    return B.click(str(args.get("selector", "")))


def _t_browser_type(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.services import browser as B
    return B.type_text(str(args.get("selector", "")), str(args.get("text", "")),
                       submit=bool(args.get("submit", False)))


def _t_browser_wait(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.services import browser as B
    try:
        secs = float(args.get("seconds", 2))
    except (TypeError, ValueError):
        secs = 2
    return B.wait(secs)


def _t_browser_back(db: Session, emp: Employee | None, args: dict) -> dict:
    from app.services import browser as B
    return B.go_back()


_reg(Tool("browser:open", "Open a URL in the built-in browser (real web page). "
          "Returns the page title + visible text + a live screenshot.",
          _schema({"url": {"type": "string"}}, ["url"]), _t_browser_open,
          tags=["read", "browser"]))
_reg(Tool("browser:read", "Read the current page text (after browser:open)",
          _schema({}), _t_browser_read, tags=["read", "browser"]))
_reg(Tool("browser:click", "Click an element by CSS selector or visible text",
          _schema({"selector": {"type": "string"}}, ["selector"]), _t_browser_click,
          tags=["read", "browser"]))
_reg(Tool("browser:type", "Fill a text field (CSS selector or falls back to the "
          "first textbox) and optionally press Enter",
          _schema({"selector": {"type": "string"}, "text": {"type": "string"},
                   "submit": {"type": "boolean"}},
                  ["selector", "text"]), _t_browser_type,
          tags=["read", "browser"]))
_reg(Tool("browser:wait", "Wait a few seconds for the page to settle",
          _schema({"seconds": {"type": "number"}}), _t_browser_wait,
          tags=["read", "browser"]))
_reg(Tool("browser:back", "Go back in browser history",
          _schema({}), _t_browser_back, tags=["read", "browser"]))
