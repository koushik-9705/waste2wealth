from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel


class MatchPartnerSummary(BaseModel):
    partner_id: str
    organization_name: str
    partner_type: str
    description: str | None = None
    city: str
    state: str
    verification_status: str
    is_accepting_materials: bool
    materials: list[str] = []
    distance_km: float | None = None
    source: str = "platform_partner"
    website: str | None = None
    map_url: str | None = None
    contact_phone: str | None = None


class MatchResultOut(BaseModel):
    match_id: str | None = None
    listing_id: str
    listing_material: str | None = None
    listing_quantity: Decimal | None = None
    listing_unit: str | None = None
    listing_location: str | None = None
    partner_id: str
    match_score: Decimal
    match_reason: str
    matching_factors: dict = {}
    is_recommended: bool = False
    distance_km: float | None = None
    source: str = "platform_partner"
    partner: MatchPartnerSummary | None = None
    created_at: datetime | None = None


class PartnerListingMatchOut(BaseModel):
    listing_id: str
    material_name: str
    waste_category: str
    quantity: Decimal
    unit: str
    material_condition: str
    location: str
    expected_price: Decimal | None = None
    match_score: int
    match_reason: str


class KnowledgeSourceOut(BaseModel):
    source_id: str
    title: str
    source_type: str
    source_url: str | None = None


class RecommendationOut(BaseModel):
    recommendation_id: str
    listing_id: str
    recommendation_type: str
    recommendation_text: str
    confidence_score: Decimal | None = None
    ai_details: dict = {}
    sources: list[KnowledgeSourceOut] = []
    created_at: datetime
