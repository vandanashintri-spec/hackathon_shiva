from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import (
    VehicleInspectionCreate,
    VehicleInspectionCreated,
    VehicleInspectionHistory,
    VehicleInspectionRecord,
)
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


@router.get("/summary")
async def inspection_summary(principal: AuthenticatedPrincipal = Depends(get_current_principal)):
    counts = {"total": 0, "under_review": 0, "referred": 0, "completed": 0, "draft": 0, "submitted": 0}
    offset = 0
    try:
        while True:
            rows = await supabase_request(
                "GET", "/rest/v1/inspections", principal.access_token,
                params={"select": "id,status", "order": "id.asc", "limit": "500", "offset": str(offset)},
            )
            if not rows:
                break
            counts["total"] += len(rows)
            for row in rows:
                state = row.get("status")
                if state in counts and state != "total":
                    counts[state] += 1
            offset += len(rows)
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "inspection summary")
    return counts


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
        if error.status_code == 404:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The inspection workflow is unavailable in the connected database. Verify the project migrations before retrying.",
            ) from None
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


@router.post("/history/by-registration", response_model=VehicleInspectionHistory, status_code=status.HTTP_200_OK)
async def get_vehicle_inspection_history_by_registration(
    payload: dict[str, str],  # {"registration_number": "KA-14-AB-1234"}
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> VehicleInspectionHistory:
    """Get inspection history for a vehicle by registration number."""
    _require_officer(principal)
    registration_number = payload.get("registration_number", "").strip()
    if not registration_number:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Registration number is required.",
        )

    try:
        rows = await supabase_request(
            "POST",
            "/rest/v1/rpc/get_vehicle_inspection_history",
            principal.access_token,
            json_body={"p_registration_number": registration_number.upper()},
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "vehicle inspection history")

    if not rows:
        return VehicleInspectionHistory(registration_number=registration_number)

    # Parse the records and compute summary
    records: list[VehicleInspectionRecord] = []
    seen_checkposts: set[str] = set()
    total_inspections = 0
    most_recent_date: datetime | None = None
    latest_result: str | None = None

    for row in rows:
        total_inspections += 1
        cp = row.get("checkpost", {}) or {}
        checkpost_code = cp.get("code")
        if checkpost_code:
            seen_checkposts.add(checkpost_code)

        inspection_date = row.get("inspection_date")
        if inspection_date and (most_recent_date is None or inspection_date > most_recent_date):
            most_recent_date = inspection_date

        result = row.get("inspection_result")
        if result and (latest_result is None):
            latest_result = result

        records.append(
            VehicleInspectionRecord(
                inspection_id=row.get("inspection_id"),
                reference_number=row.get("reference_number", ""),
                status=row.get("status", ""),
                inspection_date=inspection_date,
                checkpost_name=row.get("checkpost_name", ""),
                checkpost_code=checkpost_code,
                checkpost_district=row.get("checkpost_district"),
                officer_name=row.get("officer_name", ""),
                officer_badge_reference=row.get("officer_badge_reference"),
                inspection_result=row.get("inspection_result"),
                officer_remarks=row.get("officer_remarks"),
                suspicious_classification=row.get("suspicious_classification"),
                reinspection_instructions=row.get("reinspection_instructions"),
                submission_status=row.get("submission_status", ""),
                created_at=row.get("created_at"),
                vehicle_make=row.get("vehicle_make"),
                vehicle_model=row.get("vehicle_model"),
                vehicle_category=row.get("vehicle_category"),
                location_source=row.get("location_source"),
            )
        )

    # Compute vehicle make/model/category from records
    vehicle_make = records[0].vehicle_make if records else None
    vehicle_model = records[0].vehicle_model if records else None
    vehicle_category = records[0].vehicle_category if records else None

    unique_checkposts = len(seen_checkposts)

    return VehicleInspectionHistory(
        registration_number=registration_number,
        vehicle_make=vehicle_make,
        vehicle_model=vehicle_model,
        vehicle_category=vehicle_category,
        total_inspections=total_inspections,
        unique_checkposts=unique_checkposts,
        most_recent_inspection_date=most_recent_date,
        latest_inspection_result=latest_result,
        records=records,
    )
