"""Clinical recommendations API routes."""
import logging
import uuid
from typing import Annotated

from fastapi import APIRouter, Path, Query

from app.api.deps import CurrentUser, DbSession
from app.schemas.common import ErrorResponse
from app.schemas.recommendations import (
    RecommendationsRequest,
    RecommendationsResponse,
)

logger = logging.getLogger("app.api.recommendations")

router = APIRouter(prefix="/api/recommendations", tags=["Clinical Recommendations"])


@router.post(
    "",
    response_model=RecommendationsResponse,
    summary="Generate evidence-based clinical recommendations for a patient",
    description=(
        "Analyzes authorized clinical records (documents, entities, relations, observations) "
        "for the specified patient and generates evidence-backed suggestions and quality checks. "
        "All recommendations cite their underlying source data."
    ),
    responses={
        401: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
    },
)
def get_recommendations_post(
    payload: RecommendationsRequest,
    db: DbSession,
    user: CurrentUser,
) -> RecommendationsResponse:
    from app.services.recommendations_service import generate_recommendations
    return generate_recommendations(db, user, payload.patient_id)


@router.get(
    "/{patient_id}",
    response_model=RecommendationsResponse,
    summary="Get clinical recommendations for a patient by ID",
    description="Convenience GET endpoint for clinical recommendations.",
    responses={
        401: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
    },
)
def get_recommendations_by_id(
    patient_id: Annotated[uuid.UUID, Path(description="Target patient UUID")],
    db: DbSession,
    user: CurrentUser,
) -> RecommendationsResponse:
    from app.services.recommendations_service import generate_recommendations
    return generate_recommendations(db, user, patient_id)
