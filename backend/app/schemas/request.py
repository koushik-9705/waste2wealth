from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

RequestStatus = Literal[
    "pending",
    "accepted",
    "rejected",
    "scheduled",
    "collected",
    "completed",
    "cancelled",
]

MAX_PAGE_SIZE = 100


class RequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    listing_id: str
    requested_quantity: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    offered_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    collection_location: str = Field(min_length=2, max_length=300)
    proposed_collection_date: datetime | None = None
    contact_phone: str | None = Field(default=None, max_length=20)
    message: str | None = Field(default=None, max_length=1000)


class RequestTransitionBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    remarks: str | None = Field(default=None, max_length=500)


class RequestScheduleBody(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    collection_date: datetime
    remarks: str | None = Field(default=None, max_length=500)


class RequestHistoryOut(BaseModel):
    history_id: str
    request_id: str
    previous_status: RequestStatus | None = None
    new_status: RequestStatus
    changed_by: str | None = None
    remarks: str | None = None
    changed_at: datetime


class RequestOut(BaseModel):
    request_id: str
    listing_id: str
    partner_id: str
    requester_id: str
    requested_quantity: Decimal
    offered_price: Decimal | None = None
    collection_location: str
    proposed_collection_date: datetime | None = None
    request_status: RequestStatus
    message: str | None = None
    created_at: datetime
    updated_at: datetime
    # Enriched display fields
    material_name: str | None = None
    waste_category: str | None = None
    unit: str | None = None
    listing_status: str | None = None
    listing_location: str | None = None
    owner_id: str | None = None
    owner_name: str | None = None
    partner_name: str | None = None
    partner_city: str | None = None
    role_in_request: Literal["owner", "partner", "admin"] = "owner"
    # Revealed only once accepted/scheduled/collected/completed
    contact_phone: str | None = None
    contact_email: str | None = None
    owner_phone: str | None = None
    history: list[RequestHistoryOut] = []


class RequestFilters(BaseModel):
    role: Literal["all", "incoming", "outgoing"] = "all"
    status: RequestStatus | None = None
    listing_id: str | None = None
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=MAX_PAGE_SIZE)
