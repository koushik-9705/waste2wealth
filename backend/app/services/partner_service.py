"""Partner onboarding, capability management, and verification submission."""

import uuid
from decimal import Decimal

from postgrest.exceptions import APIError

from app.core.exceptions import AppError, ConflictError, NotFoundError
from app.integrations.supabase.client import admin_client
from app.integrations.supabase.storage import DocumentStorage
from app.repositories.partner_repository import PartnerRepository
from app.schemas.common import Page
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

MAX_DOC_BYTES = 10 * 1024 * 1024
DOC_TYPES = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png"}


def sniff_document_type(content: bytes) -> str | None:
    if content.startswith(b"%PDF-"):
        return "application/pdf"
    if content.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    return None


def _jsonable(fields: dict) -> dict:
    return {k: (str(v) if isinstance(v, Decimal) else v) for k, v in fields.items()}


class PartnerService:
    def __init__(self, repo: PartnerRepository, doc_storage: DocumentStorage, user_id: str):
        self.repo = repo
        self.doc_storage = doc_storage
        self.user_id = user_id

    def _to_out(self, rows: list[dict]) -> list[PartnerOut]:
        ids = [r["partner_id"] for r in rows]
        materials_map = self.repo.materials_for_partners(ids)
        out = []
        for row in rows:
            mats = [PartnerMaterialOut.model_validate(m) for m in materials_map.get(row["partner_id"], [])]
            out.append(PartnerOut(**row, materials=mats, is_own=row["profile_id"] == self.user_id))
        return out

    def search(self, filters: PartnerFilters) -> Page[PartnerOut]:
        rows, total = self.repo.search(filters)
        return Page.build(self._to_out(rows), filters.page, filters.page_size, total)

    def get(self, partner_id: str) -> PartnerOut:
        row = self.repo.get(partner_id)
        if row is None:
            raise NotFoundError("Partner not found")
        return self._to_out([row])[0]

    def get_my_partner(self) -> PartnerOut:
        row = self.repo.get_by_profile(self.user_id)
        if row is None:
            raise NotFoundError("You have not registered a partner profile yet")
        return self._to_out([row])[0]

    def _require_own_partner(self) -> dict:
        row = self.repo.get_by_profile(self.user_id)
        if row is None:
            raise NotFoundError("You have not registered a partner profile yet")
        return row

    def onboard(self, profile: ProfileOut, data: PartnerOnboardingCreate) -> PartnerOut:
        if self.repo.get_by_profile(self.user_id) is not None:
            raise ConflictError("A partner profile already exists for this account")

        payload = data.model_dump(exclude={"materials"})
        row = {
            **payload,
            "profile_id": self.user_id,
            "verification_status": "pending",
            "is_accepting_materials": True,
        }
        try:
            partner = self.repo.create(row)
        except APIError as exc:
            if exc.code == "23505":
                raise ConflictError("A partner profile already exists for this account") from exc
            raise

        # Upgrade 'generator' -> 'both' and auto-verify using service role (no admin gate needed).
        try:
            adm = admin_client()
            if profile.account_type == "generator":
                adm.table("profiles").update({"account_type": "both"}).eq("user_id", self.user_id).execute()
            verified_rows = (
                adm.table("partners")
                .update({"verification_status": "verified"})
                .eq("partner_id", partner["partner_id"])
                .execute()
                .data
            )
            if verified_rows:
                partner = verified_rows[0]
        except Exception:
            pass

        for mat in data.materials:
            self.repo.add_material({**_jsonable(mat.model_dump()), "partner_id": partner["partner_id"]})

        return self._to_out([partner])[0]

    def update_my_partner(self, changes: PartnerUpdate) -> PartnerOut:
        partner = self._require_own_partner()
        fields = changes.model_dump(exclude_unset=True)
        if not fields:
            raise AppError(400, "BAD_REQUEST", "No fields to update")
        updated = self.repo.update(partner["partner_id"], fields)
        if updated is None:
            raise NotFoundError("Partner not found")
        return self._to_out([updated])[0]

    # ---------- accepted materials ----------
    def list_my_materials(self) -> list[PartnerMaterialOut]:
        partner = self._require_own_partner()
        rows = self.repo.materials_for_partners([partner["partner_id"]]).get(partner["partner_id"], [])
        return [PartnerMaterialOut.model_validate(r) for r in rows]

    def add_material(self, data: PartnerMaterialIn) -> PartnerMaterialOut:
        partner = self._require_own_partner()
        try:
            row = self.repo.add_material({**_jsonable(data.model_dump()), "partner_id": partner["partner_id"]})
        except APIError as exc:
            if exc.code == "23505":
                raise ConflictError(f"Material '{data.material_name}' is already in your accepted list") from exc
            raise
        return PartnerMaterialOut.model_validate(row)

    def update_material(self, material_id: str, changes: PartnerMaterialUpdate) -> PartnerMaterialOut:
        partner = self._require_own_partner()
        fields = _jsonable(changes.model_dump(exclude_unset=True))
        if not fields:
            raise AppError(400, "BAD_REQUEST", "No fields to update")
        updated = self.repo.update_material(partner["partner_id"], material_id, fields)
        if updated is None:
            raise NotFoundError("Accepted material not found")
        return PartnerMaterialOut.model_validate(updated)

    def delete_material(self, material_id: str) -> None:
        partner = self._require_own_partner()
        if not self.repo.delete_material(partner["partner_id"], material_id):
            raise NotFoundError("Accepted material not found")

    # ---------- verification documents ----------
    def list_my_verifications(self) -> list[PartnerVerificationOut]:
        partner = self._require_own_partner()
        rows = self.repo.list_verifications(partner["partner_id"])
        storage_paths = [
            r["document_reference"]
            for r in rows
            if r.get("document_reference") and r["document_reference"].startswith(f"{self.user_id}/")
        ]
        urls = self.doc_storage.signed_urls(storage_paths)
        return [
            PartnerVerificationOut(**r, document_url=urls.get(r["document_reference"]))
            for r in rows
        ]

    def submit_verification(
        self,
        document_type: str,
        document_reference: str | None = None,
        file_content: bytes | None = None,
        filename: str | None = None,
    ) -> PartnerVerificationOut:
        partner = self._require_own_partner()
        doc_type = document_type.strip()
        if len(doc_type) < 2 or len(doc_type) > 100:
            raise AppError(422, "VALIDATION_ERROR", "Document type must be 2-100 characters")

        ref = (document_reference or "").strip()
        if file_content is not None:
            if len(file_content) == 0:
                raise AppError(400, "BAD_REQUEST", "Uploaded file is empty")
            if len(file_content) > MAX_DOC_BYTES:
                raise AppError(413, "FILE_TOO_LARGE", f"{filename or 'Document'} is larger than 10 MB")
            mime = sniff_document_type(file_content)
            if mime is None:
                raise AppError(415, "UNSUPPORTED_FILE_TYPE", "Document must be PDF, JPEG, or PNG")
            path = f"{self.user_id}/{partner['partner_id']}/{uuid.uuid4().hex}.{DOC_TYPES[mime]}"
            self.doc_storage.upload(path, file_content, mime)
            ref = path
        elif len(ref) < 2:
            raise AppError(422, "VALIDATION_ERROR", "Provide a verification file or document reference")

        row = self.repo.create_verification({
            "partner_id": partner["partner_id"],
            "document_type": doc_type,
            "document_reference": ref,
            "verification_status": "pending",
        })
        urls = self.doc_storage.signed_urls([ref]) if ref.startswith(f"{self.user_id}/") else {}
        return PartnerVerificationOut(**row, document_url=urls.get(ref))
