from fastapi import APIRouter, Depends, HTTPException, status

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import CheckpostRead
from app.infrastructure.supabase_api import (
    SupabaseRequestError,
    raise_supabase_http_error,
    supabase_request,
)


import struct

def point_coordinates(value):
    try:
        if isinstance(value,dict):
            lng,lat=value["coordinates"][:2]
        elif isinstance(value,str):
            raw=bytes.fromhex(value.removeprefix("\\x"))
            endian="<" if raw[0]==1 else ">"
            kind=struct.unpack_from(endian+"I",raw,1)[0]
            if kind & 0xFF != 1:
                return None,None
            offset=9 if kind & 0x20000000 else 5
            lng,lat=struct.unpack_from(endian+"dd",raw,offset)
        else:
            return None,None
        return (lat,lng) if -90<=lat<=90 and -180<=lng<=180 else (None,None)
    except (ValueError,KeyError,TypeError,struct.error,IndexError):
        return None,None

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
                    "id,code,name,is_active,location,"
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
        lat,lng=point_coordinates(row.get("location"))
        checkposts.append(
            CheckpostRead(
                id=row["id"],
                code=row["code"],
                lat=lat,lng=lng,
                name=row["name"],
                station=station.get("name"),
                district=station.get("district"),
                status="Active" if row.get("is_active") else "Inactive",
            )
        )
    return checkposts


from uuid import UUID
from pydantic import BaseModel, Field

class CheckpostCreate(BaseModel):
    code: str = Field(min_length=1,max_length=40)
    name: str = Field(min_length=1,max_length=160)
    police_station_id: UUID
    latitude: float = Field(ge=-90,le=90)
    longitude: float = Field(ge=-180,le=180)

def require_checkpost_admin(principal):
    if "admin" not in principal.role_codes:
        raise HTTPException(status_code=403,detail="An administrator can manage check posts.")

@router.get("/stations")
async def list_stations(principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    try:
        return await supabase_request("GET","/rest/v1/police_stations",principal.access_token,
            params={"select":"id,name,district","is_active":"eq.true","order":"name.asc","limit":"500"}) or []
    except SupabaseRequestError as error:
        raise_supabase_http_error(error,"police station read")

@router.post("",status_code=201)
async def create_checkpost(body: CheckpostCreate, principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    require_checkpost_admin(principal)
    if not body.code.strip() or not body.name.strip():
        raise HTTPException(status_code=400,detail="Enter a check post name and reference.")
    try:
        rows=await supabase_request("POST","/rest/v1/checkposts",principal.access_token,
            prefer="return=representation",json_body={
                "code":body.code.strip().upper(),"name":body.name.strip(),
                "police_station_id":str(body.police_station_id),
                "location":f"SRID=4326;POINT({body.longitude} {body.latitude})","is_active":True})
    except SupabaseRequestError as error:
        raise_supabase_http_error(error,"check post creation")
    if not rows:
        raise HTTPException(status_code=502,detail="Check post creation returned no record.")
    return {"id":rows[0]["id"]}

@router.delete("/{checkpost_id}")
async def archive_checkpost(checkpost_id: UUID, principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    require_checkpost_admin(principal)
    try:
        rows=await supabase_request("PATCH","/rest/v1/checkposts",principal.access_token,
            params={"id":f"eq.{checkpost_id}","is_active":"eq.true"},
            prefer="return=representation",json_body={"is_active":False})
    except SupabaseRequestError as error:
        raise_supabase_http_error(error,"check post removal")
    if not rows:
        raise HTTPException(status_code=404,detail="Active check post was not found.")
    return {"removed":True}

