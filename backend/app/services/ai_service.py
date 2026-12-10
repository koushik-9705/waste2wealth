"""AI-assisted waste reuse and recycling recommendations (Google Gemini + knowledge sources)."""

import json
import logging
import re

import httpx

from app.core.config import get_settings
from app.core.exceptions import ForbiddenError, NotFoundError
from app.integrations.supabase.client import admin_client
from app.repositories.listing_repository import ListingRepository
from app.schemas.intelligence import KnowledgeSourceOut, RecommendationOut

logger = logging.getLogger(__name__)

GEMINI_MODEL = "gemini-2.5-flash"
GEMINI_URL = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
GROQ_MODEL = "llama-3.3-70b-versatile"
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"


def _extract_json(text: str) -> dict | None:
    text = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if fence:
        text = fence.group(1)
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _fallback_recommendation(listing: dict, sources: list[dict]) -> dict:
    cat = listing["waste_category"]
    mat = listing["material_name"]
    cond = listing["material_condition"]
    if cat == "agricultural":
        return {
            "recommendation_type": "Agricultural Residue Valorization",
            "summary": (
                f"{mat} ({listing['quantity']} {listing['unit']}, condition: {cond}) can be diverted from open burning "
                "into biomass briquettes, mushroom cultivation substrate, compost enrichment, or fibre board feedstock."
            ),
            "applications": [
                {"title": "Biomass Energy / Briquettes", "description": f"Compress dry {mat.lower()} into fuel pellets or industrial boiler briquettes."},
                {"title": "Compost & Mulch", "description": "Shred and blend with nitrogen-rich organic matter for soil conditioning."},
                {"title": "Eco-Packaging / Fibre", "description": "Supply clean, dry batches to agro-fibre pulp and moulded packaging units."},
            ],
            "preparation_tips": [
                "Keep material dry and covered to preserve calorific and fibre quality.",
                "Bale or bag uniformly to reduce transport volume and attract bulk buyers.",
                "Remove soil clumps, stones, or plastic twine before collection.",
            ],
            "confidence_score": 78,
            "provider": "knowledge_fallback",
            "source_titles": [s["title"] for s in sources],
        }
    return {
        "recommendation_type": "E-Waste Recovery & Refurbishment",
        "summary": (
            f"{mat} ({listing['quantity']} {listing['unit']}, condition: {cond}) should be routed to an authorized "
            "refurbisher or e-waste dismantler for component reuse and precious metal recovery."
        ),
        "applications": [
            {"title": "Refurbishment & Reuse", "description": "Test working units or salvage functional RAM, storage, displays, and power adapters."},
            {"title": "Authorized Material Recovery", "description": "Send non-working boards and casings for safe copper, aluminium, and precious metal extraction."},
        ],
        "preparation_tips": [
            "Wipe or remove personal storage media before handover.",
            "Keep lithium batteries intact and separate from crushed scrap.",
            "Store indoors away from moisture until scheduled pickup.",
        ],
        "confidence_score": 82,
        "provider": "knowledge_fallback",
        "source_titles": [s["title"] for s in sources],
    }


def _call_llm(listing: dict, sources: list[dict]) -> dict | None:
    api_key = get_settings().gemini_api_key.strip()
    if not api_key:
        return None

    sources_ctx = "\n".join(
        f"- {s['title']} ({s['source_type']}): {(s.get('description') or s.get('content') or '')[:300]}"
        for s in sources[:5]
    ) or "None stored yet."

    prompt = f"""You are Waste2Wealth's circular-economy advisor in India.
Analyze this waste listing and return ONLY valid JSON with these exact keys:
- "recommendation_type": short string (3-5 words)
- "summary": concise 2-sentence practical recommendation
- "applications": array of 3 objects with "title" and "description" (1 sentence each)
- "preparation_tips": array of 3 concise bullet strings to increase buyer value
- "confidence_score": integer 60..95

Listing:
- Category: {listing['waste_category']}
- Material: {listing['material_name']}
- Quantity: {listing['quantity']} {listing['unit']}
- Condition: {listing['material_condition']}
- Location: {listing['location']}
- Description: {listing.get('description') or 'N/A'}

Reference knowledge sources:
{sources_ctx}
"""

    try:
        if api_key.startswith("gsk_"):
            res = httpx.post(
                GROQ_URL,
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": GROQ_MODEL,
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.4,
                    "response_format": {"type": "json_object"},
                },
                timeout=15.0,
            )
            res.raise_for_status()
            text = res.json()["choices"][0]["message"]["content"]
            provider, model = "groq", GROQ_MODEL
        else:
            res = httpx.post(
                GEMINI_URL,
                headers={"x-goog-api-key": api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.4, "responseMimeType": "application/json"},
                },
                timeout=15.0,
            )
            res.raise_for_status()
            text = res.json()["candidates"][0]["content"]["parts"][0]["text"]
            provider, model = "gemini", GEMINI_MODEL

        parsed = _extract_json(text)
        if not parsed or not parsed.get("summary"):
            return None
        parsed["provider"] = provider
        parsed["model"] = model
        return parsed
    except Exception as exc:
        logger.warning("AI recommendation fallback triggered (%s)", type(exc).__name__)
        return None


