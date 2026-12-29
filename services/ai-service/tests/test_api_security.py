import asyncio
from io import BytesIO
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient
from starlette.datastructures import Headers

from app.api.dependencies.auth import AuthenticatedPrincipal
from app.api.v1.routes import evidence
from app.core import settings
from app.features.uploads import read_validated_upload
from app.infrastructure.supabase_api import SupabaseRequestError
from app.main import app


def test_data_routes_require_a_bearer_token() -> None:
    response = TestClient(app).get("/api/v1/checkposts")
    assert response.status_code == 401


def test_data_routes_fail_closed_when_supabase_is_not_configured(monkeypatch) -> None:
    monkeypatch.setattr(settings, "SUPABASE_URL", None)
    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", None)

    response = TestClient(app).get(
        "/api/v1/checkposts",
        headers={"Authorization": "Bearer synthetic-invalid-token"},
    )
    assert response.status_code == 503


def test_upload_requires_file_signature_to_match_mime_type() -> None:
    upload = UploadFile(
        filename="synthetic.pdf",
        file=BytesIO(b"not a pdf"),
        headers=Headers({"content-type": "application/pdf"}),
    )

    try:
        asyncio.run(read_validated_upload(upload, 1024))
    except HTTPException as error:
        assert error.status_code == 415
    else:
        raise AssertionError("Mismatched PDF content should be rejected.")


def test_upload_enforces_size_limit() -> None:
    upload = UploadFile(
        filename="synthetic.pdf",
        file=BytesIO(b"%PDF-" + b"x" * 20),
        headers=Headers({"content-type": "application/pdf"}),
    )

    try:
        asyncio.run(read_validated_upload(upload, 10))
    except HTTPException as error:
        assert error.status_code == 413
    else:
        raise AssertionError("Oversized upload should be rejected.")


def test_evidence_parent_rls_error_is_mapped(monkeypatch) -> None:
    async def reject_parent_read(*args, **kwargs):
        raise SupabaseRequestError(403)

    monkeypatch.setattr(evidence, "supabase_request", reject_parent_read)
    principal = AuthenticatedPrincipal(
        user_id=UUID("00000000-0000-0000-0000-000000000001"),
        access_token="synthetic-token",
        role_codes=frozenset({"field_officer"}),
    )

    try:
        asyncio.run(evidence._parent_checkpost_id(principal, "inspections", uuid4()))
    except HTTPException as error:
        assert error.status_code == 403
    else:
        raise AssertionError("A denied parent read should be returned as an authorization error.")
