// Types mirror the backend's Pydantic schemas exactly (see backend/app/schemas/*.py).
// Field names and shapes are transcribed 1:1 — nothing here is invented.

export type DocumentStatus =
  | "uploaded"
  | "extracted"
  | "deidentified"
  | "processing"
  | "completed"
  | "failed"
  | "unsupported";

export type FileType = "pdf" | "docx" | "txt" | "xml" | "json" | string;

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface ErrorDetail {
  code: string;
  message: string;
  details?: Array<{ field?: string; message: string }> | null;
}

export interface ErrorResponse {
  success: false;
  error: ErrorDetail;
}

// ---------------------------------------------------------------- auth
export interface UserRead {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  created_at: string;
}

export interface Token {
  access_token: string;
  token_type: string;
}

// ---------------------------------------------------------------- documents
export interface DocumentUploadResponse {
  document_id: string;
  filename: string;
  status: DocumentStatus;
}

export interface DocumentSummary {
  id: string;
  filename: string;
  file_type: FileType;
  file_size: number;
  status: DocumentStatus;
  created_at: string;
  updated_at: string;
}

export interface DocumentDetail extends DocumentSummary {
  patient_id: string | null;
  error_message: string | null;
  entity_count: number;
  relation_count: number;
  extracted_text: string | null;
  deidentified_text: string | null;
}

export interface DocumentStatusResponse {
  document_id: string;
  status: DocumentStatus;
  error_message: string | null;
  updated_at: string;
}

export interface ExtractionMetadata {
  file_type: FileType;
  character_count: number;
  word_count: number;
  page_count: number | null;
  paragraph_count: number | null;
  table_count: number | null;
  encoding: string | null;
}

export interface ExtractionResponse {
  document_id: string;
  status: DocumentStatus;
  text: string;
  metadata: ExtractionMetadata;
}

export interface DeidentificationResponse {
  document_id: string;
  status: DocumentStatus;
  original_text: string;
  deidentified_text: string;
  identifiers_detected: number;
  identifiers_by_type: Record<string, number>;
}

export interface EntityRead {
  id: string;
  document_id: string;
  entity_text: string;
  entity_type: string;
  start_position: number;
  end_position: number;
  confidence: number;
  model_name: string | null;
}

export interface RelationRead {
  id: string;
  document_id: string;
  relation_type: string;
  confidence: number;
  subject_entity: EntityRead;
  object_entity: EntityRead;
}

export interface ProcessingStatistics {
  entity_count: number;
  relation_count: number;
  entities_by_type: Record<string, number>;
  relations_by_type: Record<string, number>;
  duration_ms: number;
  ner_model: string;
  relation_model: string;
}

export interface ProcessingResponse {
  document_id: string;
  status: DocumentStatus;
  entities: EntityRead[];
  relations: RelationRead[];
  statistics: ProcessingStatistics;
}

// ---------------------------------------------------------------- patients
export interface PatientSummary {
  id: string;
  anonymized_identifier: string;
  created_at: string;
  document_count: number;
  observation_count: number;
}

export interface PatientDetail extends PatientSummary {
  document_ids: string[];
}

// ---------------------------------------------------------------- search
export interface SearchResponse {
  entities: Page<EntityRead>;
  relations: Page<RelationRead>;
  documents: Page<DocumentSummary>;
}

// ---------------------------------------------------------------- analytics
export interface AssociationRuleRequest {
  item_level?: "entity_type" | "entity_text";
  entity_types?: string[] | null;
  min_support?: number;
  min_confidence?: number;
  min_lift?: number;
  max_len?: number | null;
}

export interface AssociationRule {
  antecedents: string[];
  consequents: string[];
  support: number;
  confidence: number;
  lift: number;
}

export interface AssociationRuleResponse {
  rules: AssociationRule[];
  transactions_considered: number;
}

export interface ClusterRequest {
  k: number;
  observation_types?: string[] | null;
}

export interface ClusterAssignment {
  patient_id: string;
  anonymized_identifier: string;
  cluster: number;
}

export interface ClusterSummary {
  cluster: number;
  size: number;
  mean_values: Record<string, number>;
}

export interface ClusterResponse {
  k: number;
  observation_types: string[];
  inertia: number;
  assignments: ClusterAssignment[];
  clusters: ClusterSummary[];
}

