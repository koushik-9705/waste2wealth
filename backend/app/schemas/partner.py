from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

PartnerType = Literal["buyer", "recycler", "refurbisher", "collection_agency", "processor"]
VerificationStatus = Literal["pending", "verified", "rejected"]
WasteCategory = Literal["agricultural", "electronic"]
Unit = Literal["kg", "tonne", "piece", "litre"]

MAX_PAGE_SIZE = 100


class PartnerMaterialIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    material_name: str = Field(min_length=2, max_length=120)
    waste_category: WasteCategory
    minimum_quantity: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    maximum_quantity: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    unit: Unit

    @model_validator(mode="after")
    def _range_valid(self):
        if (
            self.minimum_quantity is not None
            and self.maximum_quantity is not None
            and self.maximum_quantity < self.minimum_quantity
        ):
            raise ValueError("maximum_quantity must be greater than or equal to minimum_quantity")
        return self


class PartnerMaterialUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    material_name: str | None = Field(default=None, min_length=2, max_length=120)
    waste_category: WasteCategory | None = None
    minimum_quantity: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    maximum_quantity: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    unit: Unit | None = None


class PartnerMaterialOut(BaseModel):
    partner_material_id: str
    partner_id: str
    material_name: str
    waste_category: WasteCategory
    minimum_quantity: Decimal | None = None
    maximum_quantity: Decimal | None = None
    unit: str
    created_at: datetime


class PartnerOnboardingCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    partner_type: PartnerType
    organization_name: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    contact_person: str | None = Field(default=None, max_length=120)
    contact_phone: str | None = Field(default=None, max_length=20)
    contact_email: str | None = Field(default=None, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    address: str = Field(min_length=3, max_length=500)
    city: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    pincode: str | None = Field(default=None, pattern=r"^\d{6}$")
    materials: list[PartnerMaterialIn] = Field(default_factory=list, max_length=20)


class PartnerUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    partner_type: PartnerType | None = None
    organization_name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    contact_person: str | None = Field(default=None, max_length=120)
    contact_phone: str | None = Field(default=None, max_length=20)
    contact_email: str | None = Field(default=None, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    address: str | None = Field(default=None, min_length=3, max_length=500)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    state: str | None = Field(default=None, min_length=2, max_length=100)
    pincode: str | None = Field(default=None, pattern=r"^\d{6}$")
    is_accepting_materials: bool | None = None


class PartnerOut(BaseModel):
    partner_id: str
    profile_id: str
    partner_type: PartnerType
    organization_name: str
    description: str | None = None
    contact_person: str | None = None
    contact_phone: str | None = None
    contact_email: str | None = None
    address: str
    city: str
    state: str
    pincode: str | None = None
    verification_status: VerificationStatus
    is_accepting_materials: bool
    materials: list[PartnerMaterialOut] = []
    is_own: bool = False
    created_at: datetime
    updated_at: datetime


class PartnerFilters(BaseModel):
    partner_type: PartnerType | None = None
    city: str | None = Field(default=None, max_length=100)
    material: str | None = Field(default=None, max_length=120)
    category: WasteCategory | None = None
    accepting_only: bool = False
    search: str | None = Field(default=None, max_length=120)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=MAX_PAGE_SIZE)


class PartnerVerificationOut(BaseModel):
    verification_id: str
    partner_id: str
    document_type: str
    document_reference: str
    document_url: str | None = None
    verification_status: VerificationStatus
    submitted_at: datetime
    verified_by: str | None = None
    verified_at: datetime | None = None
    rejection_reason: str | None = None
