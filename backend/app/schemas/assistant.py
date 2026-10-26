"""Pydantic schemas for the AI Diagnosis Assistant."""
import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class AssistantMessage(BaseModel):
    role: str = Field(description="'user' or 'assistant'")
    content: str
    timestamp: datetime | None = None


class SourceReference(BaseModel):
    """A reference to the evidence used in a response."""
    source_type: str = Field(description="'patient_record', 'entity', 'relation', 'external', 'general_knowledge'")
    source_label: str = Field(description="Human-readable label, e.g. 'Document: visit_notes.pdf'")
    detail: str | None = None
    url: str | None = None
    document_id: str | None = None
    confidence: float | None = None
    date: str | None = None


class AssistantRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000,
                         description="The clinical question or follow-up message.")
    patient_id: uuid.UUID | None = Field(None,
                                         description="Optional patient to scope evidence to.")
    conversation_history: list[AssistantMessage] = Field(
        default_factory=list, max_length=50,
        description="Prior messages in this conversation for context.")


class AssistantResponse(BaseModel):
    answer: str
    sources: list[SourceReference] = Field(default_factory=list)
    patient_context_used: bool = False
    mode: str = Field(description="'ai' if LLM was used, 'evidence_based' if deterministic")
    disclaimer: str = (
        "This information is generated for clinical decision support only. "
        "It does not constitute medical advice, diagnosis, or treatment. "
        "Always consult a qualified healthcare professional."
    )
