"""Administrative oversight, partner verification review, moderation, and CSV reports."""

import csv
import io
from collections import defaultdict
from datetime import datetime, timezone

from app.core.exceptions import ConflictError, NotFoundError
from app.integrations.supabase.client import admin_client
from app.integrations.supabase.storage import DocumentStorage
from app.schemas.analytics_admin import AdminDashboardOut, AdminVerificationItem
from app.services.analytics_service import _last_six_months, _parse_ym, to_kg
from app.services.report_store import list_reports, resolve_report


class AdminService:
    def __init__(self, doc_storage: DocumentStorage, admin_user_id: str):
        self.doc_storage = doc_storage
        self.admin_user_id = admin_user_id

    def get_dashboard(self) -> AdminDashboardOut:
        adm = admin_client()
        profiles = adm.table("profiles").select("user_id,full_name,account_type,city,created_at").order("created_at", desc=True).execute().data or []
        listings = adm.table("waste_listings").select("listing_id,quantity,unit,status,created_at").execute().data or []
        partners = adm.table("partners").select("partner_id,verification_status").execute().data or []
        requests = adm.table("collection_requests").select("request_id,request_status").execute().data or []

        recycled_kg = sum(
            to_kg(l.get("quantity"), l.get("unit"))
            for l in listings
            if l.get("status") == "completed"
        )

        u_by_m: dict[tuple[int, int], int] = defaultdict(int)
        for p in profiles:
            ym = _parse_ym(p.get("created_at"))
            if ym:
                u_by_m[ym] += 1

        l_by_m: dict[tuple[int, int], int] = defaultdict(int)
        for l in listings:
            ym = _parse_ym(l.get("created_at"))
            if ym:
                l_by_m[ym] += 1

        growth = [
            {"label": label, "users": u_by_m[(y, m)], "listings": l_by_m[(y, m)]}
            for y, m, label in _last_six_months()
        ]

        pending = self.list_verifications(status="pending")[:5]
        recent_users = [
            {
                "user_id": p["user_id"],
                "full_name": p["full_name"],
                "account_type": p["account_type"],
                "city": p.get("city") or "—",
                "created_at": p["created_at"],
            }
            for p in profiles[:6]
        ]

        return AdminDashboardOut(
            total_users=len(profiles),
            total_listings=len(listings),
            total_partners=len(partners),
            pending_verifications=sum(1 for p in partners if p.get("verification_status") == "pending"),
            flagged_listings=len(list_reports(status="open")),
            total_requests=len(requests),
            waste_recycled_kg=round(recycled_kg, 1),
            growth=growth,
            verification_queue=pending,
            recent_users=recent_users,
        )

    def list_users(self) -> list[dict]:
        return (
            admin_client()
            .table("profiles")
            .select("user_id,full_name,phone,account_type,organization_name,city,state,created_at")
            .order("created_at", desc=True)
            .limit(100)
            .execute()
            .data
            or []
        )

    def update_user_role(self, user_id: str, account_type: str) -> dict:
        res = (
            admin_client()
            .table("profiles")
            .update({"account_type": account_type})
            .eq("user_id", user_id)
            .execute()
        )
        if not res.data:
            raise NotFoundError("User profile not found")
        return res.data[0]

    def list_listings(self) -> list[dict]:
        return (
            admin_client()
            .table("waste_listings")
            .select("listing_id,owner_id,waste_category,material_name,quantity,unit,location,expected_price,status,created_at")
            .order("created_at", desc=True)
            .limit(100)
            .execute()
            .data
            or []
        )

    def update_listing_status(self, listing_id: str, status: str) -> dict:
        adm = admin_client()
        existing = adm.table("waste_listings").select("status").eq("listing_id", listing_id).limit(1).execute().data
        if not existing:
            raise NotFoundError("Listing not found")
        if existing[0]["status"] in ("reserved", "completed"):
            raise ConflictError(f"Cannot override a {existing[0]['status']} listing")
        res = adm.table("waste_listings").update({"status": status}).eq("listing_id", listing_id).execute()
        return res.data[0]

    def list_partners(self) -> list[dict]:
        adm = admin_client()
        partners = (
            adm.table("partners")
            .select("partner_id,profile_id,partner_type,organization_name,city,state,verification_status,is_accepting_materials,created_at")
            .order("created_at", desc=True)
            .limit(100)
            .execute()
            .data
            or []
        )
        return partners

    def list_verifications(self, status: str | None = None) -> list[AdminVerificationItem]:
        adm = admin_client()
        q = adm.table("partner_verifications").select(
            "verification_id,partner_id,document_type,document_reference,verification_status,submitted_at,verified_at,rejection_reason"
        )
        if status:
            q = q.eq("verification_status", status)
        rows = q.order("submitted_at", desc=True).limit(100).execute().data or []
        if not rows:
            return []

        p_ids = list(dict.fromkeys(r["partner_id"] for r in rows))
        p_rows = (
            adm.table("partners")
            .select("partner_id,organization_name,partner_type,city,state")
            .in_("partner_id", p_ids)
            .execute()
            .data
            or []
        )
        p_map = {p["partner_id"]: p for p in p_rows}

        storage_paths = [
            r["document_reference"]
            for r in rows
            if r.get("document_reference") and "/" in r["document_reference"]
        ]
        urls = self.doc_storage.signed_urls(storage_paths)

        out: list[AdminVerificationItem] = []
        for r in rows:
            p = p_map.get(r["partner_id"], {})
            out.append(
                AdminVerificationItem(
                    verification_id=r["verification_id"],
                    partner_id=r["partner_id"],
                    organization_name=p.get("organization_name", "Partner"),
                    partner_type=p.get("partner_type", "recycler"),
                    city=p.get("city", "—"),
                    state=p.get("state", ""),
                    document_type=r["document_type"],
                    document_reference=r["document_reference"],
                    document_url=urls.get(r["document_reference"]),
                    verification_status=r["verification_status"],
                    submitted_at=r["submitted_at"],
                    verified_at=r.get("verified_at"),
                    rejection_reason=r.get("rejection_reason"),
                )
            )
        return out

    def review_verification(self, verification_id: str, approve: bool, reason: str | None = None) -> dict:
        adm = admin_client()
        existing = (
            adm.table("partner_verifications")
            .select("verification_id,partner_id,verification_status")
            .eq("verification_id", verification_id)
            .limit(1)
            .execute()
            .data
        )
        if not existing:
            raise NotFoundError("Verification submission not found")
        row = existing[0]
        new_status = "verified" if approve else "rejected"
        now = datetime.now(timezone.utc).isoformat()

        updated_ver = (
            adm.table("partner_verifications")
            .update({
                "verification_status": new_status,
                "verified_by": self.admin_user_id,
                "verified_at": now,
                "rejection_reason": None if approve else reason,
            })
            .eq("verification_id", verification_id)
            .execute()
            .data[0]
        )

        adm.table("partners").update({"verification_status": new_status}).eq("partner_id", row["partner_id"]).execute()
        return updated_ver

    def list_requests(self) -> list[dict]:
        adm = admin_client()
        reqs = (
            adm.table("collection_requests")
            .select("request_id,listing_id,partner_id,requested_quantity,offered_price,collection_location,request_status,created_at,updated_at")
            .order("updated_at", desc=True)
            .limit(100)
            .execute()
            .data
            or []
        )
        if not reqs:
            return []
        l_ids = list({r["listing_id"] for r in reqs})
        p_ids = list({r["partner_id"] for r in reqs})
        l_map = {
            l["listing_id"]: l
            for l in (adm.table("waste_listings").select("listing_id,material_name,unit").in_("listing_id", l_ids).execute().data or [])
        }
        p_map = {
            p["partner_id"]: p["organization_name"]
            for p in (adm.table("partners").select("partner_id,organization_name").in_("partner_id", p_ids).execute().data or [])
        }
        return [
            {
                **r,
                "material_name": l_map.get(r["listing_id"], {}).get("material_name", "—"),
                "unit": l_map.get(r["listing_id"], {}).get("unit", ""),
                "partner_name": p_map.get(r["partner_id"], "—"),
            }
            for r in reqs
        ]

    def export_csv(self, report_type: str) -> tuple[str, str]:
        buf = io.StringIO()
        writer = csv.writer(buf)
        if report_type == "listings":
            rows = self.list_listings()
            writer.writerow(["listing_id", "category", "material", "quantity", "unit", "location", "expected_price", "status", "created_at"])
            for r in rows:
                writer.writerow([r["listing_id"], r["waste_category"], r["material_name"], r["quantity"], r["unit"], r["location"], r.get("expected_price") or "", r["status"], r["created_at"]])
            return "listings-report.csv", buf.getvalue()
        if report_type == "verifications":
            rows = self.list_verifications()
            writer.writerow(["verification_id", "organization", "city", "document_type", "status", "submitted_at", "rejection_reason"])
            for r in rows:
                writer.writerow([r.verification_id, r.organization_name, r.city, r.document_type, r.verification_status, r.submitted_at, r.rejection_reason or ""])
            return "partner-verifications-report.csv", buf.getvalue()
        if report_type == "requests":
            rows = self.list_requests()
            writer.writerow(["request_id", "material", "quantity", "unit", "partner", "location", "offered_price", "status", "updated_at"])
            for r in rows:
                writer.writerow([r["request_id"], r["material_name"], r["requested_quantity"], r["unit"], r["partner_name"], r["collection_location"], r.get("offered_price") or "", r["request_status"], r["updated_at"]])
            return "collection-requests-report.csv", buf.getvalue()
        raise NotFoundError("Unknown report type")

    def list_flagged(self) -> list[dict]:
        reports = list_reports()
        if not reports:
            return []
        adm = admin_client()
        l_ids = list({r["listing_id"] for r in reports})
        u_ids = list({r["reporter_id"] for r in reports})
        l_map = {
            l["listing_id"]: l
            for l in (
                adm.table("waste_listings")
                .select("listing_id,material_name,location,status")
                .in_("listing_id", l_ids)
                .execute()
                .data
                or []
            )
        }
        u_map = {
            u["user_id"]: u["full_name"]
            for u in (
                adm.table("profiles")
                .select("user_id,full_name")
                .in_("user_id", u_ids)
                .execute()
                .data
                or []
            )
        }
        return [
            {
                **r,
                "material_name": l_map.get(r["listing_id"], {}).get("material_name", "Deleted listing"),
                "listing_location": l_map.get(r["listing_id"], {}).get("location", "—"),
                "listing_status": l_map.get(r["listing_id"], {}).get("status", "unknown"),
                "reporter_name": u_map.get(r["reporter_id"], "User"),
            }
            for r in reports
        ]

    def resolve_flagged(self, report_id: str, action: str) -> dict:
        reports = [r for r in list_reports() if r["report_id"] == report_id]
        if not reports:
            raise NotFoundError("Report not found")
        report = reports[0]
        if action == "cancel_listing":
            try:
                self.update_listing_status(report["listing_id"], "cancelled")
            except Exception:
                pass
            updated = resolve_report(report_id, "actioned", self.admin_user_id)
        else:
            updated = resolve_report(report_id, "dismissed", self.admin_user_id)
        if not updated:
            raise NotFoundError("Report not found")
        return updated
