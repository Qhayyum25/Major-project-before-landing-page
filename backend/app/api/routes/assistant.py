"""AI Diagnosis Assistant API route."""
import logging

from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.schemas.assistant import AssistantRequest, AssistantResponse
from app.schemas.common import ErrorResponse

logger = logging.getLogger("app.api.assistant")

router = APIRouter(prefix="/api/assistant", tags=["AI Assistant"])


@router.post(
    "/ask",
    response_model=AssistantResponse,
    summary="Ask the AI clinical assistant a question",
    description=(
        "Submit a clinical question. If a patient_id is provided, the response "
        "will incorporate evidence from that patient's authorized records. "
        "If an LLM provider is configured, the response will be AI-generated "
        "with retrieval-augmented context. Otherwise, a structured evidence summary "
        "is returned."
    ),
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
    },
)
async def ask_assistant(
    payload: AssistantRequest,
    db: DbSession,
    user: CurrentUser,
) -> AssistantResponse:
    from app.services.assistant_service import process_assistant_query
    return await process_assistant_query(db, user, payload)


@router.get(
    "/status",
    summary="Check assistant capabilities",
    description="Returns which AI features are available based on current configuration.",
)
def assistant_status() -> dict:
    from app.services.assistant_service import has_llm_provider
    return {
        "llm_available": has_llm_provider(),
        "evidence_mode_available": True,
        "drug_search_available": True,
    }
