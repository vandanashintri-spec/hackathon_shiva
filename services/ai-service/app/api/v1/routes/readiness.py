from __future__ import annotations

from datetime import date, datetime, timezone
from hashlib import sha256
from typing import Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.features.uploads import read_validated_upload
from app.infrastructure.supabase_api import SupabaseRequestError, raise_supabase_http_error, supabase_request


router = APIRouter(prefix="/readiness", tags=["polling-station readiness"])


class ChecklistItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    item_code: str = Field(min_length=1, max_length=80)
    item_label: str = Field(min_length=1, max_length=240)
    result: Literal["pass", "fail", "na"] | None = None
    remarks: str = Field(default="", max_length=2000)


class ReadinessDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")
    client_record_id: UUID
    polling_station_id: UUID
    inspection_type: Literal["security", "officer_deployment", "equipment_readiness", "vulnerability", "combined"]
    remarks: str = Field(default="", max_length=8000)
    offline_created_at: datetime | None = None
    checklist: list[ChecklistItem] = Field(default_factory=list, max_length=80)


class IssueCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    inspection_id: UUID
    polling_station_id: UUID
    description: str = Field(min_length=3, max_length=4000)
    severity: Literal["low", "medium", "high", "critical"]
    assigned_to: UUID | None = None
    due_date: date | None = None


class IssueUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["open", "in_progress", "resolved", "overdue"] | None = None
    assigned_to: UUID | None = None
    due_date: date | None = None


async def _rows(path: str, principal: AuthenticatedPrincipal, params: dict[str, str]) -> list[dict[str, Any]]:
    try:
        result = await supabase_request("GET", path, principal.access_token, params=params)
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "readiness data read")
    return result or []


