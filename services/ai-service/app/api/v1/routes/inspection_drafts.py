"""Local persistent drafts for the CHECKSETU development backend."""
from contextlib import closing
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
from typing import Any, Literal
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal

router = APIRouter(prefix="/inspection-drafts", tags=["inspection drafts"])
DB = Path(__file__).resolve().parents[4] / ".local-data" / "inspection_drafts.sqlite3"

class DraftWrite(BaseModel):
    payload: dict[str, Any]
    version: int | None = Field(default=None, ge=1)
    status: Literal["draft", "completed"] = "draft"

def connect():
    DB.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB, timeout=15)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS inspection_drafts (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, payload TEXT NOT NULL,
        status TEXT NOT NULL, version INTEGER NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL)""")
    return db

def serialize(row):
    return {"id": row["id"], "payload": json.loads(row["payload"]),
            "status": row["status"], "version": row["version"],
            "created_at": row["created_at"], "updated_at": row["updated_at"]}

@router.get("")
def list_drafts(principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    with closing(connect()) as db:
        rows = db.execute("SELECT * FROM inspection_drafts WHERE owner = ? AND status = 'draft' ORDER BY updated_at DESC",
                          (str(principal.user_id),)).fetchall()
        return [serialize(row) for row in rows]

@router.post("", status_code=201)
def create_draft(body: DraftWrite, principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    if body.status != "draft":
        raise HTTPException(400, "New records must be drafts.")
    key = str(uuid4())
    now = datetime.now(timezone.utc).isoformat()
    with closing(connect()) as db, db:
        db.execute("INSERT INTO inspection_drafts VALUES (?, ?, ?, ?, ?, ?, ?)",
                   (key, str(principal.user_id), json.dumps(body.payload), "draft", 1, now, now))
        row = db.execute("SELECT * FROM inspection_drafts WHERE id = ?", (key,)).fetchone()
        return serialize(row)

@router.put("/{draft_id}")
def update_draft(draft_id: UUID, body: DraftWrite,
                 principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    if body.version is None:
        raise HTTPException(400, "Draft version is required.")
    now = datetime.now(timezone.utc).isoformat()
    with closing(connect()) as db, db:
        result = db.execute("""UPDATE inspection_drafts SET payload = ?, status = ?,
            version = version + 1, updated_at = ?
            WHERE id = ? AND owner = ? AND version = ? AND status = 'draft'""",
            (json.dumps(body.payload), body.status, now, str(draft_id), str(principal.user_id), body.version))
        if not result.rowcount:
            raise HTTPException(409, "Draft changed or is unavailable. Reload it before editing.")
        row = db.execute("SELECT * FROM inspection_drafts WHERE id = ? AND owner = ?",
                         (str(draft_id), str(principal.user_id))).fetchone()
        return serialize(row)

@router.delete("/{draft_id}", status_code=200)
def delete_draft(draft_id: UUID, principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    with closing(connect()) as db, db:
        result = db.execute("DELETE FROM inspection_drafts WHERE id = ? AND owner = ? AND status = 'draft'",
                            (str(draft_id), str(principal.user_id)))
        if not result.rowcount:
            raise HTTPException(404, "Draft not found.")
    return {"deleted": True}
