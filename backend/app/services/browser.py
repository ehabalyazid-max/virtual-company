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
# Vercel's HOME is read-only — chromium + the playwright node driver both try
# to write under ~/ (crashpad, config) and fail with EACCES. Point it to /tmp.
for _k, _v in (("HOME", "/tmp/pw-home"),
               ("XDG_CONFIG_HOME", "/tmp/pw-home/.config"),
               ("XDG_CACHE_HOME", "/tmp/pw-home/.cache"),
               ("XDG_DATA_HOME", "/tmp/pw-home/.local/share")):
    os.environ.setdefault(_k, _v)
Path("/tmp/pw-home").mkdir(parents=True, exist_ok=True)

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

# Playwright's Sync API refuses to run on a thread that has a running asyncio
# loop (serverless runtimes sometimes call us from one). All playwright work is
# therefore marshalled onto OUR dedicated worker thread, which never has a loop.
import queue as _queue

_PW_Q: "_queue.Queue | None" = None
_PW_THREAD: threading.Thread | None = None


def _pw_worker() -> None:
    while True:
        job = _PW_Q.get()
        if job is None:
            return
        fn, args, kwargs, ev, out = job
        try:
            out["v"] = fn(*args, **kwargs)
        except Exception as exc:  # noqa: BLE001 — surfaced to the caller
            out["e"] = exc
        finally:
            ev.set()


def _pw_exec(fn, *args, timeout: float = 300.0, **kwargs):
    """Run fn on the dedicated playwright thread and return its result."""
    global _PW_Q, _PW_THREAD
    if _PW_THREAD is None:
        _PW_Q = _queue.Queue()
        _PW_THREAD = threading.Thread(target=_pw_worker, name="pw-worker",
                                      daemon=True)
        _PW_THREAD.start()
    ev = threading.Event()
    out: dict[str, Any] = {}
    _PW_Q.put((fn, args, kwargs, ev, out))
    if not ev.wait(timeout):
        raise TimeoutError("browser operation timed out")
    if "e" in out:
        raise out["e"]
    return out["v"]


def _prune_site_packages() -> int:
    """Delete packages/files we don't need at runtime to free /tmp space
    (Vercel gives the function ~512MB total, deps take ~300MB). Returns MB freed."""
    import shutil
    freed = 0
    prune_names = {
        "zstandard", "uvloop", "langsmith", "xxhash", "pygments",  # greenlet kept: playwright sync needs it
        "pytest", "_pytest", "pluggy", "iniconfig", "ruff", "coverage",
        "langgraph", "langchain_core", "langchain_openai", "langchain",
        "httptools", "watchfiles", "tokenizers", "tqdm",
    }
    for sp in Path("/tmp/_vc_deps/lib").glob("python*/site-packages"):
        for name in prune_names:
            d = sp / name
            if d.exists():
                try:
                    freed += sum(f.stat().st_size for f in d.rglob("*") if f.is_file())
                    shutil.rmtree(d, ignore_errors=True)
                except Exception:
                    pass
        # bytecode caches
        for pyc in list(sp.rglob("__pycache__")):
            try:
                freed += sum(f.stat().st_size for f in pyc.rglob("*") if f.is_file())
                shutil.rmtree(pyc, ignore_errors=True)
            except Exception:
                pass
        # playwright ships an ffmpeg build we never use (no video recording)
        drv = sp / "playwright" / "driver"
        if drv.is_dir():
            for f in drv.glob("ffmpeg*"):
                try:
                    freed += f.stat().st_size if f.is_file() else sum(
                        x.stat().st_size for x in f.rglob("*") if x.is_file())
                    shutil.rmtree(f, ignore_errors=True) if f.is_dir() else f.unlink()
                except Exception:
                    pass
    return freed // (1024 * 1024)