class AiService:
    def __init__(self, listing_repo: ListingRepository, user_id: str, is_admin: bool = False):
        self.listing_repo = listing_repo
        self.user_id = user_id
        self.is_admin = is_admin

    def _require_listing(self, listing_id: str, write: bool = False) -> dict:
        row = self.listing_repo.get(listing_id)
        if row is None:
            raise NotFoundError("Listing not found")
        if write and row["owner_id"] != self.user_id and not self.is_admin:
            raise ForbiddenError("Only the listing owner can generate recommendations")
        return row

    def _sources_for_recommendations(self, rec_ids: list[str]) -> dict[str, list[KnowledgeSourceOut]]:
        if not rec_ids:
            return {}
        adm = admin_client()
        links = (
            adm.table("recommendation_sources")
            .select("recommendation_id,source_id")
            .in_("recommendation_id", rec_ids)
            .execute()
            .data
            or []
        )
        s_ids = list(dict.fromkeys(l["source_id"] for l in links))
        if not s_ids:
            return {}
        s_rows = (
            adm.table("knowledge_sources")
            .select("source_id,title,source_type,source_url")
            .in_("source_id", s_ids)
            .execute()
            .data
            or []
        )
        s_map = {s["source_id"]: KnowledgeSourceOut(**s) for s in s_rows}
        out: dict[str, list[KnowledgeSourceOut]] = {}
        for link in links:
            if link["source_id"] in s_map:
                out.setdefault(link["recommendation_id"], []).append(s_map[link["source_id"]])
        return out

    def list_for_listing(self, listing_id: str) -> list[RecommendationOut]:
        self._require_listing(listing_id, write=False)
        adm = admin_client()
        rows = (
            adm.table("recommendations")
            .select("recommendation_id,listing_id,recommendation_type,recommendation_text,confidence_score,ai_details,created_at")
            .eq("listing_id", listing_id)
            .order("created_at", desc=True)
            .limit(5)
            .execute()
            .data
            or []
        )
        sources = self._sources_for_recommendations([r["recommendation_id"] for r in rows])
        return [
            RecommendationOut(**r, sources=sources.get(r["recommendation_id"], []))
            for r in rows
        ]

    def generate(self, listing_id: str) -> RecommendationOut:
        listing = self._require_listing(listing_id, write=True)
        adm = admin_client()
        sources = (
            adm.table("knowledge_sources")
            .select("source_id,title,source_type,category,description,source_url,content")
            .or_(f"category.eq.{listing['waste_category']},category.is.null")
            .limit(5)
            .execute()
            .data
            or []
        )

        result = _call_llm(listing, sources) or _fallback_recommendation(listing, sources)
        score = max(0, min(100, int(result.get("confidence_score") or 75)))
        details = {
            "applications": result.get("applications", []),
            "preparation_tips": result.get("preparation_tips", []),
            "provider": result.get("provider", "knowledge_fallback"),
            "model": result.get("model"),
            "disclaimer": "AI suggestions are informational; verify technical requirements with your recycling partner.",
        }

        saved = (
            adm.table("recommendations")
            .insert({
                "listing_id": listing_id,
                "recommendation_type": str(result.get("recommendation_type", "Reuse Advisory"))[:120],
                "recommendation_text": str(result["summary"]),
                "confidence_score": score,
                "ai_details": details,
            })
            .execute()
            .data[0]
        )

        for idx, src in enumerate(sources[:3]):
            adm.table("recommendation_sources").insert({
                "recommendation_id": saved["recommendation_id"],
                "source_id": src["source_id"],
                "relevance_score": max(60, 90 - idx * 10),
            }).execute()

        attached = [
            KnowledgeSourceOut(
                source_id=s["source_id"],
                title=s["title"],
                source_type=s["source_type"],
                source_url=s.get("source_url"),
            )
            for s in sources[:3]
        ]
        return RecommendationOut(**saved, sources=attached)
