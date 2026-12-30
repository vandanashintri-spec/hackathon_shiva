from datetime import datetime, timezone
from hashlib import sha256
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from starlette import status as st

from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import (
    StatementCreate,
    StatementRead,
    StatementUpdate,
    ReportCreate,
    ReportRead,
    ReportUpdate,
    AuditLogRead,
)
from app.infrastructure.supabase_api import (
    SupabaseRequestError,
    raise_supabase_http_error,
    supabase_request,
)


router = APIRouter(prefix="/statements", tags=["statements"])


def _generate_hash(data: str) -> str:
    """Generate SHA-256 hash of the given string data."""
    return sha256(data.encode("utf-8")).hexdigest()


# ---- Statements ----

@router.post("", response_model=StatementRead, status_code=status.HTTP_201_CREATED)
async def create_statement(
    payload: StatementCreate,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> StatementRead:
    """Create a new suspect statement with Kannada text."""
    _require_officer(principal)

    # Validate required fields
    if not payload.case_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="case_id is required.",
        )
    if not payload.suspect_name or not payload.suspect_name.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="suspect_name is required.",
        )
    if not payload.statement_kn or not payload.statement_kn.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="statement_kn (Kannada text) is required.",
        )

    # Generate hash of the Kannada statement
    statement_hash = _generate_hash(payload.statement_kn)

    # Insert statement into database
    rows = await supabase_request(
        "POST",
        "/rest/v1/statements",
        principal.access_token,
        json_body={
            "case_id": str(payload.case_id),
            "suspect_name": payload.suspect_name.strip(),
            "statement_kn": payload.statement_kn.strip(),
            "translation_en": (payload.translation_en or "").strip() or None,
            "audio_path": payload.audio_path,
            "audio_hash": payload.audio_hash,
            "status": payload.status,
            "recorded_by": str(principal.user_id),
            "statement_hash": statement_hash,
        },
    )

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to create statement. Supabase returned no record.",
        )

    statement = rows[0]

    # Audit log: CREATED
    await _audit_log(
        entity_type="statement",
        entity_id=statement.get("id"),
        action="CREATED",
        performed_by=str(principal.user_id),
        details=f"Statement created for case {payload.case_id}, suspect: {payload.suspect_name.strip()}",
    )

    return StatementRead(
        id=statement.get("id", 0),
        case_id=UUID(payload.case_id) if payload.case_id else None,
        evidence_id=UUID(statement.get("evidence_id")) if statement.get("evidence_id") else None,
        suspect_name=statement.get("suspect_name", ""),
        statement_kn=statement.get("statement_kn", ""),
        translation_en=statement.get("translation_en") or None,
        audio_path=statement.get("audio_path"),
        audio_hash=statement.get("audio_hash"),
        status=statement.get("status", "DRAFT"),
        recorded_by=statement.get("recorded_by", ""),
        created_at=datetime.fromisoformat(statement.get("created_at", datetime.now(timezone.utc).isoformat()))
        if statement.get("created_at")
        else datetime.now(timezone.utc),
        approved_at=(
            datetime.fromisoformat(statement.get("approved_at"))
            if statement.get("approved_at")
            else None
        ),
    )


@router.get("", response_model=list[StatementRead])
async def list_statements(
    case_id: UUID | None = None,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[StatementRead]:
    """List statements, optionally filtered by case_id."""
    _require_officer(principal)

    try:
        if case_id:
            rows = await supabase_request(
                "GET",
                "/rest/v1/statements",
                principal.access_token,
                params={
                    "select": "*",
                    "case_id": f"eq.{case_id}",
                    "order": "created_at.desc",
                },
            )
        else:
            rows = await supabase_request(
                "GET",
                "/rest/v1/statements",
                principal.access_token,
                params={"select": "*", "order": "created_at.desc"},
            )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "statements list")

    return [
        StatementRead(
            id=stmt.get("id", 0),
            case_id=UUID(stmt.get("case_id")) if stmt.get("case_id") else None,
            evidence_id=UUID(stmt.get("evidence_id")) if stmt.get("evidence_id") else None,
            suspect_name=stmt.get("suspect_name", ""),
            statement_kn=stmt.get("statement_kn", ""),
            translation_en=stmt.get("translation_en") or None,
            audio_path=stmt.get("audio_path"),
            audio_hash=stmt.get("audio_hash"),
            status=stmt.get("status", "DRAFT"),
            recorded_by=stmt.get("recorded_by", ""),
            created_at=datetime.fromisoformat(stmt.get("created_at", datetime.now(timezone.utc).isoformat()))
            if stmt.get("created_at")
            else datetime.now(timezone.utc),
            approved_at=(
                datetime.fromisoformat(stmt.get("approved_at"))
                if stmt.get("approved_at")
                else None
            ),
        )
        for stmt in (rows or [])
    ]