class _ByteStream:
    """Buffered exact-reader over a urllib response (sequential zip parsing)."""

    def __init__(self, resp, chunk: int = 1 << 20):
        self._r = resp
        self._b = bytearray()
        self._i = 0
        self._chunk = chunk

    def _fill(self, n: int) -> None:
        while len(self._b) - self._i < n:
            c = self._r.read(self._chunk)
            if not c:
                raise EOFError("zip stream ended unexpectedly")
            self._b += c
            if self._i > (1 << 22):
                del self._b[: self._i]
                self._i = 0

    def exact(self, n: int) -> bytes:
        self._fill(n)
        out = bytes(self._b[self._i:self._i + n])
        self._i += n
        return out

    def skip(self, n: int) -> None:
        while n > 0:
            self._fill(1)
            k = min(n, len(self._b) - self._i)
            self._i += k
            n -= k


def _stream_install(url: str, dest: Path, deadline: float) -> None:
    """Download a browser zip AND extract it in one pass — the archive itself
    is never stored (zip114MB + files261MB would not fit Vercel's /tmp)."""
    import struct
    import urllib.request
    import zlib

    dest.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    resp = urllib.request.urlopen(req, timeout=90)
    rs = _ByteStream(resp)
    files = 0
    while True:
        if time.time() > deadline:
            raise TimeoutError("browser download exceeded time budget")
        sig = rs.exact(4)
        # central-directory records mean every local entry is already extracted
        if sig in (b"PK\x05\x06", b"PK\x01\x02"):
            break
        if sig != b"PK\x03\x04":
            raise RuntimeError(f"unexpected zip signature {sig!r}")
        (ver, flags, method, _mt, _md, crc, cs, us, nlen, elen) = struct.unpack(
            "<HHHHHIIIHH", rs.exact(26))
        if flags & 0x8:
            raise RuntimeError("zip uses data descriptors — unsupported")
        name = rs.exact(nlen).decode("utf-8", "replace")
        rs.skip(elen)
        if name.endswith("/"):
            (dest / name).mkdir(parents=True, exist_ok=True)
            continue
        target = dest / name
        target.parent.mkdir(parents=True, exist_ok=True)
        running_crc = 0
        with open(target, "wb") as out:
            if method == 0:                       # stored
                remain = cs
                while remain:
                    if time.time() > deadline:
                        raise TimeoutError("browser download exceeded time budget")
                    chunk = rs.exact(min(remain, 1 << 20))
                    out.write(chunk)
                    running_crc = zlib.crc32(chunk, running_crc)
                    remain -= len(chunk)
            elif method == 8:                     # deflate
                dec = zlib.decompressobj(-15)
                remain = cs
                while remain:
                    if time.time() > deadline:
                        raise TimeoutError("browser download exceeded time budget")
                    chunk = rs.exact(min(remain, 1 << 20))
                    remain -= len(chunk)
                    data = dec.decompress(chunk)
                    out.write(data)
                    running_crc = zlib.crc32(data, running_crc)
                tail = dec.flush()
                out.write(tail)
                running_crc = zlib.crc32(tail, running_crc)
            else:
                raise RuntimeError(f"unsupported zip method {method}")
        if crc and running_crc != crc:
            raise RuntimeError(f"crc mismatch for {name}")
        files += 1
        if time.time() > deadline:
            raise TimeoutError("browser download exceeded time budget")
    # zip extraction via plain file writes drops the unix execute bit —
    # restore it everywhere (chromium + bundled .so files need +x → EACCES otherwise)
    for f in dest.rglob("*"):
        try:
            if f.is_file():
                f.chmod(f.stat().st_mode | 0o111)
            else:
                f.chmod(f.stat().st_mode | 0o755)
        except Exception:
            pass
    # markers playwright expects (skip re-validation on every cold start)
    (dest / "INSTALLATION_COMPLETE").write_text("")
    (dest / "DEPENDENCIES_VALIDATED").write_text("")
    if files < 5:
        raise RuntimeError(f"zip extracted only {files} files — refusing")


