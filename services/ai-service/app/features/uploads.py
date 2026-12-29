from dataclasses import dataclass
from fastapi import HTTPException, UploadFile, status


_SIGNATURES = {
    "application/pdf": (b"%PDF-", ".pdf"),
    "image/jpeg": (b"\xff\xd8\xff", ".jpg"),
    "image/png": (b"\x89PNG\r\n\x1a\n", ".png"),
}


@dataclass(frozen=True)
class ValidatedUpload:
    data: bytes
    mime_type: str
    extension: str


async def read_validated_upload(file: UploadFile, max_bytes: int) -> ValidatedUpload:
    mime_type = (file.content_type or "").lower()
    signature = _SIGNATURES.get(mime_type)
    if signature is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a PDF, JPEG, or PNG document.",
        )

    data = await file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"The upload exceeds the {max_bytes // (1024 * 1024)} MiB limit.",
        )
    expected_signature, extension = signature
    if not data.startswith(expected_signature):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="The file content does not match its declared PDF, JPEG, or PNG type.",
        )
    return ValidatedUpload(data=data, mime_type=mime_type, extension=extension)
