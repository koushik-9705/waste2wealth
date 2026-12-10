from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Query, status

from app.api.dependencies.auth import get_current_user, get_request_service
from app.schemas.common import ApiResponse, Page, ok
from app.schemas.request import (
    RequestCreate,
    RequestFilters,
    RequestHistoryOut,
    RequestOut,
    RequestScheduleBody,
    RequestTransitionBody,
)
from app.services.request_service import RequestService

router = APIRouter(prefix="/requests", tags=["requests"])

Service = Annotated[RequestService, Depends(get_request_service)]
Filters = Annotated[RequestFilters, Query()]


@router.post("", response_model=ApiResponse[RequestOut], status_code=status.HTTP_201_CREATED)
def create_request(data: RequestCreate, service: Service) -> ApiResponse[RequestOut]:
    return ok(service.create(data), "Collection request sent")


@router.get("", response_model=ApiResponse[Page[RequestOut]], dependencies=[Depends(get_current_user)])
def list_requests(service: Service, filters: Filters) -> ApiResponse[Page[RequestOut]]:
    return ok(service.search(filters))


@router.get("/{request_id}", response_model=ApiResponse[RequestOut])
def get_request(request_id: UUID, service: Service) -> ApiResponse[RequestOut]:
    return ok(service.get(str(request_id)))


@router.get("/{request_id}/history", response_model=ApiResponse[list[RequestHistoryOut]])
def get_request_history(request_id: UUID, service: Service) -> ApiResponse[list[RequestHistoryOut]]:
    return ok(service.get_history(str(request_id)))


@router.post("/{request_id}/accept", response_model=ApiResponse[RequestOut])
def accept_request(
    request_id: UUID,
    service: Service,
    body: RequestTransitionBody = Body(default_factory=RequestTransitionBody),
) -> ApiResponse[RequestOut]:
    return ok(service.transition(str(request_id), "accepted", remarks=body.remarks), "Request accepted")


@router.post("/{request_id}/reject", response_model=ApiResponse[RequestOut])
def reject_request(
    request_id: UUID,
    service: Service,
    body: RequestTransitionBody = Body(default_factory=RequestTransitionBody),
) -> ApiResponse[RequestOut]:
    return ok(service.transition(str(request_id), "rejected", remarks=body.remarks), "Request rejected")


@router.post("/{request_id}/schedule", response_model=ApiResponse[RequestOut])
def schedule_request(
    request_id: UUID,
    body: RequestScheduleBody,
    service: Service,
) -> ApiResponse[RequestOut]:
    return ok(
        service.transition(
            str(request_id),
            "scheduled",
            remarks=body.remarks,
            collection_date=body.collection_date.isoformat(),
        ),
        "Collection scheduled",
    )


@router.post("/{request_id}/mark-collected", response_model=ApiResponse[RequestOut])
def mark_collected(
    request_id: UUID,
    service: Service,
    body: RequestTransitionBody = Body(default_factory=RequestTransitionBody),
) -> ApiResponse[RequestOut]:
    return ok(service.transition(str(request_id), "collected", remarks=body.remarks), "Marked as collected")


@router.post("/{request_id}/complete", response_model=ApiResponse[RequestOut])
def complete_request(
    request_id: UUID,
    service: Service,
    body: RequestTransitionBody = Body(default_factory=RequestTransitionBody),
) -> ApiResponse[RequestOut]:
    return ok(service.transition(str(request_id), "completed", remarks=body.remarks), "Collection completed")


@router.post("/{request_id}/cancel", response_model=ApiResponse[RequestOut])
def cancel_request(
    request_id: UUID,
    service: Service,
    body: RequestTransitionBody = Body(default_factory=RequestTransitionBody),
) -> ApiResponse[RequestOut]:
    return ok(service.transition(str(request_id), "cancelled", remarks=body.remarks), "Request cancelled")
