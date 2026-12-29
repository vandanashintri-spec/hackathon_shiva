from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import router as v1_router
from app.core import settings
from app.infrastructure.supabase_api import supabase_is_configured


app = FastAPI(
    title="CheckSetu API",
    version="1.0.0",
    description="Authenticated CheckPost workflows and optional human-reviewed document assistance.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.AI_SERVICE_ALLOWED_ORIGINS),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def reject_oversized_requests(request: Request, call_next):
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            exceeds_limit = int(content_length) > settings.MAX_UPLOAD_BYTES + 65536
        except ValueError:
            exceeds_limit = True
        if exceeds_limit:
            return JSONResponse(
                status_code=413,
                content={"detail": "The request exceeds the 50 MiB upload limit."},
            )
    return await call_next(request)


@app.get("/health", tags=["health"])
async def health() -> dict[str, object]:
    return {
        "status": "ok",
        "configuration": {
            "supabase": supabase_is_configured(),
            "gemini_document_review": bool(
                settings.GEMINI_API_KEY and settings.AI_DOCUMENT_REVIEW_ENABLED
            ),
            "evidence_storage": supabase_is_configured(),
        },
    }


app.include_router(v1_router, prefix="/api/v1")
