from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import (
    EmergencyAlertCreate,
    EmergencyAlertCreated,
    EmergencyAlertStatusUpdate,
)
from app.infrastructure.supabase_api import (
    SupabaseRequestError,
    raise_supabase_http_error,
    supabase_request,
)


router = APIRouter(prefix="/emergency-alerts", tags=["emergency assistance"])
DEFAULT_ALERT_MESSAGE = (
    "An officer at the checkpost has requested immediate assistance. "
    "Please review the alert and coordinate an appropriate response."
)


def _require_officer(principal: AuthenticatedPrincipal) -> None:
    if "field_officer" not in principal.role_codes:
        raise HTTPException(status_code=403, detail="An active Field Officer role is required to request emergency assistance.")


@router.get("/context")
async def emergency_context(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    _require_officer(principal)
    now = datetime.now(timezone.utc)
    try:
        profiles = await supabase_request(
            "GET", "/rest/v1/profiles", principal.access_token,
            params={"select": "id,display_name,badge_reference", "id": f"eq.{principal.user_id}", "limit": "1"},
        )
        assignments = await supabase_request(
            "GET", "/rest/v1/officer_assignments", principal.access_token,
            params={
                "select": "checkpost_id,valid_from,valid_until,is_active,checkpost:checkposts!officer_assignments_checkpost_id_fkey(id,code,name,is_active,station:police_stations!checkposts_police_station_id_fkey(id,code,name,district,is_active))",
                "profile_id": f"eq.{principal.user_id}",
                "is_active": "eq.true",
                "order": "valid_from.desc",
                "limit": "100",
            },
        )
        profile = (profiles or [None])[0]
        if profile is None:
            raise HTTPException(status_code=403, detail="An active officer profile is required.")
        active_assignments = []
        for assignment in assignments or []:
            starts = datetime.fromisoformat(assignment["valid_from"].replace("Z", "+00:00"))
            ends_value = assignment.get("valid_until")
            ends = datetime.fromisoformat(ends_value.replace("Z", "+00:00")) if ends_value else None
            checkpost = assignment.get("checkpost") or {}
            station = checkpost.get("station") or {}
            if starts <= now and (ends is None or ends > now) and checkpost.get("is_active") and station.get("is_active"):
                active_assignments.append({"id": checkpost.get("id"), "code": checkpost.get("code"), "name": checkpost.get("name"), "station": {"id": station.get("id"), "code": station.get("code"), "name": station.get("name"), "district": station.get("district")}})

        inspections = await supabase_request(
            "GET", "/rest/v1/inspections", principal.access_token,
            params={"select": "id,reference_number,checkpost_id", "officer_id": f"eq.{principal.user_id}", "status": "eq.draft", "order": "created_at.desc", "limit": "100"},
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "emergency context read")

    return {
        "officer": {"id": profile["id"], "name": profile["display_name"], "badge_id": profile.get("badge_reference")},
        "assigned_checkposts": active_assignments,
        "active_inspections": inspections or [],
        "delivery_mode": "demo_dashboard_polling",
        "real_world_dispatch_enabled": False,
    }


@router.post("", response_model=EmergencyAlertCreated, status_code=status.HTTP_201_CREATED)
async def create_emergency_alert(
    payload: EmergencyAlertCreate,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> EmergencyAlertCreated:
    _require_officer(principal)
    try:
        rows = await supabase_request(
            "POST", "/rest/v1/rpc/create_emergency_alert", principal.access_token,
            json_body={
                "p_client_request_id": str(payload.client_request_id),
                "p_checkpost_id": str(payload.checkpost_id),
                "p_inspection_id": str(payload.inspection_id) if payload.inspection_id else None,
                "p_latitude": payload.latitude,
                "p_longitude": payload.longitude,
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "emergency alert creation")
    if not rows:
        raise HTTPException(status_code=502, detail="Supabase did not confirm receipt of the emergency alert.")
    return EmergencyAlertCreated.model_validate(rows[0])


@router.get("")
async def list_emergency_alerts(
    limit: int = Query(default=100, ge=1, le=500),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[dict[str, Any]]:
    try:
        rows = await supabase_request(
            "GET", "/rest/v1/emergency_alerts", principal.access_token,
            params={
                "select": "id,reference_number,status,officer_id,checkpost_id,inspection_id,assigned_station_id,latitude,longitude,location_source,emergency_type,alert_message,created_at,received_at,acknowledged_at,dispatched_at,resolved_at,responded_by,officer:profiles!emergency_alerts_officer_id_fkey(display_name,badge_reference),checkpost:checkposts!emergency_alerts_checkpost_id_fkey(code,name),station:police_stations!emergency_alerts_assigned_station_id_fkey(code,name,district)",
                "order": "created_at.desc",
                "limit": str(limit),
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "emergency alert list")
    return rows or []


@router.patch("/{alert_id}")
async def update_emergency_response(
    alert_id: UUID,
    payload: EmergencyAlertStatusUpdate,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    if not principal.role_codes.intersection({"supervisor", "admin"}):
        raise HTTPException(status_code=403, detail="Only an authorized Supervisor or Admin can update an emergency response.")
    try:
        rows = await supabase_request(
            "PATCH", "/rest/v1/emergency_alerts", principal.access_token,
            params={"id": f"eq.{alert_id}", "select": "id,reference_number,status,acknowledged_at,dispatched_at,resolved_at,responded_by,updated_at"},
            json_body={"status": payload.status},
            prefer="return=representation",
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "emergency response update")
    if not rows:
        raise HTTPException(status_code=404, detail="Emergency alert was not found or is not authorized for this user.")
    return rows[0]
