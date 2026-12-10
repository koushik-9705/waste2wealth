from datetime import datetime, timezone
from decimal import Decimal

from app.api.dependencies.auth import (
    CurrentUser,
    get_admin_service,
    get_current_profile,
    get_current_user,
    get_partner_service,
    get_request_service,
)
from app.schemas.profile import ProfileOut
from app.services.ai_service import _extract_json, _fallback_recommendation
from app.services.matching_service import score_listing_partner
from app.services.partner_service import PartnerService, sniff_document_type

USER_ID = "11111111-1111-1111-1111-111111111111"
ADMIN_ID = "99999999-9999-9999-9999-999999999999"


def _profile(role: str = "generator", user_id: str = USER_ID) -> ProfileOut:
    now = datetime.now(timezone.utc)
    return ProfileOut(
        user_id=user_id,
        full_name="Test User",
        account_type=role,  # type: ignore[arg-type]
        created_at=now,
        updated_at=now,
    )


def test_sniff_document_type():
    assert sniff_document_type(b"%PDF-1.7\n...") == "application/pdf"
    assert sniff_document_type(b"\xff\xd8\xff\xe0...") == "image/jpeg"
    assert sniff_document_type(b"\x89PNG\r\n\x1a\n...") == "image/png"
    assert sniff_document_type(b"<html>bad</html>") is None


def test_matching_normalizes_tonnes_and_scores_high_for_exact_match():
    listing = {
        "waste_category": "agricultural",
        "material_name": "Paddy Straw",
        "quantity": Decimal("2"),
        "unit": "tonne",
        "location": "Guntur, Andhra Pradesh",
    }
    partner = {
        "city": "Guntur",
        "state": "Andhra Pradesh",
        "verification_status": "verified",
        "is_accepting_materials": True,
    }
    materials = [
        {
            "material_name": "Paddy straw",
            "waste_category": "agricultural",
            "minimum_quantity": Decimal("500"),
            "maximum_quantity": Decimal("5000"),
            "unit": "kg",
        }
    ]
    score, reason, factors = score_listing_partner(listing, partner, materials)
    assert score == 100
    assert factors["quantity_score"] == 20
    assert factors["verification_score"] == 15
    assert "Guntur" in reason


def test_matching_rejects_paused_or_incompatible_partner():
    listing = {
        "waste_category": "electronic",
        "material_name": "Old Laptops",
        "quantity": Decimal("5"),
        "unit": "piece",
        "location": "Hyderabad",
    }
    paused = {"is_accepting_materials": False}
    score, _, _ = score_listing_partner(listing, paused, [])
    assert score == 0

    agri_only = {
        "city": "Hyderabad",
        "state": "Telangana",
        "verification_status": "verified",
        "is_accepting_materials": True,
    }
    score2, _, _ = score_listing_partner(
        listing,
        agri_only,
        [{"material_name": "Rice Husk", "waste_category": "agricultural", "unit": "kg"}],
    )
    assert score2 == 0


def test_ai_json_extraction_and_fallback():
    parsed = _extract_json('```json\n{"summary": "Use for briquettes"}\n```')
    assert parsed == {"summary": "Use for briquettes"}
    assert _extract_json("not json") is None

    fb = _fallback_recommendation(
        {
            "waste_category": "agricultural",
            "material_name": "Rice Husk",
            "quantity": "500",
            "unit": "kg",
            "material_condition": "dry",
        },
        [{"title": "ICAR Residue Guide"}],
    )
    assert fb["provider"] == "knowledge_fallback"
    assert len(fb["applications"]) >= 2
    assert len(fb["preparation_tips"]) >= 2


def test_admin_routes_enforce_admin_role(app, client):
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(USER_ID, "u@x.test", "tok")
    app.dependency_overrides[get_current_profile] = lambda: _profile("generator", USER_ID)

    res = client.get("/api/v1/admin/dashboard")
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"

    class FakeAdminSvc:
        def get_dashboard(self):
            return {
                "total_users": 3,
                "total_listings": 4,
                "total_partners": 1,
                "pending_verifications": 1,
                "total_requests": 1,
                "waste_recycled_kg": 100.0,
                "growth": [],
                "verification_queue": [],
                "recent_users": [],
            }

    app.dependency_overrides[get_current_profile] = lambda: _profile("admin", ADMIN_ID)
    app.dependency_overrides[get_admin_service] = lambda: FakeAdminSvc()
    ok_res = client.get("/api/v1/admin/dashboard")
    assert ok_res.status_code == 200
    assert ok_res.json()["data"]["total_users"] == 3