@router.get("/{statement_id}", response_model=StatementRead)
async def get_statement(
    statement_id: int,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> StatementRead:
    """Get a single statement by ID."""
    _require_officer(principal)

    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/statements",
            principal.access_token,
            params={
                "select": "*",
                "id": f"eq.{statement_id}",
                "limit": "1",
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "statement read")

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Statement not found or not visible to this account.",
        )

    stmt = rows[0]
    return StatementRead(
        id=stmt.get("id", 0),
        case_id=UUID(stmt.get("case_id")) if stmt.get("case_id") else None,
        evidence_id=UUID(stmt.get("evidence_id")) if stmt.get("evidence_id") else None,
        suspect_name=stmt.get("suspect_name", ""),
        statement_kn=stmt.get("statement_kn", ""),
        translation_en=stmt.get("translation_en") or None,
        audio_path=stmt.get("audio_path"),
        audio_hash=stmt.get("audio_hash"),
        status=stmt.get("status", "DRAFT"),
        recorded_by=stmt.get("recorded_by", ""),
        created_at=datetime.fromisoformat(stmt.get("created_at", datetime.now(timezone.utc).isoformat()))
        if stmt.get("created_at")
        else datetime.now(timezone.utc),
        approved_at=(
            datetime.fromisoformat(stmt.get("approved_at"))
            if stmt.get("approved_at")
            else None
        ),
    )


@router.post("/{statement_id}/audio", response_model=StatementRead)
async def upload_statement_audio(
    statement_id: int,
    file: ... = ...,  # Will use Form
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> StatementRead:
    """Upload audio file for a statement."""
    _require_officer(principal)

    # This is a simplified endpoint - full implementation would use
    # the upload utilities similar to evidence.py
    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/statements",
            principal.access_token,
            params={"id": f"eq.{statement_id}", "limit": "1"},
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "statement audio upload")

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Statement not found.",
        )

    stmt = rows[0]

    # For now, return the statement without audio upload
    # Full implementation would save to Supabase Storage
    return StatementRead(
        id=rows[0].get("id", 0),
        case_id=UUID(rows[0].get("case_id")) if rows[0].get("case_id") else None,
        evidence_id=UUID(rows[0].get("evidence_id")) if rows[0].get("evidence_id") else None,
        suspect_name=rows[0].get("suspect_name", ""),
        statement_kn=rows[0].get("statement_kn", ""),
        translation_en=rows[0].get("translation_en") or None,
        audio_path=rows[0].get("audio_path"),
        audio_hash=rows[0].get("audio_hash"),
        status=rows[0].get("status", "DRAFT"),
        recorded_by=rows[0].get("recorded_by", ""),
        created_at=datetime.now(timezone.utc),
        approved_at=None,
    )


