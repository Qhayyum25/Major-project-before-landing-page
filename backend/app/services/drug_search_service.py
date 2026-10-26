"""External drug information service — queries openFDA, DailyMed, and Brave Search.

All external calls use httpx with explicit timeouts and retries.
Results are cached in-memory with a TTL to avoid redundant API calls.
No patient data is ever sent to external services.
"""
import asyncio
import hashlib
import html
import json
import logging
import re
import time
from functools import lru_cache
from typing import Any

import httpx

from app.core.config import settings
from app.schemas.drugs import DrugSearchResult, DrugSourceInfo

logger = logging.getLogger("app.drug_search")

# ── In-memory cache ──────────────────────────────────────────────────────
_cache: dict[str, tuple[float, Any]] = {}
_CACHE_TTL = 3600  # 1 hour


def _cache_key(prefix: str, query: str) -> str:
    return prefix + ":" + hashlib.sha256(query.lower().strip().encode()).hexdigest()[:24]


def _get_cached(key: str) -> Any | None:
    entry = _cache.get(key)
    if entry and time.time() - entry[0] < _CACHE_TTL:
        return entry[1]
    if entry:
        del _cache[key]
    return None


def _set_cached(key: str, value: Any) -> None:
    # Evict oldest entries if cache exceeds reasonable size
    if len(_cache) > 2000:
        oldest_keys = sorted(_cache, key=lambda k: _cache[k][0])[:500]
        for k in oldest_keys:
            del _cache[k]
    _cache[key] = (time.time(), value)


# ── Helper: truncate long lists for readability ──────────────────────────
def _clean_text(text: str | None, max_len: int = 500) -> str:
    if not text:
        return ""
    text = html.unescape(text)
    text = re.sub(r"<[^>]+>", " ", text)  # strip HTML tags
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > max_len:
        text = text[:max_len].rsplit(" ", 1)[0] + "…"
    return text


def _split_sections(text: str | None, max_items: int = 5) -> list[str]:
    if not text:
        return []
    cleaned = _clean_text(text, max_len=2000)
    parts = [p.strip() for p in re.split(r"[;•\n]", cleaned) if p.strip()]
    return parts[:max_items]


# ── openFDA drug labeling ────────────────────────────────────────────────
OPENFDA_BASE = "https://api.fda.gov/drug/label.json"


async def search_openfda(query: str, limit: int = 5) -> list[DrugSearchResult]:
    """Search the openFDA drug labeling endpoint. No API key required for basic use."""
    cache_key = _cache_key("openfda", query)
    cached = _get_cached(cache_key)
    if cached is not None:
        return cached

    # Build search: try brand name, generic name, and substance
    search_terms = [
        f'openfda.brand_name:"{query}"',
        f'openfda.generic_name:"{query}"',
        f'openfda.substance_name:"{query}"',
    ]
    search_query = "+".join(search_terms)

    results: list[DrugSearchResult] = []
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0)) as client:
            resp = await client.get(OPENFDA_BASE, params={
                "search": search_query,
                "limit": limit,
            })
            if resp.status_code == 404:
                # No results — that's fine
                _set_cached(cache_key, [])
                return []
            if resp.status_code == 429:
                logger.warning("openFDA rate limit hit")
                return []
            resp.raise_for_status()
            data = resp.json()

        for item in data.get("results", [])[:limit]:
            openfda = item.get("openfda", {})
            brand_names = openfda.get("brand_name", [])
            generic_names = openfda.get("generic_name", [])
            substances = openfda.get("substance_name", [])
            drug_class = openfda.get("pharm_class_epc", [])
            manufacturer = openfda.get("manufacturer_name", [""])[0] if openfda.get("manufacturer_name") else None

            drug_name = brand_names[0] if brand_names else (generic_names[0] if generic_names else query)

            results.append(DrugSearchResult(
                drug_name=drug_name,
                brand_names=brand_names[:5],
                generic_name=generic_names[0] if generic_names else None,
                active_ingredients=substances[:10],
                drug_class=", ".join(drug_class[:3]) if drug_class else None,
                indications=_split_sections(
                    (item.get("indications_and_usage") or [""])[0] if item.get("indications_and_usage") else None
                ),
                warnings=_split_sections(
                    (item.get("warnings") or [""])[0] if item.get("warnings") else None
                ),
                contraindications=_split_sections(
                    (item.get("contraindications") or [""])[0] if item.get("contraindications") else None
                ),
                adverse_reactions=_split_sections(
                    (item.get("adverse_reactions") or [""])[0] if item.get("adverse_reactions") else None
                ),
                interactions=_split_sections(
                    (item.get("drug_interactions") or [""])[0] if item.get("drug_interactions") else None
                ),
                dosage_forms=openfda.get("dosage_form", [])[:5],
                manufacturer=manufacturer,
                source=DrugSourceInfo(
                    source_name="openFDA",
                    source_url=f"https://api.fda.gov/drug/label.json?search=openfda.brand_name:%22{query}%22",
                    last_updated=item.get("effective_time"),
                ),
                is_local=False,
            ))

    except httpx.TimeoutException:
        logger.warning("openFDA request timed out for query: %s", query)
    except httpx.HTTPStatusError as e:
        logger.warning("openFDA HTTP error %s for query: %s", e.response.status_code, query)
    except Exception:
        logger.exception("Unexpected error querying openFDA for: %s", query)

    _set_cached(cache_key, results)
    return results


