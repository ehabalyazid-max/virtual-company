"""HTTP-based providers: Ollama (local), OpenAI-compatible, Anthropic."""
from __future__ import annotations

import json
import re
from typing import Any

import httpx

from app.ai.providers.base import AIProvider, ProviderResponse
from app.config import settings


def _tool_to_openapi(tool: dict) -> dict:
    return {
        "type": "function",
        "function": {
            "name": tool["name"],
            "description": tool.get("description", tool["name"]),
            "parameters": tool.get("parameters", {"type": "object", "properties": {}}),
        },
    }


class OllamaProvider(AIProvider):
    """Local models via Ollama — zero cloud dependency."""
    name = "ollama"

    def __init__(self, base_url: str | None = None, model: str | None = None):
        self.base_url = (base_url or settings.ollama_base_url).rstrip("/")
        self.model = model or settings.ai_model

    def chat(self, messages, *, tools=None, json_mode=False,
             temperature=0.3, max_tokens=2048) -> ProviderResponse:
        body: dict[str, Any] = {
            "model": self.model, "messages": messages,
            "stream": False, "options": {"temperature": temperature, "num_predict": max_tokens},
        }
        if json_mode:
            body["format"] = "json"
        if tools:
            body["tools"] = [_tool_to_openapi(t) for t in tools]
        try:
            with httpx.Client(timeout=settings.ai_timeout_seconds) as client:
                r = client.post(f"{self.base_url}/api/chat", json=body)
                r.raise_for_status()
                data = r.json()
        except Exception as exc:  # network/config errors surfaced honestly
            return ProviderResponse(error=f"ollama: {exc}", provider=self.name, model=self.model)
        msg = data.get("message", {})
        tool_calls = [
            {"name": tc.get("function", {}).get("name", ""),
             "args": _as_dict(tc.get("function", {}).get("arguments")),
             "id": f"call_{i}"}
            for i, tc in enumerate(msg.get("tool_calls") or [])
        ]
        return ProviderResponse(
            content=msg.get("content", ""),
            tool_calls=tool_calls,
            tokens_in=data.get("prompt_eval_count", 0),
            tokens_out=data.get("eval_count", 0),
            model=self.model, provider=self.name, raw={"done": data.get("done")},
        )


class OpenAICompatProvider(AIProvider):
    """OpenAI API and any OpenAI-compatible endpoint (base_url overridable)."""
    name = "openai"

    def __init__(self, base_url: str | None = None, model: str | None = None,
                 api_key: str | None = None):
        self.base_url = (base_url or settings.openai_base_url).rstrip("/")
        self.model = model or settings.ai_model
        self.api_key = api_key if api_key is not None else settings.openai_api_key

    def chat(self, messages, *, tools=None, json_mode=False,
             temperature=0.3, max_tokens=2048) -> ProviderResponse:
        if not self.api_key:
            return ProviderResponse(error="openai: API key not configured (backend env only)",
                                    provider=self.name)
        body: dict[str, Any] = {
            "model": self.model, "messages": messages,
            "temperature": temperature, "max_tokens": max_tokens,
        }
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        if tools:
            body["tools"] = [_tool_to_openapi(t) for t in tools]
        try:
            with httpx.Client(timeout=settings.ai_timeout_seconds) as client:
                r = client.post(
                    f"{self.base_url}/chat/completions", json=body,
                    headers={"Authorization": f"Bearer {self.api_key}"},
                )
                if r.status_code >= 400:
                    return ProviderResponse(
                        error=f"openai: HTTP {r.status_code} {r.text[:300]}",
                        provider=self.name, model=self.model)
                data = r.json()
        except Exception as exc:
            return ProviderResponse(error=f"openai: {exc}", provider=self.name, model=self.model)
        choice = (data.get("choices") or [{}])[0]
        msg = choice.get("message", {})
        tool_calls = [
            {"name": tc.get("function", {}).get("name", ""),
             "args": _as_dict(tc.get("function", {}).get("arguments")),
             "id": tc.get("id", f"call_{i}")}
            for i, tc in enumerate(msg.get("tool_calls") or [])
        ]
        usage = data.get("usage", {})
        return ProviderResponse(
            content=msg.get("content") or "",
            tool_calls=tool_calls,
            tokens_in=usage.get("prompt_tokens", 0),
            tokens_out=usage.get("completion_tokens", 0),
            model=self.model, provider=self.name,
        )


