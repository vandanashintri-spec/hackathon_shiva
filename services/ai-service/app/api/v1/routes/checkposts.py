from fastapi import APIRouter, Depends, HTTPException, status

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import CheckpostRead
from app.infrastructure.supabase_api import (
    SupabaseRequestError,
    raise_supabase_http_error,
    supabase_request,
)


router = APIRouter(prefix="/checkposts", tags=["checkposts"])


@router.get("", response_model=list[CheckpostRead])
async def list_checkposts(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[CheckpostRead]:
    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/checkposts",
            principal.access_token,
            params={
                "select": (
                    "id,code,name,is_active,"
                    "station:police_stations!checkposts_police_station_id_fkey(name,district)"
                ),
                "order": "name.asc",
                "limit": "500",
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "checkpost read")

    checkposts: list[CheckpostRead] = []
    for row in rows or []:
        station = row.get("station") or {}
        checkposts.append(
            CheckpostRead(
                id=row["id"],
                code=row["code"],
                name=row["name"],
                station=station.get("name"),
                district=station.get("district"),
                status="Active" if row.get("is_active") else "Inactive",
            )
        )
    return checkposts