@router.post("/{statement_id}/approve", response_model=StatementRead)
async def approve_statement(
    statement_id: int,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> StatementRead:
    """Approve a statement (supervisors only)."""
    _require_supervisor(principal)

    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/statements",
            principal.access_token,
            params={"id": f"eq.{statement_id}", "limit": "1"},
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "statement approve read")

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Statement not found.",
        )

    stmt = rows[0]

    # Update status to APPROVED and set approved_at
    now_utc = datetime.now(timezone.utc).isoformat()
    update_rows = await supabase_request(
        "PATCH",
        "/rest/v1/statements",
        principal.access_token,
        params={"id": f"eq.{statement_id}"},
        json_body={"status": "APPROVED", "approved_at": now_utc},
        prefer="return=representation",
    )

    if not update_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Failed to update statement.",
        )

    # Audit log: APPROVED
    await _audit_log(
        entity_type="statement",
        entity_id=statement_id,
        action="APPROVED",
        performed_by=str(principal.user_id),
        details=f"Statement {statement_id} approved by supervisor",
    )

    return StatementRead(
        id=update_rows[0].get("id", 0),
        case_id=UUID(update_rows[0].get("case_id")) if update_rows[0].get("case_id") else None,
        evidence_id=UUID(update_rows[0].get("evidence_id")) if update_rows[0].get("evidence_id") else None,
        suspect_name=update_rows[0].get("suspect_name", ""),
        statement_kn=update_rows[0].get("statement_kn", ""),
        translation_en=update_rows[0].get("translation_en") or None,
        audio_path=update_rows[0].get("audio_path"),
        audio_hash=update_rows[0].get("audio_hash"),
        status=update_rows[0].get("status", "APPROVED"),
        recorded_by=update_rows[0].get("recorded_by", ""),
        created_at=datetime.now(timezone.utc),
        approved_at=datetime.fromisoformat(update_rows[0].get("approved_at"))
        if update_rows[0].get("approved_at")
        else None,
    )


# ---- Reports ----

@router.post("/{statement_id}/reports", response_model=ReportRead)
async def create_report(
    statement_id: int,
    payload: ReportCreate,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> ReportRead:
    """Generate a report from a statement using a template."""
    _require_officer(principal)

    # Validate that statement exists and belongs to case
    stmt_rows = await supabase_request(
        "GET",
        "/rest/v1/statements",
        principal.access_token,
        params={"id": f"eq.{statement_id}", "limit": "1"},
    )
    if not stmt_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Statement not found.",
        )

    # Generate hash of the report data
    report_hash = _generate_hash(payload.report_data)

    # Insert report into database
    rows = await supabase_request(
        "POST",
        "/rest/v1/reports",
        principal.access_token,
        json_body={
            "statement_id": statement_id,
            "case_id": str(payload.case_id),
            "template_name": payload.template_name,
            "report_data": payload.report_data,
            "report_hash": report_hash,
            "status": payload.status,
            "prepared_by": str(principal.user_id),
        },
    )

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to create report. Supabase returned no record.",
        )

    report = rows[0]

    # Audit log: CREATED
    await _audit_log(
        entity_type="report",
        entity_id=report.get("id"),
        action="CREATED",
        performed_by=str(principal.user_id),
        details=f"Report generated for statement {statement_id}, case {payload.case_id}",
    )

    return ReportRead(
        id=report.get("id", 0),
        statement_id=statement_id,
        case_id=UUID(payload.case_id) if payload.case_id else None,
        template_name=report.get("template_name", "SUSPECT_STATEMENT_REPORT"),
        report_data=report.get("report_data", ""),
        report_hash=report.get("report_hash"),
        status=report.get("status", "DRAFT"),
        prepared_by=report.get("prepared_by", ""),
        approved_by=report.get("approved_by"),
        created_at=datetime.now(timezone.utc),
        approved_at=(
            datetime.fromisoformat(report.get("approved_at"))
            if report.get("approved_at")
            else None
        ),
    )


