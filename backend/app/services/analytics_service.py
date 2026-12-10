"""Live impact analytics, public platform metrics, and user notifications."""

from collections import defaultdict
from datetime import datetime, timezone

from app.integrations.supabase.client import admin_client
from app.schemas.analytics_admin import (
    MaterialShare,
    MonthlyPoint,
    NotificationOut,
    PublicFeaturedPartner,
    PublicStatsOut,
    UserAnalyticsOut,
)

# Conservative emission-factor estimates (kg CO2e saved per kg diverted/recycled)
_CO2_FACTOR = {"agricultural": 1.5, "electronic": 3.2}
_KG_CONVERSION = {"kg": 1.0, "tonne": 1000.0, "litre": 1.0, "piece": 2.0}


def to_kg(qty: object, unit: str | None) -> float:
    try:
        val = float(qty)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return 0.0
    return val * _KG_CONVERSION.get(unit or "kg", 1.0)


def _last_six_months() -> list[tuple[int, int, str]]:
    now = datetime.now(timezone.utc)
    y, m = now.year, now.month
    months: list[tuple[int, int, str]] = []
    for _ in range(6):
        dt = datetime(y, m, 1, tzinfo=timezone.utc)
        months.append((y, m, dt.strftime("%b")))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    months.reverse()
    return months


def _parse_ym(iso_str: str | None) -> tuple[int, int] | None:
    if not iso_str:
        return None
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        return dt.year, dt.month
    except Exception:
        return None


