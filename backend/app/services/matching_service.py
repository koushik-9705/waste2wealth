"""Deterministic, explainable partner-listing matching engine."""

from decimal import Decimal
from typing import Any, cast
from urllib.parse import quote_plus

from app.core.exceptions import ForbiddenError, NotFoundError
from app.integrations.supabase.client import admin_client
from app.repositories.listing_repository import ListingRepository
from app.schemas.intelligence import MatchPartnerSummary, MatchResultOut, PartnerListingMatchOut
from app.services.industry_discovery import discover_nearby_industries, distance_km, geocode_location

_MASS_TO_KG = {"kg": Decimal("1"), "tonne": Decimal("1000")}


def _normalize_qty(qty: Decimal, unit: str) -> tuple[Decimal, str]:
    if unit in _MASS_TO_KG:
        return qty * _MASS_TO_KG[unit], "kg"
    return qty, unit


def _tokenize(text: str | None) -> set[str]:
    if not text:
        return set()
    return {
        tok
        for tok in "".join(ch.lower() if ch.isalnum() else " " for ch in text).split()
        if len(tok) >= 2
    }


def score_listing_partner(listing: dict, partner: dict, materials: list[dict]) -> tuple[int, str, dict]:
    """Compute a 0-100 match score and human-readable explanation."""
    if not partner.get("is_accepting_materials", True):
        return 0, "Partner is currently not accepting materials", {"accepting": False}

    l_cat = listing["waste_category"]
    l_mat = (listing["material_name"] or "").lower()
    l_tokens = _tokenize(l_mat)
    l_qty, l_unit = _normalize_qty(Decimal(str(listing["quantity"])), listing["unit"])

    # 1. Material & category compatibility (max 45 pts)
    mat_score = 0
    best_mat = None
    for m in materials:
        m_name = (m["material_name"] or "").lower()
        m_tokens = _tokenize(m_name)
        if m_name == l_mat or (m_name in l_mat or l_mat in m_name):
            if 45 > mat_score:
                mat_score, best_mat = 45, m
        elif l_tokens & m_tokens:
            if 38 > mat_score:
                mat_score, best_mat = 38, m
        elif m["waste_category"] == l_cat:
            if 26 > mat_score:
                mat_score, best_mat = 26, m

    if mat_score == 0:
        return 0, "Partner does not accept this waste category", {"material_score": 0}

    # 2. Quantity fit (max 20 pts)
    qty_score = 12
    qty_note = "flexible quantity"
    if best_mat is not None:
        m_unit = best_mat["unit"]
        min_q = best_mat.get("minimum_quantity")
        max_q = best_mat.get("maximum_quantity")
        n_min, min_u = _normalize_qty(Decimal(str(min_q)), m_unit) if min_q is not None else (None, l_unit)
        n_max, max_u = _normalize_qty(Decimal(str(max_q)), m_unit) if max_q is not None else (None, l_unit)
        if min_u == l_unit and max_u == l_unit:
            in_min = n_min is None or l_qty >= n_min
            in_max = n_max is None or l_qty <= n_max
            if in_min and in_max:
                qty_score, qty_note = 20, "quantity fits accepted range"
            else:
                qty_score, qty_note = 8, "quantity outside preferred range"

    # 3. Location proximity (max 20 pts)
    loc_tokens = _tokenize(listing.get("location"))
    city_tokens = _tokenize(partner.get("city"))
    state_tokens = _tokenize(partner.get("state"))
    if loc_tokens & city_tokens:
        loc_score, loc_note = 20, f"located in {partner.get('city')}"
    elif loc_tokens & state_tokens:
        loc_score, loc_note = 13, f"serves {partner.get('state')}"
    else:
        loc_score, loc_note = 5, f"based in {partner.get('city')}, {partner.get('state')}"

    # 4. Verification & readiness (max 15 pts)
    verified = partner.get("verification_status") == "verified"
    ver_score = 15 if verified else 5
    ver_note = "verified partner" if verified else "verification pending"

    total = min(100, mat_score + qty_score + loc_score + ver_score)
    reasons = [
        f"accepts {best_mat['material_name']}" if best_mat else f"accepts {l_cat} waste",
        qty_note,
        loc_note,
        ver_note,
    ]
    factors = {
        "material_score": mat_score,
        "quantity_score": qty_score,
        "location_score": loc_score,
        "verification_score": ver_score,
        "matched_material": best_mat["material_name"] if best_mat else None,
    }
    reason_text = "; ".join(reasons) + "."
    reason_text = reason_text[0].upper() + reason_text[1:]
    return total, reason_text, factors


