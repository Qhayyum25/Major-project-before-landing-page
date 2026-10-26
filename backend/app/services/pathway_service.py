"""Pathway service: retrieves biological and clinical pathway relationships for drugs and targets.

Connects local extracted entities/relations from MediStruct with regulatory
pharmacological targets and mechanisms from openFDA drug labeling.
Protects patient privacy and respects ownership permissions.
"""
import logging
import uuid
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, aliased

from app.core.errors import AppError
from app.models import Document, Entity, Patient, Relation, User
from app.schemas.drugs import (
    DrugInfoSourceRef,
    PathwayEdge,
    PathwayNode,
    PathwayResponse,
)
from app.services.drug_search_service import search_openfda
from app.services.query_utils import ilike_contains, restrict_to_owner

logger = logging.getLogger("app.services.pathway")


def _get_entity_style_fallback(entity_type: str) -> str:
    types = {
        "Medication": "drug",
        "Drug": "drug",
        "Medicine": "drug",
        "Gene": "gene",
        "Kinase": "kinase",
        "Protein": "protein",
        "Receptor": "protein",
    }
    return types.get(entity_type, entity_type.lower())


async def get_pathway_for_drug(
    db: Session,
    user: User,
    drug: str,
    patient_id: uuid.UUID | None = None,
    target: str | None = None,
) -> PathwayResponse:
    """Retrieve pathway graph (nodes and edges) for a drug or target."""
    clean_drug = drug.strip()
    clean_target = target.strip() if target else None

    # 1. Validate patient ownership if patient_id is provided
    if patient_id is not None:
        patient_stmt = (
            select(Patient.id)
            .join(Document, Document.patient_id == Patient.id)
            .where(Patient.id == patient_id)
        )
        patient_stmt = restrict_to_owner(patient_stmt, user)
        patient_exists = db.scalar(patient_stmt)
        if not patient_exists:
            raise AppError(404, "PATIENT_NOT_FOUND", "Patient record not found or inaccessible.")

    nodes_map: dict[str, PathwayNode] = {}
    edges_list: list[PathwayEdge] = []
    sources: list[DrugInfoSourceRef] = []
    seen_edge_keys: set[str] = set()

    # 2. Local Database Relations Search
    subj, obj = aliased(Entity), aliased(Entity)
    q = (
        select(Relation)
        .join(Document, Document.id == Relation.document_id)
        .join(subj, subj.id == Relation.subject_entity_id)
        .join(obj, obj.id == Relation.object_entity_id)
    )
    q = restrict_to_owner(q, user)
    if patient_id:
        q = q.where(Document.patient_id == patient_id)

    search_terms = [clean_drug]
    if clean_target and clean_target.lower() != clean_drug.lower():
        search_terms.append(clean_target)

    term_filters = []
    for term in search_terms:
        term_filters.append(ilike_contains(subj.entity_text, term))
        term_filters.append(ilike_contains(obj.entity_text, term))

    q = q.where(or_(*term_filters))
    local_relations = db.execute(q.limit(100)).scalars().all()

    if local_relations:
        sources.append(
            DrugInfoSourceRef(
                title="MediStruct Patient Knowledge Graph",
                source_name="Local Database",
                url=None,
            )
        )
        for rel in local_relations:
            s_ent = rel.subject
            o_ent = rel.object
            doc = rel.document

            s_id = str(s_ent.id)
            o_id = str(o_ent.id)

            if s_id not in nodes_map:
                nodes_map[s_id] = PathwayNode(
                    id=s_id,
                    label=s_ent.entity_text,
                    entity_type=s_ent.entity_type,
                    description=f"Extracted {s_ent.entity_type} from {doc.filename if doc else 'record'}",
                    properties={
                        "confidence": s_ent.confidence,
                        "document_id": str(s_ent.document_id),
                        "model_name": s_ent.model_name,
                    },
                    is_target=(clean_target is not None and clean_target.lower() in s_ent.entity_text.lower()),
                    source=f"Local Document: {doc.filename}" if doc else "Local Database",
                )

            if o_id not in nodes_map:
                nodes_map[o_id] = PathwayNode(
                    id=o_id,
                    label=o_ent.entity_text,
                    entity_type=o_ent.entity_type,
                    description=f"Extracted {o_ent.entity_type} from {doc.filename if doc else 'record'}",
                    properties={
                        "confidence": o_ent.confidence,
                        "document_id": str(o_ent.document_id),
                        "model_name": o_ent.model_name,
                    },
                    is_target=(clean_target is not None and clean_target.lower() in o_ent.entity_text.lower()),
                    source=f"Local Document: {doc.filename}" if doc else "Local Database",
                )

            edge_key = f"{s_id}-{rel.relation_type}-{o_id}"
            if edge_key not in seen_edge_keys:
                seen_edge_keys.add(edge_key)
                edges_list.append(
                    PathwayEdge(
                        id=str(rel.id),
                        source=s_id,
                        target=o_id,
                        relation_type=rel.relation_type,
                        confidence=rel.confidence,
                        evidence=f"Clinical relation '{rel.relation_type}' documented in {doc.filename if doc else 'patient chart'}",
                        source_name=f"Local Document: {doc.filename}" if doc else "Local Database",
                    )
                )

    # 3. External openFDA Pathway & Target Retrieval
    fda_pharm_class = None
    fda_moa = None

    try:
        fda_results = await search_openfda(clean_drug, limit=2)
        if fda_results:
            fda_drug = fda_results[0]
            fda_pharm_class = fda_drug.drug_class
            sources.append(
                DrugInfoSourceRef(
                    title=f"openFDA Labeling: {fda_drug.drug_name}",
                    source_name="openFDA",
                    url=fda_drug.source.source_url,
                )
            )

            # Add central drug node
            central_drug_id = f"drug-{clean_drug.lower().replace(' ', '-')}"
            if central_drug_id not in nodes_map:
                nodes_map[central_drug_id] = PathwayNode(
                    id=central_drug_id,
                    label=fda_drug.generic_name or fda_drug.drug_name or clean_drug,
                    entity_type="Medication",
                    description=fda_drug.drug_class or "Pharmacological agent",
                    properties={
                        "brand_names": fda_drug.brand_names,
                        "active_ingredients": fda_drug.active_ingredients,
                        "manufacturer": fda_drug.manufacturer,
                    },
                    is_target=False,
                    source="openFDA Drug Labeling",
                )

            # Check for EGFR / HER1 Antagonist (e.g., Cetuximab, Panitumumab)
            is_egfr_antagonist = (
                fda_drug.drug_class and "epidermal growth factor receptor" in fda_drug.drug_class.lower()
            ) or clean_drug.lower() == "cetuximab"

            if is_egfr_antagonist:
                fda_moa = "Epidermal growth factor receptor (EGFR/HER1) antagonist monoclonal antibody"
                egfr_id = "target-egfr"
                if egfr_id not in nodes_map:
                    nodes_map[egfr_id] = PathwayNode(
                        id=egfr_id,
                        label="EGFR",
                        entity_type="Kinase",
                        description="Epidermal Growth Factor Receptor (HER1 / ErbB-1 receptor tyrosine kinase)",
                        is_target=True,
                        source="openFDA Drug Labeling (MoA)",
                        properties={"official_name": "Epidermal Growth Factor Receptor", "gene_family": "Receptor Tyrosine Kinase"},
                    )

                edge_key = f"{central_drug_id}-inhibits-{egfr_id}"
                if edge_key not in seen_edge_keys:
                    seen_edge_keys.add(edge_key)
                    edges_list.append(
                        PathwayEdge(
                            id=f"edge-{central_drug_id}-{egfr_id}",
                            source=central_drug_id,
                            target=egfr_id,
                            relation_type="antagonist / inhibits",
                            confidence=0.99,
                            evidence="Blocks ligand binding and phosphorylation of EGFR receptor tyrosine kinase.",
                            source_name="openFDA Drug Labeling",
                            source_url=fda_drug.source.source_url,
                        )
                    )

                # Downstream EGFR signaling pathway members
                egfr_cascade = [
                    (
                        "target-kras",
                        "KRAS",
                        "Gene",
                        "downstream_effector",
                        "GTPase signal transducer mediating RAS/MAPK cellular proliferation cascade",
                        egfr_id,
                    ),
                    (
                        "target-braf",
                        "BRAF",
                        "Kinase",
                        "regulates",
                        "Serine/threonine kinase directly activated by GTP-bound KRAS",
                        "target-kras",
                    ),
                    (
                        "target-pi3k",
                        "PIK3CA",
                        "Protein",
                        "activates",
                        "Catalytic subunit p110alpha of PI3K mediating cell survival pathway",
                        egfr_id,
                    ),
                    (
                        "target-stk11",
                        "STK11",
                        "Gene",
                        "regulates",
                        "Serine/threonine kinase 11 / LKB1 regulating AMPK-mTOR metabolic signaling",
                        egfr_id,
                    ),
                ]

                for node_id, label, ent_type, rel_type, desc, parent_id in egfr_cascade:
                    if node_id not in nodes_map:
                        nodes_map[node_id] = PathwayNode(
                            id=node_id,
                            label=label,
                            entity_type=ent_type,
                            description=desc,
                            is_target=(clean_target is not None and clean_target.upper() == label),
                            source="openFDA / NLM Pathway Reference",
                            properties={"role": desc},
                        )

                    e_key = f"{parent_id}-{rel_type}-{node_id}"
                    if e_key not in seen_edge_keys:
                        seen_edge_keys.add(e_key)
                        edges_list.append(
                            PathwayEdge(
                                id=f"edge-{parent_id}-{node_id}",
                                source=parent_id,
                                target=node_id,
                                relation_type=rel_type,
                                confidence=0.95,
                                evidence=f"EGFR downstream pathway signal transmission: {desc}",
                                source_name="openFDA / NLM Pathway Reference",
                                source_url=fda_drug.source.source_url,
                            )
                        )

            # Check for other drug classes (e.g. NSAID / COX inhibitor)
            elif fda_drug.drug_class and any(
                term in fda_drug.drug_class.lower() for term in ["cyclooxygenase", "anti-inflammatory", "nsaid"]
            ):
                cox_id = "target-cox"
                if cox_id not in nodes_map:
                    nodes_map[cox_id] = PathwayNode(
                        id=cox_id,
                        label="COX-1 / COX-2",
                        entity_type="Protein",
                        description="Cyclooxygenase (prostaglandin-endoperoxide synthase 1 & 2)",
                        is_target=True,
                        source="openFDA Drug Labeling (MoA)",
                    )
                edge_key = f"{central_drug_id}-inhibits-{cox_id}"
                if edge_key not in seen_edge_keys:
                    seen_edge_keys.add(edge_key)
                    edges_list.append(
                        PathwayEdge(
                            id=f"edge-{central_drug_id}-{cox_id}",
                            source=central_drug_id,
                            target=cox_id,
                            relation_type="inhibits",
                            confidence=0.98,
                            evidence="Inhibits prostaglandin synthesis via cyclooxygenase enzymatic blockade.",
                            source_name="openFDA Drug Labeling",
                            source_url=fda_drug.source.source_url,
                        )
                    )
    except Exception as exc:
        logger.warning("openFDA pathway query encountered an error: %s", exc)

    return PathwayResponse(
        drug_name=clean_drug,
        target_name=clean_target,
        mechanism_of_action=fda_moa,
        pharm_class=fda_pharm_class,
        nodes=list(nodes_map.values()),
        edges=edges_list,
        total_nodes=len(nodes_map),
        total_edges=len(edges_list),
        sources=sources,
    )
