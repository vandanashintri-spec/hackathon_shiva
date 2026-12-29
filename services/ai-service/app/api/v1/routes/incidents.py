from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import IncidentCreate, IncidentCreated, IncidentRead
from app.infrastructure.supabase_api import (
    SupabaseRequestError,
    raise_supabase_http_error,
    supabase_request,
)


router = APIRouter(prefix="/incidents", tags=["incidents"])


@router.get("", response_model=list[IncidentRead])
async def list_incidents(
    limit: int = Query(default=100, ge=1, le=500),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[IncidentRead]:
    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/incidents",
            principal.access_token,
            params={
                "select": (
                    "id,reference_number,status,incident_type,severity,summary,checkpost_id,"
                    "inspection_id,occurred_at,created_at,"
                    "checkpost:checkposts!incidents_checkpost_id_fkey(code,name),"
                    "inspection:inspections!incidents_inspection_id_fkey(reference_number)"
                ),
                "order": "created_at.desc",
                "limit": str(limit),
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "incident list")
    return [IncidentRead.model_validate(row) for row in rows or []]


@router.post("", response_model=IncidentCreated, status_code=status.HTTP_201_CREATED)
async def report_incident(
    payload: IncidentCreate,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> IncidentCreated:
    if payload.inspection_id:
        try:
            linked_inspections = await supabase_request(
                "GET",
                "/rest/v1/inspections",
                principal.access_token,
                params={
                    "select": "id,checkpost_id",
                    "id": f"eq.{payload.inspection_id}",
                    "limit": "1",
                },
            )
        except SupabaseRequestError as error:
            raise_supabase_http_error(error, "linked inspection read")
        if not linked_inspections:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="The linked inspection was not found or is not visible.",
            )
        if linked_inspections[0]["checkpost_id"] != str(payload.checkpost_id):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The incident checkpost must match its linked inspection.",
            )

    incident_reference = (
        "INC-"
        + datetime.now(timezone.utc).strftime("%Y%m%d")
        + "-"
        + uuid4().hex[:8].upper()
    )
    body = {
        "reference_number": incident_reference,
        "inspection_id": str(payload.inspection_id) if payload.inspection_id else None,
        "checkpost_id": str(payload.checkpost_id),
        "reported_by": str(principal.user_id),
        "incident_type": payload.incident_type.strip(),
        "severity": payload.severity.strip() if payload.severity else None,
        "status": "reported",
        "summary": payload.summary.strip(),
        "occurred_at": payload.occurred_at.isoformat(),
    }
    try:
        result = await supabase_request(
            "POST",
            "/rest/v1/incidents",
            principal.access_token,
            json_body=body,
            prefer="return=representation",
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "incident report")
    if not result:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase returned no incident record.",
        )
    return IncidentCreated.model_validate(result[0])
