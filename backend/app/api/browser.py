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
    from app.services import browser as B
    err = B.ensure_browser(timeout=260)
    return {"ok": not err, "error": err, **B.status()}


@router.post("/close")
def close(user: RequireManager, db: Annotated[Session, Depends(get_db)]):
    from app.services import browser as B
    return B.close()