def ensure_browser(timeout: int = 280) -> str:
    """Install Chromium headless shell into PLAYWRIGHT_BROWSERS_PATH on first
    use. Space-safe for Vercel: prunes unused deps, then streams the zip
    straight to disk files (never stores the archive). Returns "" when ready."""
    if _INSTALL["done"]:
        return ""
    with _INSTALL_LOCK:
        if _INSTALL["done"]:
            return ""
        if _INSTALL["error"] and not _INSTALL["installing"]:
            return _INSTALL["error"]
        _INSTALL["installing"] = True
        deadline = time.time() + timeout
        try:
            # 1) already downloaded? (full chromium OR the lighter shell)
            bdir = Path(os.environ.get("PLAYWRIGHT_BROWSERS_PATH",
                                       "/tmp/pw-browsers"))
            if bdir.exists() and any(bdir.glob("chromium*")):
                _INSTALL.update(done=True, installing=False, error="")
                return ""
            # 2) free space: drop runtime packages we don't need
            freed = _prune_site_packages()
            _last_prune = freed  # noqa: F841 (diagnostics only)
            # 3) ask playwright where the shell goes and where to fetch it
            import subprocess
            import sys
            env = dict(os.environ)
            try:
                import playwright as _pwm
                _sp = str(Path(_pwm.__file__).resolve().parent.parent)
                env["PYTHONPATH"] = os.pathsep.join(
                    [x for x in [_sp, env.get("PYTHONPATH", "")] if x])
            except Exception:
                pass
            r = subprocess.run(
                [sys.executable, "-m", "playwright", "install",
                 "chromium", "--only-shell", "--dry-run"],
                env=env, capture_output=True, text=True, timeout=60,
            )
            out = (r.stdout or "") + "\n" + (r.stderr or "")
            # section-aware parse: only the "Chrome Headless Shell" block —
            # the FFmpeg block also prints "Download url:" and must be ignored
            loc = url = None
            section = ""
            for line in out.splitlines():
                s = line.strip()
                if s.startswith("Chrome Headless Shell"):
                    section = "shell"
                elif s.startswith("FFmpeg"):
                    section = "ffmpeg"
                elif "Install location:" in s and section == "shell":
                    loc = s.split(":", 1)[1].strip()
                elif "Download url:" in s and section == "shell":
                    url = s.split(":", 1)[1].strip()
            # fallback heuristics if labels drift between playwright versions
            if not url:
                for line in out.splitlines():
                    if ".zip" in line and "shell" in line and "http" in line:
                        url = line.split("http", 1)[1]
                        url = "http" + url
                        break
            if not loc:
                for line in out.splitlines():
                    if "chromium_headless_shell" in line and "/" in line:
                        loc = line.split(":", 1)[-1].strip()
                        break
            if not loc or not url or "ffmpeg" in url:
                _INSTALL.update(
                    installing=False,
                    error=f"تعذّر تحديد رابط المتصفح: {out.strip()[-500:]}")
                return _INSTALL["error"]
            dest = Path(loc)
            # 4) clean leftovers from failed attempts, then stream-install
            import shutil
            if dest.exists():
                shutil.rmtree(dest, ignore_errors=True)
            for tmp in Path("/tmp").glob("playwright*"):
                shutil.rmtree(tmp, ignore_errors=True) if tmp.is_dir() \
                    else tmp.unlink(missing_ok=True)
            _stream_install(url, dest, deadline)
            # 5) sanity: the executable playwright will launch must exist
            exe = dest / "chrome-headless-shell-linux64" / "chrome-headless-shell"
            if not exe.exists():
                cands = list(dest.rglob("chrome-headless-shell"))
                if not cands:
                    raise RuntimeError("installed but executable not found")
                exe = cands[0]
            # shared-library closure: surface every missing .so at install time
            try:
                import subprocess as _sp
                ldd = _sp.run(["ldd", str(exe)], capture_output=True,
                              text=True, timeout=30).stdout
                lack = [ln.split()[0] for ln in ldd.splitlines()
                        if "not found" in ln]
                if lack:
                    raise RuntimeError(
                        "missing shared libraries: " + ", ".join(lack))
            except RuntimeError:
                raise
            except Exception:
                pass  # ldd unavailable — non fatal
            _INSTALL.update(done=True, installing=False, error="")
            return ""
        except Exception as exc:
            st = os.statvfs("/tmp")
            free_mb = int(st.f_bavail * st.f_frsize / 2**20)
            usage = ""
            try:
                import subprocess as _sp
                rr = _sp.run(["du", "-sh", *[str(x) for x in Path("/tmp").iterdir()]],
                             capture_output=True, text=True, timeout=30)
                usage = (rr.stdout or "").strip().replace("\n", " | ")[:400]
            except Exception:
                pass
            _INSTALL.update(
                installing=False,
                error=f"خطأ تثبيت المتصفح (حرة {free_mb}MB | {usage}): {exc}")
            return _INSTALL["error"]


