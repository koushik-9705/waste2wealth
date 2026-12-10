"""Collection request business rules & transition orchestration."""

from decimal import Decimal

from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.integrations.supabase.client import admin_client
from app.repositories.request_repository import RequestRepository
from app.schemas.common import Page
from app.schemas.request import RequestCreate, RequestFilters, RequestHistoryOut, RequestOut

REVEAL_CONTACT_STATUSES = {"pending", "accepted", "scheduled", "collected", "completed"}


def _jsonable(fields: dict) -> dict:
    out = {}
    for k, v in fields.items():
        if isinstance(v, Decimal):
            out[k] = str(v)
        elif hasattr(v, "isoformat"):
            out[k] = v.isoformat()
        else:
            out[k] = v
    return out


class RequestService:
    def __init__(self, repo: RequestRepository, user_id: str, is_admin: bool = False):
        self.repo = repo
        self.user_id = user_id
        self.is_admin = is_admin

    def _enrich(self, rows: list[dict], include_history: bool = True) -> list[RequestOut]:
        if not rows:
            return []
        req_ids = [r["request_id"] for r in rows]
        listing_ids = list(dict.fromkeys(r["listing_id"] for r in rows))
        partner_ids = list(dict.fromkeys(r["partner_id"] for r in rows))

        history_map = self.repo.history_for_many(req_ids) if include_history else {}

        listings_map: dict[str, dict] = {}
        partners_map: dict[str, dict] = {}
        owners_map: dict[str, dict] = {}
        try:
            adm = admin_client()
            l_res = (
                adm.table("waste_listings")
                .select("listing_id,owner_id,material_name,waste_category,unit,status,location")
                .in_("listing_id", listing_ids)
                .execute()
            )
            listings_map = {r["listing_id"]: r for r in (l_res.data or [])}

            p_res = (
                adm.table("partners")
                .select("partner_id,profile_id,organization_name,city,contact_phone,contact_email")
                .in_("partner_id", partner_ids)
                .execute()
            )
            partners_map = {r["partner_id"]: r for r in (p_res.data or [])}

            profile_ids = list(
                dict.fromkeys(
                    [l["owner_id"] for l in listings_map.values() if l.get("owner_id")]
                    + [r["requester_id"] for r in rows if r.get("requester_id")]
                )
            )
            if profile_ids:
                o_res = (
                    adm.table("profiles")
                    .select("user_id,full_name,phone")
                    .in_("user_id", profile_ids)
                    .execute()
                )
                owners_map = {r["user_id"]: r for r in (o_res.data or [])}
        except Exception:
            pass

        out: list[RequestOut] = []
        for row in rows:
            listing = listings_map.get(row["listing_id"], {})
            partner = partners_map.get(row["partner_id"], {})
            owner = owners_map.get(listing.get("owner_id", ""), {})
            requester = owners_map.get(row.get("requester_id", ""), {})
            is_owner = listing.get("owner_id") == self.user_id
            is_partner = partner.get("profile_id") == self.user_id or row["requester_id"] == self.user_id
            role = "owner" if is_owner else ("partner" if is_partner else "admin")

            reveal = row["request_status"] in REVEAL_CONTACT_STATUSES or self.is_admin
            hist = [RequestHistoryOut.model_validate(h) for h in history_map.get(row["request_id"], [])]
            buyer_phone = partner.get("contact_phone") or requester.get("phone")
            out.append(
                RequestOut(
                    **row,
                    material_name=listing.get("material_name"),
                    waste_category=listing.get("waste_category"),
                    unit=listing.get("unit"),
                    listing_status=listing.get("status"),
                    listing_location=listing.get("location"),
                    owner_id=listing.get("owner_id"),
                    owner_name=owner.get("full_name"),
                    partner_name=partner.get("organization_name") or requester.get("full_name"),
                    partner_city=partner.get("city"),
                    role_in_request=role,
                    contact_phone=buyer_phone if reveal else None,
                    contact_email=partner.get("contact_email") if reveal else None,
                    owner_phone=owner.get("phone") if reveal else None,
                    history=hist,
                )
            )
        return out

    def search(self, filters: RequestFilters) -> Page[RequestOut]:
        owned_listing_ids: list[str] | None = None
        own_partner_id: str | None = None
        if filters.role == "incoming":
            l_res = self.repo.db.from_("waste_listings").select("listing_id").eq("owner_id", self.user_id).execute()
            owned_listing_ids = [r["listing_id"] for r in (l_res.data or [])]
        elif filters.role == "outgoing":
            p_res = self.repo.db.from_("partners").select("partner_id").eq("profile_id", self.user_id).limit(1).execute()
            own_partner_id = p_res.data[0]["partner_id"] if p_res.data else None

        rows, total = self.repo.search(filters, owned_listing_ids, own_partner_id)
        return Page.build(self._enrich(rows), filters.page, filters.page_size, total)

    def get(self, request_id: str) -> RequestOut:
        row = self.repo.get(request_id)
        if row is None:
            raise NotFoundError("Collection request not found")
        return self._enrich([row])[0]

    def get_history(self, request_id: str) -> list[RequestHistoryOut]:
        row = self.repo.get(request_id)
        if row is None:
            raise NotFoundError("Collection request not found")
        return [RequestHistoryOut.model_validate(h) for h in self.repo.history(request_id)]

    def _ensure_buyer_partner(self, contact_phone: str | None = None) -> tuple[dict, bool]:
        """Return (partner_row, is_verified_accepting). Auto-creates a buyer record
        for unified buyer-seller accounts if the user has not registered as a partner yet."""
        adm = admin_client()
        cleaned_phone = (contact_phone or "").strip() or None
        p_res = (
            adm.table("partners")
            .select("partner_id,verification_status,is_accepting_materials,contact_phone")
            .eq("profile_id", self.user_id)
            .limit(1)
            .execute()
        )
        if cleaned_phone:
            try:
                adm.table("profiles").update({"phone": cleaned_phone}).eq("user_id", self.user_id).is_("phone", "null").execute()
            except Exception:
                pass

        if p_res.data:
            partner = p_res.data[0]
            if not partner["is_accepting_materials"]:
                raise ConflictError("Your partner/buyer profile is currently paused from accepting materials")
            if cleaned_phone and not partner.get("contact_phone"):
                try:
                    adm.table("partners").update({"contact_phone": cleaned_phone}).eq("partner_id", partner["partner_id"]).execute()
                    partner["contact_phone"] = cleaned_phone
                except Exception:
                    pass
            return partner, partner["verification_status"] == "verified"

        prof_res = (
            adm.table("profiles")
            .select("user_id,full_name,phone,account_type,organization_name,address,city,state,pincode")
            .eq("user_id", self.user_id)
            .limit(1)
            .execute()
        )
        prof = prof_res.data[0] if prof_res.data else {}
        partner = (
            adm.table("partners")
            .insert({
                "profile_id": self.user_id,
                "partner_type": "buyer",
                "organization_name": prof.get("organization_name") or prof.get("full_name") or "Waste2Wealth Buyer",
                "contact_person": prof.get("full_name"),
                "contact_phone": cleaned_phone or prof.get("phone"),
                "address": prof.get("address") or "Provided at collection request",
                "city": prof.get("city") or "India",
                "state": prof.get("state") or "India",
                "pincode": prof.get("pincode"),
                "verification_status": "pending",
                "is_accepting_materials": True,
            })
            .execute()
            .data[0]
        )
        if prof.get("account_type") == "generator":
            adm.table("profiles").update({"account_type": "both"}).eq("user_id", self.user_id).execute()
        return partner, False

    def create(self, data: RequestCreate) -> RequestOut:
        partner, is_verified = self._ensure_buyer_partner(data.contact_phone)

        l_res = (
            self.repo.db.from_("waste_listings")
            .select("listing_id,owner_id,quantity,status")
            .eq("listing_id", data.listing_id)
            .limit(1)
            .execute()
        )
        if not l_res.data:
            raise NotFoundError("Listing not found")
        listing = l_res.data[0]
        if listing["owner_id"] == self.user_id:
            raise ForbiddenError("You cannot send a purchase request on your own listing")
        if listing["status"] != "active":
            raise ConflictError(f"Listing is not available (status: {listing['status']})")
        if data.requested_quantity > Decimal(str(listing["quantity"])):
            raise ConflictError("Requested quantity exceeds available listing quantity")

        # Prevent duplicate open request by the same buyer/partner on the same listing.
        dup = (
            self.repo.db.from_("collection_requests")
            .select("request_id")
            .eq("listing_id", data.listing_id)
            .eq("partner_id", partner["partner_id"])
            .in_("request_status", ["pending", "accepted", "scheduled", "collected"])
            .limit(1)
            .execute()
        )
        if dup.data:
            raise ConflictError("You already have an active request for this listing")

        payload = {
            **_jsonable(data.model_dump(exclude={"contact_phone"})),
            "partner_id": partner["partner_id"],
            "requester_id": self.user_id,
            "request_status": "pending",
        }
        if is_verified:
            created = self.repo.create(payload)
        else:
            # Unified buyer-seller flow: allow unverified buyers to send purchase requests
            # while keeping verified status reserved for vetted recycling partners.
            created = admin_client().table("collection_requests").insert(payload).execute().data[0]
        return self._enrich([created])[0]

    def transition(
        self,
        request_id: str,
        new_status: str,
        remarks: str | None = None,
        collection_date: str | None = None,
    ) -> RequestOut:
        updated = self.repo.transition(request_id, new_status, remarks=remarks, collection_date=collection_date)

        # Auto-reject any competing pending requests when one is accepted for a listing.
        if new_status == "accepted":
            try:
                others = (
                    admin_client()
                    .table("collection_requests")
                    .select("request_id")
                    .eq("listing_id", updated["listing_id"])
                    .eq("request_status", "pending")
                    .neq("request_id", updated["request_id"])
                    .execute()
                )
                for other in others.data or []:
                    self.repo.transition(
                        other["request_id"],
                        "rejected",
                        remarks="Another collection request was accepted for this listing",
                    )
            except Exception:
                pass

        return self._enrich([updated])[0]
