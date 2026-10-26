"""AI Diagnosis Assistant service.

Architecture:
- If an LLM provider is configured (OPENAI_API_KEY or GOOGLE_API_KEY),
  uses that provider with RAG (retrieval-augmented generation).
- If no LLM is configured, falls back to a deterministic "evidence_based"
  mode that summarizes available patient data without hallucation.
- Never sends patient-identifiable data to external LLMs.
- Never fabricates citations or clinical data.
"""
import logging
import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Document, Entity, Observation, Patient, Relation, User
from app.schemas.assistant import (
    AssistantMessage,
    AssistantRequest,
    AssistantResponse,
    SourceReference,
)
from app.services.query_utils import restrict_to_owner

logger = logging.getLogger("app.assistant")


def _get_patient_context(
    db: Session, user: User, patient_id: uuid.UUID
) -> tuple[str, list[SourceReference]]:
    """Build a context summary from the patient's authorized records."""
    sources: list[SourceReference] = []

    doc_stmt = restrict_to_owner(
        select(Document).where(Document.patient_id == patient_id), user
    )
    docs = db.execute(doc_stmt).scalars().all()
    if not docs:
        return "No authorized records found for this patient.", sources

    doc_ids = [d.id for d in docs]
    doc_map = {d.id: d for d in docs}

    entities = db.execute(
        select(Entity).where(Entity.document_id.in_(doc_ids))
    ).scalars().all()

    observations = db.execute(
        select(Observation).where(Observation.patient_id == patient_id)
    ).scalars().all()

    relations = db.execute(
        select(Relation).where(Relation.document_id.in_(doc_ids))
    ).scalars().all()

    # Build context text
    lines = []
    lines.append(f"Patient has {len(docs)} document(s) on file.")

    # Group entities by type
    entity_groups: dict[str, list[str]] = {}
    for ent in entities:
        entity_groups.setdefault(ent.entity_type, []).append(ent.entity_text)
        sources.append(SourceReference(
            source_type="entity",
            source_label=f"{ent.entity_type}: {ent.entity_text}",
            document_id=str(ent.document_id),
            confidence=ent.confidence,
            date=doc_map[ent.document_id].created_at.isoformat() if ent.document_id in doc_map else None,
        ))

    for etype, etexts in entity_groups.items():
        unique = sorted(set(etexts))[:10]
        lines.append(f"- {etype}: {', '.join(unique)}")

    if observations:
        lines.append(f"\nObservations ({len(observations)}):")
        for obs in observations[:20]:
            val = f"{obs.value} {obs.unit or ''}".strip() if obs.value is not None else obs.value_text or "N/A"
            lines.append(f"- {obs.observation_type}: {val}")
            sources.append(SourceReference(
                source_type="patient_record",
                source_label=f"Observation: {obs.observation_type} = {val}",
                document_id=str(obs.document_id),
                date=obs.timestamp.isoformat() if obs.timestamp else None,
            ))

    if relations:
        lines.append(f"\nRelations ({len(relations)}):")
        for rel in relations[:10]:
            subj = db.get(Entity, rel.subject_entity_id)
            obj = db.get(Entity, rel.object_entity_id)
            if subj and obj:
                lines.append(f"- {subj.entity_text} --[{rel.relation_type}]--> {obj.entity_text}")

    # Deduplicate sources (keep first 20)
    seen = set()
    unique_sources = []
    for s in sources:
        key = (s.source_type, s.source_label)
        if key not in seen:
            seen.add(key)
            unique_sources.append(s)
        if len(unique_sources) >= 20:
            break

    return "\n".join(lines), unique_sources


def _evidence_based_answer(
    question: str,
    patient_context: str | None,
    sources: list[SourceReference],
    has_patient: bool,
) -> AssistantResponse:
    """Deterministic evidence-based response when no LLM is configured."""
    parts = []

    if has_patient and patient_context:
        parts.append("**Patient Record Summary:**\n")
        parts.append(patient_context)
        parts.append("\n\n**Regarding your question:** " + question)
        parts.append(
            "\n\nBased on the extracted clinical data above, here is what is available "
            "in this patient's records. Note: No LLM provider is configured, so this "
            "response is a structured summary of the patient's data rather than a "
            "generated analysis."
        )
        if not sources:
            parts.append(
                "\n\n⚠️ No clinical entities or observations were found in the patient's records. "
                "Ensure documents have been uploaded and processed through the NLP pipeline."
            )
    elif has_patient:
        parts.append(
            "No authorized records were found for this patient. "
            "Ensure documents have been uploaded and linked to this patient."
        )
    else:
        parts.append(
            f"**Question:** {question}\n\n"
            "No patient was specified for this query. To receive patient-specific insights, "
            "select a patient and ask again.\n\n"
            "For general medical questions, configure an LLM provider (see documentation) "
            "or use the Drug Search feature to look up medication information from "
            "official sources (openFDA, DailyMed)."
        )

    return AssistantResponse(
        answer="\n".join(parts),
        sources=sources,
        patient_context_used=has_patient,
        mode="evidence_based",
    )


