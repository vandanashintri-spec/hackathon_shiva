from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from typing import Literal
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal

router = APIRouter(prefix="/photo-reviews", tags=["photo reviews"])
DB = Path(__file__).resolve().parents[4] / ".local-data" / "photo_reviews.sqlite3"

class PhotoReviewWrite(BaseModel):
    inspection_id: UUID
    evidence_id: UUID
    outcome: Literal["suspicious", "not_detected"]
    remarks: str = Field(default="", max_length=2000)

@router.post("", status_code=201)
def save_photo_review(body: PhotoReviewWrite,
                      principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    DB.parent.mkdir(parents=True, exist_ok=True)
    review_id = str(uuid4())
    created = datetime.now(timezone.utc).isoformat()
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS photo_reviews (
            id TEXT PRIMARY KEY, officer_id TEXT NOT NULL, inspection_id TEXT NOT NULL,
            evidence_id TEXT NOT NULL, outcome TEXT NOT NULL, remarks TEXT NOT NULL,
            created_at TEXT NOT NULL)""")
        db.execute("INSERT INTO photo_reviews VALUES (?, ?, ?, ?, ?, ?, ?)",
                   (review_id, str(principal.user_id), str(body.inspection_id),
                    str(body.evidence_id), body.outcome, body.remarks, created))
    return {"id": review_id, "outcome": body.outcome, "created_at": created}

@router.get("")
def list_photo_reviews(inspection_id: UUID,
                       principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    if not DB.exists():
        return []
    with closing(sqlite3.connect(DB)) as db:
        db.row_factory = sqlite3.Row
        rows = db.execute("""SELECT id, evidence_id, outcome, remarks, created_at
            FROM photo_reviews WHERE inspection_id = ? AND officer_id = ?
            ORDER BY created_at""", (str(inspection_id), str(principal.user_id))).fetchall()
        return [dict(row) for row in rows]

@router.get("/{review_id}/image")
async def get_review_image(review_id: UUID,
                           principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    from fastapi import HTTPException, Response
    from urllib.parse import quote
    import httpx
    from app.core import settings
    from app.infrastructure.supabase_api import (
        supabase_request, supabase_headers, SupabaseRequestError, raise_supabase_http_error,
    )
    if not DB.exists():
        raise HTTPException(404, "Photo review not found.")
    with closing(sqlite3.connect(DB)) as db:
        row = db.execute("""SELECT inspection_id, evidence_id FROM photo_reviews
            WHERE id = ? AND officer_id = ?""", (str(review_id), str(principal.user_id))).fetchone()
    if not row:
        raise HTTPException(404, "Photo review not found.")
    try:
        evidence = await supabase_request("GET", "/rest/v1/evidence_metadata", principal.access_token,
            params={"select":"storage_bucket,storage_object_path,mime_type",
                    "id":f"eq.{row[1]}", "inspection_id":f"eq.{row[0]}", "limit":"1"})
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "Photo metadata read")
    if not evidence or evidence[0]["mime_type"] not in ("image/jpeg", "image/png"):
        raise HTTPException(404, "Linked photo is unavailable.")
    item = evidence[0]
    bucket = quote(item["storage_bucket"], safe="")
    path = quote(item["storage_object_path"], safe="/")
    async with httpx.AsyncClient(timeout=45) as client:
        try:
            response = await client.get(
                f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/{bucket}/{path}",
                headers=supabase_headers(principal.access_token))
            response.raise_for_status()
        except httpx.HTTPError:
            raise HTTPException(502, "Could not load the linked photo.") from None
    return Response(response.content, media_type=item["mime_type"],
                    headers={"Cache-Control":"private, no-store"})
