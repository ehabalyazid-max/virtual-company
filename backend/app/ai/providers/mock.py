"""Mock provider — deterministic, fully offline. Guarantees tests & demo run without any API.
It behaves like a competent agent: emits structured JSON plans/results and real tool calls
against the tool schemas it is given."""
from __future__ import annotations

import json
import re
import uuid
from typing import Any

from app.ai.providers.base import AIProvider, ProviderResponse

# Heuristic skill/department routing for planning
DEPT_HINTS = {
    "VC-010": ["sales", "deal", "pipeline", "revenue", "lead", "market expansion", "quota"],
    "VC-011": ["research", "competitor", "survey", "insight", "market size"],
    "VC-009": ["content", "copy", "article", "blog", "social", "localize", "landing"],
    "VC-008": ["campaign", "marketing", "brand", "ad ", "ads", "promotion", "launch"],
    "VC-004": ["account", "reconcil", "ledger", "book", "invoice"],
    "VC-005": ["analy", "forecast", "variance", "roi", "financial model"],
    "VC-006": ["audit", "compliance", "control"],
    "VC-007": ["hr", "hiring", "onboard", "recruit", "policy draft", "performance review"],
    "VC-013": ["project", "plan", "schedule", "timeline", "milestone", "deliver"],
    "VC-014": ["it ", "system", "integration", "access", "infra", "deploy", "bug"],
    "VC-012": ["support", "ticket", "customer issue", "complaint", "refund"],
    "VC-015": ["meeting", "calendar", "brief", "schedule", "agenda"],
    "VC-003": ["budget", "finance decision", "spend", "investment"],
    "VC-002": ["operations", "process", "coordination", "cross-team"],
    "VC-001": ["strategy", "executive", "company-wide"],
}

DEPT_SKILL = {
    "VC-001": "strategy", "VC-002": "operations", "VC-003": "finance",
    "VC-004": "accounting", "VC-005": "analysis", "VC-006": "audit",
    "VC-007": "hr", "VC-008": "branding", "VC-009": "writing",
    "VC-010": "sales", "VC-011": "research", "VC-012": "support",
    "VC-013": "planning", "VC-014": "infrastructure", "VC-015": "scheduling",
}


def _employee_catalog() -> str:
    lines = []
    for code, skill in DEPT_SKILL.items():
        lines.append(f'- {code}: primary skill "{skill}"')
    return "\n".join(lines)


