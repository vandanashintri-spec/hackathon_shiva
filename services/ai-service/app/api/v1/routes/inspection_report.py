from typing import Literal
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.core import settings

router = APIRouter(prefix="/inspection-reports", tags=["inspection reports"])

class ReportFacts(BaseModel):
    vehicle_category: Literal["car", "light goods vehicle", "passenger bus", "two-wheeler", "other"]
    driver_count: int = Field(ge=0, le=40)
    passenger_count: int = Field(ge=0, le=40)
    document_statuses: list[Literal["present", "missing", "invalid", "expired", "unable_to_verify", "not_applicable"]] = Field(max_length=60)
    cash_items: int = Field(ge=0, le=30)
    goods_items: int = Field(ge=0, le=30)

@router.post("/draft")
async def generate_report(
    facts: ReportFacts,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    if not settings.AI_REPORT_GENERATION_ENABLED or not settings.GEMINI_API_KEY:
        raise HTTPException(503, "AI report generation is not configured on the server.")
    prompt = (
        "Draft a concise neutral vehicle inspection report from the following counts and statuses. "
        "Use only the supplied facts. Do not invent names, observations, outcomes or accusations. "
        "State that an officer must review the draft. Return plain text.\n"
        + facts.model_dump_json()
    )
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_MODEL}:generateContent",
                headers={"x-goog-api-key": settings.GEMINI_API_KEY},
                json={"contents": [{"parts": [{"text": prompt}]}]},
            )
        response.raise_for_status()
        text = response.json()["candidates"][0]["content"]["parts"][0]["text"]
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Empty report")
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        raise HTTPException(502, "The AI provider could not generate a report. Please retry.") from None
    return {"text": text.strip(), "review_required": True}