class MatchingService:
    def __init__(self, listing_repo: ListingRepository, user_id: str, is_admin: bool = False):
        self.listing_repo = listing_repo
        self.user_id = user_id
        self.is_admin = is_admin

    def _require_listing_access(self, listing_id: str) -> dict:
        row = self.listing_repo.get(listing_id)
        if row is None:
            raise NotFoundError("Listing not found")
        if row["owner_id"] != self.user_id and not self.is_admin:
            raise ForbiddenError("Only the listing owner can view or refresh matches")
        return row

    def _partner_summaries(
        self,
        partner_ids: list[str],
        listing_coords: tuple[float, float] | None = None,
    ) -> dict[str, MatchPartnerSummary]:
        if not partner_ids:
            return {}
        adm = admin_client()
        p_rows = cast(
            list[dict[str, Any]],
            adm.table("partners")
            .select("partner_id,organization_name,partner_type,description,city,state,latitude,longitude,verification_status,is_accepting_materials")
            .in_("partner_id", partner_ids)
            .execute()
            .data
            or [],
        )
        m_rows = cast(
            list[dict[str, Any]],
            adm.table("partner_materials")
            .select("partner_id,material_name")
            .in_("partner_id", partner_ids)
            .execute()
            .data
            or [],
        )
        mats: dict[str, list[str]] = {}
        for m in m_rows:
            mats.setdefault(str(m["partner_id"]), []).append(str(m["material_name"]))
        summaries: dict[str, MatchPartnerSummary] = {}
        for p in p_rows:
            p_lat, p_lon = p.get("latitude"), p.get("longitude")
            dist = None
            if listing_coords is not None and p_lat is not None and p_lon is not None:
                dist = distance_km(listing_coords[0], listing_coords[1], float(p_lat), float(p_lon))
            q = quote_plus(f"{p['organization_name']} {p.get('city', '')} {p.get('state', '')}".strip())
            pid = str(p["partner_id"])
            summaries[pid] = MatchPartnerSummary(
                partner_id=pid,
                organization_name=str(p["organization_name"]),
                partner_type=str(p["partner_type"]),
                description=p.get("description"),
                city=str(p["city"]),
                state=str(p["state"]),
                verification_status=str(p["verification_status"]),
                is_accepting_materials=bool(p["is_accepting_materials"]),
                materials=mats.get(pid, []),
                distance_km=dist,
                source="platform_partner",
                map_url=f"https://www.google.com/maps/search/?api=1&query={q}",
            )
        return summaries

    def _build_platform_matches(
        self,
        rows: list[dict[str, Any]],
        listing: dict[str, Any],
        listing_coords: tuple[float, float] | None,
    ) -> list[MatchResultOut]:
        """Convert stored match_results rows into MatchResultOut objects."""
        summaries = self._partner_summaries([str(r["partner_id"]) for r in rows], listing_coords)
        results: list[MatchResultOut] = []
        for r in rows:
            pid = str(r["partner_id"])
            partner = summaries.get(pid)
            results.append(
                MatchResultOut(
                    match_id=r.get("match_id"),
                    listing_id=str(r["listing_id"]),
                    listing_material=listing["material_name"],
                    listing_quantity=listing["quantity"],
                    listing_unit=listing["unit"],
                    listing_location=listing["location"],
                    partner_id=pid,
                    match_score=Decimal(str(r["match_score"])),
                    match_reason=str(r["match_reason"]),
                    matching_factors=r.get("matching_factors") or {},
                    is_recommended=bool(r.get("is_recommended", False)),
                    distance_km=partner.distance_km if partner is not None else None,
                    source="platform_partner",
                    partner=partner,
                    created_at=r.get("created_at"),
                )
            )
        return results

    def _listing_coords(self, listing: dict) -> tuple[float, float] | None:
        lat, lon = listing.get("latitude"), listing.get("longitude")
        if lat is not None and lon is not None:
            return (float(lat), float(lon))
        return geocode_location(listing.get("location") or "")

    def _nearby_industry_matches(self, listing: dict) -> list[MatchResultOut]:
        """Find nearby real-world / community recycling industries even without admin setup."""
        nearby = discover_nearby_industries(
            location=listing.get("location") or "",
            latitude=listing.get("latitude"),
            longitude=listing.get("longitude"),
            category=listing.get("waste_category"),
            material=listing.get("material_name"),
            limit=8,
        )
        results: list[MatchResultOut] = []
        for ind in nearby:
            score_val = Decimal(str(round(ind.match_score or 50.0)))
            summary = MatchPartnerSummary(
                partner_id=ind.industry_id,
                organization_name=ind.organization_name,
                partner_type=ind.partner_type,
                description=ind.description or ind.source_note,
                city=ind.city,
                state=ind.state,
                verification_status="verified",
                is_accepting_materials=True,
                materials=ind.materials,
                distance_km=ind.distance_km,
                source=ind.source,
                website=ind.website,
                map_url=ind.map_url,
                contact_phone=ind.contact_phone,
            )
            results.append(
                MatchResultOut(
                    match_id=f"nearby:{listing['listing_id']}:{ind.industry_id}",
                    listing_id=listing["listing_id"],
                    listing_material=listing["material_name"],
                    listing_quantity=listing["quantity"],
                    listing_unit=listing["unit"],
                    listing_location=listing["location"],
                    partner_id=ind.industry_id,
                    match_score=score_val,
                    match_reason=ind.match_reason or f"Nearby {ind.partner_type} in {ind.city}",
                    matching_factors={"factors": ind.matching_factors, "distance_km": ind.distance_km},
                    is_recommended=float(score_val) >= 65.0,
                    distance_km=ind.distance_km,
                    source=ind.source,
                    partner=summary,
                )
            )
        return results

    def _merge_matches(
        self,
        platform_matches: list[MatchResultOut],
        nearby_matches: list[MatchResultOut],
    ) -> list[MatchResultOut]:
        merged: list[MatchResultOut] = []
        seen_names: set[str] = set()
        for item in [*platform_matches, *nearby_matches]:
            name_key = (item.partner.organization_name if item.partner else item.partner_id).strip().lower()
            if name_key in seen_names:
                continue
            seen_names.add(name_key)
            merged.append(item)
        merged.sort(
            key=lambda m: (
                -float(m.match_score),
                m.distance_km if m.distance_km is not None else 99999.0,
            )
        )
        return merged[:12]

    def get_listing_matches(self, listing_id: str, refresh: bool = False) -> list[MatchResultOut]:
        listing = self._require_listing_access(listing_id)
        listing_coords = self._listing_coords(listing)
        platform_matches: list[MatchResultOut] = []

        if not refresh:
            try:
                adm = admin_client()
                existing = cast(
                    list[dict[str, Any]],
                    adm.table("match_results")
                    .select("match_id,listing_id,partner_id,match_score,match_reason,matching_factors,is_recommended,created_at")
                    .eq("listing_id", listing_id)
                    .order("match_score", desc=True)
                    .execute()
                    .data
                    or [],
                )
                if existing:
                    platform_matches = self._build_platform_matches(existing, listing, listing_coords)
                    return self._merge_matches(platform_matches, self._nearby_industry_matches(listing))
            except Exception:
                pass
        return self.refresh_listing_matches(listing_id)

    def refresh_listing_matches(self, listing_id: str) -> list[MatchResultOut]:
        listing = self._require_listing_access(listing_id)
        listing_coords = self._listing_coords(listing)
        platform_matches: list[MatchResultOut] = []

        try:
            adm = admin_client()
            partners = cast(
                list[dict[str, Any]],
                adm.table("partners")
                .select("partner_id,profile_id,organization_name,partner_type,description,city,state,latitude,longitude,verification_status,is_accepting_materials")
                .neq("profile_id", listing["owner_id"])
                .execute()
                .data
                or [],
            )
            if partners:
                p_ids = [str(p["partner_id"]) for p in partners]
                mat_rows = cast(
                    list[dict[str, Any]],
                    adm.table("partner_materials")
                    .select("partner_id,material_name,waste_category,minimum_quantity,maximum_quantity,unit")
                    .in_("partner_id", p_ids)
                    .execute()
                    .data
                    or [],
                )
                mats_by_partner: dict[str, list[dict[str, Any]]] = {}
                for m in mat_rows:
                    mats_by_partner.setdefault(str(m["partner_id"]), []).append(m)

                scored: list[dict[str, Any]] = []
                for p in partners:
                    score, reason, factors = score_listing_partner(listing, p, mats_by_partner.get(str(p["partner_id"]), []))
                    if score >= 35:
                        scored.append({
                            "listing_id": listing_id,
                            "partner_id": p["partner_id"],
                            "match_score": score,
                            "match_reason": reason,
                            "matching_factors": factors,
                            "is_recommended": score >= 75,
                        })

                scored.sort(key=lambda x: x["match_score"], reverse=True)
                top = scored[:10]
                adm.table("match_results").delete().eq("listing_id", listing_id).execute()
                if top:
                    saved = cast(
                        list[dict[str, Any]],
                        adm.table("match_results").insert(top).execute().data or [],
                    )
                    saved.sort(key=lambda x: float(x["match_score"]), reverse=True)
                    platform_matches = self._build_platform_matches(saved, listing, listing_coords)
        except Exception:
            pass

        return self._merge_matches(platform_matches, self._nearby_industry_matches(listing))

    def my_listing_matches(self) -> list[MatchResultOut]:
        listings = cast(
            list[dict[str, Any]],
            admin_client()
            .table("waste_listings")
            .select("listing_id,owner_id,waste_category,material_name,quantity,unit,location,latitude,longitude,status")
            .eq("owner_id", self.user_id)
            .eq("status", "active")
            .order("created_at", desc=True)
            .limit(10)
            .execute()
            .data
            or [],
        )
        all_matches: list[MatchResultOut] = []
        for l in listings:
            all_matches.extend(self.get_listing_matches(str(l["listing_id"])))
        all_matches.sort(
            key=lambda x: (
                -float(x.match_score),
                x.distance_km if x.distance_km is not None else 99999.0,
            )
        )
        return all_matches[:20]

    def my_partner_matches(self) -> list[PartnerListingMatchOut]:
        adm = admin_client()
        p_res = (
            adm.table("partners")
            .select("partner_id,profile_id,city,state,verification_status,is_accepting_materials")
            .eq("profile_id", self.user_id)
            .limit(1)
            .execute()
        )
        partner_rows = cast(list[dict[str, Any]], p_res.data or [])
        if not partner_rows:
            raise NotFoundError("Register a partner profile to see matched listings")
        partner = partner_rows[0]
        mats = cast(
            list[dict[str, Any]],
            adm.table("partner_materials")
            .select("material_name,waste_category,minimum_quantity,maximum_quantity,unit")
            .eq("partner_id", partner["partner_id"])
            .execute()
            .data
            or [],
        )
        if not mats:
            return []

        listings = cast(
            list[dict[str, Any]],
            adm.table("waste_listings")
            .select("listing_id,owner_id,waste_category,material_name,quantity,unit,material_condition,location,expected_price,status")
            .eq("status", "active")
            .neq("owner_id", self.user_id)
            .order("created_at", desc=True)
            .limit(50)
            .execute()
            .data
            or [],
        )
        out: list[PartnerListingMatchOut] = []
        for l in listings:
            score, reason, _ = score_listing_partner(l, partner, mats)
            if score >= 35:
                out.append(
                    PartnerListingMatchOut(
                        listing_id=str(l["listing_id"]),
                        material_name=str(l["material_name"]),
                        waste_category=str(l["waste_category"]),
                        quantity=Decimal(str(l["quantity"])),
                        unit=str(l["unit"]),
                        material_condition=str(l["material_condition"]),
                        location=str(l["location"]),
                        expected_price=Decimal(str(l["expected_price"])) if l.get("expected_price") is not None else None,
                        match_score=score,
                        match_reason=reason,
                    )
                )
        out.sort(key=lambda x: x.match_score, reverse=True)
        return out[:20]