def test_partner_verification_rejects_bad_file_type(app, client):
    class FakeRepo:
        def get_by_profile(self, _uid):
            return {"partner_id": "p1", "profile_id": USER_ID}

    class FakeDocStore:
        def upload(self, *a): ...
        def signed_urls(self, _p): return {}

    app.dependency_overrides[get_current_user] = lambda: CurrentUser(USER_ID, "u@x.test", "tok")
    app.dependency_overrides[get_partner_service] = lambda: PartnerService(FakeRepo(), FakeDocStore(), USER_ID)

    res = client.post(
        "/api/v1/partners/me/verifications",
        data={"document_type": "GST Certificate"},
        files={"file": ("bad.txt", b"hello world", "text/plain")},
    )
    assert res.status_code == 415
    assert res.json()["error"]["code"] == "UNSUPPORTED_FILE_TYPE"


def test_request_transition_endpoint_delegates_to_service(app, client):
    now = datetime.now(timezone.utc).isoformat()

    class FakeReqSvc:
        def transition(self, request_id, new_status, remarks=None, collection_date=None):
            return {
                "request_id": request_id,
                "listing_id": "l1",
                "partner_id": "p1",
                "requester_id": USER_ID,
                "requested_quantity": "50.00",
                "offered_price": "500.00",
                "collection_location": "Ballari",
                "proposed_collection_date": collection_date,
                "request_status": new_status,
                "message": None,
                "created_at": now,
                "updated_at": now,
                "role_in_request": "owner",
                "history": [],
            }

    app.dependency_overrides[get_current_user] = lambda: CurrentUser(USER_ID, "u@x.test", "tok")
    app.dependency_overrides[get_request_service] = lambda: FakeReqSvc()

    res = client.post(
        "/api/v1/requests/22222222-2222-2222-2222-222222222222/accept",
        json={"remarks": "Ready for pickup"},
    )
    assert res.status_code == 200
    assert res.json()["data"]["request_status"] == "accepted"


def test_report_store_lifecycle(tmp_path):
    from app.services.report_store import create_report, list_reports, resolve_report

    db = tmp_path / "reports.db"
    rep = create_report("listing-1", USER_ID, "Misleading quantity", "Listed 5000 kg", db_path=db)
    assert rep["status"] == "open"
    assert len(list_reports(status="open", db_path=db)) == 1

    resolved = resolve_report(rep["report_id"], "actioned", ADMIN_ID, db_path=db)
    assert resolved is not None and resolved["status"] == "actioned"
    assert list_reports(status="open", db_path=db) == []


def test_discover_nearby_industries_and_add_local(tmp_path):
    from app.schemas.industry import NearbyIndustryCreate
    from app.services.industry_discovery import add_local_industry, discover_nearby_industries, distance_km

    assert distance_km(15.1394, 76.9214, 15.1394, 76.9214) == 0.0
    assert distance_km(15.1394, 76.9214, 15.2689, 76.3909) < 75.0

    db = tmp_path / "industries.db"
    nearby = discover_nearby_industries(
        location="Ballari, Karnataka",
        category="electronic",
        material="Cables & Chargers",
        limit=5,
        db_path=db,
    )
    assert len(nearby) >= 3
    assert nearby[0].city == "Ballari"
    assert nearby[0].distance_km is not None and nearby[0].distance_km < 5.0
    assert nearby[0].source == "web_directory"
    assert "google.com/maps/search" in nearby[0].map_url

    added = add_local_industry(
        NearbyIndustryCreate(
            organization_name="Tungabhadra E-Scrap Recyclers",
            partner_type="recycler",
            waste_categories=["electronic"],
            materials=["Cables & Chargers", "Mobile Phones"],
            city="Ballari",
            state="Karnataka",
            contact_phone="9876543210",
            description="Local certified e-waste buyer",
        ),
        added_by=USER_ID,
        db_path=db,
    )
    assert added.source == "community_added"

    after = discover_nearby_industries(
        location="Ballari",
        category="electronic",
        material="Cables & Chargers",
        limit=5,
        db_path=db,
    )
    assert any(i.organization_name == "Tungabhadra E-Scrap Recyclers" for i in after)


def test_matching_service_includes_nearby_industries_without_admin():
    from app.services.matching_service import MatchingService

    class FakeListingRepo:
        def get(self, listing_id):
            return {
                "listing_id": listing_id,
                "owner_id": USER_ID,
                "waste_category": "electronic",
                "material_name": "Cables & Chargers",
                "quantity": "15",
                "unit": "kg",
                "location": "Ballari, Karnataka",
                "latitude": 15.1394,
                "longitude": 76.9214,
            }

    svc = MatchingService(listing_repo=FakeListingRepo(), user_id=USER_ID)
    matches = svc.get_listing_matches("listing-123")
    assert len(matches) >= 3
    assert matches[0].partner is not None
    assert matches[0].partner.city == "Ballari"
    assert matches[0].distance_km is not None
    assert matches[0].source in {"web_directory", "community_added"}


