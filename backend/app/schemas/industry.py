"""Schemas for location-based nearby recycling industry discovery and local additions."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.listing import WasteCategory
from app.schemas.partner import PartnerType

IndustrySource = Literal["web_directory", "community_added"]


class NearbyIndustryCreate(BaseModel):
    organization_name: str = Field(..., min_length=2, max_length=160)
    partner_type: PartnerType = "recycler"
    waste_categories: list[WasteCategory] = Field(..., min_length=1)
    materials: list[str] = Field(..., min_length=1, max_length=20)
    city: str = Field(..., min_length=2, max_length=100)
    state: str = Field(default="", max_length=100)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    contact_phone: str | None = Field(default=None, max_length=40)
    website: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=600)


class NearbyIndustryOut(BaseModel):
    industry_id: str
    organization_name: str
    partner_type: PartnerType
    waste_categories: list[WasteCategory]
    materials: list[str]
    city: str
    state: str
    latitude: float
    longitude: float
    distance_km: float | None = None
    match_score: float | None = None
    match_reason: str | None = None
    matching_factors: list[str] = Field(default_factory=list)
    contact_phone: str | None = None
    website: str | None = None
    map_url: str
    source: IndustrySource
    source_note: str | None = None
    description: str | None = None
