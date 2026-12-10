from datetime import datetime, timezone

from postgrest.exceptions import APIError

from app.api.dependencies.auth import CurrentUser, get_current_user, get_profile_service
from app.services.profile_service import ProfileService

USER_ID = "11111111-1111-1111-1111-111111111111"


class FakeProfileRepo:
    def __init__(self):
        now = datetime.now(timezone.utc).isoformat()
        self.rows = {
            USER_ID: {
                "user_id": USER_ID, "full_name": "Ravi", "phone": None, "account_type": "generator",
                "organization_name": None, "address": None, "city": "Guntur", "state": "AP",
                "pincode": None, "created_at": now, "updated_at": now,
            }
        }
        self.updates = []

    def get(self, user_id):
        return self.rows.get(user_id)

    def update(self, user_id, fields):
        self.updates.append(fields)
        if user_id not in self.rows:
            return None
        self.rows[user_id] = {**self.rows[user_id], **fields}
        return self.rows[user_id]


def login_as(app, repo, user_id=USER_ID):
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(user_id, "u@x.test", "token")
    app.dependency_overrides[get_profile_service] = lambda: ProfileService(repo)


def test_health(client):
    for path in ("/health", "/api/v1/health"):
        res = client.get(path)
        assert res.status_code == 200
        assert res.json()["success"] is True
        assert res.json()["data"]["status"] == "ok"


def test_cors_allows_any_local_dev_port(client):
    for origin in ("http://localhost:5173", "http://localhost:5174", "http://127.0.0.1:3000"):
        res = client.options("/api/v1/listings", headers={
            "Origin": origin, "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization"})
        assert res.status_code == 200, origin
        assert res.headers["access-control-allow-origin"] == origin


def test_cors_rejects_other_sites(client):
    res = client.options("/api/v1/listings", headers={
        "Origin": "https://evil.example.com", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in res.headers


def test_profile_requires_token(client):
    res = client.get("/api/v1/profiles/me")
    assert res.status_code == 401
    assert res.json() == {
        "success": False,
        "message": "Missing bearer token",
        "error": {"code": "UNAUTHORIZED"},
    }


def test_profile_rejects_invalid_token(client):
    res = client.get("/api/v1/profiles/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "UNAUTHORIZED"


def test_get_my_profile(app, client):
    login_as(app, FakeProfileRepo())
    res = client.get("/api/v1/profiles/me")
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["data"]["full_name"] == "Ravi"
    assert body["data"]["account_type"] == "generator"


def test_missing_profile_is_404(app, client):
    login_as(app, FakeProfileRepo(), user_id="22222222-2222-2222-2222-222222222222")
    res = client.get("/api/v1/profiles/me")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "NOT_FOUND"


def test_update_my_profile(app, client):
    repo = FakeProfileRepo()
    login_as(app, repo)
    res = client.patch("/api/v1/profiles/me", json={"city": "Hyderabad", "pincode": "500001"})
    assert res.status_code == 200
    assert res.json()["message"] == "Profile updated"
    assert res.json()["data"]["city"] == "Hyderabad"
    assert repo.updates == [{"city": "Hyderabad", "pincode": "500001"}]


def test_cannot_change_role_via_api(app, client):
    repo = FakeProfileRepo()
    login_as(app, repo)
    res = client.patch("/api/v1/profiles/me", json={"account_type": "admin"})
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"
    assert repo.updates == []


def test_invalid_pincode(app, client):
    login_as(app, FakeProfileRepo())
    res = client.patch("/api/v1/profiles/me", json={"pincode": "12"})
    assert res.status_code == 422
    assert res.json()["error"]["details"][0]["field"] == "pincode"


def test_empty_update_is_400(app, client):
    login_as(app, FakeProfileRepo())
    res = client.patch("/api/v1/profiles/me", json={})
    assert res.status_code == 400


def test_database_errors_are_mapped(app, client):
    class FailingRepo(FakeProfileRepo):
        def update(self, user_id, fields):
            raise APIError({"code": "42501", "message": "new row violates row-level security policy"})

    login_as(app, FailingRepo())
    res = client.patch("/api/v1/profiles/me", json={"city": "X"})
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"


def test_delete_account_delegates_and_requires_no_open_requests(app, client):
    from types import SimpleNamespace
    from app.core.exceptions import ConflictError

    class FakeTable:
        def __init__(self, rows):
            self._rows = rows
            self._deleted = False

        def select(self, *_a): return self
        def eq(self, *_a): return self
        def in_(self, *_a): return self
        def limit(self, *_a): return self
        def delete(self):
            self._deleted = True
            return self
        def execute(self):
            return SimpleNamespace(data=[] if self._deleted else self._rows)

    class FakeAdmin:
        def __init__(self, reqs):
            self.deleted_users = []
            self._reqs = reqs
            self.storage = SimpleNamespace(from_=lambda _b: SimpleNamespace(remove=lambda _p: None))
            self.auth = SimpleNamespace(admin=SimpleNamespace(delete_user=lambda uid: self.deleted_users.append(uid)))

        def table(self, name):
            if name == "collection_requests":
                return FakeTable(self._reqs)
            return FakeTable([])

    repo = FakeProfileRepo()
    svc = ProfileService(repo)

    # Blocked when an open request exists
    blocked_adm = FakeAdmin([{"request_id": "r1", "request_status": "pending"}])
    try:
        svc.delete_account(USER_ID, adm=blocked_adm)
        assert False, "expected ConflictError"
    except ConflictError:
        pass
    assert blocked_adm.deleted_users == []

    # Succeeds when no open requests exist
    ok_adm = FakeAdmin([{"request_id": "r2", "request_status": "completed"}])
    svc.delete_account(USER_ID, adm=ok_adm)
    assert ok_adm.deleted_users == [USER_ID]

    # Route returns 200 envelope
    class FakeDeleteSvc(ProfileService):
        def delete_account(self, user_id, adm=None):
            return None

    app.dependency_overrides[get_current_user] = lambda: CurrentUser(USER_ID, "u@x.test", "token")
    app.dependency_overrides[get_profile_service] = lambda: FakeDeleteSvc(repo)
    res = client.delete("/api/v1/profiles/me")
    assert res.status_code == 200
    assert res.json()["message"] == "Account deleted"
