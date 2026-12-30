import re
import struct
from uuid import UUID
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.core import settings
from app.infrastructure.supabase_api import (
    SupabaseRequestError, raise_supabase_http_error, supabase_request, supabase_headers,
)

router = APIRouter(prefix="/evidence-repository", tags=["evidence repository"])

def coordinates(value):
    if isinstance(value, dict) and value.get("type") == "Point":
        lon, lat, *_ = value["coordinates"]
        return {"latitude": lat, "longitude": lon}
    if isinstance(value, str):
        point = re.search(r"POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)", value, re.I)
        if point:
            return {"latitude": float(point[2]), "longitude": float(point[1])}
        try:
            raw = bytes.fromhex(value)
            endian = "<" if raw[0] == 1 else ">"
            kind = struct.unpack_from(endian + "I", raw, 1)[0]
            if kind & 0xff != 1:
                return None
            offset = 9 if kind & 0x20000000 else 5
            lon, lat = struct.unpack_from(endian + "dd", raw, offset)
            return {"latitude": lat, "longitude": lon}
        except (ValueError, IndexError, struct.error):
            pass
    return None

SELECT = (
    "*,inspection:inspections!evidence_metadata_inspection_id_fkey(reference_number,"
    "vehicle:vehicles!inspections_vehicle_id_fkey(registration_number),"
    "checkpost:checkposts!inspections_checkpost_id_fkey(code,name)),"
    "incident:incidents!evidence_metadata_incident_id_fkey(reference_number),"
    "captured_by_profile:profiles!evidence_metadata_captured_by_fkey(display_name)"
)

@router.get("")
async def list_evidence(limit: int = Query(default=200, ge=1, le=500), offset: int = Query(default=0, ge=0),
                        principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    try:
        rows = await supabase_request("GET", "/rest/v1/evidence_metadata", principal.access_token,
            params={"select": SELECT, "order": "created_at.desc", "limit": str(limit), "offset": str(offset)})
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "evidence repository")
    return [{**row, "location": coordinates(row.get("coordinates"))} for row in rows or []]

@router.get("/{evidence_id}/content")
async def evidence_content(evidence_id: UUID, principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    try:
        rows = await supabase_request("GET", "/rest/v1/evidence_metadata", principal.access_token,
            params={"select": "storage_bucket,storage_object_path,mime_type", "id": f"eq.{evidence_id}", "limit": "1"})
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "evidence metadata")
    if not rows:
        raise HTTPException(404, "Evidence not found.")
    row = rows[0]
    bucket = quote(row["storage_bucket"], safe="")
    path = quote(row["storage_object_path"], safe="/")
    url = f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/authenticated/{bucket}/{path}"
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            result = await client.get(url, headers=supabase_headers(principal.access_token))
        if result.status_code != 200:
            raise HTTPException(502, "Evidence file could not be loaded.")
    except httpx.HTTPError:
        raise HTTPException(502, "Evidence file could not be loaded.") from None
    return Response(content=result.content, media_type=row["mime_type"])
