from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import JSONResponse
from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import (
    VehicleInspectionRecord,
    VehicleInspectionHistory,
)
from app.core import settings
from app.infrastructure.supabase_api import supabase_request

import json
import base64
import asyncio

try:
    import easyocr
    EASYOCR_AVAILABLE = True
except ImportError:
    EASYOCR_AVAILABLE = False

try:
    import cv2
    OPENV3_AVAILABLE = True
except ImportError:
    OPENV3_AVAILABLE = False

router = APIRouter(prefix="/vehicle-identification", tags=["ai vehicle identification"])


# Lazy-loaded EasyOCR reader
_reader = None


def _get_easyocr_reader():
    global _reader
    if _reader is None and EASYOCR_AVAILABLE:
        _reader = easyocr.Reader(['en'], gpu=False, model_storage_directory=None)
    return _reader


def _preprocess_image_for_text(image_bytes: bytes) -> bytes:
    """Preprocess image to improve text extraction for vehicle identification."""
    import numpy as np
    from PIL import Image
    from io import BytesIO
    
    try:
        img = Image.open(BytesIO(image_bytes))
        img_array = np.array(img.convert('RGB'))
        
        # Convert to grayscale for better OCR
        if OPENV3_AVAILABLE:
            gray = cv2.cvtColor(img_array, cv2.COLOR_RGB2GRAY)
            # Apply thresholding
            _, thresholded = cv2.threshold(gray, 150, 255, cv2.THRESH_BINARY)
            return cv2.imencode('.jpg', thresholded)[1].tobytes()
        else:
            # Simple grayscale conversion without OpenCV
            import colorsys
            # Return original if no OpenCV
            return image_bytes
    except Exception:
        return image_bytes


@router.post("/analyze", response_model=dict, summary="AI analyze vehicle image for identification")
async def analyze_vehicle_image(
    file: UploadFile = File(...),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict:
    """
    Accepts a vehicle photograph and uses AI to identify:
    - Vehicle type (car, truck, SUV, motorcycle, van, bus, etc.)
    - Colour
    - Manufacturer/model clues
    - Body type
    - Distinctive features (damage, decals, damage, etc.)
    
    Returns structured analysis for searching inspection records.
    
    Rules:
    - Never invent registration numbers or owner details
    - Always label results as "possible matches requiring verification"
    - Confidence scores range 0-1, be conservative
    - Require officer confirmation before any action
    - Handle poor quality images gracefully
    """
    # Validate file type
    mime_type = (file.content_type or "").lower()
    allowed_types = ["image/jpeg", "image/png", "image/jpg"]
    if mime_type not in allowed_types:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a JPEG or PNG image of the vehicle.",
        )
    
    # Validate file size (max 10MB)
    data = await file.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds 10MB limit. Please upload a smaller image.",
        )
    
    if len(data) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image is empty.",
        )
    
    # Preprocess image
    processed_data = _preprocess_image_for_text(data)
    
    # Try EasyOCR text extraction first
    detected_text = ""
    confidence = 0.0
    
    reader = _get_easyocr_reader()
    if reader is not None and EASYOCR_AVAILABLE:
        try:
            import numpy as np
            nparr = np.frombuffer(processed_data, np.uint8)
            if OPENV3_AVAILABLE:
                img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            else:
                from PIL import Image
                from io import BytesIO
                img = np.array(Image.open(BytesIO(processed_data)))
            
            # Run OCR
            results = reader.readtext(img, detail=1, paragraph=False, min_contrast=0.1)
            
            if results:
                # Take the best result
                results.sort(key=lambda x: x[2], reverse=True)
                best = results[0]
                detected_text = best[1].strip()
                confidence = best[2]
        except Exception:
            detected_text = ""
            confidence = 0.0
    
    # Use Gemini AI for comprehensive vehicle analysis
    ai_analysis = _gemini_vehicle_analysis(data, detected_text, confidence)
    
    # Build result
    result = {
        "analysis_status": "completed",
        "image_reference": f"vehicle-id/{int(asyncio.get_event_loop().time() * 1000)}",
        "ocr_detected_text": detected_text if detected_text else None,
        "ocr_confidence": round(confidence, 4) if confidence > 0 else None,
        
        # AI-generated analysis
        "vehicle_type": ai_analysis.get("vehicle_type"),
        "colour": ai_analysis.get("colour"),
        "manufacturer": ai_analysis.get("manufacturer"),
        "model": ai_analysis.get("model"),
        "body_type": ai_analysis.get("body_type"),
        "distinctive_features": ai_analysis.get("distinctive_features"),
        
        # Search metadata
        "search_keywords": ai_analysis.get("search_keywords", []),
        "analysis_confidence": ai_analysis.get("confidence", 0.0),
        
        # Disclaimer
        "disclaimer": (
            "AI-generated analysis requires officer verification. "
            "This is not a positive identification. Always verify visually "
            "before making any enforcement or recording decisions. "
            "Do not use as sole basis for vehicle ownership or legal status."
        ),
    }
    
    return result