@router.get("/{case_id}/reports", response_model=list[ReportRead])
async def list_reports_by_case(
    case_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[ReportRead]:
    """List all reports for a case."""
    _require_officer(principal)

    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/reports",
            principal.access_token,
            params={
                "select": "*",
                "case_id": f"eq.{case_id}",
                "order": "created_at.desc",
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "reports list by case")

    return [
        ReportRead(
            id=rep.get("id", 0),
            statement_id=rep.get("statement_id", 0),
            case_id=UUID(rep.get("case_id")) if rep.get("case_id") else None,
            template_name=rep.get("template_name", "SUSPECT_STATEMENT_REPORT"),
            report_data=rep.get("report_data", ""),
            report_hash=rep.get("report_hash"),
            status=rep.get("status", "DRAFT"),
            prepared_by=rep.get("prepared_by", ""),
            approved_by=rep.get("approved_by"),
            created_at=datetime.now(timezone.utc),
            approved_at=(
                datetime.fromisoformat(rep.get("approved_at"))
                if rep.get("approved_at")
                else None
            ),
        )
        for rep in (rows or [])
    ]


@router.get("/{report_id}", response_model=ReportRead)
async def get_report(
    report_id: int,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> ReportRead:
    """Get a single report by ID."""
    _require_officer(principal)

    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/reports",
            principal.access_token,
            params={"id": f"eq.{report_id}", "limit": "1"},
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "report read")

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found or not visible to this account.",
        )

    rep = rows[0]
    return ReportRead(
        id=rep.get("id", 0),
        statement_id=rep.get("statement_id", 0),
        case_id=UUID(rep.get("case_id")) if rep.get("case_id") else None,
        template_name=rep.get("template_name", "SUSPECT_STATEMENT_REPORT"),
        report_data=rep.get("report_data", ""),
        report_hash=rep.get("report_hash"),
        status=rep.get("status", "DRAFT"),
        prepared_by=rep.get("prepared_by", ""),
        approved_by=rep.get("approved_by"),
        created_at=datetime.now(timezone.utc),
        approved_at=(
            datetime.fromisoformat(rep.get("approved_at"))
            if rep.get("approved_at")
            else None
        ),
    )


@router.patch("/{report_id}", response_model=ReportRead)
async def update_report(
    report_id: int,
    payload: ReportUpdate,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> ReportRead:
    """Update a report (only DRAFT reports can be edited)."""
    _require_officer(principal)

    # First get the report to check status
    report_rows = await supabase_request(
        "GET",
        "/rest/v1/reports",
        principal.access_token,
        params={"id": f"eq.{report_id}", "limit": "1"},
    )
    if not report_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found.",
        )

    report = report_rows[0]

    # Prevent editing approved reports
    if report.get("status") == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail("Cannot edit an approved report. Any change creates a new version."),
        )

    # Prepare update data
    update_data = {}
    if payload.report_data is not None:
        update_data["report_data"] = payload.report_data
        # Generate new hash
        update_data["report_hash"] = _generate_hash(payload.report_data)
    if payload.status is not None:
        update_data["status"] = payload.status
    if payload.approved_by is not None:
        update_data["approved_by"] = payload.approved_by

    # Update the report
    update_rows = await supabase_request(
        "PATCH",
        "/rest/v1/reports",
        principal.access_token,
        params={"id": f"eq.{report_id}"},
        json_body=update_data,
        prefer="return=representation",
    )

    if not update_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Failed to update report.",
        )

    # If being approved, log the approval
    if payload.status == "APPROVED" and update_rows[0].get("status") == "APPROVED":
        await _audit_log(
            entity_type="report",
            entity_id=report_id,
            action="APPROVED",
            performed_by=str(principal.user_id),
            details=f"Report {report_id} approved",
        )

    return ReportRead(
        id=update_rows[0].get("id", 0),
        statement_id=update_rows[0].get("statement_id", 0),
        case_id=UUID(update_rows[0].get("case_id")) if update_rows[0].get("case_id") else None,
        template_name=update_rows[0].get("template_name", "SUSPECT_STATEMENT_REPORT"),
        report_data=update_rows[0].get("report_data", ""),
        report_hash=update_rows[0].get("report_hash"),
        status=update_rows[0].get("status", "DRAFT"),
        prepared_by=update_rows[0].get("prepared_by", ""),
        approved_by=update_rows[0].get("approved_by"),
        created_at=datetime.now(timezone.utc),
        approved_at=(
            datetime.fromisoformat(update_rows[0].get("approved_at"))
            if update_rows[0].get("approved_at")
            else None
        ),
    )


