"""Drug search and drug information API routes."""
import logging
import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession
from app.schemas.common import ErrorResponse
from app.schemas.drugs import (
    DrugInfoRequest,
    DrugInfoResponse,
    DrugInfoSourceRef,
    DrugSearchResponse,
    DrugSearchResult,
    DrugSourceInfo,
    PathwayResponse,
)

logger = logging.getLogger("app.api.drugs")

router = APIRouter(prefix="/api/drugs", tags=["Drug Search"])


def _search_local_db(db, user, query: str) -> list[DrugSearchResult]:
    """Search the local database for medication entities matching the query."""
    from app.models import Document, Entity
    from app.services.query_utils import ilike_contains, restrict_to_owner
    from sqlalchemy import select

    stmt = (
        select(Entity)
        .join(Document, Document.id == Entity.document_id)
        .where(
            Entity.entity_type.in_(["Medication", "Drug", "Medicine"]),
            ilike_contains(Entity.entity_text, query),
        )
    )
    stmt = restrict_to_owner(stmt, user)
    entities = db.execute(stmt.limit(20)).scalars().all()

    # Group by entity_text to avoid duplicates
    seen: dict[str, DrugSearchResult] = {}
    for ent in entities:
        key = ent.entity_text.lower()
        if key not in seen:
            seen[key] = DrugSearchResult(
                drug_name=ent.entity_text,
                source=DrugSourceInfo(
                    source_name="Local Database",
                    source_url=None,
                ),
                is_local=True,
            )
    return list(seen.values())


