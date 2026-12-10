"""Data access for collection_requests, request_status_history, and transition_request()."""

from postgrest import SyncPostgrestClient
from postgrest.exceptions import APIError

from app.schemas.request import RequestFilters

REQUEST_COLUMNS = (
    "request_id,listing_id,partner_id,requester_id,requested_quantity,offered_price,"
    "collection_location,proposed_collection_date,request_status,message,created_at,updated_at"
)

HISTORY_COLUMNS = "history_id,request_id,previous_status,new_status,changed_by,remarks,changed_at"


class RequestRepository:
    def __init__(self, db: SyncPostgrestClient):
        self.db = db

    def search(self, f: RequestFilters, owned_listing_ids: list[str] | None, own_partner_id: str | None) -> tuple[list[dict], int]:
        if f.role == "incoming" and owned_listing_ids is not None and not owned_listing_ids:
            return [], 0
        if f.role == "outgoing" and not own_partner_id:
            return [], 0

        start = (f.page - 1) * f.page_size
        q = self._filtered(f, owned_listing_ids, own_partner_id, REQUEST_COLUMNS).order("updated_at", desc=True).order("request_id")
        try:
            res = q.range(start, start + f.page_size - 1).execute()
        except APIError as exc:
            if exc.code != "PGRST103":
                raise
            total = self._filtered(f, owned_listing_ids, own_partner_id, "request_id").range(0, 0).execute().count or 0
            return [], total
        return res.data or [], res.count or 0

    def _filtered(
        self,
        f: RequestFilters,
        owned_listing_ids: list[str] | None,
        own_partner_id: str | None,
        columns: str,
    ):
        q = self.db.from_("collection_requests").select(columns, count="exact")
        if f.role == "incoming" and owned_listing_ids is not None:
            q = q.in_("listing_id", owned_listing_ids)
        elif f.role == "outgoing" and own_partner_id:
            q = q.eq("partner_id", own_partner_id)
        if f.status:
            q = q.eq("request_status", f.status)
        if f.listing_id:
            q = q.eq("listing_id", f.listing_id)
        return q

    def get(self, request_id: str) -> dict | None:
        res = (
            self.db.from_("collection_requests")
            .select(REQUEST_COLUMNS)
            .eq("request_id", request_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res.data else None

    def create(self, row: dict) -> dict:
        res = self.db.from_("collection_requests").insert(row).execute()
        return res.data[0]

    def history(self, request_id: str) -> list[dict]:
        res = (
            self.db.from_("request_status_history")
            .select(HISTORY_COLUMNS)
            .eq("request_id", request_id)
            .order("changed_at")
            .execute()
        )
        return res.data or []

    def history_for_many(self, request_ids: list[str]) -> dict[str, list[dict]]:
        if not request_ids:
            return {}
        res = (
            self.db.from_("request_status_history")
            .select(HISTORY_COLUMNS)
            .in_("request_id", request_ids)
            .order("changed_at")
            .execute()
        )
        grouped: dict[str, list[dict]] = {}
        for r in res.data or []:
            grouped.setdefault(r["request_id"], []).append(r)
        return grouped

    def transition(
        self,
        request_id: str,
        new_status: str,
        remarks: str | None = None,
        collection_date: str | None = None,
    ) -> dict:
        res = self.db.rpc(
            "transition_request",
            {
                "p_request_id": request_id,
                "p_new_status": new_status,
                "p_remarks": remarks,
                "p_collection_date": collection_date,
            },
        ).execute()
        if isinstance(res.data, list):
            return res.data[0]
        return res.data
