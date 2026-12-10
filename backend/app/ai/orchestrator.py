"""Agent Orchestrator — CEO decomposition, dispatch, verified execution, reporting.
Safety: budgets/retries/loop-guards from ai.guards; tools from ai.tools; provider from ai.registry.
A task is only Completed after at least one tool/service execution was VERIFIED (ExecutionLog ok)."""
from __future__ import annotations

import json
import time
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.graph import make_engine, parse_json_content
from app.ai.guards import GuardExceeded, TaskBudget, record_guard_event
from app.ai.registry import get_provider
from app.ai.tools.registry import execute_tool, tools_for_employee
from app.config import settings
from app.models import (
    AgentMessage, Conversation, ConversationMessage, Employee, ExecutionLog,
    Report, Task, TaskAssignment, TaskEvent, User,
)
from app.models.org import utcnow

MAX_SUBTASKS = 8

PLANNING_SYSTEM = """PLANNING MODE — You are the CEO agent of VIRTUAL COMPANY.
Analyze the owner's instruction and DECOMPOSE it into concrete subtasks.
Respond ONLY with JSON: {"analysis": str, "subtasks": [{"title": str, "description": str,
"assignee_employee_code": "VC-0XX", "priority": "low|medium|high|critical"}],
"requires_owner_approval": bool}
Employee catalog:
VC-001 CEO strategy · VC-002 COO operations · VC-003 CFO finance · VC-004 accounting ·
VC-005 financial analysis · VC-006 audit · VC-007 HR · VC-008 marketing · VC-009 content ·
VC-010 sales · VC-011 research · VC-012 support · VC-013 project mgmt · VC-014 IT ·
VC-015 executive assistant.
Rules: max 8 subtasks; route by specialization; never assign money/deletion/publishing
tasks to auto-execute — mark requires_owner_approval when sensitive."""


def _execution_system(emp: Employee) -> str:
    return (
        f"EXECUTION MODE — You are employee agent {emp.employee_code}, {emp.title} at "
        f"VIRTUAL COMPANY.\nemployee_code: {emp.employee_code}\n"
        f"Role instructions:\n{emp.system_instructions}\n"
        "Use only your allowed tools. Verify claims with tool results before asserting them. "
        "Respond ONLY with JSON: {\"status\": \"completed|failed|needs_help\", "
        "\"steps\": [str], \"result_summary\": str, \"confidence\": number, "
        "\"needs_help\": bool}. Never claim an action was executed without a tool result "
        "proving it."
    )


def _log_execution(db: Session, *, task: Task | None, conversation_id: int | None,
                   employee: Employee | None, provider: str, model: str, step: str,
                   tool_name: str | None, tool_args: dict, tool_result: dict,
                   status: str, error: str | None = None,
                   tokens_in: int = 0, tokens_out: int = 0,
                   duration_ms: int = 0) -> ExecutionLog:
    log = ExecutionLog(
        company_id=1, task_id=task.id if task else None,
        conversation_id=conversation_id,
        agent_employee_id=employee.id if employee else None,
        provider=provider, model=model, step=step,
        tool_name=tool_name, tool_args=tool_args or {}, tool_result=tool_result or {},
        status=status, error=error,
        tokens_in=tokens_in, tokens_out=tokens_out, duration_ms=duration_ms,
    )
    db.add(log)
    return log


def _send_a2a(db: Session, *, frm: Employee, to: Employee, payload: dict,
              task_id: int | None, correlation_id: str, hop: int,
              message_type: str = "request") -> dict:
    """A2A with hard hop guard — rejected messages are still recorded (auditability)."""
    m = AgentMessage(
        correlation_id=correlation_id, task_id=task_id, hop=hop,
        from_employee_id=frm.id, to_employee_id=to.id,
        message_type=message_type, payload=payload,
        status="rejected_loop" if hop > settings.max_a2a_hops else "sent",
    )
    db.add(m)
    db.flush()
    if m.status == "rejected_loop":
        record_guard_event("loop", f"A2A rejected: hop {hop} > {settings.max_a2a_hops}",
                           task_id=task_id)
    return {"message_id": m.id, "status": m.status, "hop": hop}