def _ensure_page():
    """Lazily start Chromium + return the shared page (inside lock).
    Every step records its own error and cleans up on failure so a broken
    attempt never leaks a half-started playwright loop on this thread."""
    if _STATE["page"] is not None and not _STATE["page"].is_closed():
        return _STATE["page"]
    err = ensure_browser()
    if err:
        raise RuntimeError(err)
    from playwright.sync_api import sync_playwright
    pw = None
    browser = None
    step = "start"
    try:
        pw = sync_playwright().start()
        step = "launch"
        browser = pw.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
                  "--disable-gpu-sandbox", "--no-zygote"],
        )
        step = "context"
        ctx = browser.new_context(
            viewport={"width": 1440, "height": 900},
            locale="en-US",
            user_agent=("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                        "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"),
        )
        step = "page"
        page = ctx.new_page()
        _STATE.update(pw=pw, browser=browser, page=page, error="")
        return page
    except Exception as exc:
        _STATE["error"] = f"ensure[{step}]: {exc}"
        # full cleanup — a leaked running loop breaks every future attempt
        for obj in (browser, pw):
            try:
                if obj is not None:
                    obj.close() if hasattr(obj, "close") else obj.stop()
            except Exception:
                pass
        try:
            import asyncio
            loop = asyncio.get_event_loop_policy().get_event_loop()
            if loop is not None and not loop.is_closed():
                loop.close()
        except Exception:
            pass
        _STATE.update(pw=None, browser=None, page=None)
        raise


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
        # pure state read — never touches playwright objects from this thread
        return {
            "available": _playwright_available(),
            "installing": bool(_INSTALL["installing"] and not _INSTALL["done"]),
            "open": _STATE.get("page") is not None,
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


def _impl_open_url(url: str) -> dict[str, Any]:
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
            import threading as _th
            import traceback
            _STATE["error"] = (f"[thread={_th.current_thread().name}] "
                               + traceback.format_exc()[-700:])
            _STATE["last_action"] = f"open FAILED {url}"
            return {"ok": False, "error": str(exc)[:500]}


def _impl_read_page() -> dict[str, Any]:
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


def _impl_click(selector: str) -> dict[str, Any]:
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


def _impl_type_text(selector: str, text: str, submit: bool = False) -> dict[str, Any]:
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


def _impl_wait(seconds: float) -> dict[str, Any]:
    seconds = max(0.2, min(seconds, 15))
    time.sleep(seconds)
    with _LOCK:
        page = _STATE.get("page")
        if page and not page.is_closed():
            _shot(page)
            return {"ok": True, "url": page.url, "title": page.title()}
        return {"ok": True, "url": _STATE["url"], "title": _STATE["title"]}


def _impl_go_back() -> dict[str, Any]:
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


def _impl_close() -> dict[str, Any]:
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


# ── public API: every playwright call is marshalled to the dedicated worker
# thread (sync playwright must never run on a thread with an asyncio loop) ──
def open_url(url: str) -> dict[str, Any]:
    return _pw_exec(_impl_open_url, url)


def read_page() -> dict[str, Any]:
    return _pw_exec(_impl_read_page)


def click(selector: str) -> dict[str, Any]:
    return _pw_exec(_impl_click, selector)


def type_text(selector: str, text: str, submit: bool = False) -> dict[str, Any]:
    return _pw_exec(_impl_type_text, selector, text, submit)


def wait(seconds: float) -> dict[str, Any]:
    return _pw_exec(_impl_wait, seconds)


def go_back() -> dict[str, Any]:
    return _pw_exec(_impl_go_back)


def close() -> dict[str, Any]:
    return _pw_exec(_impl_close)
