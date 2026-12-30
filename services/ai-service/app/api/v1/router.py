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

from app.api.v1.routes import demo_vehicle_lookup
router.include_router(demo_vehicle_lookup.router)

from app.api.v1.routes import inspection_report
router.include_router(inspection_report.router)

from app.api.v1.routes import inspection_drafts
router.include_router(inspection_drafts.router)

from app.api.v1.routes import photo_reviews
router.include_router(photo_reviews.router)

from app.api.v1.routes import generated_reports
router.include_router(generated_reports.router)

from app.api.v1.routes import anpr
router.include_router(anpr.router)


from app.api.v1.routes import cash_goods
router.include_router(cash_goods.router)

from app.api.v1.routes import evidence_repository
router.include_router(evidence_repository.router)

from app.api.v1.routes import vehicle_identification
router.include_router(vehicle_identification.router)

from app.api.v1.routes import inspection_duplicates
router.include_router(inspection_duplicates.router)
