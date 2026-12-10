from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.dependencies.auth import CurrentUser, get_analytics_service, get_current_user
from app.schemas.analytics_admin import NotificationOut, PublicStatsOut, UserAnalyticsOut
from app.schemas.common import ApiResponse, ok
from app.services.analytics_service import AnalyticsService

router = APIRouter(tags=["analytics-and-notifications"])

Service = Annotated[AnalyticsService, Depends(get_analytics_service)]


@router.get("/analytics/public", response_model=ApiResponse[PublicStatsOut])
def get_public_stats(service: Service) -> ApiResponse[PublicStatsOut]:
    return ok(service.get_public_stats())


@router.get("/analytics/me", response_model=ApiResponse[UserAnalyticsOut])
def get_my_analytics(
    service: Service,
    user: CurrentUser = Depends(get_current_user),
) -> ApiResponse[UserAnalyticsOut]:
    return ok(service.get_user_analytics(user.id))


@router.get("/notifications", response_model=ApiResponse[list[NotificationOut]])
def get_my_notifications(
    service: Service,
    user: CurrentUser = Depends(get_current_user),
) -> ApiResponse[list[NotificationOut]]:
    return ok(service.get_notifications(user.id))
