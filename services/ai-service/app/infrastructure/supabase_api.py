from __future__ import annotations

from typing import Any
from typing import NoReturn
from urllib.parse import quote

import httpx
from fastapi import HTTPException, status

from app.core import settings


class SupabaseRequestError(Exception):
    def __init__(self, status_code: int):
        super().__init__("Supabase request failed.")
        self.status_code = status_code


def supabase_is_configured() -> bool:
    return bool(settings.SUPABASE_URL and settings.SUPABASE_PUBLISHABLE_KEY)


def supabase_headers(access_token: str, *, prefer: str | None = None) -> dict[str, str]:
    if not supabase_is_configured():
        raise RuntimeError("Supabase server configuration is incomplete.")
    headers = {
        "apikey": settings.SUPABASE_PUBLISHABLE_KEY or "",
        "Authorization": f"Bearer {access_token}",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


async def supabase_request(
    method: str,
    path: str,
    access_token: str,
    *,
    params: dict[str, str] | None = None,
    json_body: Any = None,
    content: bytes | None = None,
    content_type: str | None = None,
    prefer: str | None = None,
) -> Any:
    if not supabase_is_configured():
        raise RuntimeError("Supabase server configuration is incomplete.")

    headers = supabase_headers(access_token, prefer=prefer)
    if content_type:
        headers["Content-Type"] = content_type

    async with httpx.AsyncClient(timeout=45.0) as client:
        try:
            response = await client.request(
                method,
                f"{settings.SUPABASE_URL.rstrip('/')}/{path.lstrip('/')}",
                headers=headers,
                params=params,
                json=json_body,
                content=content,
            )
        except httpx.HTTPError:
            raise SupabaseRequestError(502) from None

    if response.status_code >= 400:
        raise SupabaseRequestError(response.status_code)
    if not response.content:
        return None
    try:
        return response.json()
    except ValueError:
        raise SupabaseRequestError(502) from None


def raise_supabase_http_error(error: SupabaseRequestError, action: str) -> NoReturn:
    if error.status_code == 404:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{action} was not found or is not visible.")
    if error.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Supabase RLS or role permissions do not allow this {action.lower()}.",
        )
    if error.status_code == 409:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"The {action.lower()} conflicts with an existing record.",
        )
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Local Supabase could not complete the {action.lower()}.",
    )


def storage_object_path(checkpost_id: str, object_name: str) -> str:
    return f"checkposts/{quote(checkpost_id, safe='')}/{quote(object_name, safe='')}"
