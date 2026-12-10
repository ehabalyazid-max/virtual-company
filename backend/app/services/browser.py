"""Request-scoped headless browser for agent web tasks (Playwright).

Design:
- One shared Chromium instance per process, guarded by a lock (single-owner
  usage). Sessions/cookies persist while the process lives — the agent can log
  in to an external system once and keep working across tool calls.
- Every navigation captures a screenshot to BROWSER_SHOT_DIR/live.png which the
  frontend polls through GET /api/browser/screenshot → live view ("screen live").
- If Playwright/Chromium is unavailable in this environment, every call returns
  an honest error (no fake success).
"""
from __future__ import annotations

import base64
import os
import threading
import time
from pathlib import Path
from typing import Any

SHOT_DIR = Path(os.environ.get("BROWSER_SHOT_DIR", "/tmp/vc_browser"))
SHOT_PATH = SHOT_DIR / "live.png"
_LOCK = threading.RLock()
_STATE: dict[str, Any] = {"pw": None, "browser": None, "page": None,
                          "url": "", "title": "", "error": "", "shots": 0,
                          "last_action": ""}


def _ensure_page():
    """Lazily start Chromium + return the shared page (inside lock)."""
    if _STATE["page"] is not None and not _STATE["page"].is_closed():
        return _STATE["page"]
    from playwright.sync_api import sync_playwright
    pw = sync_playwright().start()
    browser = pw.chromium.launch(
        headless=True,
        args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    )
    ctx = browser.new_context(
        viewport={"width": 1440, "height": 900},
        locale="en-US",
        user_agent=("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                    "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"),
    )
    page = ctx.new_page()
    _STATE.update(pw=pw, browser=browser, page=page, error="")
    return page


def _shot(page) -> None:
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        page.screenshot(path=str(SHOT_PATH), full_page=False)
        _STATE["shots"] += 1
    except Exception as exc:  # screenshot must never break the agent
        _STATE["error"] = f"screenshot: {exc}"


def status() -> dict[str, Any]:
    with _LOCK:
        page = _STATE.get("page")
        open_ = bool(page and not page.is_closed())
        return {
            "available": _playwright_available(),
            "open": open_,
            "url": _STATE["url"],
            "title": _STATE["title"],
            "last_action": _STATE["last_action"],
            "shots": _STATE["shots"],
            "error": _STATE["error"],
        }


def _playwright_available() -> bool:
    try:
        import playwright  # noqa: F401
        return True
    except Exception:
        return False


def screenshot_b64() -> str:
    with _LOCK:
        if SHOT_PATH.exists():
            return base64.b64encode(SHOT_PATH.read_bytes()).decode()
        return ""


def open_url(url: str) -> dict[str, Any]:
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
    with _LOCK:
        try:
            page = _ensure_page()
            page.goto(url, wait_until="domcontentloaded", timeout=45_000)
            try:
                page.wait_for_load_state("networkidle", timeout=8_000)
            except Exception:
                pass  # pages with polling never go idle — fine
            _STATE.update(url=page.url, title=page.title(),
                          last_action=f"open {page.url}", error="")
            _shot(page)
            return {"ok": True, "url": page.url, "title": page.title(),
                    "text": _visible_text(page)[:4000]}
        except Exception as exc:
            _STATE["error"] = str(exc)
            _STATE["last_action"] = f"open FAILED {url}"
            return {"ok": False, "error": str(exc)[:500]}


def read_page() -> dict[str, Any]:
    with _LOCK:
        page = _STATE.get("page")
        if not page or page.is_closed():
            return {"ok": False, "error": "no open page — call browser_open first"}
        try:
            _STATE.update(url=page.url, title=page.title(),
                          last_action="read", error="")
            _shot(page)
            return {"ok": True, "url": page.url, "title": page.title(),
                    "text": _visible_text(page)[:6000]}
        except Exception as exc:
            _STATE["error"] = str(exc)
            return {"ok": False, "error": str(exc)[:500]}


def _visible_text(page) -> str:
    try:
        return page.evaluate(
            "() => document.body ? document.body.innerText : ''") or ""
    except Exception:
        return ""


def click(selector: str) -> dict[str, Any]:
    with _LOCK:
        page = _STATE.get("page")
        if not page or page.is_closed():
            return {"ok": False, "error": "no open page — call browser_open first"}
        try:
            loc = page.locator(selector).first
            if loc.count() == 0:
                # fallback: click by visible text
                loc = page.get_by_text(selector, exact=False).first
            loc.click(timeout=8_000)
            page.wait_for_load_state("domcontentloaded", timeout=10_000)
            _STATE.update(url=page.url, title=page.title(),
                          last_action=f"click {selector}", error="")
            _shot(page)
            return {"ok": True, "url": page.url, "title": page.title(),
                    "text": _visible_text(page)[:4000]}
        except Exception as exc:
            _STATE["error"] = str(exc)
            _shot(page)
            return {"ok": False, "error": str(exc)[:500]}


def type_text(selector: str, text: str, submit: bool = False) -> dict[str, Any]:
    with _LOCK:
        page = _STATE.get("page")
        if not page or page.is_closed():
            return {"ok": False, "error": "no open page — call browser_open first"}
        try:
            loc = page.locator(selector).first
            if loc.count() == 0:
                loc = page.get_by_role("textbox").first
            loc.fill(text, timeout=8_000)
            if submit:
                loc.press("Enter")
                page.wait_for_load_state("domcontentloaded", timeout=10_000)
            _STATE.update(url=page.url, title=page.title(),
                          last_action=f"type {selector}", error="")
            _shot(page)
            return {"ok": True, "url": page.url, "title": page.title()}
        except Exception as exc:
            _STATE["error"] = str(exc)
            _shot(page)
            return {"ok": False, "error": str(exc)[:500]}


def wait(seconds: float) -> dict[str, Any]:
    seconds = max(0.2, min(seconds, 15))
    time.sleep(seconds)
    with _LOCK:
        page = _STATE.get("page")
        if page and not page.is_closed():
            _shot(page)
            return {"ok": True, "url": page.url, "title": page.title()}
        return {"ok": True, "url": _STATE["url"], "title": _STATE["title"]}


def go_back() -> dict[str, Any]:
    with _LOCK:
        page = _STATE.get("page")
        if not page or page.is_closed():
            return {"ok": False, "error": "no open page"}
        try:
            page.go_back(timeout=10_000)
            _STATE.update(url=page.url, title=page.title(), last_action="back")
            _shot(page)
            return {"ok": True, "url": page.url, "title": page.title(),
                    "text": _visible_text(page)[:4000]}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:500]}


def close() -> dict[str, Any]:
    with _LOCK:
        try:
            if _STATE.get("browser"):
                _STATE["browser"].close()
            if _STATE.get("pw"):
                _STATE["pw"].stop()
        except Exception:
            pass
        _STATE.update(pw=None, browser=None, page=None, url="", title="",
                      last_action="closed", error="")
        return {"ok": True}
