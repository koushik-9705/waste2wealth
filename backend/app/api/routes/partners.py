from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status

from app.api.dependencies.auth import get_current_profile, get_current_user, get_partner_service
from app.schemas.common import ApiResponse, Page, ok
from app.schemas.industry import NearbyIndustryCreate, NearbyIndustryOut
from app.schemas.listing import WasteCategory
from app.schemas.partner import (
    PartnerFilters,
    PartnerMaterialIn,
    PartnerMaterialOut,
    PartnerMaterialUpdate,
    PartnerOnboardingCreate,
    PartnerOut,
    PartnerUpdate,
    PartnerVerificationOut,
)
from app.schemas.profile import ProfileOut
from app.services.industry_discovery import add_local_industry, discover_nearby_industries
from app.services.partner_service import MAX_DOC_BYTES, PartnerService

router = APIRouter(prefix="/partners", tags=["partners"])

Service = Annotated[PartnerService, Depends(get_partner_service)]
Filters = Annotated[PartnerFilters, Query()]


@router.get("/nearby", response_model=ApiResponse[list[NearbyIndustryOut]])
def list_nearby_industries(
    location: str = Query(default="", description="City, town, or district"),
    latitude: float | None = Query(default=None, ge=-90, le=90),
    longitude: float | None = Query(default=None, ge=-180, le=180),
    category: WasteCategory | None = Query(default=None),
    material: str | None = Query(default=None),
    limit: int = Query(default=12, ge=1, le=30),
) -> ApiResponse[list[NearbyIndustryOut]]:
    """Discover real nearby recycling & biomass industries by GPS or city without admin setup."""
    return ok(
        discover_nearby_industries(
            location=location,
            latitude=latitude,
            longitude=longitude,
            category=category,
            material=material,
            limit=limit,
        )
    )


@router.post("/nearby", response_model=ApiResponse[NearbyIndustryOut], status_code=status.HTTP_201_CREATED)
def create_nearby_industry(
    data: NearbyIndustryCreate,
    profile: ProfileOut = Depends(get_current_profile),
) -> ApiResponse[NearbyIndustryOut]:
    """Add a local recycling industry for a location immediately (no admin approval needed)."""
    return ok(add_local_industry(data, added_by=profile.user_id), "Local recycling industry added and active")


@router.get("", response_model=ApiResponse[Page[PartnerOut]], dependencies=[Depends(get_current_user)])
def list_partners(service: Service, filters: Filters) -> ApiResponse[Page[PartnerOut]]:
    """Active recycling partners directory."""
    return ok(service.search(filters))


@router.post("/onboarding", response_model=ApiResponse[PartnerOut], status_code=status.HTTP_201_CREATED)
def onboard_partner(
    data: PartnerOnboardingCreate,
    service: Service,
    profile: ProfileOut = Depends(get_current_profile),
) -> ApiResponse[PartnerOut]:
    return ok(service.onboard(profile, data), "Partner profile created and activated")


@router.get("/me", response_model=ApiResponse[PartnerOut])
def get_my_partner(service: Service) -> ApiResponse[PartnerOut]:
    return ok(service.get_my_partner())


@router.patch("/me", response_model=ApiResponse[PartnerOut])
def update_my_partner(changes: PartnerUpdate, service: Service) -> ApiResponse[PartnerOut]:
    return ok(service.update_my_partner(changes), "Partner profile updated")


@router.get("/me/materials", response_model=ApiResponse[list[PartnerMaterialOut]])
def list_my_materials(service: Service) -> ApiResponse[list[PartnerMaterialOut]]:
    return ok(service.list_my_materials())


@router.post("/me/materials", response_model=ApiResponse[PartnerMaterialOut], status_code=status.HTTP_201_CREATED)
def add_my_material(data: PartnerMaterialIn, service: Service) -> ApiResponse[PartnerMaterialOut]:
    return ok(service.add_material(data), "Accepted material added")


@router.patch("/me/materials/{material_id}", response_model=ApiResponse[PartnerMaterialOut])
def update_my_material(material_id: UUID, changes: PartnerMaterialUpdate, service: Service) -> ApiResponse[PartnerMaterialOut]:
    return ok(service.update_material(str(material_id), changes), "Accepted material updated")


@router.delete("/me/materials/{material_id}", response_model=ApiResponse[None])
def delete_my_material(material_id: UUID, service: Service) -> ApiResponse[None]:
    service.delete_material(str(material_id))
    return ok(None, "Accepted material removed")


@router.get("/me/verifications", response_model=ApiResponse[list[PartnerVerificationOut]])
def list_my_verifications(service: Service) -> ApiResponse[list[PartnerVerificationOut]]:
    return ok(service.list_my_verifications())


@router.post("/me/verifications", response_model=ApiResponse[PartnerVerificationOut], status_code=status.HTTP_201_CREATED)
def submit_verification(
    service: Service,
    document_type: str = Form(..., min_length=2, max_length=100),
    document_reference: str | None = Form(default=None),
    file: UploadFile | None = File(default=None),
) -> ApiResponse[PartnerVerificationOut]:
    content = file.file.read(MAX_DOC_BYTES + 1) if file is not None else None
    return ok(
        service.submit_verification(
            document_type=document_type,
            document_reference=document_reference,
            file_content=content,
            filename=file.filename if file else None,
        ),
        "Verification submitted",
    )


@router.get("/{partner_id}", response_model=ApiResponse[PartnerOut], dependencies=[Depends(get_current_user)])
def get_partner(partner_id: UUID, service: Service) -> ApiResponse[PartnerOut]:
    return ok(service.get(str(partner_id)))