@router.post("/{report_id}/approve", response_model=ReportRead)
async def approve_report(
    report_id: int,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> ReportRead:
    """Approve a report (supervisors only)."""
    _require_supervisor(principal)

    # Get the report first
    report_rows = await supabase_request(
        "GET",
        "/rest/v1/reports",
        principal.access_token,
        params={"id": f"eq.{report_id}", "limit": "1"},
    )
    if not report_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Report not found.",
        )

    report = report_rows[0]

    # Prevent re-approving an already approved report
    if report.get("status") == "APPROVED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail("This report is already approved and locked."),
        )

    # Update status to APPROVED
    now_utc = datetime.now(timezone.utc).isoformat()
    update_rows = await supabase_request(
        "PATCH",
        "/rest/v1/reports",
        principal.access_token,
        params={"id": f"eq.{report_id}"},
        json_body={"status": "APPROVED", "approved_at": now_utc},
        prefer="return=representation",
    )

    if not update_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Failed to update report.",
        )

    # Audit log: APPROVED
    await _audit_log(
        entity_type="report",
        entity_id=report_id,
        action="APPROVED",
        performed_by=str(principal.user_id),
        details=f"Report {report_id} approved by supervisor",
    )

    return ReportRead(
        id=update_rows[0].get("id", 0),
        statement_id=update_rows[0].get("statement_id", 0),
        case_id=UUID(update_rows[0].get("case_id")) if update_rows[0].get("case_id") else None,
        template_name=update_rows[0].get("template_name", "SUSPECT_STATEMENT_REPORT"),
        report_data=update_rows[0].get("report_data", ""),
        report_hash=update_rows[0].get("report_hash"),
        status=update_rows[0].get("status", "APPROVED"),
        prepared_by=update_rows[0].get("prepared_by", ""),
        approved_by=update_rows[0].get("approved_by"),
        created_at=datetime.now(timezone.utc),
        approved_at=datetime.fromisoformat(update_rows[0].get("approved_at"))
        if update_rows[0].get("approved_at")
        else None,
    )


# ---- Audit Log ----

@router.get("/audit/{case_id}", response_model=list[AuditLogRead])
async def get_case_audit(
    case_id: UUID,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> list[AuditLogRead]:
    """Get audit log entries for a case."""
    _require_officer(principal)

    try:
        rows = await supabase_request(
            "GET",
            "/rest/v1/audit_log",
            principal.access_token,
            params={
                "select": "*",
                "entity_type": "statement",  # Could be enhanced to filter by case
                "order": "created_at.desc",
                "limit": "100",
            },
        )
    except SupabaseRequestError as error:
        raise_supabase_http_error(error, "audit log read")

    return [
        AuditLogRead(
            id=row.get("id", 0),
            entity_type=row.get("entity_type", ""),
            entity_id=row.get("entity_id", 0),
            action=row.get("action", ""),
            performed_by=row.get("performed_by", ""),
            details=row.get("details"),
            created_at=datetime.now(timezone.utc),
        )
        for row in (rows or [])
    ]


# ---- Helper functions ----

def _require_officer(principal: AuthenticatedPrincipal) -> None:
    """Require field officer or higher role."""
    if "field_officer" not in principal.role_codes and "supervisor" not in principal.role_codes and "admin" not in principal.role_codes:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="An active Field Officer, Supervisor, or Admin role is required.",
        )


def _require_supervisor(principal: AuthenticatedPrincipal) -> None:
    """Require supervisor or admin role."""
    if "supervisor" not in principal.role_codes and "admin" not in principal.role_codes:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A Supervisor or Admin role is required to perform this action.",
        )


async def _audit_log(
    entity_type: str,
    entity_id: int,
    action: str,
    performed_by: str,
    details: str | None = None,
) -> None:
    """Write an audit log entry."""
    try:
        await supabase_request(
            "POST",
            "/rest/v1/audit_log",
            "",  # No auth token needed for audit, or use public service
            json_body={
                "entity_type": entity_type,
                "entity_id": entity_id,
                "action": action,
                "performed_by": performed_by,
                "details": details,
            },
        )
    except SupabaseRequestError:
        # Best-effort audit logging; don't fail the main operation
        pass