export interface EntityFilter {
  entity_type: string;
  entity_text?: string | null;
}

export interface ObservationFilter {
  observation_type: string;
  min_value?: number | null;
  max_value?: number | null;
}

export interface CohortRequest {
  entity_filters: EntityFilter[];
  observation_filters: ObservationFilter[];
  page?: number;
  page_size?: number;
}

export interface CohortDocumentRef {
  document_id: string;
  filename: string;
}

export interface CohortPatient {
  patient_id: string;
  anonymized_identifier: string;
  documents: CohortDocumentRef[];
}

export interface CohortResponse {
  items: CohortPatient[];
  total: number;
  page: number;
  page_size: number;
}

// ---------------------------------------------------------------- assistant
export interface AssistantMessage {
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
}

export interface SourceReference {
  source_type: "patient_record" | "entity" | "relation" | "external" | "general_knowledge" | string;
  source_label: string;
  detail?: string | null;
  url?: string | null;
  document_id?: string | null;
  confidence?: number | null;
  date?: string | null;
}

export interface AssistantRequest {
  message: string;
  patient_id?: string | null;
  conversation_history?: AssistantMessage[];
}

export interface AssistantResponse {
  answer: string;
  sources: SourceReference[];
  patient_context_used: boolean;
  mode: "ai" | "evidence_based" | string;
  disclaimer: string;
}

export interface AssistantStatus {
  llm_available: boolean;
  evidence_mode_available: boolean;
  drug_search_available: boolean;
}

// ---------------------------------------------------------------- drugs
export interface DrugSourceInfo {
  source_name: string;
  source_url?: string | null;
  last_updated?: string | null;
}

export interface DrugSearchResult {
  drug_name: string;
  brand_names: string[];
  generic_name?: string | null;
  active_ingredients: string[];
  drug_class?: string | null;
  indications: string[];
  warnings: string[];
  contraindications: string[];
  adverse_reactions: string[];
  interactions: string[];
  dosage_forms: string[];
  manufacturer?: string | null;
  source: DrugSourceInfo;
  is_local: boolean;
}

export interface DrugSearchResponse {
  query: string;
  local_results: DrugSearchResult[];
  external_results: DrugSearchResult[];
  total_local: number;
  total_external: number;
  sources_queried: string[];
  sources_failed: string[];
  has_more: boolean;
}

export interface DrugInfoRequest {
  question: string;
}

export interface DrugInfoSourceRef {
  title: string;
  url?: string | null;
  source_name: string;
}

export interface DrugInfoResponse {
  question: string;
  answer: string;
  sources: DrugInfoSourceRef[];
  disclaimer: string;
}

export interface PathwayNode {
  id: string;
  label: string;
  entity_type: string;
  description?: string | null;
  properties?: Record<string, unknown>;
  is_target?: boolean;
  source?: string;
}

export interface PathwayEdge {
  id: string;
  source: string;
  target: string;
  relation_type: string;
  confidence?: number;
  evidence?: string | null;
  source_name?: string;
  source_url?: string | null;
}

export interface PathwayResponse {
  drug_name: string;
  target_name?: string | null;
  mechanism_of_action?: string | null;
  pharm_class?: string | null;
  nodes: PathwayNode[];
  edges: PathwayEdge[];
  total_nodes: number;
  total_edges: number;
  sources: DrugInfoSourceRef[];
  disclaimer: string;
}


// ---------------------------------------------------------------- recommendations
export interface RecommendationSourceRef {
  document_id?: string | null;
  document_filename?: string | null;
  entity_text?: string | null;
  entity_type?: string | null;
  relation_type?: string | null;
  observation_type?: string | null;
  observation_value?: string | null;
  confidence?: number | null;
  date?: string | null;
}

export interface Recommendation {
  category: string;
  title: string;
  detail: string;
  reasoning: string;
  severity: "info" | "warning" | "critical" | string;
  sources: RecommendationSourceRef[];
}

export interface RecommendationsResponse {
  patient_id: string;
  patient_identifier: string;
  recommendations: Recommendation[];
  total: number;
  data_summary: {
    total_documents?: number;
    completed_documents?: number;
    total_entities?: number;
    total_relations?: number;
    total_observations?: number;
    medications_found?: string[];
    conditions_found?: string[];
    symptoms_found?: string[];
    [key: string]: unknown;
  };
  disclaimer: string;
}