def test_nearby_industry_routes(app, client, tmp_path, monkeypatch):
    import app.services.industry_discovery as discovery_mod
    from app.schemas.profile import ProfileOut

    monkeypatch.setattr(discovery_mod, "DEFAULT_DB_PATH", tmp_path / "industries.db")
    now = datetime.now(timezone.utc)
    res_get = client.get("/api/v1/partners/nearby", params={"location": "Ballari", "category": "agricultural"})
    assert res_get.status_code == 200
    items = res_get.json()["data"]
    assert len(items) >= 1
    assert any("Hospet" in item["city"] or "Ballari" in item["organization_name"] for item in items)

    app.dependency_overrides[get_current_user] = lambda: CurrentUser(USER_ID, "u@x.test", "tok")
    app.dependency_overrides[get_current_profile] = lambda: ProfileOut(
        user_id=USER_ID,
        email="u@x.test",
        full_name="Test User",
        account_type="both",
        city="Ballari",
        state="Karnataka",
        created_at=now,
        updated_at=now,
    )
    res_post = client.post(
        "/api/v1/partners/nearby",
        json={
            "organization_name": "Deccan Agro Briquettes",
            "partner_type": "processor",
            "waste_categories": ["agricultural"],
            "materials": ["Rice Husk"],
            "city": "Ballari",
            "state": "Karnataka",
        },
    )
    assert res_post.status_code == 201
    assert res_post.json()["data"]["organization_name"] == "Deccan Agro Briquettes"


def test_request_and_listing_expose_phone_numbers(monkeypatch):
    from types import SimpleNamespace
    import app.services.request_service as req_mod
    from app.services.request_service import RequestService

    now = datetime.now(timezone.utc).isoformat()

    class FakeQuery:
        def __init__(self, table_name):
            self.table_name = table_name

        def select(self, *_a):
            return self

        def in_(self, *_a):
            return self

        def execute(self):
            if self.table_name == "waste_listings":
                return SimpleNamespace(
                    data=[{
                        "listing_id": "l1",
                        "owner_id": "seller-1",
                        "material_name": "Paddy Straw",
                        "waste_category": "agricultural",
                        "unit": "kg",
                        "status": "active",
                        "location": "Ballari",
                    }]
                )
            if self.table_name == "partners":
                return SimpleNamespace(
                    data=[{
                        "partner_id": "p1",
                        "profile_id": "buyer-1",
                        "organization_name": "Buyer Co",
                        "city": "Ballari",
                        "contact_phone": None,
                        "contact_email": "buyer@example.com",
                    }]
                )
            if self.table_name == "profiles":
                return SimpleNamespace(
                    data=[
                        {"user_id": "seller-1", "full_name": "Seller One", "phone": "9876500001"},
                        {"user_id": "buyer-1", "full_name": "Buyer One", "phone": "9876500002"},
                    ]
                )
            return SimpleNamespace(data=[])

    class FakeAdmin:
        def table(self, name):
            return FakeQuery(name)

    class FakeRepo:
        def history_for_many(self, _ids):
            return {}

    monkeypatch.setattr(req_mod, "admin_client", lambda: FakeAdmin())
    svc = RequestService(repo=FakeRepo(), user_id="seller-1")

    pending_out = svc._enrich([
        {
            "request_id": "r1",
            "listing_id": "l1",
            "partner_id": "p1",
            "requester_id": "buyer-1",
            "requested_quantity": "20",
            "offered_price": "400",
            "collection_location": "Ballari",
            "proposed_collection_date": None,
            "request_status": "pending",
            "message": None,
            "created_at": now,
            "updated_at": now,
        }
    ])[0]
    assert pending_out.owner_phone == "9876500001"
    assert pending_out.contact_phone == "9876500002"

    cancelled_out = svc._enrich([
        {
            "request_id": "r2",
            "listing_id": "l1",
            "partner_id": "p1",
            "requester_id": "buyer-1",
            "requested_quantity": "20",
            "offered_price": "400",
            "collection_location": "Ballari",
            "proposed_collection_date": None,
            "request_status": "cancelled",
            "message": None,
            "created_at": now,
            "updated_at": now,
        }
    ])[0]
    assert cancelled_out.owner_phone is None
    assert cancelled_out.contact_phone is None