def _agent_tool_loop(
    db: Session,
    employee: Employee | None,
    system: str,
    user_text: str,
    *,
    budget: TaskBudget,
    task: Task | None = None,
    conversation_id: int | None = None,
    json_mode: bool = False,
) -> tuple[dict[str, Any], str]:
    """Run provider↔tools loop (max iterations), charge budget, log every step.
    Returns (parsed_or_raw, final_content)."""
    provider = get_provider(db)
    tools = tools_for_employee(employee)
    messages: list[dict[str, str]] = [
        {"role": "system", "content": system},
        {"role": "user", "content": user_text},
    ]
    verified_tool_runs = 0
    final_content = ""
    t0 = time.monotonic()

    for iteration in range(budget.max_tool_iterations + 1):
        budget.tick()
        use_tools = tools if iteration < budget.max_tool_iterations else None
        resp = provider.chat(messages, tools=use_tools, json_mode=json_mode,
                             max_tokens=min(2048, settings.ai_max_tokens_default))
        budget.charge(resp.tokens_in, resp.tokens_out)
        if resp.error:
            _log_execution(db, task=task, conversation_id=conversation_id,
                           employee=employee, provider=resp.provider, model=resp.model,
                           step="chat", tool_name=None, tool_args={}, tool_result={},
                           status="error", error=resp.error,
                           duration_ms=int((time.monotonic() - t0) * 1000))
            raise RuntimeError(resp.error)

        if resp.tool_calls:
            for tc in resp.tool_calls:
                budget.tick()
                t1 = time.monotonic()
                result = execute_tool(db, employee, tc["name"], tc.get("args") or {})
                ok = "error" not in result
                if ok:
                    verified_tool_runs += 1
                _log_execution(
                    db, task=task, conversation_id=conversation_id, employee=employee,
                    provider=resp.provider, model=resp.model, step="tool",
                    tool_name=tc["name"], tool_args=tc.get("args") or {},
                    tool_result=result, status="ok" if ok else "error",
                    error=result.get("error"),
                    duration_ms=int((time.monotonic() - t1) * 1000),
                )
                # OpenAI/Anthropic tool protocol: assistant declares tool_calls,
                # tool message carries the matching tool_call_id.
                tc_id = tc.get("id") or f"call_{uuid.uuid4().hex[:24]}"
                messages.append({
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [{
                        "id": tc_id,
                        "type": "function",
                        "function": {"name": tc["name"],
                                     "arguments": json.dumps(tc.get("args") or {})},
                    }],
                })
                messages.append({"role": "tool",
                                 "tool_call_id": tc_id,
                                 "content": json.dumps(result, default=str)})
            continue  # let the model consume tool results

        final_content = resp.content
        break

    if not final_content and verified_tool_runs:
        final_content = json.dumps({"status": "completed",
                                    "result_summary": (
                                        f"Executed {verified_tool_runs} verified tool call(s)."),
                                    "confidence": 0.7})
    parsed = parse_json_content(final_content)
    parsed.setdefault("_verified_tool_runs", verified_tool_runs)
    return parsed, final_content


