from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import VehicleInspectionCreate, VehicleInspectionCreated
from app.infrastructure.supabase_api import (
    SupabaseRequestError,
    raise_supabase_http_error,
    supabase_request,
)


router = APIRouter(prefix="/inspections", tags=["inspections"])

_INSPECTION_SELECT = (
    "id,reference_number,status,checkpost_id,vehicle_id,officer_id,"
    "inspection_started_at,inspection_completed_at,created_at,"
    "vehicle:vehicles!inspections_vehicle_id_fkey(registration_number),"
    "checkpost:checkposts!inspections_checkpost_id_fkey(code,name),"
    "officer:profiles!inspections_officer_id_fkey(display_name)"
)


@router.get("")
async def list_inspections(
    limit: int = Query(default=100, ge=1, le=500),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[dict[str, Any]]:
    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/inspections",
            principal.access_token,
            params={
                "select": _INSPECTION_SELECT,
                "order": "created_at.desc",
                "limit": str(limit),
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "inspection list")
    return rows or []


@router.post("", response_model=VehicleInspectionCreated, status_code=status.HTTP_201_CREATED)
async def create_inspection(
    payload: VehicleInspectionCreate,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> VehicleInspectionCreated:
    if "field_officer" not in principal.role_codes:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="An active Field Officer role is required to create inspections.",
        )
    try:
        child_data = payload.model_dump(mode="json")
        result = await supabase_request(
            "POST",
            "/rest/v1/rpc/create_vehicle_inspection_workflow",
            principal.access_token,
            json_body={
                "p_checkpost_id": str(payload.checkpost_id),
                "p_registration_number": payload.registration_number.strip().upper(),
                "p_vehicle_category": payload.vehicle_category.strip(),
                "p_make": payload.make.strip() if payload.make else None,
                "p_model": payload.model.strip() if payload.model else None,
                "p_model_year": payload.model_year,
                "p_color": payload.color.strip() if payload.color else None,
                "p_persons": child_data["persons"],
                "p_documents": child_data["documents"],
                "p_cash_findings": child_data["cash_findings"],
                "p_goods_findings": child_data["goods_findings"],
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "inspection creation")

    if not result:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase returned no inspection record.",
        )
    return VehicleInspectionCreated.model_validate(result[0])


@router.get("/{inspection_id}")
async def get_inspection(
    inspection_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/inspections",
            principal.access_token,
            params={
                "select": _INSPECTION_SELECT,
                "id": f"eq.{inspection_id}",
                "limit": "1",
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "inspection detail")
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Inspection was not found or is not visible to this account.",
        )
    return rows[0]
