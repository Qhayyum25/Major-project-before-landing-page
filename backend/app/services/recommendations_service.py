"""Clinical recommendations service — generates evidence-based suggestions
from actual patient records in the database.

Recommendations are derived purely from data in the authorized patient's
documents, entities, relations, and observations. Nothing is invented.
"""
import logging
import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Document, Entity, Observation, Patient, Relation, User
from app.schemas.recommendations import (
    Recommendation,
    RecommendationSourceRef,
    RecommendationsResponse,
)
from app.services.query_utils import restrict_to_owner

logger = logging.getLogger("app.recommendations")

# Clinical categories and their typical entity types
MEDICATION_TYPES = {"Medication", "Drug", "Medicine"}
DISEASE_TYPES = {"Disease", "Condition", "Diagnosis"}
SYMPTOM_TYPES = {"Symptom", "Sign", "Clinical_event"}
PROCEDURE_TYPES = {"Procedure", "Treatment", "Therapeutic_procedure"}
TEST_TYPES = {"Test", "Diagnostic_procedure", "Lab_value", "LabValue"}
ANATOMY_TYPES = {"Anatomy", "Biological_structure"}


def _get_patient_data(db: Session, user: User, patient_id: uuid.UUID) -> dict:
    """Gather all authorized clinical data for a patient."""
    # Verify access: only documents owned by this user (or admin)
    doc_stmt = (
        select(Document)
        .where(Document.patient_id == patient_id)
    )
    doc_stmt = restrict_to_owner(doc_stmt, user)
    docs = db.execute(doc_stmt).scalars().all()

    if not docs:
        return {"documents": [], "entities": [], "relations": [], "observations": []}

    doc_ids = [d.id for d in docs]

    # Entities from these documents
    entities = db.execute(
        select(Entity).where(Entity.document_id.in_(doc_ids))
    ).scalars().all()

    # Relations from these documents
    relations = db.execute(
        select(Relation).where(Relation.document_id.in_(doc_ids))
    ).scalars().all()

    # Observations
    observations = db.execute(
        select(Observation).where(Observation.patient_id == patient_id)
    ).scalars().all()

    return {
        "documents": docs,
        "entities": entities,
        "relations": relations,
        "observations": observations,
    }


def _make_source(entity=None, doc=None, observation=None, relation=None) -> RecommendationSourceRef:
    """Create a source reference from available data."""
    ref = RecommendationSourceRef()
    if entity:
        ref.entity_text = entity.entity_text
        ref.entity_type = entity.entity_type
        ref.confidence = entity.confidence
    if doc:
        ref.document_id = str(doc.id)
        ref.document_filename = doc.filename
        ref.date = doc.created_at.isoformat() if doc.created_at else None
    if observation:
        ref.observation_type = observation.observation_type
        ref.observation_value = (
            f"{observation.value} {observation.unit or ''}".strip()
            if observation.value is not None
            else observation.value_text
        )
        ref.date = observation.timestamp.isoformat() if observation.timestamp else None
    if relation:
        ref.relation_type = relation.relation_type
    return ref


