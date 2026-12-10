from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Query
from fastapi.responses import Response

from app.api.dependencies.auth import get_admin_service, require_roles
from app.schemas.analytics_admin import (
    AdminDashboardOut,
    AdminListingStatusBody,
    AdminRejectBody,
    AdminResolveFlagBody,
    AdminRoleUpdate,
    AdminVerificationItem,
)
from app.schemas.common import ApiResponse, ok
from app.services.admin_service import AdminService

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_roles("admin"))],
)

Service = Annotated[AdminService, Depends(get_admin_service)]


@router.get("/dashboard", response_model=ApiResponse[AdminDashboardOut])
def admin_dashboard(service: Service) -> ApiResponse[AdminDashboardOut]:
    return ok(service.get_dashboard())


@router.get("/users", response_model=ApiResponse[list[dict]])
def admin_users(service: Service) -> ApiResponse[list[dict]]:
    return ok(service.list_users())


@router.patch("/users/{user_id}/role", response_model=ApiResponse[dict])
def admin_update_user_role(user_id: UUID, body: AdminRoleUpdate, service: Service) -> ApiResponse[dict]:
    return ok(service.update_user_role(str(user_id), body.account_type), "Role updated")


@router.get("/listings", response_model=ApiResponse[list[dict]])
def admin_listings(service: Service) -> ApiResponse[list[dict]]:
    return ok(service.list_listings())


@router.patch("/listings/{listing_id}/status", response_model=ApiResponse[dict])
def admin_update_listing_status(
    listing_id: UUID,
    body: AdminListingStatusBody,
    service: Service,
) -> ApiResponse[dict]:
    return ok(service.update_listing_status(str(listing_id), body.status), "Listing status updated")


@router.get("/partners", response_model=ApiResponse[list[dict]])
def admin_partners(service: Service) -> ApiResponse[list[dict]]:
    return ok(service.list_partners())


@router.get("/verifications", response_model=ApiResponse[list[AdminVerificationItem]])
def admin_verifications(
    service: Service,
    status: str | None = Query(default=None),
) -> ApiResponse[list[AdminVerificationItem]]:
    return ok(service.list_verifications(status=status))


@router.post("/verifications/{verification_id}/approve", response_model=ApiResponse[dict])
def approve_verification(verification_id: UUID, service: Service) -> ApiResponse[dict]:
    return ok(service.review_verification(str(verification_id), approve=True), "Partner verified")


@router.post("/verifications/{verification_id}/reject", response_model=ApiResponse[dict])
def reject_verification(
    verification_id: UUID,
    service: Service,
    body: AdminRejectBody = Body(...),
) -> ApiResponse[dict]:
    return ok(service.review_verification(str(verification_id), approve=False, reason=body.reason), "Verification rejected")


@router.get("/requests", response_model=ApiResponse[list[dict]])
def admin_requests(service: Service) -> ApiResponse[list[dict]]:
    return ok(service.list_requests())


@router.get("/flagged", response_model=ApiResponse[list[dict]])
def admin_flagged(service: Service) -> ApiResponse[list[dict]]:
    return ok(service.list_flagged())


@router.post("/flagged/{report_id}/resolve", response_model=ApiResponse[dict])
def resolve_flagged(report_id: UUID, body: AdminResolveFlagBody, service: Service) -> ApiResponse[dict]:
    return ok(service.resolve_flagged(str(report_id), body.action), "Report resolved")


@router.get("/reports/{report_type}")
def download_report(report_type: str, service: Service) -> Response:
    filename, content = service.export_csv(report_type)
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
