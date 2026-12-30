from datetime import datetime, timedelta, timezone
import re

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.infrastructure.supabase_api import (
    SupabaseRequestError, raise_supabase_http_error, supabase_request,
)

router = APIRouter(prefix="/inspection-duplicates", tags=["inspection history"])

@router.get("")
async def recent_matches(
    registration: str = Query(min_length=5, max_length=32),
    hours: int = Query(default=24, ge=1, le=168),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    normalized = re.sub(r"[^A-Z0-9]", "", registration.upper())
    if len(normalized) < 5:
        raise HTTPException(422, "Enter a complete vehicle registration.")
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    # Allow spaces and separators in stored registration numbers.
    pattern = "%".join(normalized)
    try:
        rows = await supabase_request(
            "GET", "/rest/v1/inspections", principal.access_token,
            params={
                "select": "id,reference_number,status,created_at,inspection_started_at,vehicle:vehicles!inspections_vehicle_id_fkey!inner(registration_number),checkpost:checkposts!inspections_checkpost_id_fkey(name,code)",
                "vehicle.registration_number": f"ilike.{pattern}",
                "created_at": f"gte.{since.isoformat()}",
                "order": "created_at.desc", "limit": "100",
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "recent inspection lookup")
    return [
        row for row in rows or []
        if re.sub(r"[^A-Z0-9]", "", ((row.get("vehicle") or {}).get("registration_number") or "").upper()) == normalized
    ][:10]