def generate_recommendations(
    db: Session, user: User, patient_id: uuid.UUID
) -> RecommendationsResponse:
    """Generate evidence-based recommendations for a patient."""
    # Get patient
    patient = db.get(Patient, patient_id)
    if patient is None:
        from app.core.errors import AppError
        raise AppError(404, "PATIENT_NOT_FOUND", "Patient not found.")

    # Check access via documents
    data = _get_patient_data(db, user, patient_id)
    recommendations: list[Recommendation] = []

    # Categorize entities
    medications = set()
    diseases = set()
    symptoms = set()
    procedures = set()
    tests_performed = set()
    entity_doc_map: dict[str, list] = {}

    for ent in data["entities"]:
        key = f"{ent.entity_type}:{ent.entity_text.lower()}"
        if ent.entity_type in MEDICATION_TYPES:
            medications.add(ent.entity_text)
        elif ent.entity_type in DISEASE_TYPES:
            diseases.add(ent.entity_text)
        elif ent.entity_type in SYMPTOM_TYPES:
            symptoms.add(ent.entity_text)
        elif ent.entity_type in PROCEDURE_TYPES:
            procedures.add(ent.entity_text)
        elif ent.entity_type in TEST_TYPES:
            tests_performed.add(ent.entity_text)

        # Track which doc each entity came from
        if key not in entity_doc_map:
            entity_doc_map[key] = []
        entity_doc_map[key].append(ent)

    doc_map = {d.id: d for d in data["documents"]}

    # ── Recommendation 1: Missing information gaps ──────────────────────
    if diseases and not medications:
        source_entities = [e for e in data["entities"] if e.entity_type in DISEASE_TYPES]
        recommendations.append(Recommendation(
            category="Missing Information",
            title="No medications documented for recorded conditions",
            detail=(
                f"Conditions found: {', '.join(sorted(diseases)[:5])}. "
                "No medication entities were extracted from any document for this patient. "
                "Verify whether current medications have been documented."
            ),
            reasoning="Diseases/conditions are present in the record but no medication entities were extracted.",
            severity="warning",
            sources=[
                _make_source(entity=e, doc=doc_map.get(e.document_id))
                for e in source_entities[:3]
            ],
        ))

    if medications and not diseases:
        source_entities = [e for e in data["entities"] if e.entity_type in MEDICATION_TYPES]
        recommendations.append(Recommendation(
            category="Missing Information",
            title="Medications documented but no associated conditions",
            detail=(
                f"Medications found: {', '.join(sorted(medications)[:5])}. "
                "No disease or condition entities were extracted. "
                "Consider documenting the indications for these medications."
            ),
            reasoning="Medications are present without documented conditions/diagnoses.",
            severity="info",
            sources=[
                _make_source(entity=e, doc=doc_map.get(e.document_id))
                for e in source_entities[:3]
            ],
        ))

    # ── Recommendation 2: Drug interaction review ──────────────────────
    if len(medications) >= 2:
        med_entities = [e for e in data["entities"] if e.entity_type in MEDICATION_TYPES]
        recommendations.append(Recommendation(
            category="Medication Review",
            title="Multiple medications — interaction review suggested",
            detail=(
                f"Patient has {len(medications)} documented medications: "
                f"{', '.join(sorted(medications)[:8])}. "
                "A pharmacist or clinician should review for potential interactions."
            ),
            reasoning=f"{len(medications)} distinct medications found across patient documents.",
            severity="info",
            sources=[
                _make_source(entity=e, doc=doc_map.get(e.document_id))
                for e in med_entities[:5]
            ],
        ))

    # ── Recommendation 3: Check relations for concerning patterns ──────
    treatment_relations = [
        r for r in data["relations"]
        if r.relation_type in ("treats", "treated_by", "treatment_for")
    ]
    if treatment_relations:
        for rel in treatment_relations[:3]:
            subj = db.get(Entity, rel.subject_entity_id)
            obj = db.get(Entity, rel.object_entity_id)
            if subj and obj:
                recommendations.append(Recommendation(
                    category="Treatment Relationship",
                    title=f"{subj.entity_text} → {rel.relation_type} → {obj.entity_text}",
                    detail=(
                        f"A clinical relationship was extracted: {subj.entity_text} "
                        f"({subj.entity_type}) {rel.relation_type} {obj.entity_text} "
                        f"({obj.entity_type}). Confidence: {rel.confidence:.0%}."
                    ),
                    reasoning="Extracted clinical relationship for clinician review.",
                    severity="info",
                    sources=[
                        _make_source(entity=subj, doc=doc_map.get(rel.document_id), relation=rel),
                    ],
                ))

    # ── Recommendation 4: Observation anomalies ────────────────────────
    for obs in data["observations"]:
        if obs.value is not None:
            # Flag notable lab values (using common clinical thresholds)
            anomaly = None
            sev = "info"
            obs_type_lower = obs.observation_type.lower()

            if "hba1c" in obs_type_lower and obs.value > 6.5:
                anomaly = f"HbA1c value of {obs.value}% is above the normal threshold of 6.5%."
                sev = "warning" if obs.value < 9.0 else "critical"
            elif "glucose" in obs_type_lower and obs.value > 126:
                anomaly = f"Glucose level of {obs.value} mg/dL exceeds fasting threshold of 126 mg/dL."
                sev = "warning"
            elif "creatinine" in obs_type_lower and obs.value > 1.3:
                anomaly = f"Creatinine of {obs.value} mg/dL is above normal range (0.7–1.3 mg/dL)."
                sev = "warning"
            elif "blood pressure" in obs_type_lower or "systolic" in obs_type_lower:
                if obs.value > 140:
                    anomaly = f"Systolic blood pressure of {obs.value} mmHg exceeds 140 mmHg threshold."
                    sev = "warning"

            if anomaly:
                recommendations.append(Recommendation(
                    category="Lab Value Alert",
                    title=f"Noteworthy {obs.observation_type} value",
                    detail=anomaly,
                    reasoning="Value exceeds commonly used clinical reference ranges.",
                    severity=sev,
                    sources=[_make_source(observation=obs, doc=doc_map.get(obs.document_id))],
                ))

    # ── Recommendation 5: Symptoms without follow-up ───────────────────
    if symptoms and not procedures and not tests_performed:
        symptom_entities = [e for e in data["entities"] if e.entity_type in SYMPTOM_TYPES]
        recommendations.append(Recommendation(
            category="Follow-up Suggested",
            title="Symptoms documented without recorded tests or procedures",
            detail=(
                f"Symptoms found: {', '.join(sorted(symptoms)[:5])}. "
                "No diagnostic tests or procedures were found in the records. "
                "Consider whether additional workup is indicated."
            ),
            reasoning="Symptoms present without documented diagnostic follow-up.",
            severity="info",
            sources=[
                _make_source(entity=e, doc=doc_map.get(e.document_id))
                for e in symptom_entities[:3]
            ],
        ))

    # ── Recommendation 6: Document completeness ────────────────────────
    incomplete_docs = [d for d in data["documents"] if d.processing_status not in ("completed",)]
    if incomplete_docs:
        recommendations.append(Recommendation(
            category="Data Quality",
            title=f"{len(incomplete_docs)} document(s) not fully processed",
            detail=(
                "Some documents have not completed NLP processing. "
                "Run the processing pipeline on these documents to ensure complete clinical data extraction. "
                f"Documents: {', '.join(d.filename for d in incomplete_docs[:5])}"
            ),
            reasoning="Unprocessed documents may contain relevant clinical information not yet extracted.",
            severity="info",
            sources=[
                _make_source(doc=d) for d in incomplete_docs[:3]
            ],
        ))

    # Build data summary
    data_summary = {
        "total_documents": len(data["documents"]),
        "completed_documents": sum(1 for d in data["documents"] if d.processing_status == "completed"),
        "total_entities": len(data["entities"]),
        "total_relations": len(data["relations"]),
        "total_observations": len(data["observations"]),
        "medications_found": sorted(medications)[:10],
        "conditions_found": sorted(diseases)[:10],
        "symptoms_found": sorted(symptoms)[:10],
    }

    return RecommendationsResponse(
        patient_id=str(patient_id),
        patient_identifier=patient.anonymized_identifier,
        recommendations=recommendations,
        total=len(recommendations),
        data_summary=data_summary,
    )