class ArenaProvider(OpenAICompatProvider):
    """Arena.ai gateway (OpenAI-compatible) — real LLM replies, hot-switchable."""
    name = "arena"

    def __init__(self, model: str | None = None, api_key: str | None = None,
                 base_url: str | None = None):
        super().__init__(
            base_url=base_url or settings.arena_base_url,
            model=model or settings.arena_model,
            api_key=api_key if api_key is not None else settings.arena_api_key,
        )

    @staticmethod
    def _sanitize_name(name: str) -> str:
        """Arena requires tool names to match ^[a-zA-Z0-9_-]{1,128}$."""
        return re.sub(r"[^a-zA-Z0-9_-]", "_", name)[:128]

    def chat(self, messages, *, tools=None, json_mode=False,
             temperature=0.3, max_tokens=2048) -> ProviderResponse:
        if json_mode:
            # Arena upstream rejects response_format=json_object — enforce JSON via prompt.
            messages = [dict(m) for m in messages]
            nudge = ("\n\nRespond with ONE valid JSON object only — "
                     "no markdown fences, no commentary.")
            if messages and messages[0].get("role") == "system":
                messages[0]["content"] = str(messages[0].get("content", "")) + nudge
            else:
                messages.insert(0, {"role": "system",
                                    "content": "Respond with ONE valid JSON object only."})
            json_mode = False
        # Sanitize tool names outbound, map them back inbound.
        name_map: dict[str, str] = {}
        if tools:
            cleaned = []
            for t in tools:
                t2 = dict(t)
                sn = self._sanitize_name(str(t2.get("name", "")))
                if sn != t2.get("name"):
                    name_map[sn] = t2["name"]
                t2["name"] = sn
                cleaned.append(t2)
            tools = cleaned
        resp = super().chat(messages, tools=tools, json_mode=json_mode,
                            temperature=temperature, max_tokens=max_tokens)
        for tc in resp.tool_calls:
            orig = name_map.get(tc.get("name", ""))
            if orig:
                tc["name"] = orig
        if resp.error:
            resp.error = resp.error.replace("openai:", "arena:", 1)
        if not resp.provider:
            resp.provider = self.name
        return resp


class AnthropicProvider(AIProvider):
    name = "anthropic"

    def __init__(self, model: str | None = None, api_key: str | None = None):
        self.model = model or settings.ai_model
        self.api_key = api_key if api_key is not None else settings.anthropic_api_key

    def chat(self, messages, *, tools=None, json_mode=False,
             temperature=0.3, max_tokens=2048) -> ProviderResponse:
        if not self.api_key:
            return ProviderResponse(error="anthropic: API key not configured (backend env only)",
                                    provider=self.name)
        system = "\n".join(m["content"] for m in messages if m["role"] == "system")
        chat_msgs = [m for m in messages if m["role"] in ("user", "assistant", "tool")]
        body: dict[str, Any] = {
            "model": self.model, "system": system or None, "messages": chat_msgs,
            "max_tokens": max_tokens, "temperature": temperature,
        }
        if json_mode:
            body["system"] = (system or "") + "\nRespond ONLY with valid JSON."
        if tools:
            body["tools"] = [
                {"name": t["name"], "description": t.get("description", ""),
                 "input_schema": t.get("parameters", {"type": "object", "properties": {}})}
                for t in tools
            ]
        try:
            with httpx.Client(timeout=settings.ai_timeout_seconds) as client:
                r = client.post(
                    f"{settings.anthropic_base_url}/v1/messages", json=body,
                    headers={"x-api-key": self.api_key, "anthropic-version": "2023-06-01"},
                )
                r.raise_for_status()
                data = r.json()
        except Exception as exc:
            return ProviderResponse(error=f"anthropic: {exc}", provider=self.name, model=self.model)
        text = "".join(b.get("text", "") for b in data.get("content", [])
                       if b.get("type") == "text")
        tool_calls = [
            {"name": b.get("name", ""), "args": b.get("input", {}),
             "id": b.get("id", f"call_{i}")}
            for i, b in enumerate(data.get("content", [])) if b.get("type") == "tool_use"
        ]
        usage = data.get("usage", {})
        return ProviderResponse(
            content=text, tool_calls=tool_calls,
            tokens_in=usage.get("input_tokens", 0), tokens_out=usage.get("output_tokens", 0),
            model=self.model, provider=self.name,
        )


def _as_dict(v: Any) -> dict:
    if isinstance(v, dict):
        return v
    if isinstance(v, str):
        try:
            d = json.loads(v)
            return d if isinstance(d, dict) else {"value": d}
        except json.JSONDecodeError:
            return {"raw": v}
    return {}
