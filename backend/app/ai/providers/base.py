"""AI provider abstraction — swap providers without rebuilding the system."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass
class ProviderResponse:
    content: str = ""
    tool_calls: list[dict[str, Any]] = field(default_factory=list)
    # each tool_call: {"name": str, "args": dict, "id": str}
    tokens_in: int = 0
    tokens_out: int = 0
    model: str = ""
    provider: str = ""
    raw: dict[str, Any] = field(default_factory=dict)
    error: str | None = None


class AIProvider(ABC):
    """Uniform chat interface. All providers implement exactly this."""

    name: str = "base"

    @abstractmethod
    def chat(
        self,
        messages: list[dict[str, str]],
        *,
        tools: list[dict[str, Any]] | None = None,
        json_mode: bool = False,
        temperature: float = 0.3,
        max_tokens: int = 2048,
    ) -> ProviderResponse:
        """messages: [{"role": "system|user|assistant|tool", "content": str}]"""
        raise NotImplementedError