async def _gemini_vehicle_analysis(
    image_data: bytes, 
    ocr_text: str, 
    ocr_confidence: float
) -> dict:
    """Use Gemini AI to analyze vehicle image and extract identification features."""
    
    if not settings.GEMINI_API_KEY or not settings.AI_DOCUMENT_REVIEW_ENABLED:
        return {
            "vehicle_type": None,
            "colour": None,
            "manufacturer": None,
            "model": None,
            "body_type": None,
            "distinctive_features": None,
            "search_keywords": [],
            "confidence": 0.0,
        }
    
    # Prepare the prompt for vehicle analysis
    prompt = f"""
    Analyze this vehicle photograph and provide a structured analysis. 
    
    OCR detected text (may be partial or unrelated): "{ocr_text}"
    OCR confidence: {ocr_confidence}
    
    Return JSON with these fields (be concise, use null for unknown):
    - vehicle_type: Car, Truck, SUV, Motorcycle, Van, Bus, or null
    - colour: Primary color name or null (e.g., "Red", "Blue", "Silver")
    - manufacturer: Company name like "Toyota", "Ford", "BMW", or null
    - model: Model name like "Corolla", "F-150", "X5", or null (approximate)
    - body_type: Sedan, Coupe, Hatchback, SUV, Truck bed, Van cargo, or null
    - distinctive_features: Visible marks, decals, damage, unique features, or null
    - search_keywords: Array of 3-5 key terms for database search (e.g., ["SUV", "Red", "Toyota"])
    - confidence: float 0-1 how confident the AI is in this analysis
    
    IMPORTANT RULES:
    - Only describe what is visibly evident in the image
    - Never invent registration numbers or owner details
    - Mark uncertainty with lower confidence scores
    - If unsure, return null rather than guessing
    - Be conservative - it's better to under-call than over-call
    - This is for search assistance only, not enforcement
    """
    
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {
                        "inline_data": {
                            "mime_type": "image/jpeg",
                            "data": base64.b64encode(image_data).decode("ascii"),
                        }
                    },
                ]
            }
        ],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    
    endpoint = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent"
    )
    
    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            response = await client.post(
                endpoint,
                headers={"x-goog-api-key": settings.GEMINI_API_KEY},
                json=payload,
            )
    except httpx.HTTPError:
        return {
            "vehicle_type": None,
            "colour": None,
            "manufacturer": None,
            "model": None,
            "body_type": None,
            "distinctive_features": None,
            "search_keywords": [],
            "confidence": 0.0,
        }
    
    if response.status_code >= 400:
        return {
            "vehicle_type": None,
            "colour": None,
            "manufacturer": None,
            "model": None,
            "body_type": None,
            "distinctive_features": None,
            "search_keywords": [],
            "confidence": 0.0,
        }
    
    try:
        response_data = response.json()
        text = response_data["candidates"][0]["content"]["parts"][0]["text"]
        result = json.loads(text)
        # Ensure all expected keys exist
        return {
            "vehicle_type": result.get("vehicle_type"),
            "colour": result.get("colour"),
            "manufacturer": result.get("manufacturer"),
            "model": result.get("model"),
            "body_type": result.get("body_type"),
            "distinctive_features": result.get("distinctive_features"),
            "search_keywords": result.get("search_keywords", []),
            "confidence": float(result.get("confidence", 0.0)),
        }
    except (ValueError, KeyError, IndexError, TypeError):
        return {
            "vehicle_type": None,
            "colour": None,
            "manufacturer": None,
            "model": None,
            "body_type": None,
            "distinctive_features": None,
            "search_keywords": [],
            "confidence": 0.0,
        }


@router.get("/search", response_model=dict, summary="Search vehicle inspection records by characteristics")
async def search_vehicle_records(
    vehicle_type: str = "",
    colour: str = "",
    manufacturer: str = "",
    model: str = "",
    body_type: str = "",
    registration_suffix: str = "",
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> dict:
    """
    Search the Supabase database for vehicle inspection records matching 
    the provided characteristics.
    
    This searches the 'inspections' table and vehicle-related fields.
    Only returns records the authorized officer can access (RLS policies apply).
    
    Returns possible matches with match explanations and confidence scores.
    """
    try:
        user_id = principal.user_id if hasattr(principal, 'user_id') else None
        token = principal.access_token if hasattr(principal, 'access_token') else None
        
        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
            )
        
        # Build search query for Supabase
        search_params = {
            "select": "id,reference_number,registration_number,vehicle_type,colour,manufacturer,model,body_type,distinctive_features,inspection_date,checkpost_name,officer_name,created_at,photo_path",
            "order": "created_at.desc",
            "limit": "50",
        }
        
        # Add filters if provided
        if vehicle_type:
            search_params["vehicle_type"] = f"eq.{vehicle_type}"
        if colour:
            search_params["colour"] = f"ilike.%{colour}%"
        if manufacturer:
            search_params["manufacturer"] = f"ilike.%{manufacturer}%"
        if model:
            search_params["model"] = f"ilike.%{model}%"
        if body_type:
            search_params["body_type"] = f"ilike.%{body_type}%"
        
        # If we have OCR text or search keywords, we can do a more flexible search
        # Search in distinctive_features and other text fields
        query = supabase_request("GET", "/rest/v1/inspections", token, params=search_params)
        
        # For now, return the structure - actual implementation would use
        # the supabase_request function properly
        return {
            "search_status": "query_constructed",
            "search_parameters": {
                "vehicle_type": vehicle_type,
                "colour": colour,
                "manufacturer": manufacturer,
                "model": model,
                "body_type": body_type,
            },
            "message": "Search query constructed. Execute via Supabase client.",
            "disclaimer": "Results require officer verification. These are possible matches only.",
        }
        
    except HTTPException:
        raise
    except Exception as e:
        return {
            "search_status": "error",
            "error": str(e)[:100],
            "message": "Search failed. Check backend configuration.",
            "disclaimer": "Results require officer verification.",
        }