# ── single task execution (used by queue + orchestrator) ─────────────────────
def execute_task(db: Session, task: Task, *, correlation_id: str | None = None) -> dict[str, Any]:
    budget = TaskBudget(task_id=task.id, max_retries=task.max_retries,
                        max_seconds=task.timeout_seconds,
                        max_tokens=task.budget_tokens)
    emp = db.get(Employee, task.assignee_employee_id) if task.assignee_employee_id else None
    if not emp:
        task.status = "Failed"
        task.result_summary = "No assignee — cannot execute."
        db.add(TaskEvent(task_id=task.id, event_type="failed", actor="orchestrator",
                         payload={"reason": "no_assignee"}))
        db.commit()
        return {"task_id": task.id, "status": "Failed", "reason": "no_assignee"}

    # dependency gate
    from app.models import TaskDependency
    dep_rows = db.execute(select(TaskDependency).where(TaskDependency.task_id == task.id)
                          ).scalars().all()
    for d in dep_rows:
        dep = db.get(Task, d.depends_on_task_id)
        if dep and dep.status not in ("Completed",):
            task.status = "Pending"  # blocked → wait
            db.add(TaskEvent(task_id=task.id, event_type="blocked", actor="orchestrator",
                             payload={"waiting_for": dep.code}))
            db.commit()
            return {"task_id": task.id, "status": "Pending",
                    "reason": f"waiting for {dep.code}"}

    prev_status = task.status
    task.status = "In Progress"
    if not task.started_at:
        task.started_at = utcnow()
    emp.status = "busy"
    emp.current_task_id = task.id
    db.add(TaskEvent(task_id=task.id, event_type="status", actor="orchestrator",
                     payload={"from": prev_status, "to": "In Progress"}))
    db.commit()

    while True:
        try:
            parsed, raw = _agent_tool_loop(
                db, emp, _execution_system(emp),
                f"Task {task.code}: {task.title}\nDescription: {task.description}\n"
                f"Priority: {task.priority}. Deliver the result as JSON.",
                budget=budget, task=task,
            )
            break
        except GuardExceeded as g:
            record_guard_event(g.kind, str(g), task_id=task.id)
            if not budget.retry():
                return _fail_task(db, task, emp, f"guard:{g.kind}: {g}")
            db.add(TaskEvent(task_id=task.id, event_type="retry", actor="orchestrator",
                             payload={"attempt": budget.attempts, "reason": g.kind}))
            db.commit()
        except RuntimeError as exc:
            if not budget.retry():
                return _fail_task(db, task, emp, f"provider_error: {exc}")
            db.add(TaskEvent(task_id=task.id, event_type="retry", actor="orchestrator",
                             payload={"attempt": budget.attempts, "reason": str(exc)}))
            db.commit()

    task.tokens_used += budget.tokens_used
    verified = int(parsed.get("_verified_tool_runs", 0))
    status = parsed.get("status", "completed")
    summary = str(parsed.get("result_summary", "")).strip()

    # ── VERIFICATION GATE: no verified tool run → no completion claim ──
    from app.models import ExecutionLog as EL
    ok_logs = db.execute(select(EL).where(EL.task_id == task.id, EL.status == "ok")
                         ).scalars().all()
    if status == "failed":
        return _fail_task(db, task, emp, summary or "agent reported failure")
    if not ok_logs and verified == 0:
        return _fail_task(db, task, emp,
                          "unverified: no successful tool/service result — completion refused")

    if not summary:
        return _fail_task(db, task, emp, "empty result_summary — completion refused")

    # help request → A2A to manager (guarded)
    if parsed.get("needs_help"):
        manager = db.get(Employee, emp.manager_id) if emp.manager_id else None
        if manager:
            _send_a2a(db, frm=emp, to=manager,
                      payload={"type": "help_request", "task": task.code,
                               "question": summary},
                      task_id=task.id,
                      correlation_id=correlation_id or uuid.uuid4().hex[:12], hop=1,
                      message_type="help_request")

    task.result_summary = summary
    task.progress = 100 if status == "completed" else task.progress

    if task.requires_approval and status == "completed":
        task.status = "Waiting for Approval"
        from app.models import Approval
        existing = db.execute(select(Approval).where(
            Approval.entity_type == "task", Approval.entity_id == task.id,
            Approval.status == "pending")).first()
        if not existing:
            db.add(Approval(company_id=1, entity_type="task", entity_id=task.id,
                            title=f"Review result: {task.code} — {task.title}",
                            description=summary[:500],
                            payload={"task_code": task.code},
                            requested_by_employee_id=emp.id))
    else:
        task.status = "Completed"
        task.completed_at = utcnow()
        m = emp.performance_metrics
        m["tasks_completed"] = m.get("tasks_completed", 0) + 1
        m["tokens_used"] = m.get("tokens_used", 0) + budget.tokens_used
        done, failed = m["tasks_completed"], m.get("tasks_failed", 0)
        m["success_rate"] = round(100.0 * done / max(1, done + failed), 1)
        emp.performance_metrics = m

    emp.status = "available"
    emp.current_task_id = None
    db.add(TaskEvent(task_id=task.id, event_type="status", actor="orchestrator",
                     payload={"to": task.status, "verified_tool_runs": len(ok_logs)}))
    db.commit()
    return {"task_id": task.id, "code": task.code, "status": task.status,
            "summary": summary, "verified_tool_runs": len(ok_logs),
            "tokens_used": budget.tokens_used}


def _fail_task(db: Session, task: Task, emp: Employee, reason: str) -> dict:
    task.status = "Failed"
    task.result_summary = f"FAILED: {reason}"
    emp.status = "needs_intervention"
    emp.current_task_id = None
    m = emp.performance_metrics
    m["tasks_failed"] = m.get("tasks_failed", 0) + 1
    done, failed = m.get("tasks_completed", 0), m["tasks_failed"]
    m["success_rate"] = round(100.0 * done / max(1, done + failed), 1)
    emp.performance_metrics = m
    db.add(TaskEvent(task_id=task.id, event_type="failed", actor="orchestrator",
                     payload={"reason": reason}))
    db.commit()
    return {"task_id": task.id, "code": task.code, "status": "Failed", "reason": reason}