class AnalyticsService:
    def get_public_stats(self) -> PublicStatsOut:
        try:
            adm = admin_client()
            listings = (
                adm.table("waste_listings")
                .select("quantity,unit,status,location")
                .execute()
                .data
                or []
            )
            partners = (
                adm.table("partners")
                .select("partner_id,organization_name,partner_type,description,city,state,verification_status")
                .eq("verification_status", "verified")
                .execute()
                .data
                or []
            )
        except Exception:
            return PublicStatsOut(
                active_listings=0,
                verified_partners=0,
                cities_covered=0,
                recycled_kg=0.0,
                featured_partners=[],
            )

        active = sum(1 for l in listings if l.get("status") == "active")
        recycled_kg = sum(
            to_kg(l.get("quantity"), l.get("unit"))
            for l in listings
            if l.get("status") == "completed"
        )
        cities = {p["city"].strip().lower() for p in partners if p.get("city")}
        cities.update(l["location"].split(",")[0].strip().lower() for l in listings if l.get("location"))

        return PublicStatsOut(
            active_listings=active,
            verified_partners=len(partners),
            cities_covered=len(cities),
            recycled_kg=round(recycled_kg, 1),
            featured_partners=[PublicFeaturedPartner(**{k: p[k] for k in PublicFeaturedPartner.model_fields}) for p in partners[:6]],
        )

    def get_user_analytics(self, user_id: str) -> UserAnalyticsOut:
        adm = admin_client()
        listings = (
            adm.table("waste_listings")
            .select("listing_id,waste_category,material_name,quantity,unit,status,created_at")
            .eq("owner_id", user_id)
            .execute()
            .data
            or []
        )
        listing_ids = [l["listing_id"] for l in listings]

        partner_res = adm.table("partners").select("partner_id").eq("profile_id", user_id).limit(1).execute()
        partner_id = partner_res.data[0]["partner_id"] if partner_res.data else None

        req_rows: dict[str, dict] = {}
        if listing_ids:
            for r in (
                adm.table("collection_requests")
                .select("request_id,listing_id,requested_quantity,request_status,created_at,updated_at")
                .in_("listing_id", listing_ids)
                .execute()
                .data
                or []
            ):
                req_rows[r["request_id"]] = r
        if partner_id:
            for r in (
                adm.table("collection_requests")
                .select("request_id,listing_id,requested_quantity,request_status,created_at,updated_at")
                .eq("partner_id", partner_id)
                .execute()
                .data
                or []
            ):
                req_rows[r["request_id"]] = r

        requests = list(req_rows.values())
        completed_reqs = [r for r in requests if r.get("request_status") == "completed"]
        listing_id_set = set(listing_ids)
        sales_reqs = [r for r in requests if r["listing_id"] in listing_id_set]
        purchase_reqs = [r for r in requests if r["listing_id"] not in listing_id_set]

        # Map listing metadata for partner-side completed requests too
        missing_listing_ids = list({r["listing_id"] for r in requests if r["listing_id"] not in set(listing_ids)})
        extra_listings: dict[str, dict] = {}
        if missing_listing_ids:
            for l in (
                adm.table("waste_listings")
                .select("listing_id,waste_category,material_name,unit")
                .in_("listing_id", missing_listing_ids)
                .execute()
                .data
                or []
            ):
                extra_listings[l["listing_id"]] = l

        listings_by_id = {l["listing_id"]: l for l in listings}
        listings_by_id.update(extra_listings)

        recycled_kg = 0.0
        co2_saved = 0.0
        by_mat: dict[str, float] = defaultdict(float)
        monthly_recycled: dict[tuple[int, int], float] = defaultdict(float)

        if completed_reqs:
            for r in completed_reqs:
                l = listings_by_id.get(r["listing_id"], {})
                kg = to_kg(r.get("requested_quantity"), l.get("unit"))
                cat = l.get("waste_category") or "agricultural"
                recycled_kg += kg
                co2_saved += kg * _CO2_FACTOR.get(cat, 1.5)
                by_mat[l.get("material_name") or cat.title()] += kg
                ym = _parse_ym(r.get("updated_at") or r.get("created_at"))
                if ym:
                    monthly_recycled[ym] += kg
        else:
            # Also count completed listings directly if no request record was linked
            for l in listings:
                if l.get("status") == "completed":
                    kg = to_kg(l.get("quantity"), l.get("unit"))
                    cat = l.get("waste_category") or "agricultural"
                    recycled_kg += kg
                    co2_saved += kg * _CO2_FACTOR.get(cat, 1.5)
                    by_mat[l.get("material_name") or cat.title()] += kg
                    ym = _parse_ym(l.get("created_at"))
                    if ym:
                        monthly_recycled[ym] += kg

        # If no completed items yet, show material mix across listed materials so chart stays informative
        if not by_mat:
            for l in listings:
                by_mat[l.get("material_name") or l["waste_category"].title()] += to_kg(l.get("quantity"), l.get("unit"))

        monthly_listings: dict[tuple[int, int], int] = defaultdict(int)
        for l in listings:
            ym = _parse_ym(l.get("created_at"))
            if ym:
                monthly_listings[ym] += 1

        monthly_requests: dict[tuple[int, int], int] = defaultdict(int)
        for r in requests:
            ym = _parse_ym(r.get("created_at"))
            if ym:
                monthly_requests[ym] += 1

        monthly = [
            MonthlyPoint(
                label=label,
                listings=monthly_listings[(y, m)],
                requests=monthly_requests[(y, m)],
                recycled_kg=round(monthly_recycled[(y, m)], 1),
            )
            for y, m, label in _last_six_months()
        ]

        sorted_mats = sorted(by_mat.items(), key=lambda x: x[1], reverse=True)[:5]
        shares = [MaterialShare(label=k, value=round(v, 1)) for k, v in sorted_mats]

        return UserAnalyticsOut(
            my_listings_total=len(listings),
            active_listings=sum(1 for l in listings if l.get("status") == "active"),
            requests_total=len(requests),
            completed_requests=len(completed_reqs),
            purchases_total=len(purchase_reqs),
            completed_purchases=sum(1 for r in purchase_reqs if r.get("request_status") == "completed"),
            sales_total=len(sales_reqs),
            completed_sales=sum(1 for r in sales_reqs if r.get("request_status") == "completed"),
            waste_recycled_kg=round(recycled_kg, 1),
            co2_saved_kg=round(co2_saved, 1),
            monthly=monthly,
            by_material=shares,
        )

    def get_notifications(self, user_id: str) -> list[NotificationOut]:
        adm = admin_client()
        items: list[NotificationOut] = []

        listings = (
            adm.table("waste_listings")
            .select("listing_id,material_name")
            .eq("owner_id", user_id)
            .execute()
            .data
            or []
        )
        listing_names = {l["listing_id"]: l["material_name"] for l in listings}
        listing_ids = list(listing_names.keys())

        partner_res = adm.table("partners").select("partner_id,verification_status,updated_at").eq("profile_id", user_id).limit(1).execute()
        partner = partner_res.data[0] if partner_res.data else None

        if partner:
            verifs = (
                adm.table("partner_verifications")
                .select("verification_id,document_type,verification_status,rejection_reason,submitted_at,verified_at")
                .eq("partner_id", partner["partner_id"])
                .order("submitted_at", desc=True)
                .limit(5)
                .execute()
                .data
                or []
            )
            for v in verifs:
                status_label = v["verification_status"]
                detail = f"{v['document_type']} is {status_label}"
                if v.get("rejection_reason"):
                    detail += f": {v['rejection_reason']}"
                items.append(
                    NotificationOut(
                        id=f"ver-{v['verification_id']}",
                        kind="verification",
                        title=f"Partner Verification {status_label.title()}",
                        detail=detail,
                        link="/partners",
                        created_at=v.get("verified_at") or v["submitted_at"],
                    )
                )

        reqs: list[dict] = []
        if listing_ids:
            reqs.extend(
                adm.table("collection_requests")
                .select("request_id,listing_id,requested_quantity,request_status,updated_at")
                .in_("listing_id", listing_ids)
                .order("updated_at", desc=True)
                .limit(10)
                .execute()
                .data
                or []
            )
        if partner:
            reqs.extend(
                adm.table("collection_requests")
                .select("request_id,listing_id,requested_quantity,request_status,updated_at")
                .eq("partner_id", partner["partner_id"])
                .order("updated_at", desc=True)
                .limit(10)
                .execute()
                .data
                or []
            )

        seen_req: set[str] = set()
        for r in reqs:
            if r["request_id"] in seen_req:
                continue
            seen_req.add(r["request_id"])
            mat = listing_names.get(r["listing_id"], "Waste listing")
            items.append(
                NotificationOut(
                    id=f"req-{r['request_id']}",
                    kind="request",
                    title=f"Request {r['request_status'].title()}",
                    detail=f"{mat} · {r['requested_quantity']} units",
                    link=f"/requests?id={r['request_id']}",
                    created_at=r["updated_at"],
                )
            )

        items.sort(key=lambda x: x.created_at, reverse=True)
        return items[:12]