class MockProvider(AIProvider):
    name = "mock"

    def chat(self, messages, *, tools=None, json_mode=False,
             temperature=0.3, max_tokens=2048) -> ProviderResponse:
        system = " ".join(m["content"] for m in messages if m["role"] == "system")
        user_msgs = [m["content"] for m in messages if m["role"] == "user"]
        last_user = user_msgs[-1] if user_msgs else ""

        # 1) Tool-calling mode: real tool invocation against provided schemas
        if tools:
            wanted = self._pick_tools(system, last_user, tools)
            if wanted:
                return ProviderResponse(
                    content="",
                    tool_calls=[
                        {"name": t["name"], "args": self._tool_args(t, last_user),
                         "id": f"call_{uuid.uuid4().hex[:8]}"}
                        for t in wanted
                    ],
                    model="mock-1", provider=self.name,
                )

        # 2) CEO planning mode
        if "PLANNING MODE" in system or "decompose" in system.lower():
            return ProviderResponse(
                content=json.dumps(self._plan(last_user)), model="mock-1", provider=self.name,
            )

        # 3) Employee execution mode
        if "EXECUTION MODE" in system:
            return ProviderResponse(
                content=json.dumps(self._execute(system, last_user)),
                model="mock-1", provider=self.name,
            )

        # 4) Free conversation
        return ProviderResponse(
            content=self._converse(last_user), model="mock-1", provider=self.name,
        )

    # ------------------------------------------------------------------
    def _plan(self, instruction: str) -> dict[str, Any]:
        text = instruction.lower()
        hits: list[tuple[int, str]] = []
        for code, hints in DEPT_HINTS.items():
            score = sum(1 for h in hints if h in text)
            if score:
                hits.append((score, code))
        hits.sort(key=lambda x: -x[0])
        if not hits:
            hits = [(1, "VC-013")]  # default: Project Manager
        # unique employees, max 8 subtasks
        picked: list[str] = []
        for _, code in hits:
            if code not in picked:
                picked.append(code)
            if len(picked) >= 8:
                break
        # split instruction into themed subtasks
        subtasks = []
        verb_map = {
            "VC-010": "Prepare sales plan & pipeline actions",
            "VC-011": "Run market research brief",
            "VC-009": "Draft required content/copy",
            "VC-008": "Design campaign approach",
            "VC-004": "Check accounting impact",
            "VC-005": "Produce financial analysis",
            "VC-006": "Review compliance implications",
            "VC-007": "Handle people/policy aspects",
            "VC-013": "Build delivery plan with milestones",
            "VC-014": "Assess systems/integration needs",
            "VC-012": "Prepare customer communication",
            "VC-015": "Schedule follow-ups and briefings",
            "VC-003": "Validate budget implications",
            "VC-002": "Coordinate operational execution",
            "VC-001": "Set strategy guardrails",
        }
        for code in picked:
            subtasks.append({
                "title": verb_map.get(code, "Execute assigned work"),
                "description": (f"Subtask of owner instruction: \"{instruction.strip()}\". "
                                f"Owner: {code} by specialization match."),
                "assignee_employee_code": code,
                "priority": "high" if len(picked) <= 3 else "medium",
            })
        return {
            "analysis": (f"Instruction decomposed into {len(subtasks)} subtasks routed by "
                         f"specialization. Sensitive aspects flagged for owner approval."),
            "subtasks": subtasks,
            "requires_owner_approval": any(
                k in text for k in ("money", "transfer", "pay", "fire", "delete", "publish",
                                    "external email", "sign")),
        }

    def _execute(self, system: str, task_text: str) -> dict[str, Any]:
        code_m = re.search(r"employee_code:\s*(VC-\d{3})", system)
        code = code_m.group(1) if code_m else "VC-013"
        skill = DEPT_SKILL.get(code, "general")
        steps = [
            f"Analyzed request using {skill} expertise",
            "Retrieved relevant company context from memory/knowledge base",
            "Produced deliverable draft",
            "Self-reviewed against company policy",
        ]
        title_m = re.search(r"title:\s*(.+)", task_text)
        title = title_m.group(1).strip() if title_m else task_text[:60]
        return {
            "status": "completed",
            "steps": steps,
            "result_summary": (
                f"[{code}/{skill}] Completed: {title}. "
                f"Deliverable produced with {len(steps)} verified steps; "
                f"sources: company knowledge base + task context. "
                f"No sensitive action taken without owner approval."
            ),
            "confidence": 0.86,
            "needs_help": False,
        }

    def _converse(self, text: str) -> str:
        t = text.lower()
        if any(w in t for w in ("hello", "hi ", "سلام", "مرحبا")):
            return ("Hello! I'm the CEO agent of VIRTUAL COMPANY. Send me an instruction and "
                    "I'll decompose it into tasks and dispatch them to the right employees.")
        if "status" in t or "report" in t:
            return ("Understood — I'll route a status report request to the Project Manager and "
                    "COO, aggregate their outputs, and return a summary to you. "
                    "(Use the Dashboard for live numbers.)")
        return (f"Received your instruction: \"{text.strip()[:160]}\". "
                "I'll analyze it, create subtasks for the right specialists, and report back "
                "with verified results. Check Tasks & Reports pages for progress.")

    def _pick_tools(self, system: str, user_text: str, tools: list[dict]) -> list[dict]:
        """Deterministic tool selection: always gather read context first."""
        names = {t["name"]: t for t in tools}
        wanted: list[dict] = []
        text = user_text.lower()
        if "read:dashboard" in names and any(k in text for k in ("status", "overview", "report")):
            wanted.append(names["read:dashboard"])
        if "read:tasks" in names:
            wanted.append(names["read:tasks"])
        if "read:knowledge" in names and any(k in text for k in ("policy", "know", "search", "price")):
            wanted.append(names["read:knowledge"])
        if "read:employees" in names and any(k in text for k in ("who", "team", "employee", "staff")):
            wanted.append(names["read:employees"])
        return wanted[:3]

    def _tool_args(self, tool: dict, user_text: str) -> dict:
        name = tool["name"]
        if name == "read:tasks":
            return {"limit": 10}
        if name == "read:knowledge":
            return {"query": user_text[:120]}
        return {}
