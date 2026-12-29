from fastapi import APIRouter

from app.api.v1.routes import checkposts, document_review, emergency_alerts, evidence, incidents, inspections, readiness


router = APIRouter()
router.include_router(checkposts.router)
router.include_router(inspections.router)
router.include_router(incidents.router)
router.include_router(evidence.router)
router.include_router(document_review.router)
router.include_router(readiness.router)
router.include_router(emergency_alerts.router)