@router.get(
    "/search",
    response_model=DrugSearchResponse,
    summary="Search for drugs across local database and external sources",
    description=(
        "Searches the local entity database for medication matches AND queries "
        "external public APIs (openFDA, DailyMed) concurrently. Returns combined "
        "results with clear source attribution. Works even when the drug is not in "
        "the local database."
    ),
    responses={401: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
async def search_drugs(
    db: DbSession,
    user: CurrentUser,
    q: Annotated[str, Query(min_length=1, max_length=200, description="Drug name or search term")],
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 10,
) -> DrugSearchResponse:
    from app.services.drug_search_service import search_external_drugs

    # Local search (synchronous, fast)
    local_results = _search_local_db(db, user, q)

    # External search (async, concurrent)
    external_results, sources_queried, sources_failed = await search_external_drugs(q, page_size)

    return DrugSearchResponse(
        query=q,
        local_results=local_results[:page_size],
        external_results=external_results[:page_size],
        total_local=len(local_results),
        total_external=len(external_results),
        sources_queried=["Local Database"] + sources_queried,
        sources_failed=sources_failed,
        has_more=len(external_results) > page_size or len(local_results) > page_size,
    )


@router.post(
    "/info",
    response_model=DrugInfoResponse,
    summary="Ask a drug-information question using RAG",
    description=(
        "Submit a natural-language drug question. The system searches public drug "
        "databases, retrieves relevant information, and generates a concise answer "
        "with citations. If no LLM is configured, returns retrieved information directly."
    ),
    responses={401: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
async def drug_info(
    payload: DrugInfoRequest,
    user: CurrentUser,
) -> DrugInfoResponse:
    from app.services.drug_search_service import search_openfda, search_dailymed

    # Search external sources for evidence
    fda_results = await search_openfda(payload.question, limit=3)
    dm_results = await search_dailymed(payload.question, limit=3)

    # Build answer from retrieved evidence
    answer_parts = []
    sources: list[DrugInfoSourceRef] = []

    if fda_results:
        answer_parts.append("**From openFDA Drug Labeling:**\n")
        for r in fda_results[:3]:
            answer_parts.append(f"**{r.drug_name}**")
            if r.generic_name:
                answer_parts.append(f"- Generic name: {r.generic_name}")
            if r.active_ingredients:
                answer_parts.append(f"- Active ingredients: {', '.join(r.active_ingredients[:5])}")
            if r.drug_class:
                answer_parts.append(f"- Drug class: {r.drug_class}")
            if r.indications:
                answer_parts.append(f"- Indications: {'; '.join(r.indications[:3])}")
            if r.warnings:
                answer_parts.append(f"- Warnings: {'; '.join(r.warnings[:3])}")
            if r.contraindications:
                answer_parts.append(f"- Contraindications: {'; '.join(r.contraindications[:3])}")
            if r.adverse_reactions:
                answer_parts.append(f"- Adverse reactions: {'; '.join(r.adverse_reactions[:3])}")
            if r.interactions:
                answer_parts.append(f"- Drug interactions: {'; '.join(r.interactions[:3])}")
            answer_parts.append("")

            sources.append(DrugInfoSourceRef(
                title=r.drug_name,
                url=r.source.source_url,
                source_name="openFDA",
            ))

    if dm_results:
        answer_parts.append("**From DailyMed (NIH/NLM):**\n")
        for r in dm_results[:3]:
            answer_parts.append(f"- [{r.drug_name}]({r.source.source_url})" if r.source.source_url else f"- {r.drug_name}")
            sources.append(DrugInfoSourceRef(
                title=r.drug_name,
                url=r.source.source_url,
                source_name="DailyMed",
            ))
        answer_parts.append("")

    if not answer_parts:
        answer_parts.append(
            f"No drug information was found for '{payload.question}' in openFDA or DailyMed. "
            "Try searching with a different drug name, brand name, or active ingredient."
        )

    # If LLM is available, enhance the answer
    from app.services.assistant_service import has_llm_provider
    if has_llm_provider():
        try:
            from app.services.assistant_service import _call_openai, _call_google
            from app.core.config import settings

            raw_info = "\n".join(answer_parts)
            messages = [
                {"role": "system", "content": (
                    "You are a drug information specialist. Summarize the following drug information "
                    "concisely and accurately. Do NOT add information not present in the source data. "
                    "Always recommend consulting a healthcare professional."
                )},
                {"role": "user", "content": f"Question: {payload.question}\n\nRetrieved information:\n{raw_info}"},
            ]

            openai_key = getattr(settings, "OPENAI_API_KEY", "") or ""
            google_key = getattr(settings, "GOOGLE_API_KEY", "") or ""

            if openai_key:
                enhanced = await _call_openai(messages, openai_key)
            elif google_key:
                enhanced = await _call_google(messages, google_key)
            else:
                enhanced = "\n".join(answer_parts)

            return DrugInfoResponse(
                question=payload.question,
                answer=enhanced,
                sources=sources,
            )
        except Exception as e:
            logger.warning("LLM enhancement failed, returning raw results: %s", e)

    return DrugInfoResponse(
        question=payload.question,
        answer="\n".join(answer_parts),
        sources=sources,
    )


@router.get(
    "/pathway",
    response_model=PathwayResponse,
    summary="Retrieve biological and clinical pathway relationships for a drug or target",
    description=(
        "Returns knowledge graph pathway relationships (nodes and edges) for a drug or molecular target. "
        "Connects local extracted relations from MediStruct patient documents with documented "
        "pharmacological targets from openFDA labeling. Preserves patient privacy and permissions."
    ),
    responses={401: {"model": ErrorResponse}, 404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
async def get_drug_pathway(
    db: DbSession,
    user: CurrentUser,
    drug: Annotated[str, Query(min_length=1, max_length=200, description="Drug name or medication query")],
    patient_id: Annotated[uuid.UUID | None, Query(description="Optional patient ID to scope local relations")] = None,
    target: Annotated[str | None, Query(max_length=200, description="Optional molecular target name")] = None,
) -> PathwayResponse:
    from app.services.pathway_service import get_pathway_for_drug

    return await get_pathway_for_drug(
        db=db,
        user=user,
        drug=drug,
        patient_id=patient_id,
        target=target,
    )

