"""Data access for public.partners, partner_materials, and partner_verifications."""

from postgrest import SyncPostgrestClient
from postgrest.exceptions import APIError

from app.repositories.listing_repository import _escape_like
from app.schemas.partner import PartnerFilters

PARTNER_COLUMNS = (
    "partner_id,profile_id,partner_type,organization_name,description,"
    "contact_person,contact_phone,contact_email,address,city,state,pincode,"
    "verification_status,is_accepting_materials,created_at,updated_at"
)

MATERIAL_COLUMNS = (
    "partner_material_id,partner_id,material_name,waste_category,"
    "minimum_quantity,maximum_quantity,unit,created_at"
)

VERIFICATION_COLUMNS = (
    "verification_id,partner_id,document_type,document_reference,"
    "verification_status,submitted_at,verified_by,verified_at,rejection_reason"
)


class PartnerRepository:
    def __init__(self, db: SyncPostgrestClient):
        self.db = db

    def _matching_partner_ids(self, f: PartnerFilters) -> list[str] | None:
        if not f.material and not f.category:
            return None
        q = self.db.from_("partner_materials").select("partner_id")
        if f.category:
            q = q.eq("waste_category", f.category)
        if f.material:
            q = q.ilike("material_name", f"%{_escape_like(f.material)}%")
        rows = q.execute().data or []
        return list(dict.fromkeys(r["partner_id"] for r in rows))

    def search(self, f: PartnerFilters) -> tuple[list[dict], int]:
        ids = self._matching_partner_ids(f)
        if ids is not None and not ids:
            return [], 0

        start = (f.page - 1) * f.page_size
        q = self._filtered(f, ids, PARTNER_COLUMNS).order("created_at", desc=True).order("partner_id")
        try:
            res = q.range(start, start + f.page_size - 1).execute()
        except APIError as exc:
            if exc.code != "PGRST103":
                raise
            total = self._filtered(f, ids, "partner_id").range(0, 0).execute().count or 0
            return [], total
        return res.data or [], res.count or 0

    def _filtered(self, f: PartnerFilters, ids: list[str] | None, columns: str):
        q = self.db.from_("partners").select(columns, count="exact")
        if ids is not None:
            q = q.in_("partner_id", ids)
        if f.partner_type:
            q = q.eq("partner_type", f.partner_type)
        if f.city:
            q = q.ilike("city", f"%{_escape_like(f.city)}%")
        if f.accepting_only:
            q = q.eq("is_accepting_materials", True)
        if f.search:
            term = _escape_like(f.search)
            q = q.or_(f"organization_name.ilike.%{term}%,city.ilike.%{term}%,description.ilike.%{term}%")
        return q

    def get(self, partner_id: str) -> dict | None:
        res = self.db.from_("partners").select(PARTNER_COLUMNS).eq("partner_id", partner_id).limit(1).execute()
        return res.data[0] if res.data else None

    def get_by_profile(self, profile_id: str) -> dict | None:
        res = self.db.from_("partners").select(PARTNER_COLUMNS).eq("profile_id", profile_id).limit(1).execute()
        return res.data[0] if res.data else None

    def create(self, row: dict) -> dict:
        res = self.db.from_("partners").insert(row).execute()
        return res.data[0]

    def update(self, partner_id: str, fields: dict) -> dict | None:
        res = self.db.from_("partners").update(fields).eq("partner_id", partner_id).execute()
        return res.data[0] if res.data else None

    # ---------- materials ----------
    def materials_for_partners(self, partner_ids: list[str]) -> dict[str, list[dict]]:
        if not partner_ids:
            return {}
        res = (
            self.db.from_("partner_materials")
            .select(MATERIAL_COLUMNS)
            .in_("partner_id", partner_ids)
            .order("created_at")
            .execute()
        )
        grouped: dict[str, list[dict]] = {}
        for row in res.data or []:
            grouped.setdefault(row["partner_id"], []).append(row)
        return grouped

    def add_material(self, row: dict) -> dict:
        res = self.db.from_("partner_materials").insert(row).execute()
        return res.data[0]

    def update_material(self, partner_id: str, material_id: str, fields: dict) -> dict | None:
        res = (
            self.db.from_("partner_materials")
            .update(fields)
            .eq("partner_id", partner_id)
            .eq("partner_material_id", material_id)
            .execute()
        )
        return res.data[0] if res.data else None

    def delete_material(self, partner_id: str, material_id: str) -> bool:
        res = (
            self.db.from_("partner_materials")
            .delete()
            .eq("partner_id", partner_id)
            .eq("partner_material_id", material_id)
            .execute()
        )
        return bool(res.data)

    # ---------- verifications ----------
    def list_verifications(self, partner_id: str) -> list[dict]:
        res = (
            self.db.from_("partner_verifications")
            .select(VERIFICATION_COLUMNS)
            .eq("partner_id", partner_id)
            .order("submitted_at", desc=True)
            .execute()
        )
        return res.data or []

    def create_verification(self, row: dict) -> dict:
        res = self.db.from_("partner_verifications").insert(row).execute()
        return res.data[0]
