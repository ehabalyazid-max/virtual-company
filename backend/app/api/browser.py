"""Browser API: live view of the agent's headless browser (screen live)."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from app.db import get_db
from app.security import CurrentUser, RequireManager
from sqlalchemy.orm import Session

router = APIRouter(prefix="/api/browser", tags=["browser"])


@router.get("/status")
def status(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    from app.services import browser as B
    return B.status()


@router.get("/screenshot")
def screenshot(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    """Latest browser frame as PNG (frontend polls this for the live view)."""
    from app.services import browser as B
    import base64
    b64 = B.screenshot_b64()
    if not b64:
        raise HTTPException(status_code=404, detail="No screenshot yet")
    return Response(content=base64.b64decode(b64), media_type="image/png")


@router.post("/install")
def install(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    """Synchronously ensure Chromium is installed (serverless background
    threads get frozen after the response — install must run inside a request)."""
    import os
    import subprocess
    from pathlib import Path as _P
    from app.services import browser as B
    err = B.ensure_browser(timeout=260)
    # diagnostics: where does the space go, and is the app dir writable?
    diag: dict[str, object] = {}
    try:
        st = os.statvfs("/tmp")
        diag["tmp_free_mb"] = int(st.f_bavail * st.f_frsize / 2**20)
        r = subprocess.run(["du", "-sh", *[str(x) for x in _P("/tmp").iterdir()]],
                           capture_output=True, text=True, timeout=30)
        diag["tmp_usage"] = (r.stdout or r.stderr).strip()[:900]
        r2 = subprocess.run(
            ["du", "-h", "--max-depth=1",
             str(next(_P("/tmp/_vc_deps/lib").glob("python*/site-packages")))],
            capture_output=True, text=True, timeout=120)
        def _mb(l):
            v = l.split("\t")[0].strip(); u = v[-1]
            try: n = float(v[:-1])
            except ValueError: return 0.0
            return n * {"G": 1024.0, "M": 1.0, "K": 0.001}.get(u, 0.0)
        lines = sorted((l for l in (r2.stdout or "").splitlines() if "\t" in l),
                       key=_mb, reverse=True)
        diag["deps_top"] = "\n".join(lines[:18])
    except Exception as e:
        diag["tmp_err"] = str(e)
    try:
        probe = _P(__file__).parent / ".write_probe"
        probe.write_text("x")
        probe.unlink()
        st2 = os.statvfs(_P(__file__).parent)
        diag["app_dir_writable"] = True
        diag["app_fs_free_mb"] = int(st2.f_bavail * st2.f_frsize / 2**20)
    except Exception as e:
        diag["app_dir_writable"] = False
        diag["app_err"] = str(e)
    return {"ok": not err, "error": err, "diag": diag, **B.status()}


@router.post("/close")
def close(user: RequireManager, db: Annotated[Session, Depends(get_db)]):
    from app.services import browser as B
    return B.close()
