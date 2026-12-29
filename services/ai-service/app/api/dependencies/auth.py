from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable
from uuid import UUID

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core import settings
from app.infrastructure.supabase_api import (
    SupabaseRequestError,
    supabase_headers,
    supabase_request,
)


bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    user_id: UUID
    access_token: str
    role_codes: frozenset[str]


def _parse_timestamp(value: str | None) -> datetime | None:
    if value is None:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


async def _verified_user(access_token: str) -> UUID:
    if not settings.SUPABASE_URL or not settings.SUPABASE_PUBLISHABLE_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Backend Supabase URL and publishable key are not configured.",
        )
    try:
        headers = supabase_headers(access_token)
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(
                f"{settings.SUPABASE_URL.rstrip('/')}/auth/v1/user",
                headers=headers,
            )
    except httpx.HTTPError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not verify the Supabase session.",
        ) from None

    if response.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The Supabase access token is invalid or expired.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if response.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase session verification is unavailable.",
        )

    try:
        user_id = UUID(response.json()["id"])
    except (ValueError, KeyError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase returned an invalid user identity.",
        ) from None
    return user_id


async def get_current_principal(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedPrincipal:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="A Supabase bearer access token is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user_id = await _verified_user(credentials.credentials)

    try:
        profiles = await supabase_request(
            "GET",
            "/rest/v1/profiles",
            credentials.credentials,
            params={"select": "id,is_active", "id": f"eq.{user_id}", "limit": "1"},
        )
        if not profiles or not profiles[0].get("is_active"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="An active CheckPost profile is required.",
            )

        assignments = await supabase_request(
            "GET",
            "/rest/v1/profile_roles",
            credentials.credentials,
            params={
                "select": "role_id,valid_from,valid_until",
                "profile_id": f"eq.{user_id}",
            },
        )
        now = datetime.now(timezone.utc)
        active_role_ids: set[str] = set()
        for assignment in assignments or []:
            starts_at = _parse_timestamp(assignment.get("valid_from"))
            ends_at = _parse_timestamp(assignment.get("valid_until"))
            if starts_at and starts_at <= now and (ends_at is None or ends_at > now):
                active_role_ids.add(assignment["role_id"])

        role_codes: set[str] = set()
        if active_role_ids:
            id_filter = "in.(" + ",".join(sorted(active_role_ids)) + ")"
            roles = await supabase_request(
                "GET",
                "/rest/v1/roles",
                credentials.credentials,
                params={
                    "select": "id,code,is_active",
                    "id": id_filter,
                    "is_active": "eq.true",
                },
            )
            role_codes = {
                role["code"]
                for role in roles or []
                if role.get("is_active") and role.get("code") in {"field_officer", "supervisor", "admin"}
            }
    except SupabaseRequestError as error:
        if error.status_code in (401, 403):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Supabase RLS did not allow profile and role verification.",
            ) from None
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not verify the active CheckPost profile and roles.",
        ) from None

    if not role_codes:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No active CheckPost role is assigned to this profile.",
        )
    return AuthenticatedPrincipal(
        user_id=user_id,
        access_token=credentials.credentials,
        role_codes=frozenset(role_codes),
    )


def require_roles(*required_roles: str) -> Callable:
    async def dependency(
        principal: AuthenticatedPrincipal = Depends(get_current_principal),
    ) -> AuthenticatedPrincipal:
        if not principal.role_codes.intersection(required_roles):
            allowed = ", ".join(required_roles)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"An active {allowed} role is required.",
            )
        return principal

    return dependency
