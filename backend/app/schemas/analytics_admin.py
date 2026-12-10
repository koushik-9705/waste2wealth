from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class MonthlyPoint(BaseModel):
    label: str
    listings: int
    requests: int
    recycled_kg: float


class MaterialShare(BaseModel):
    label: str
    value: float


class UserAnalyticsOut(BaseModel):
    my_listings_total: int
    active_listings: int
    requests_total: int
    completed_requests: int
    purchases_total: int = 0
    completed_purchases: int = 0
    sales_total: int = 0
    completed_sales: int = 0
    waste_recycled_kg: float
    co2_saved_kg: float
    monthly: list[MonthlyPoint]
    by_material: list[MaterialShare]


class PublicFeaturedPartner(BaseModel):
    partner_id: str
    organization_name: str
    partner_type: str
    description: str | None = None
    city: str
    state: str


class PublicStatsOut(BaseModel):
    active_listings: int
    verified_partners: int
    cities_covered: int
    recycled_kg: float
    featured_partners: list[PublicFeaturedPartner]


class NotificationOut(BaseModel):
    id: str
    kind: Literal["request", "verification", "listing"]
    title: str
    detail: str
    link: str
    created_at: datetime


class AdminVerificationItem(BaseModel):
    verification_id: str
    partner_id: str
    organization_name: str
    partner_type: str
    city: str
    state: str
    document_type: str
    document_reference: str
    document_url: str | None = None
    verification_status: str
    submitted_at: datetime
    verified_at: datetime | None = None
    rejection_reason: str | None = None


class AdminDashboardOut(BaseModel):
    total_users: int
    total_listings: int
    total_partners: int
    pending_verifications: int
    flagged_listings: int = 0
    total_requests: int
    waste_recycled_kg: float
    growth: list[dict]
    verification_queue: list[AdminVerificationItem]
    recent_users: list[dict]


class AdminResolveFlagBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["dismiss", "cancel_listing"]


class AdminRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    account_type: Literal["generator", "partner", "both", "admin"]


class AdminRejectBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    reason: str = Field(min_length=3, max_length=500)


class AdminListingStatusBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["active", "cancelled"]