async def _llm_answer(
    question: str,
    patient_context: str | None,
    sources: list[SourceReference],
    has_patient: bool,
    conversation_history: list[AssistantMessage],
) -> AssistantResponse:
    """Generate an answer using the configured LLM provider."""
    import httpx

    # Determine which provider to use
    openai_key = getattr(settings, "OPENAI_API_KEY", "") or ""
    google_key = getattr(settings, "GOOGLE_API_KEY", "") or ""

    system_prompt = (
        "You are a clinical decision support assistant for MediStruct AI, a clinical NLP platform. "
        "Your role is to help clinicians interpret patient data and answer medical questions. "
        "RULES: "
        "1. Base answers on the provided patient data when available. "
        "2. Clearly distinguish patient-specific information from general medical knowledge. "
        "3. Never fabricate patient data, lab results, or clinical findings. "
        "4. Always recommend consulting a qualified healthcare professional for treatment decisions. "
        "5. If information is insufficient, say so explicitly. "
        "6. Cite specific data points from the patient record when referencing them. "
        "7. Do not prescribe medications or recommend specific dosages."
    )

    messages = [{"role": "system", "content": system_prompt}]

    # Add conversation history
    for msg in conversation_history[-10:]:  # Last 10 messages for context
        messages.append({"role": msg.role, "content": msg.content})

    # Build current message with context
    user_message_parts = []
    if has_patient and patient_context:
        user_message_parts.append(f"PATIENT CONTEXT (from authorized records):\n{patient_context}\n")
    user_message_parts.append(f"CLINICIAN'S QUESTION: {question}")

    messages.append({"role": "user", "content": "\n".join(user_message_parts)})

    try:
        if openai_key:
            answer = await _call_openai(messages, openai_key)
        elif google_key:
            answer = await _call_google(messages, google_key)
        else:
            # Should not reach here, but fallback
            return _evidence_based_answer(question, patient_context, sources, has_patient)

        return AssistantResponse(
            answer=answer,
            sources=sources,
            patient_context_used=has_patient,
            mode="ai",
        )
    except Exception as e:
        logger.error("LLM provider error: %s", e)
        # Fallback to evidence-based mode
        fallback = _evidence_based_answer(question, patient_context, sources, has_patient)
        fallback.answer = (
            f"⚠️ The AI provider encountered an error: {type(e).__name__}. "
            "Falling back to evidence-based mode.\n\n" + fallback.answer
        )
        return fallback


async def _call_openai(messages: list[dict], api_key: str) -> str:
    """Call OpenAI-compatible API."""
    base_url = getattr(settings, "OPENAI_BASE_URL", "") or "https://api.openai.com/v1"
    model = getattr(settings, "OPENAI_MODEL", "") or "gpt-4o-mini"

    async with httpx.AsyncClient(timeout=httpx.Timeout(60.0)) as client:
        resp = await client.post(
            f"{base_url}/chat/completions",
            json={
                "model": model,
                "messages": messages,
                "temperature": 0.3,
                "max_tokens": 2000,
            },
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
        )
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"]


async def _call_google(messages: list[dict], api_key: str) -> str:
    """Call Google Gemini API."""
    model = getattr(settings, "GOOGLE_MODEL", "") or "gemini-2.0-flash"

    # Convert OpenAI-style messages to Gemini format
    contents = []
    system_instruction = None
    for msg in messages:
        if msg["role"] == "system":
            system_instruction = msg["content"]
        else:
            role = "user" if msg["role"] == "user" else "model"
            contents.append({
                "role": role,
                "parts": [{"text": msg["content"]}],
            })

    payload: dict = {
        "contents": contents,
        "generationConfig": {
            "temperature": 0.3,
            "maxOutputTokens": 2000,
        },
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}

    async with httpx.AsyncClient(timeout=httpx.Timeout(60.0)) as client:
        resp = await client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            json=payload,
            params={"key": api_key},
            headers={"Content-Type": "application/json"},
        )
        resp.raise_for_status()
        data = resp.json()
        candidates = data.get("candidates", [])
        if candidates:
            parts = candidates[0].get("content", {}).get("parts", [])
            return parts[0].get("text", "No response generated.") if parts else "No response generated."
        return "No response generated by the model."


def has_llm_provider() -> bool:
    """Check if any LLM provider is configured."""
    openai_key = getattr(settings, "OPENAI_API_KEY", "") or ""
    google_key = getattr(settings, "GOOGLE_API_KEY", "") or ""
    return bool(openai_key or google_key)


async def process_assistant_query(
    db: Session,
    user: User,
    request: AssistantRequest,
) -> AssistantResponse:
    """Main entry point for the assistant."""
    patient_context = None
    sources: list[SourceReference] = []
    has_patient = request.patient_id is not None

    if has_patient:
        patient_context, sources = _get_patient_context(db, user, request.patient_id)

    if has_llm_provider():
        return await _llm_answer(
            request.message,
            patient_context,
            sources,
            has_patient,
            request.conversation_history,
        )
    else:
        return _evidence_based_answer(
            request.message,
            patient_context,
            sources,
            has_patient,
        )
