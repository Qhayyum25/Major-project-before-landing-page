"""Pydantic schemas for the Recommended / clinical recommendations feature."""
import uuid

from pydantic import BaseModel, Field


class RecommendationSourceRef(BaseModel):
    """Source evidence that supports a recommendation."""
    document_id: str | None = None
    document_filename: str | None = None
    entity_text: str | None = None
    entity_type: str | None = None
    relation_type: str | None = None
    observation_type: str | None = None
    observation_value: str | None = None
    confidence: float | None = None
    date: str | None = None


class Recommendation(BaseModel):
    category: str = Field(description="e.g. 'Missing Information', 'Potential Concern', 'Follow-up Suggested', 'Medication Review'")
    title: str
    detail: str
    reasoning: str = Field(description="Why this recommendation was generated")
    severity: str = Field("info", description="'info', 'warning', 'critical'")
    sources: list[RecommendationSourceRef] = Field(default_factory=list)


class RecommendationsRequest(BaseModel):
    patient_id: uuid.UUID = Field(..., description="Patient to generate recommendations for")


class RecommendationsResponse(BaseModel):
    patient_id: str
    patient_identifier: str
    recommendations: list[Recommendation] = Field(default_factory=list)
    total: int = 0
    data_summary: dict = Field(default_factory=dict, description="Summary of data available for this patient")
    disclaimer: str = (
        "These recommendations are generated from available clinical records for review by "
        "a qualified clinician. They do not constitute medical orders or prescriptions. "
        "Do not act on these recommendations without clinical judgement and appropriate authorization."
    )
