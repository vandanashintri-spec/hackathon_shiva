from datetime import datetime, timezone
from hashlib import sha256
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import EvidenceCreated
from app.core import settings
from app.features.uploads import read_validated_upload
from app.infrastructure.supabase_api import (
    SupabaseRequestError,
    raise_supabase_http_error,
    storage_object_path,
    supabase_request,
)


router = APIRouter(prefix="/evidence", tags=["evidence"])


async def _parent_checkpost_id(
    principal: AuthenticatedPrincipal,
    table: str,
    record_id: UUID,
) -> UUID:
    try:
        rows = await supabase_request(
            "GET",
            f"/rest/v1/{table}",
            principal.access_token,
            params={
                "select": "id,checkpost_id",
                "id": f"eq.{record_id}",
                "limit": "1",
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "evidence parent read")
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The linked inspection or incident was not found or is not visible.",
        )
    return UUID(rows[0]["checkpost_id"])


@router.post("", response_model=EvidenceCreated, status_code=status.HTTP_201_CREATED)
async def upload_evidence(
    file: UploadFile = File(...),
    inspection_id: UUID | None = Form(default=None),
    incident_id: UUID | None = Form(default=None),
    latitude: float | None = Form(default=None),
    longitude: float | None = Form(default=None),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> EvidenceCreated:
    if (inspection_id is None) == (incident_id is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Link evidence to exactly one inspection or incident.",
        )
    if (latitude is None) != (longitude is None):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Provide both GPS latitude and longitude.")
    if latitude is not None and (not -90 <= latitude <= 90 or not -180 <= longitude <= 180):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="GPS coordinates are outside valid latitude/longitude ranges.")
    upload = await read_validated_upload(file, settings.MAX_UPLOAD_BYTES)
    if not upload.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded document is empty.",
        )

    parent_table = "inspections" if inspection_id else "incidents"
    parent_id = inspection_id or incident_id
    checkpost_id = await _parent_checkpost_id(principal, parent_table, parent_id)
    object_name = f"{uuid4().hex}{upload.extension}"
    object_path = storage_object_path(str(checkpost_id), object_name)
    try:
        await supabase_request(
            "POST",
            f"/storage/v1/object/{settings.SUPABASE_EVIDENCE_BUCKET}/{object_path}",
            principal.access_token,
            content=upload.data,
            content_type=upload.mime_type,
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "private evidence upload")

    evidence_reference = (
        "EV-"
        + datetime.now(timezone.utc).strftime("%Y%m%d")
        + "-"
        + uuid4().hex[:8].upper()
    )
    metadata = {
        "inspection_id": str(inspection_id) if inspection_id else None,
        "incident_id": str(incident_id) if incident_id else None,
        "evidence_reference": evidence_reference,
        "storage_bucket": settings.SUPABASE_EVIDENCE_BUCKET,
        "storage_object_path": object_path,
        "mime_type": upload.mime_type,
        "file_size_bytes": len(upload.data),
        "sha256_hash": sha256(upload.data).hexdigest(),
        "captured_by": str(principal.user_id),
        "chain_status": "captured",
        "coordinates": f"SRID=4326;POINT({longitude} {latitude})" if latitude is not None and longitude is not None else None,
    }
    try:
        rows = await supabase_request(
            "POST",
            "/rest/v1/evidence_metadata",
            principal.access_token,
            json_body=metadata,
            prefer="return=representation",
        )
    except SupabaseRequestError as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                "The file was uploaded to private storage, but its metadata could not be saved. "
                "Ask an administrator to review the incomplete upload."
            ),
        ) from None
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                "The file was uploaded to private storage, but Supabase returned no metadata record. "
                "Ask an administrator to review the incomplete upload."
            ),
        )
    return EvidenceCreated.model_validate(rows[0])
