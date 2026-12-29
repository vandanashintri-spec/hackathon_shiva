from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.api.dependencies.auth import AuthenticatedPrincipal, require_roles
from app.api.v1.schemas import DocumentReviewResponse
from app.core import settings
from app.features.assistance.document_review import DocumentProviderError, review_document
from app.features.uploads import read_validated_upload


router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("/review", response_model=DocumentReviewResponse)
async def review_uploaded_document(
    file: UploadFile = File(...),
    principal: AuthenticatedPrincipal = Depends(require_roles("supervisor", "admin")),
) -> DocumentReviewResponse:
    if not settings.AI_DOCUMENT_REVIEW_ENABLED or not settings.GEMINI_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "AI document assistance is not enabled. Configure a rotated server-side Gemini key "
                "and explicitly enable AI_DOCUMENT_REVIEW_ENABLED."
            ),
        )
    upload = await read_validated_upload(file, settings.MAX_DOCUMENT_REVIEW_BYTES)
    if not upload.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded document is empty.",
        )
    try:
        result = await review_document(upload)
    except DocumentProviderError as error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(error),
        ) from None
    return DocumentReviewResponse(result=result)
