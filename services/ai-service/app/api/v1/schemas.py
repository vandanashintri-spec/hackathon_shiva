from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class APIModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CheckpostRead(BaseModel):
    id: UUID
    code: str
    name: str
    station: str | None = None
    district: str | None = None
    status: Literal["Active", "Inactive"]


class InspectionPersonInput(APIModel):
    person_type: Literal["driver", "passenger"]
    display_name: str = Field(min_length=1, max_length=120)
    date_of_birth: date | None = None
    gender: str | None = Field(default=None, max_length=40)
    phone_number: str | None = Field(default=None, max_length=40)
    identity_document_type: str | None = Field(default=None, max_length=80)
    identity_document_reference: str | None = Field(default=None, max_length=120)
    seat_or_position: str | None = Field(default=None, max_length=80)
    remarks: str | None = Field(default=None, max_length=2000)


class InspectionDocumentInput(APIModel):
    subject_type: Literal["vehicle", "driver", "passenger"]
    person_index: int | None = Field(default=None, ge=0, le=40)
    document_type: str = Field(min_length=1, max_length=120)
    document_reference: str | None = Field(default=None, max_length=160)
    issuing_authority: str | None = Field(default=None, max_length=160)
    issue_date: date | None = None
    expiry_date: date | None = None
    check_status: Literal["present", "missing", "invalid", "expired", "unable_to_verify", "not_applicable"]
    remarks: str | None = Field(default=None, max_length=2000)


class InspectionCashFindingInput(APIModel):
    currency_code: str = Field(default="INR", min_length=3, max_length=3, pattern="^[A-Za-z]{3}$")
    estimated_amount: Decimal | None = Field(default=None, ge=0, max_digits=16, decimal_places=2)
    cash_source_description: str | None = Field(default=None, max_length=2000)
    quantity_reference: str | None = Field(default=None, max_length=160)
    notes: str | None = Field(default=None, max_length=4000)


class InspectionGoodsFindingInput(APIModel):
    category: str | None = Field(default=None, max_length=120)
    description: str = Field(min_length=1, max_length=4000)
    quantity: Decimal | None = Field(default=None, ge=0, max_digits=16, decimal_places=3)
    unit: str | None = Field(default=None, max_length=40)
    estimated_value: Decimal | None = Field(default=None, ge=0, max_digits=16, decimal_places=2)
    currency_code: str | None = Field(default="INR", min_length=3, max_length=3, pattern="^[A-Za-z]{3}$")
    origin_reference: str | None = Field(default=None, max_length=160)
    destination_reference: str | None = Field(default=None, max_length=160)
    custody_reference: str | None = Field(default=None, max_length=160)
    seal_reference: str | None = Field(default=None, max_length=160)


class VehicleInspectionCreate(APIModel):
    checkpost_id: UUID
    registration_number: str = Field(min_length=3, max_length=32)
    vehicle_category: str = Field(min_length=1, max_length=80)
    make: str | None = Field(default=None, max_length=80)
    model: str | None = Field(default=None, max_length=80)
    model_year: int | None = Field(default=None, ge=1900, le=2100)
    color: str | None = Field(default=None, max_length=40)
    persons: list[InspectionPersonInput] = Field(default_factory=list, max_length=40)
    documents: list[InspectionDocumentInput] = Field(default_factory=list, max_length=60)
    cash_findings: list[InspectionCashFindingInput] = Field(default_factory=list, max_length=30)
    goods_findings: list[InspectionGoodsFindingInput] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def validate_document_person_links(self) -> "VehicleInspectionCreate":
        for document in self.documents:
            if document.subject_type == "vehicle":
                if document.person_index is not None:
                    raise ValueError("Vehicle documents cannot reference a person row.")
                continue
            if document.person_index is None or document.person_index >= len(self.persons):
                raise ValueError("Select a saved driver or passenger for each person document.")
            if self.persons[document.person_index].person_type != document.subject_type:
                raise ValueError("The selected document subject must match the person type.")
            if document.issue_date and document.expiry_date and document.issue_date > document.expiry_date:
                raise ValueError("Document issue date must be before its expiry date.")
        return self


class VehicleInspectionCreated(BaseModel):
    inspection_id: UUID
    vehicle_id: UUID
    reference_number: str
    status: Literal["draft"]


class IncidentCreate(APIModel):
    checkpost_id: UUID
    inspection_id: UUID | None = None
    incident_type: str = Field(min_length=1, max_length=120)
    severity: str | None = Field(default=None, max_length=40)
    summary: str = Field(min_length=1, max_length=4000)
    occurred_at: datetime


class IncidentCreated(BaseModel):
    id: UUID
    reference_number: str
    status: Literal["reported"]
    incident_type: str
    checkpost_id: UUID
    inspection_id: UUID | None
    occurred_at: datetime
    created_at: datetime


class IncidentRead(BaseModel):
    id: UUID
    reference_number: str
    status: str
    incident_type: str
    severity: str | None
    summary: str
    checkpost_id: UUID
    inspection_id: UUID | None
    occurred_at: datetime
    created_at: datetime
    checkpost: dict[str, str] | None = None
    inspection: dict[str, str] | None = None


class EmergencyAlertCreate(APIModel):
    client_request_id: UUID
    checkpost_id: UUID
    inspection_id: UUID | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    emergency_type: Literal["officer_safety"] = "officer_safety"

    @model_validator(mode="after")
    def validate_coordinates(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be provided together.")
        return self


class EmergencyAlertStatusUpdate(APIModel):
    status: Literal["acknowledged", "assistance_dispatched", "resolved"]


class EmergencyAlertCreated(BaseModel):
    id: UUID
    reference_number: str
    status: Literal["alert_received"]
    officer_id: UUID
    checkpost_id: UUID
    inspection_id: UUID | None
    assigned_station_id: UUID
    latitude: float
    longitude: float
    location_source: Literal["device_gps", "assigned_checkpost"]
    created_at: datetime
    notification_channel: Literal["demo_dashboard_polling"] = "demo_dashboard_polling"


class InspectionSuggestion(APIModel):
    field: str = Field(min_length=1, max_length=120)
    observation: str = Field(min_length=1, max_length=1000)
    confidence: float = Field(ge=0, le=1)


class DocumentReviewSuggestion(APIModel):
    document_type: str | None = Field(default=None, max_length=120)
    summary: str = Field(min_length=1, max_length=2000)
    suggestions: list[InspectionSuggestion] = Field(max_length=30)
    questions_for_reviewer: list[str] = Field(max_length=20)


class DocumentReviewResponse(BaseModel):
    review_required: Literal[True] = True
    label: Literal["AI suggestions — human review required"] = "AI suggestions — human review required"
    result: DocumentReviewSuggestion
    disclaimer: str = (
        "AI-generated suggestions may be incomplete or incorrect. A human reviewer must verify every item. "
        "This result is not an enforcement decision and does not change inspection status."
    )


class EvidenceCreated(BaseModel):
    id: UUID
    evidence_reference: str
    storage_bucket: str
    storage_object_path: str
    mime_type: str
    file_size_bytes: int
    sha256_hash: str
    chain_status: Literal["captured"]
    created_at: datetime