@router.get("/stations")
async def list_polling_stations(
    q: str | None = Query(default=None, max_length=120),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[dict[str, Any]]:
    params = {"select": "id,code,name,address,district,zone,sector,latitude,longitude", "is_active": "eq.true", "order": "name.asc", "limit": "500"}
    if q and q.strip():
        safe = q.strip().replace(",", " ").replace("%", "")
        params["or"] = f"(name.ilike.*{safe}*,code.ilike.*{safe}*,zone.ilike.*{safe}*,sector.ilike.*{safe}*)"
    return await _rows("/rest/v1/polling_stations", principal, params)


@router.get("/inspections")
async def list_readiness_inspections(
    station_id: UUID | None = None,
    inspector_id: UUID | None = None,
    inspection_type: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    since: datetime | None = None,
    until: datetime | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[dict[str, Any]]:
    params = {"select": "*,station:polling_stations!readiness_inspections_polling_station_id_fkey(id,code,name,address,district,zone,sector,latitude,longitude),officer:profiles!readiness_inspections_inspector_id_fkey(display_name,badge_reference)", "order": "created_at.desc", "limit": str(limit)}
    if station_id: params["polling_station_id"] = f"eq.{station_id}"
    if inspector_id: params["inspector_id"] = f"eq.{inspector_id}"
    if inspection_type: params["inspection_type"] = f"eq.{inspection_type}"
    if status_filter: params["status"] = f"eq.{status_filter}"
    if since: params["created_at"] = f"gte.{since.astimezone(timezone.utc).isoformat()}"
    if until: params["and"] = f"(created_at.lte.{until.astimezone(timezone.utc).isoformat()})"
    return await _rows("/rest/v1/readiness_inspections", principal, params)


@router.get("/inspections/{inspection_id}")
async def get_readiness_inspection(
    inspection_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    rows = await _rows("/rest/v1/readiness_inspections", principal, {"select": "*,station:polling_stations!readiness_inspections_polling_station_id_fkey(id,code,name,address,district,zone,sector,latitude,longitude),officer:profiles!readiness_inspections_inspector_id_fkey(display_name,badge_reference),items:readiness_check_items(*)", "id": f"eq.{inspection_id}", "limit": "1"})
    if not rows:
        raise HTTPException(status_code=404, detail="Readiness inspection was not found or is not visible to this account.")
    return {**rows[0], "can_edit": rows[0].get("status") == "draft" and rows[0].get("inspector_id") == str(principal.user_id)}


@router.post("/drafts", status_code=status.HTTP_200_OK)
async def save_readiness_draft(
    payload: ReadinessDraft,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    if "field_officer" not in principal.role_codes:
        raise HTTPException(status_code=403, detail="An active Field Officer role is required to save a readiness draft.")
    body = {"client_record_id": str(payload.client_record_id), "polling_station_id": str(payload.polling_station_id), "inspector_id": str(principal.user_id), "inspection_type": payload.inspection_type, "remarks": payload.remarks.strip(), "offline_created_at": payload.offline_created_at.isoformat() if payload.offline_created_at else None, "status": "draft"}
    try:
        rows = await supabase_request("POST", "/rest/v1/readiness_inspections", principal.access_token, params={"on_conflict": "client_record_id", "select": "id,reference_number,status,server_version"}, json_body=body, prefer="resolution=merge-duplicates,return=representation")
        if not rows:
            raise HTTPException(status_code=409, detail="The draft could not be saved; it may already be submitted.")
        inspection_id = rows[0]["id"]
        await supabase_request("DELETE", "/rest/v1/readiness_check_items", principal.access_token, params={"inspection_id": f"eq.{inspection_id}"}, prefer="return=minimal")
        if payload.checklist:
            item_rows = [{**item.model_dump(), "inspection_id": inspection_id} for item in payload.checklist]
            await supabase_request("POST", "/rest/v1/readiness_check_items", principal.access_token, json_body=item_rows, prefer="return=minimal")
        return rows[0]
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "readiness draft save")


@router.post("/inspections/{inspection_id}/submit")
async def submit_readiness_inspection(
    inspection_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    if "field_officer" not in principal.role_codes:
        raise HTTPException(status_code=403, detail="An active Field Officer role is required to submit a readiness inspection.")
    try:
        rows = await supabase_request("POST", "/rest/v1/rpc/submit_readiness_inspection", principal.access_token, json_body={"p_inspection_id": str(inspection_id)})
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "readiness submission")
    if not rows:
        raise HTTPException(status_code=409, detail="Supabase did not return the submitted inspection.")
    return rows[0] if isinstance(rows, list) else rows


@router.get("/issues")
async def list_readiness_issues(
    status_filter: str | None = Query(default=None, alias="status"),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[dict[str, Any]]:
    params = {"select": "*,station:polling_stations!readiness_issues_polling_station_id_fkey(code,name)", "order": "due_date.asc.nullslast,created_at.desc", "limit": "500"}
    if status_filter: params["status"] = f"eq.{status_filter}"
    return await _rows("/rest/v1/readiness_issues", principal, params)


@router.get("/stations/{station_id}/officers")
async def list_station_officers(station_id: UUID, principal: AuthenticatedPrincipal = Depends(get_current_principal)) -> list[dict[str, Any]]:
    if not principal.role_codes.intersection({"supervisor", "admin"}):
        raise HTTPException(status_code=403, detail="A Supervisor or Admin role is required to view station assignees.")
    rows = await _rows("/rest/v1/polling_station_assignments", principal, {"select": "profile:profiles!polling_station_assignments_profile_id_fkey(id,display_name,badge_reference)", "polling_station_id": f"eq.{station_id}", "is_active": "eq.true", "order": "assigned_at.desc", "limit": "500"})
    return [row["profile"] for row in rows if row.get("profile")]


@router.post("/issues", status_code=status.HTTP_201_CREATED)
async def create_readiness_issue(payload: IssueCreate, principal: AuthenticatedPrincipal = Depends(get_current_principal)) -> dict[str, Any]:
    body = {**payload.model_dump(mode="json"), "created_by": str(principal.user_id)}
    try:
        rows = await supabase_request("POST", "/rest/v1/readiness_issues", principal.access_token, params={"select": "*"}, json_body=body, prefer="return=representation")
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "follow-up creation")
    if not rows: raise HTTPException(status_code=502, detail="Supabase returned no follow-up task.")
    return rows[0]


@router.patch("/issues/{issue_id}")
async def update_readiness_issue(issue_id: UUID, payload: IssueUpdate, principal: AuthenticatedPrincipal = Depends(get_current_principal)) -> dict[str, Any]:
    if not principal.role_codes.intersection({"supervisor", "admin"}) and payload.status not in {"in_progress", "resolved"}:
        raise HTTPException(status_code=403, detail="A Supervisor or Admin role is required to assign or reschedule a follow-up.")
    body = payload.model_dump(exclude_unset=True, mode="json")
    if not body: raise HTTPException(status_code=422, detail="Provide a status, assignee, or due date update.")
    body["updated_at"] = datetime.now(timezone.utc).isoformat()
    try:
        rows = await supabase_request("PATCH", "/rest/v1/readiness_issues", principal.access_token, params={"id": f"eq.{issue_id}", "select": "*"}, json_body=body, prefer="return=representation")
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "follow-up update")
    if not rows: raise HTTPException(status_code=404, detail="Follow-up task was not found or is not visible.")
    return rows[0]


@router.post("/evidence", status_code=status.HTTP_201_CREATED)
async def upload_readiness_evidence(
    file: UploadFile = File(...),
    inspection_id: UUID = Form(...),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict[str, Any]:
    parents = await _rows("/rest/v1/readiness_inspections", principal, {"select": "id,status,inspector_id", "id": f"eq.{inspection_id}", "limit": "1"})
    if not parents or parents[0].get("status") != "draft" or parents[0].get("inspector_id") != str(principal.user_id):
        raise HTTPException(status_code=404, detail="A draft readiness inspection was not found or is not available for evidence upload.")
    upload = await read_validated_upload(file, 10 * 1024 * 1024)
    if upload.mime_type not in {"image/jpeg", "image/png", "image/webp"} or not upload.data:
        raise HTTPException(status_code=400, detail="Evidence must be a non-empty JPEG, PNG, or WebP image up to 10 MiB.")
    object_path = f"{principal.user_id}/{inspection_id}/{uuid4().hex}{upload.extension}"
    try:
        await supabase_request("POST", f"/storage/v1/object/readiness-evidence/{object_path}", principal.access_token, content=upload.data, content_type=upload.mime_type)
        rows = await supabase_request("POST", "/rest/v1/readiness_evidence", principal.access_token, params={"select": "*"}, json_body={"inspection_id": str(inspection_id), "evidence_reference": "RDY-EV-" + uuid4().hex[:12].upper(), "storage_object_path": object_path, "mime_type": upload.mime_type, "file_size_bytes": len(upload.data), "sha256_hash": sha256(upload.data).hexdigest(), "captured_by": str(principal.user_id)}, prefer="return=representation")
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "readiness evidence upload")
    if not rows: raise HTTPException(status_code=502, detail="Supabase returned no evidence metadata.")
    return rows[0]


@router.get("/dashboard")
async def readiness_dashboard(principal: AuthenticatedPrincipal = Depends(get_current_principal)) -> dict[str, int | float]:
    inspections = await _rows("/rest/v1/readiness_inspections", principal, {"select": "id,polling_station_id,status,created_at", "limit": "5000"})
    issues = await _rows("/rest/v1/readiness_issues", principal, {"select": "id,status,due_date", "limit": "5000"})
    stations = await _rows("/rest/v1/polling_stations", principal, {"select": "id", "is_active": "eq.true", "limit": "5000"})
    checked = {row.get("polling_station_id") for row in inspections if row.get("status") in {"submitted", "under_review", "completed", "referred"}}
    check_items = await _rows("/rest/v1/readiness_check_items", principal, {"select": "result,inspection:readiness_inspections!readiness_check_items_inspection_id_fkey!inner(status)", "inspection.status": "in.(submitted,under_review,completed,referred)", "limit": "10000"})
    failed_items = [item for item in check_items if item.get("result") == "fail"]
    failed = len(failed_items)
    applicable = sum(1 for item in check_items if item.get("result") in {"pass", "fail"})
    passed = sum(1 for item in check_items if item.get("result") == "pass")
    today = date.today().isoformat()
    overdue = sum(1 for issue in issues if issue.get("status") not in {"resolved"} and issue.get("due_date") and issue["due_date"] < today)
    total = len(stations)
    return {"stations_total": total, "stations_inspected": len(checked), "pending_inspections": max(total - len(checked), 0), "failed_checks": failed, "overdue_followups": overdue, "readiness_percent": round(passed * 100 / applicable, 1) if applicable else 0.0}
