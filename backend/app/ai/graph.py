"""Agent state graph: PLAN → ASSIGN → EXECUTE → REVIEW → REPORT.
Uses LangGraph when available (spec §2), otherwise a built-in engine with the
identical states/transitions — the system never depends on a single library."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Callable

from sqlalchemy.orm import Session

try:  # optional dependency (installed in requirements)
    from langgraph.graph import END, StateGraph
    HAS_LANGGRAPH = True
except Exception:  # pragma: no cover
    HAS_LANGGRAPH = False
    StateGraph = None  # type: ignore
    END = "__end__"  # type: ignore


@dataclass
class WorkflowState:
    """Shared state flowing through the graph."""
    instruction: str = ""
    analysis: str = ""
    subtasks: list[dict[str, Any]] = field(default_factory=list)
    results: list[dict[str, Any]] = field(default_factory=list)
    report: str = ""
    errors: list[str] = field(default_factory=list)
    requires_owner_approval: bool = False
    hops: int = 0
    # langgraph uses dict state; we convert


STEPS: dict[str, Callable[[dict], dict]] = {}


def step(name: str):
    def deco(fn: Callable[[dict], dict]):
        STEPS[name] = fn
        return fn
    return deco


def build_langgraph(runner: Callable[[str, dict], dict]):
    """Build a compiled LangGraph where node bodies delegate to `runner(step, state)`."""
    sg: Any = StateGraph(dict)
    for node in ("plan", "assign", "execute", "review", "report"):
        sg.add_node(node, lambda state, _n=node: runner(_n, state))
    sg.set_entry_point("plan")
    sg.add_edge("plan", "assign")
    sg.add_edge("assign", "execute")
    sg.add_edge("execute", "review")
    sg.add_edge("review", "report")
    sg.add_edge("report", END)
    return sg.compile()


class FallbackEngine:
    """Sequential engine with the exact same steps (used if langgraph is absent)."""

    def __init__(self, runner: Callable[[str, dict], dict]):
        self.runner = runner

    def invoke(self, state: dict) -> dict:
        for node in ("plan", "assign", "execute", "review", "report"):
            state = self.runner(node, state)
        return state


def make_engine(runner: Callable[[str, dict], dict]):
    if HAS_LANGGRAPH:
        try:
            return build_langgraph(runner), "langgraph"
        except Exception:
            pass
    return FallbackEngine(runner), "builtin"


def parse_json_content(content: str) -> dict:
    """Robust JSON extraction from model output."""
    if not content:
        return {}
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        pass
    # try to find first { ... } block
    start = content.find("{")
    end = content.rfind("}")
    if start != -1 and end > start:
        try:
            return json.loads(content[start:end + 1])
        except json.JSONDecodeError:
            return {}
    return {}
