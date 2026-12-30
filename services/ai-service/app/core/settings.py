import os


def _optional_setting(name: str) -> str | None:
    value = os.environ.get(name, "").strip()
    return value or None


SUPABASE_URL = _optional_setting("SUPABASE_URL")
SUPABASE_PUBLISHABLE_KEY = _optional_setting("SUPABASE_PUBLISHABLE_KEY")
GEMINI_API_KEY = _optional_setting("GEMINI_API_KEY")
AI_DOCUMENT_REVIEW_ENABLED = os.environ.get("AI_DOCUMENT_REVIEW_ENABLED", "").strip().lower() == "true"
AI_SERVICE_ALLOWED_ORIGINS = tuple(
    origin.strip()
    for origin in os.environ.get(
        "AI_SERVICE_ALLOWED_ORIGINS",
        "http://127.0.0.1:5173,http://localhost:5173",
    ).split(",")
    if origin.strip()
)
MAX_UPLOAD_BYTES = 50 * 1024 * 1024
MAX_DOCUMENT_REVIEW_BYTES = 10 * 1024 * 1024
SUPABASE_EVIDENCE_BUCKET = "checkpost-evidence"
GEMINI_MODEL = "gemini-2.5-flash"

OPENWEATHER_API_KEY = _optional_setting("OPENWEATHER_API_KEY")
CLOUDINARY_CLOUD_NAME = _optional_setting("CLOUDINARY_CLOUD_NAME")
CLOUDINARY_API_KEY = _optional_setting("CLOUDINARY_API_KEY")
CLOUDINARY_API_SECRET = _optional_setting("CLOUDINARY_API_SECRET")

AI_REPORT_GENERATION_ENABLED = os.environ.get("AI_REPORT_GENERATION_ENABLED", "").strip().lower() == "true"
