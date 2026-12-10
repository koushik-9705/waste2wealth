from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from app.api.dependencies.auth import get_ai_service, get_matching_service
from app.schemas.common import ApiResponse, ok
from app.schemas.intelligence import MatchResultOut, PartnerListingMatchOut, RecommendationOut
from app.services.ai_service import AiService
from app.services.matching_service import MatchingService

router = APIRouter(tags=["matching-and-ai"])

Matching = Annotated[MatchingService, Depends(get_matching_service)]
Ai = Annotated[AiService, Depends(get_ai_service)]


@router.get("/listings/{listing_id}/matches", response_model=ApiResponse[list[MatchResultOut]])
def get_listing_matches(listing_id: UUID, service: Matching) -> ApiResponse[list[MatchResultOut]]:
    return ok(service.get_listing_matches(str(listing_id)))


@router.post("/listings/{listing_id}/matches/refresh", response_model=ApiResponse[list[MatchResultOut]])
def refresh_listing_matches(listing_id: UUID, service: Matching) -> ApiResponse[list[MatchResultOut]]:
    return ok(service.refresh_listing_matches(str(listing_id)), "Matches refreshed")


@router.get("/matches/mine", response_model=ApiResponse[list[MatchResultOut]])
def my_listing_matches(service: Matching) -> ApiResponse[list[MatchResultOut]]:
    return ok(service.my_listing_matches())


@router.get("/partners/me/matches", response_model=ApiResponse[list[PartnerListingMatchOut]])
def my_partner_matches(service: Matching) -> ApiResponse[list[PartnerListingMatchOut]]:
    return ok(service.my_partner_matches())


@router.get("/listings/{listing_id}/recommendations", response_model=ApiResponse[list[RecommendationOut]])
def get_listing_recommendations(listing_id: UUID, service: Ai) -> ApiResponse[list[RecommendationOut]]:
    return ok(service.list_for_listing(str(listing_id)))


@router.post("/listings/{listing_id}/recommendations/generate", response_model=ApiResponse[RecommendationOut])
def generate_listing_recommendation(listing_id: UUID, service: Ai) -> ApiResponse[RecommendationOut]:
    return ok(service.generate(str(listing_id)), "Recommendation generated")