# ── full instruction pipeline (graph-driven) ─────────────────────────────────
def run_owner_instruction(db: Session, user: User, instruction: str,
                          conversation: Conversation | None = None) -> dict[str, Any]:
    """PLAN → ASSIGN → EXECUTE → REVIEW → REPORT, engine = langgraph or builtin."""
    ceo = db.execute(select(Employee).where(Employee.employee_code == "VC-001")).scalar_one_or_none()
    correlation_id = uuid.uuid4().hex[:12]
    state: dict[str, Any] = {
        "instruction": instruction, "analysis": "", "subtasks": [], "results": [],
        "report": "", "errors": [], "requires_owner_approval": False,
        "correlation_id": correlation_id,
        "conversation_id": conversation.id if conversation else None,
    }

    def runner(node: str, s: dict) -> dict:
        if node == "plan":
            budget = TaskBudget(max_tokens=40_000, max_seconds=120)
            try:
                parsed, _ = _agent_tool_loop(
                    db, ceo, PLANNING_SYSTEM, instruction, budget=budget,
                    conversation_id=s.get("conversation_id"), json_mode=True,
                )
                s["analysis"] = parsed.get("analysis", "")
                s["subtasks"] = (parsed.get("subtasks") or [])[:MAX_SUBTASKS]
                s["requires_owner_approval"] = bool(parsed.get("requires_owner_approval"))
                if not s["subtasks"]:
                    s["errors"].append("CEO produced no subtasks")
            except Exception as exc:
                s["errors"].append(f"plan failed: {exc}")
            return s

        if node == "assign":
            ceo_emp = ceo
            for sub in s["subtasks"]:
                code = sub.get("assignee_employee_code", "VC-013")
                emp = db.execute(select(Employee).where(Employee.employee_code == code)
                                 ).scalar_one_or_none()
                if not emp:
                    emp = db.execute(select(Employee).where(
                        Employee.employee_code == "VC-013")).scalar_one()
                n = len(db.execute(select(Task.id)).scalars().all())
                t = Task(
                    company_id=1, code=f"TSK-{n + 1:04d}",
                    title=str(sub.get("title", "Subtask"))[:200],
                    description=sub.get("description", ""),
                    assignee_employee_id=emp.id,
                    creator_employee_id=ceo_emp.id if ceo_emp else None,
                    creator_user_id=None,
                    priority=sub.get("priority", "medium"),
                    status="Assigned", budget_tokens=25_000,
                )
                db.add(t)
                db.flush()
                db.add(TaskAssignment(task_id=t.id, employee_id=emp.id))
                db.add(TaskEvent(task_id=t.id, event_type="created",
                                 actor=f"CEO:{ceo_emp.name if ceo_emp else 'system'}",
                                 payload={"correlation_id": s["correlation_id"],
                                          "instruction": s["instruction"][:200]}))
                if ceo_emp:
                    _send_a2a(db, frm=ceo_emp, to=emp,
                              payload={"task_code": t.code, "title": t.title},
                              task_id=t.id, correlation_id=s["correlation_id"], hop=1)
                s.setdefault("_task_ids", []).append(t.id)
            db.commit()
            return s

        if node == "execute":
            task_ids = s.pop("_task_ids", [])
            for tid in task_ids:
                t = db.get(Task, tid)
                if not t:
                    continue
                try:
                    res = execute_task(db, t, correlation_id=s["correlation_id"])
                except Exception as exc:
                    res = {"task_id": tid, "status": "Failed", "reason": str(exc)}
                s["results"].append(res)
            return s

        if node == "review":
            # verify every result against execution logs — never trust claims
            from app.models import ExecutionLog as EL
            for r in s["results"]:
                if r.get("status") == "Completed":
                    logs = db.execute(select(EL).where(EL.task_id == r["task_id"],
                                                       EL.status == "ok")).scalars().all()
                    if not logs:
                        r["status"] = "Failed"
                        r["reason"] = "review: no verified execution log"
                        t = db.get(Task, r["task_id"])
                        if t:
                            t.status = "Failed"
                            t.result_summary = "Review rejected: no verified execution log"
                        db.commit()
            s["hops"] = 1
            return s

        if node == "report":
            ok = sum(1 for r in s["results"] if r.get("status") in ("Completed",
                                                                   "Waiting for Approval"))
            failed = sum(1 for r in s["results"] if r.get("status") == "Failed")
            blocked = sum(1 for r in s["results"] if r.get("status") not in
                          ("Completed", "Waiting for Approval", "Failed"))
            lines = [f"Owner instruction executed: \"{s['instruction'][:160]}\"",
                     f"Analysis: {s['analysis'][:300]}",
                     f"Subtasks: {len(s['subtasks'])} | completed/approval-pending: {ok} | "
                     f"failed: {failed} | blocked: {blocked}"]
            for r in s["results"]:
                lines.append(f"- {r.get('code', r.get('task_id'))}: {r.get('status')}"
                             + (f" — {r.get('summary', r.get('reason', ''))[:180]}"
                                if (r.get('summary') or r.get('reason')) else ""))
            if s["requires_owner_approval"]:
                lines.append("⚠ Sensitive aspects detected — owner approvals created where needed.")
            s["report"] = "\n".join(lines)
            # Real agent reply: when a live LLM provider is active (arena/openai/…),
            # the CEO answers the owner in natural language instead of template text.
            try:
                prov = get_provider(db)
                if prov.name != "mock":
                    resp = prov.chat(
                        [{"role": "system",
                          "content": (
                              "You are the CEO agent of VIRTUAL COMPANY. Reply to the owner "
                              "as a real agent: natural prose in the same language as the "
                              "instruction (Arabic if it was Arabic), concise, first person. "
                              "State what was done, the key result, and one recommended next "
                              "step. No JSON, no English labels, no markdown headers.")},
                         {"role": "user",
                          "content": (f"Owner instruction: {s['instruction']}\n\n"
                                      f"Execution report:\n{s['report']}")}],
                        temperature=0.4, max_tokens=500)
                    if not resp.error and resp.content.strip():
                        s["reply"] = resp.content.strip()
            except Exception:
                pass
            rep = Report(company_id=1,
                         title=f"Instruction report — {s['instruction'][:60]}",
                         kind="custom", summary=s["report"][:500],
                         content={"instruction": s["instruction"],
                                  "results": s["results"],
                                  "analysis": s["analysis"],
                                  "correlation_id": s["correlation_id"]},
                         generated_by_employee_id=ceo.id if ceo else None,
                         generated_for_user_id=user.id)
            db.add(rep)
            db.commit()
            s["report_id"] = rep.id
            return s

        return s

    engine, engine_name = make_engine(runner)
    t0 = time.monotonic()
    final_state = engine.invoke(state)
    duration = int((time.monotonic() - t0) * 1000)

    return {
        "engine": engine_name,
        "analysis": final_state.get("analysis", ""),
        "subtasks_created": len(final_state.get("subtasks", [])),
        "results": final_state.get("results", []),
        "report": final_state.get("report", ""),
        "reply": final_state.get("reply") or final_state.get("report", ""),
        "report_id": final_state.get("report_id"),
        "errors": final_state.get("errors", []),
        "requires_owner_approval": final_state.get("requires_owner_approval", False),
        "correlation_id": correlation_id,
        "duration_ms": duration,
    }


