from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import JSONResponse
from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.schemas import (
    VehicleInspectionCreated,
    VehicleInspectionRecord,
)
from app.core import settings
from app.infrastructure.supabase_api import supabase_request

import json
import os
import base64
import asyncio

try:
    import cv2
    OPENV3_AVAILABLE = True
except ImportError:
    OPENV3_AVAILABLE = False
    cv2 = None

try:
    import easyocr
    EASYOCR_AVAILABLE = True
    _reader = None
except ImportError:
    EASYOCR_AVAILABLE = False
    easyocr = None
    _reader = None

router = APIRouter(prefix="/anpr", tags=["automatic-number-plate-recognition"])


def _get_easyocr_reader():
    """Lazy-load EasyOCR reader (thread-safe singleton)."""
    global _reader
    if _reader is None and EASYOCR_AVAILABLE:
        _reader = easyocr.Reader(['en'], gpu=False, model_storage_directory=None)
    return _reader


def _preprocess_image_for_ocr(image_bytes: bytes) -> bytes:
    """Preprocess image to improve OCR accuracy for number plates."""
    import numpy as np
    from PIL import Image
    from io import BytesIO
    
    try:
        img = Image.open(BytesIO(image_bytes))
        # Convert to numpy array
        img_array = np.array(img)
        
        # Convert to grayscale if color
        if len(img_array.shape) == 3:
            img_gray = cv2.cvtColor(img_array, cv2.COLOR_RGB2BGR) if OPENV3_AVAILABLE else img_array
            if OPENV3_AVAILABLE:
                img_gray = cv2.cvtColor(img_array, cv2.COLOR_RGB2GRAY)
                # Apply thresholding to binarize
                _, img_thresholded = cv2.threshold(img_gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
            # Resize if very small
            h, w = (img_gray.shape[:2] if OPENV3_AVAILABLE else (img_array.shape[0], img_array.shape[1]))
            if w < 200 or h < 50:
                scale = max(200 / w, 50 / h, 1.0)
                new_w, new_h = int(w * scale), int(h * scale)
                if OPENV3_AVAILABLE:
                    img_gray = cv2.resize(img_gray, (new_w, new_h))
                else:
                    img_gray = cv2.resize(img_gray, (new_w, new_h))
            return cv2.imencode('.jpg', img_gray if OPENV3_AVAILABLE else img_array)[1].tobytes()
        return image_bytes
    except Exception:
        return image_bytes


@router.post("/detect", response_model=dict, summary="Detect and recognize vehicle number plate")
async def anpr_detect(
    file: UploadFile = File(...),
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    """
    Accepts a vehicle image (camera capture or gallery upload).
    Returns:
        - detected_plate_text: Recognized registration number (uppercase, trimmed)
        - plate_confidence: OCR confidence score (0-1)
        - image_path: Reference path in storage
        - processing_status: 'success' or 'failure_reason'
    
    Rules:
    - Never treat OCR result as verified vehicle ownership or legal status
    - Never automatically flag vehicle as suspicious based only on registration
    - Always require officer confirmation before saving
    - Handle blurry images, poor lighting, unreadable plates gracefully
    """
    # Validate file type
    mime_type = (file.content_type or "").lower()
    allowed_types = ["image/jpeg", "image/png", "image/jpg"]
    if mime_type not in allowed_types:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a JPEG or PNG image of the vehicle number plate.",
        )
    
    # Validate file size (max 10MB for ANPR)
    data = await file.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds 10MB limit. Please upload a smaller image.",
        )
    
    # Check for empty file
    if len(data) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image is empty.",
        )
    
    # Preprocess image
    processed_data = _preprocess_image_for_ocr(data)
    
    # Initialize OCR reader
    reader = _get_easyocr_reader()
    
    detected_text = None
    confidence = 0.0
    processing_status = "failure_no_reader"
    
    # Run EasyOCR if available
    if reader is not None and EASYOCR_AVAILABLE:
        try:
            # Run OCR on the processed image
            # EasyOCR expects either a file path, numpy array, or bytes
            import numpy as np
            nparr = np.frombuffer(processed_data, np.uint8)
            if OPENV3_AVAILABLE:
                img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            else:
                from PIL import Image
                from io import BytesIO
                img = np.array(Image.open(BytesIO(processed_data)))
            
            # EasyOCR.readtext returns list of (bbox, text, confidence)
            results = reader.readtext(img, detail=1, paragraph=False, min_contrast=0.1)
            
            if results:
                # Sort by confidence and take best result
                results.sort(key=lambda x: x[2], reverse=True)
                best = results[0]
                detected_text = best[1].strip().upper()
                confidence = best[2]
                
                # Validate registration number format
                # Indian registration format: XX AA 1234 or XX 12 AB 1234
                # Basic validation: at least 3 chars, contains digits and letters
                if detected_text and len(detected_text) >= 3:
                    # Check it has at least some digits and some letters
                    has_digit = any(c.isdigit() for c in detected_text)
                    has_letter = any(c.isalpha() for c in detected_text)
                    if has_digit and has_letter:
                        processing_status = "success"
                    else:
                        # Might still be a plate, but low confidence in format
                        detected_text = None
                        confidence = 0.0
                        processing_status = "low_confidence_no_format_match"
                else:
                    detected_text = None
                    confidence = 0.0
                    processing_status = "low_confidence_short_text"
            else:
                processing_status = "no_text_detected"
                
        except Exception as e:
            # OCR failed - don't crash, return appropriate status
            detected_text = None
            confidence = 0.0
            processing_status = f"ocr_error:{str(e)[:50]}"
    else:
        processing_status = "easyocr_not_available"
    
    # Generate a storage path reference (don't actually upload yet - officer confirms)
    import time
    timestamp = int(time.time())
    file_ext = os.path.splitext(file.filename or "image.jpg")[1].lower() or ".jpg"
    storage_filename = f"anpr/{timestamp}{file_ext}"
    
    result = {
        "detected_plate_text": detected_text or "",
        "plate_confidence": round(confidence, 4),
        "processing_status": processing_status,
        "image_reference": storage_filename,
        "original_filename": file.filename or "unknown",
    }
    
    # Disclaimer - never treat as verified ownership
    if detected_text and processing_status == "success":
        result["disclaimer"] = (
            "AI-generated recognition requires officer verification. "
            "This is not a legal enforcement decision. Always verify the registration "
            "manually before populating inspection forms."
        )
    else:
        result["disclaimer"] = (
            "Image analysis completed. OCR may not have detected a valid number plate. "
            "Please verify visually and correct any recognition errors."
        )
    
    return result