from app.core.exceptions import AppError, ConflictError, NotFoundError
from app.integrations.supabase.client import admin_client
from app.integrations.supabase.storage import LISTING_IMAGES_BUCKET, VERIFICATION_DOCS_BUCKET
from app.repositories.profile_repository import ProfileRepository
from app.schemas.profile import ProfileOut, ProfileUpdate

OPEN_REQUEST_STATUSES = {"pending", "accepted", "scheduled", "collected"}


class ProfileService:
    def __init__(self, repo: ProfileRepository):
        self.repo = repo

    def get_profile(self, user_id: str) -> ProfileOut:
        row = self.repo.get(user_id)
        if row is None:
            # handle_new_user creates a profile on sign-up, so this means bad data.
            raise NotFoundError("Profile not found for this account")
        return ProfileOut.model_validate(row)

    def update_profile(self, user_id: str, changes: ProfileUpdate) -> ProfileOut:
        fields = changes.model_dump(exclude_unset=True)
        if not fields:
            raise AppError(400, "BAD_REQUEST", "No fields to update")
        row = self.repo.update(user_id, fields)
        if row is None:
            raise NotFoundError("Profile not found for this account")
        return ProfileOut.model_validate(row)

    def delete_account(self, user_id: str, adm=None) -> None:
        if self.repo.get(user_id) is None:
            raise NotFoundError("Profile not found for this account")

        client = adm or admin_client()

        listings = (
            client.table("waste_listings")
            .select("listing_id,image_urls")
            .eq("owner_id", user_id)
            .execute()
            .data
            or []
        )
        listing_ids = [l["listing_id"] for l in listings]
        image_paths = [p for l in listings for p in (l.get("image_urls") or [])]

        partner_res = (
            client.table("partners")
            .select("partner_id")
            .eq("profile_id", user_id)
            .limit(1)
            .execute()
        )
        partner_id = partner_res.data[0]["partner_id"] if partner_res.data else None

        doc_paths: list[str] = []
        if partner_id:
            verifs = (
                client.table("partner_verifications")
                .select("document_reference")
                .eq("partner_id", partner_id)
                .execute()
                .data
                or []
            )
            doc_paths = [
                v["document_reference"]
                for v in verifs
                if v.get("document_reference") and v["document_reference"].startswith(f"{user_id}/")
            ]

        # Collect all collection_requests referencing this user's listings, partner profile, or requester_id.
        reqs_by_id: dict[str, dict] = {}
        for r in (
            client.table("collection_requests")
            .select("request_id,request_status")
            .eq("requester_id", user_id)
            .execute()
            .data
            or []
        ):
            reqs_by_id[r["request_id"]] = r
        if listing_ids:
            for r in (
                client.table("collection_requests")
                .select("request_id,request_status")
                .in_("listing_id", listing_ids)
                .execute()
                .data
                or []
            ):
                reqs_by_id[r["request_id"]] = r
        if partner_id:
            for r in (
                client.table("collection_requests")
                .select("request_id,request_status")
                .eq("partner_id", partner_id)
                .execute()
                .data
                or []
            ):
                reqs_by_id[r["request_id"]] = r

        if any(r["request_status"] in OPEN_REQUEST_STATUSES for r in reqs_by_id.values()):
            raise ConflictError(
                "You have active collection requests. Cancel or complete them before deleting your account."
            )

        # Clear ON DELETE RESTRICT rows before deleting the auth user (which cascades profiles & partners).
        if reqs_by_id:
            client.table("collection_requests").delete().in_("request_id", list(reqs_by_id.keys())).execute()
        if listing_ids:
            client.table("waste_listings").delete().in_("listing_id", listing_ids).execute()

        # Best-effort cleanup of uploaded files in private storage buckets.
        try:
            if image_paths:
                client.storage.from_(LISTING_IMAGES_BUCKET).remove(image_paths)
            if doc_paths:
                client.storage.from_(VERIFICATION_DOCS_BUCKET).remove(doc_paths)
        except Exception:
            pass

        client.auth.admin.delete_user(user_id)
