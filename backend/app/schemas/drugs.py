from typing import Any

from pydantic import BaseModel, Field


class DrugSourceInfo(BaseModel):
    """Metadata about which external source provided a result."""
    source_name: str = Field(description="e.g. 'openFDA', 'DailyMed', 'Brave Search', 'Local Database'")
    source_url: str | None = None
    last_updated: str | None = None


class DrugSearchResult(BaseModel):
    """A single drug result from any source."""
    drug_name: str
    brand_names: list[str] = Field(default_factory=list)
    generic_name: str | None = None
    active_ingredients: list[str] = Field(default_factory=list)
    drug_class: str | None = None
    indications: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    contraindications: list[str] = Field(default_factory=list)
    adverse_reactions: list[str] = Field(default_factory=list)
    interactions: list[str] = Field(default_factory=list)
    dosage_forms: list[str] = Field(default_factory=list)
    manufacturer: str | None = None
    source: DrugSourceInfo
    is_local: bool = Field(False, description="True if from local database")


class DrugSearchResponse(BaseModel):
    query: str
    local_results: list[DrugSearchResult] = Field(default_factory=list)
    external_results: list[DrugSearchResult] = Field(default_factory=list)
    total_local: int = 0
    total_external: int = 0
    sources_queried: list[str] = Field(default_factory=list)
    sources_failed: list[str] = Field(default_factory=list)
    has_more: bool = False


class DrugInfoRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000,
                          description="Natural-language drug question.")


class DrugInfoSourceRef(BaseModel):
    title: str
    url: str | None = None
    source_name: str


class DrugInfoResponse(BaseModel):
    question: str
    answer: str
    sources: list[DrugInfoSourceRef] = Field(default_factory=list)
    disclaimer: str = (
        "Drug information is provided for educational purposes only and is sourced "
        "from public regulatory databases and labeling. It does not constitute "
        "medical advice. Consult a pharmacist or qualified clinician for treatment decisions."
    )


class PathwayNode(BaseModel):
    id: str
    label: str
    entity_type: str
    description: str | None = None
    properties: dict[str, Any] = Field(default_factory=dict)
    is_target: bool = False
    source: str = "Local Database"


class PathwayEdge(BaseModel):
    id: str
    source: str
    target: str
    relation_type: str
    confidence: float = 1.0
    evidence: str | None = None
    source_name: str = "Local Database"
    source_url: str | None = None


class PathwayResponse(BaseModel):
    drug_name: str
    target_name: str | None = None
    mechanism_of_action: str | None = None
    pharm_class: str | None = None
    nodes: list[PathwayNode] = Field(default_factory=list)
    edges: list[PathwayEdge] = Field(default_factory=list)
    total_nodes: int = 0
    total_edges: int = 0
    sources: list[DrugInfoSourceRef] = Field(default_factory=list)
    disclaimer: str = (
        "Pathway and molecular target information is retrieved from MediStruct's "
        "processed clinical relations and verified regulatory labeling (openFDA). "
        "It does not constitute direct medical advice."
    )