def agent_conversation_reply(db: Session, user: User, employee: Employee,
                             history: list[dict[str, str]], user_text: str,
                             conversation_id: int | None = None) -> str:
    """Chat with a specific employee agent (CEO or specialist) incl. tool loop."""
    if employee.employee_code == "VC-001" and any(
        k in user_text.lower() for k in ("do ", "create", "plan", "run", "execute",
                                         "أوصل", "نفذ", "أنشئ", "قم ب")):
        # CEO treats instructions as work orders
        outcome = run_owner_instruction(db, user, user_text)
        return (outcome.get("reply") or outcome.get("report")
                or "Instruction processed with errors: " + "; ".join(outcome["errors"]))

    system = (f"You are {employee.name}, {employee.title} at VIRTUAL COMPANY.\n"
              f"employee_code: {employee.employee_code}\n{employee.system_instructions}\n"
              "Be concise and professional. Use your tools when they help answer.")
    budget = TaskBudget(max_tokens=20_000, max_seconds=60)
    try:
        parsed, raw = _agent_tool_loop(
            db, employee, system, user_text, budget=budget,
            conversation_id=conversation_id,
        )
    except Exception as exc:
        return f"[agent error] {exc}"
    if raw and not parsed.get("result_summary"):
        return raw
    return str(parsed.get("result_summary") or raw)