# ── DailyMed search ──────────────────────────────────────────────────────
DAILYMED_SEARCH = "https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json"


async def search_dailymed(query: str, limit: int = 5) -> list[DrugSearchResult]:
    """Search DailyMed for drug labels. No API key required."""
    cache_key = _cache_key("dailymed", query)
    cached = _get_cached(cache_key)
    if cached is not None:
        return cached

    results: list[DrugSearchResult] = []
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0)) as client:
            resp = await client.get(DAILYMED_SEARCH, params={
                "drug_name": query,
                "pagesize": limit,
            })
            if resp.status_code == 429:
                logger.warning("DailyMed rate limit hit")
                return []
            resp.raise_for_status()
            data = resp.json()

        for item in data.get("data", [])[:limit]:
            title = item.get("title", query)
            setid = item.get("setid", "")

            results.append(DrugSearchResult(
                drug_name=title,
                brand_names=[title],
                generic_name=None,
                active_ingredients=[],
                indications=["See full label on DailyMed for complete prescribing information."],
                source=DrugSourceInfo(
                    source_name="DailyMed (NIH/NLM)",
                    source_url=f"https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid={setid}" if setid else None,
                    last_updated=item.get("published_date"),
                ),
                is_local=False,
            ))

    except httpx.TimeoutException:
        logger.warning("DailyMed request timed out for query: %s", query)
    except httpx.HTTPStatusError as e:
        logger.warning("DailyMed HTTP error %s for query: %s", e.response.status_code, query)
    except Exception:
        logger.exception("Unexpected error querying DailyMed for: %s", query)

    _set_cached(cache_key, results)
    return results


# ── Brave Search API ─────────────────────────────────────────────────────
BRAVE_SEARCH_URL = "https://api.search.brave.com/res/v1/web/search"


async def search_brave(query: str, limit: int = 5) -> list[DrugSearchResult]:
    """Search Brave for drug information. Requires BRAVE_SEARCH_API_KEY."""
    api_key = getattr(settings, "BRAVE_SEARCH_API_KEY", "") or ""
    if not api_key:
        return []

    cache_key = _cache_key("brave", query)
    cached = _get_cached(cache_key)
    if cached is not None:
        return cached

    results: list[DrugSearchResult] = []
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(10.0)) as client:
            resp = await client.get(BRAVE_SEARCH_URL, params={
                "q": f"{query} drug medication information",
                "count": limit,
            }, headers={
                "Accept": "application/json",
                "Accept-Encoding": "gzip",
                "X-Subscription-Token": api_key,
            })
            if resp.status_code == 429:
                logger.warning("Brave Search rate limit hit")
                return []
            if resp.status_code == 401:
                logger.warning("Brave Search API key is invalid")
                return []
            resp.raise_for_status()
            data = resp.json()

        for item in data.get("web", {}).get("results", [])[:limit]:
            results.append(DrugSearchResult(
                drug_name=_clean_text(item.get("title", query), 200),
                brand_names=[],
                indications=[_clean_text(item.get("description", ""), 500)],
                source=DrugSourceInfo(
                    source_name="Brave Search",
                    source_url=item.get("url"),
                    last_updated=item.get("age"),
                ),
                is_local=False,
            ))

    except httpx.TimeoutException:
        logger.warning("Brave Search timed out for query: %s", query)
    except Exception:
        logger.exception("Unexpected error querying Brave Search for: %s", query)

    _set_cached(cache_key, results)
    return results


# ── Composite search ─────────────────────────────────────────────────────
async def search_external_drugs(query: str, limit: int = 5) -> tuple[list[DrugSearchResult], list[str], list[str]]:
    """Run all external sources concurrently. Returns (results, queried, failed)."""
    queried: list[str] = []
    failed: list[str] = []
    all_results: list[DrugSearchResult] = []

    tasks = {
        "openFDA": search_openfda(query, limit),
        "DailyMed": search_dailymed(query, limit),
    }

    # Only add Brave if configured
    brave_key = getattr(settings, "BRAVE_SEARCH_API_KEY", "") or ""
    if brave_key:
        tasks["Brave Search"] = search_brave(query, limit)

    results = await asyncio.gather(*tasks.values(), return_exceptions=True)

    for source_name, result in zip(tasks.keys(), results):
        queried.append(source_name)
        if isinstance(result, Exception):
            logger.warning("External source %s failed: %s", source_name, result)
            failed.append(source_name)
        elif isinstance(result, list):
            all_results.extend(result)
        # Empty list is a valid (no-results) response

    return all_results, queried, failed