def test_app_signup_otp_flow_and_fallback(tmp_path, monkeypatch, client):
    import re
    import pytest
    from types import SimpleNamespace
    import app.services.email_otp_service as otp_mod
    from app.core.config import Settings
    from app.core.exceptions import AppError, ConflictError

    db = tmp_path / "otps.db"
    monkeypatch.setattr(otp_mod, "DEFAULT_OTP_DB_PATH", db)

    # 1. Without SMTP/Resend configured, /auth/signup/send-code selects supabase_otp fallback cleanly.
    res_fallback = client.post(
        "/api/v1/auth/signup/send-code",
        json={"full_name": "Test User", "email": "new@example.com", "password": "Password123"},
    )
    assert res_fallback.status_code == 200
    assert res_fallback.json()["data"]["mode"] == "supabase_otp"

    # 2. With SMTP configured, backend generates a 6-digit code, emails it, and confirms user on verify.
    sent_messages = []
    users = []

    class FakeAdminAuth:
        def list_users(self, page=1, per_page=200):
            return users if page == 1 else []

        def create_user(self, attrs):
            u = SimpleNamespace(
                id="user-otp-1",
                email=attrs["email"],
                user_metadata=attrs.get("user_metadata", {}),
                email_confirmed_at="2026-12-10T00:00:00Z" if attrs.get("email_confirm") else None,
            )
            users.append(u)
            return SimpleNamespace(user=u)

        def update_user_by_id(self, uid, attrs):
            for u in users:
                if u.id == uid and attrs.get("email_confirm"):
                    u.email_confirmed_at = "2026-12-10T00:01:00Z"
            return SimpleNamespace(user=users[0])

        def generate_link(self, params):
            return SimpleNamespace(
                properties=SimpleNamespace(
                    hashed_token=f"hash-{params['type']}",
                    email_otp="654321",
                )
            )

    fake_adm = SimpleNamespace(auth=SimpleNamespace(admin=FakeAdminAuth()))
    monkeypatch.setattr(otp_mod, "admin_client", lambda: fake_adm)

    class FakeSmtp:
        def __init__(self, host, port, timeout=10):
            self.host = host
            self.port = port

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def ehlo(self):
            pass

        def starttls(self):
            pass

        def login(self, user, pw):
            pass

        def send_message(self, msg):
            sent_messages.append(msg)

    monkeypatch.setattr(otp_mod.smtplib, "SMTP", FakeSmtp)

    cfg = Settings(
        supabase_url="https://test-project.supabase.co",
        supabase_anon_key="test-anon",
        supabase_service_role_key="test-service-role",
        smtp_host="smtp.gmail.com",
        smtp_port=587,
        smtp_user="sender@gmail.com",
        smtp_password="app-password",
        smtp_from_email="sender@gmail.com",
    )
    out = otp_mod.send_signup_code(
        otp_mod.SignupSendCodeIn(
            full_name="Asha Rao",
            email="asha@example.com",
            password="Password123",
            phone="9876543210",
            organization_name="Rao Agro Farms",
            address="MG Road 12",
            city="Ballari",
            state="Karnataka",
            pincode="583101",
        ),
        db_path=db,
        settings=cfg,
    )
    assert out.mode == "app_otp"
    assert users[0].user_metadata["phone"] == "9876543210"
    assert users[0].user_metadata["city"] == "Ballari"
    assert users[0].user_metadata["pincode"] == "583101"
    assert len(sent_messages) == 1
    assert sent_messages[0]["To"] == "asha@example.com"
    m = re.search(r"(\d{6})", sent_messages[0]["Subject"])
    assert m is not None
    code = m.group(1)

    with pytest.raises(AppError) as bad_err:
        otp_mod.verify_signup_code(otp_mod.SignupVerifyCodeIn(email="asha@example.com", code="000000" if code != "000000" else "111111"), db_path=db)
    assert bad_err.value.code == "INVALID_OTP"

    res_verify = client.post(
        "/api/v1/auth/signup/verify-code",
        json={"email": "asha@example.com", "code": code},
    )
    assert res_verify.status_code == 200
    assert res_verify.json()["data"]["verified"] is True
    assert users[0].email_confirmed_at is not None

    with pytest.raises(ConflictError):
        otp_mod.send_signup_code(
            otp_mod.SignupSendCodeIn(full_name="Asha Rao", email="asha@example.com", password="Password123"),
            db_path=db,
            settings=cfg,
        )

    signin_out = otp_mod.send_auth_code(
        "signin",
        otp_mod.EmailCodeSendIn(email="asha@example.com"),
        db_path=db,
        settings=cfg,
    )
    assert signin_out.mode == "app_otp"
    assert len(sent_messages) == 2
    signin_match = re.search(r"(\d{6})", sent_messages[1]["Subject"])
    assert signin_match is not None
    signin_verified = otp_mod.verify_auth_code(
        "signin",
        otp_mod.EmailCodeVerifyIn(email="asha@example.com", code=signin_match.group(1)),
        db_path=db,
    )
    assert signin_verified.verified is True
    assert signin_verified.token_hash == "hash-magiclink"
