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

# Browser binaries live OUTSIDE the deploy bundle: on Vercel they are fetched
# into /tmp on first use (cold start) — keeps the function under size limits.
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/tmp/pw-browsers")

# Vercel's runtime lacks libatomic.so.1 (needed by Playwright's bundled node)
# — ship it with the app and expose it to every child process.
_VC_LIBS = Path(__file__).resolve().parents[2] / "vc_libs"  # backend/vc_libs
if _VC_LIBS.is_dir():
    os.environ["LD_LIBRARY_PATH"] = (
        f"{_VC_LIBS}{os.pathsep}{os.environ.get('LD_LIBRARY_PATH', '')}".rstrip(os.pathsep)
    )

SHOT_DIR = Path(os.environ.get("BROWSER_SHOT_DIR", "/tmp/vc_browser"))
SHOT_PATH = SHOT_DIR / "live.png"
_LOCK = threading.RLock()
_STATE: dict[str, Any] = {"pw": None, "browser": None, "page": None,
                          "url": "", "title": "", "error": "", "shots": 0,
                          "last_action": ""}
_INSTALL_LOCK = threading.Lock()
_INSTALL: dict[str, Any] = {"done": False, "installing": False, "error": ""}


def ensure_browser(timeout: int = 280) -> str:
    """Install Chromium into PLAYWRIGHT_BROWSERS_PATH on first use (no-op if
    already present). Returns "" when ready, Arabic error message otherwise."""
    if _INSTALL["done"]:
        return ""
    with _INSTALL_LOCK:
        if _INSTALL["done"]:
            return ""
        if _INSTALL["error"] and not _INSTALL["installing"]:
            return _INSTALL["error"]
        _INSTALL["installing"] = True
        try:
            # already downloaded? (full chromium OR the lighter headless shell)
            bdir = Path(os.environ.get("PLAYWRIGHT_BROWSERS_PATH",
                                       "/tmp/pw-browsers"))
            if bdir.exists() and any(bdir.glob("chromium*")):
                _INSTALL.update(done=True, installing=False, error="")
                return ""
        except Exception:
            pass
        try:
            import shutil
            import subprocess
            import sys
            # clear leftovers from previously failed installs (warm instances
            # keep their /tmp — partial archives fill the disk fast)
            bdir = Path(os.environ.get("PLAYWRIGHT_BROWSERS_PATH",
                                       "/tmp/pw-browsers"))
            try:
                if bdir.exists():
                    shutil.rmtree(bdir, ignore_errors=True)
                for tmp in Path("/tmp").glob("playwright*"):
                    shutil.rmtree(tmp, ignore_errors=True) if tmp.is_dir() else tmp.unlink(missing_ok=True)
            except Exception:
                pass
            def _free_mb() -> int:
                st = os.statvfs("/tmp")
                return int(st.f_bavail * st.f_frsize / (1024 * 1024))
            env = dict(os.environ)
            # make sure the child python sees the same site-packages as we do
            try:
                import playwright as _pwm
                _sp = str(Path(_pwm.__file__).resolve().parent.parent)
                env["PYTHONPATH"] = os.pathsep.join(
                    [x for x in [_sp, env.get("PYTHONPATH", "")] if x])
            except Exception:
                pass
            # --only-shell: download just chromium-headless-shell (≈110 MB)
            # instead of full Chromium — the function disk is tight (ENOSPC).
            r = subprocess.run(
                [sys.executable, "-m", "playwright", "install",
                 "chromium", "--only-shell"],
                env=env, capture_output=True, text=True,
                timeout=timeout,
            )
            if r.returncode != 0:
                msg = (r.stderr or r.stdout or "").strip()[-300:]
                _INSTALL.update(
                    installing=False,
                    error=f"فشل تثبيت المتصفح (مساحة حرة في /tmp: "
                          f"{_free_mb()}MB): {msg}",
                )
                return _INSTALL["error"]
            _INSTALL.update(done=True, installing=False, error="")
            return ""
        except Exception as exc:
            _INSTALL.update(installing=False, error=f"خطأ تثبيت المتصفح: {exc}")
            return _INSTALL["error"]


def _ensure_page():
    """Lazily start Chromium + return the shared page (inside lock)."""
    if _STATE["page"] is not None and not _STATE["page"].is_closed():
        return _STATE["page"]
    err = ensure_browser()
    if err:
        raise RuntimeError(err)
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
    # probing status kicks off a background install (the frontend polls it
    # while the live panel is open → browser ready before the first order)
    if not _INSTALL["done"] and not _INSTALL["installing"]:
        threading.Thread(target=ensure_browser, daemon=True).start()
    with _LOCK:
        page = _STATE.get("page")
        open_ = bool(page and not page.is_closed())
        return {
            "available": _playwright_available(),
            "installing": bool(_INSTALL["installing"] and not _INSTALL["done"]),
            "open": open_,
            "url": _STATE["url"],
            "title": _STATE["title"],
            "last_action": _STATE["last_action"],
            "shots": _STATE["shots"],
            "error": _STATE["error"] or _INSTALL["error"],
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
