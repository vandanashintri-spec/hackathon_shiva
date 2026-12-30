from fastapi import APIRouter, Depends, HTTPException, Query
from app.api.dependencies.auth import AuthenticatedPrincipal, get_current_principal
from app.api.v1.routes.demo_vehicle_store import find_vehicles

router = APIRouter(prefix="/demo/vehicle-lookup", tags=["synthetic demo"])

@router.get("")
async def lookup_demo_vehicle(
    suffix: str = Query(pattern=r"^[0-9]{4}$"),
    registration: str | None = None,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
):
    matches = find_vehicles(suffix, registration)
    if registration is not None:
        if not matches:
            raise HTTPException(status_code=404, detail="Demo vehicle not found")
        return {"synthetic": True, "vehicle": matches[0]}
    return {"synthetic": True, "count": len(matches), "matches": [
        {"registration": row["registration"], "type": row["type"]} for row in matches
    ]}
