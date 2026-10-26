import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Search as SearchIcon,
  FileStack,
  Dna,
  GitBranch,
  ArrowRight,
  Pill,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  Send,
  Loader2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Database,
} from "lucide-react";
import { searchApi } from "../api/search";
import { drugsApi } from "../api/drugs";
import { PageHeader } from "../components/ui/PageHeader";
import { SearchInput } from "../components/ui/SearchInput";
import { Select } from "../components/ui/Select";
import { Card } from "../components/ui/Card";
import { Tabs } from "../components/ui/Tabs";
import { EntityBadge } from "../components/ui/EntityBadge";
import { StatusBadge } from "../components/ui/StatusBadge";
import { ConfidenceMeter } from "../components/ui/ConfidenceMeter";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorState } from "../components/ui/ErrorState";
import { SkeletonRows } from "../components/ui/Skeleton";
import { useDebounce } from "../hooks/useDebounce";
import { formatDateTime } from "../lib/format";
import type { DrugSearchResult, DrugInfoResponse } from "../types/api";

type Tab = "entities" | "relations" | "documents" | "drugs";

const SUGGESTIONS = [
  "Metformin",
  "Type 2 Diabetes",
  "Hypertension",
  "HbA1c",
  "Chest Pain",
  "Lisinopril",
  "Atorvastatin",
  "Amoxicillin",
];

export default function SearchPage() {
  const [q, setQ] = useState("");
  const [entityType, setEntityType] = useState("");
  const [tab, setTab] = useState<Tab>("entities");
  const [expandedDrugIdx, setExpandedDrugIdx] = useState<number | null>(null);

  // Drug info Q&A state
  const [drugQuestion, setDrugQuestion] = useState("");
  const [isAskingDrug, setIsAskingDrug] = useState(false);
  const [drugQnaResult, setDrugQnaResult] = useState<DrugInfoResponse | null>(null);

  const debouncedQ = useDebounce(q, 350);

  const hasFilter = Boolean(debouncedQ || entityType);
  const params = {
    q: debouncedQ || undefined,
    entity_type: entityType || undefined,
    page_size: 20,
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["search", params],
    queryFn: () => searchApi.search(params),
    enabled: hasFilter,
  });

  const {
    data: drugData,
    isLoading: isDrugLoading,
    isError: isDrugError,
  } = useQuery({
    queryKey: ["drugSearch", debouncedQ],
    queryFn: () => drugsApi.search(debouncedQ),
    enabled: Boolean(debouncedQ && (tab === "drugs" || !entityType)),
    staleTime: 60000,
  });

  const handleAskDrugInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drugQuestion.trim() || isAskingDrug) return;
    setIsAskingDrug(true);
    try {
      const res = await drugsApi.askInfo({ question: drugQuestion.trim() });
      setDrugQnaResult(res);
    } catch {
      // Ignore or show fallback
    } finally {
      setIsAskingDrug(false);
    }
  };

  const totalDrugCount = (drugData?.total_local ?? 0) + (drugData?.total_external ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Search Clinical Intelligence"
        description="Search across biomedical entities, relation graphs, local documents, and external regulatory drug databases (openFDA / DailyMed)."
      />

      {/* ─── Search Controls ───────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            value={q}
            onChange={setQ}
            placeholder="Search clinical terms, diagnoses, medications, or filenames..."
            className="flex-1 max-w-xl"
            large
            autoFocus
          />
          <Select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="!h-12 w-52 text-[13px]"
          >
            <option value="">All entity categories</option>
            {[
              "Disease",
              "Symptom",
              "Medication",
              "Procedure",
              "Test",
              "LabValue",
              "Anatomy",
            ].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>

        {/* Quick query chips */}
        <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] text-[var(--color-muted)]">
          <span className="font-semibold text-[var(--color-ink-soft)]">Suggested terms:</span>
          {SUGGESTIONS.map((term) => (
            <button
              key={term}
              onClick={() => setQ(term)}
              className="rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-ink-soft)] hover:border-[var(--color-brand-300)] hover:text-[var(--color-brand-600)] transition-colors cursor-pointer"
            >
              {term}
            </button>
          ))}
        </div>
      </div>

      {/* ─── Results Container ─────────────────────────────────────── */}
      {!hasFilter ? (
        <Card>
          <EmptyState
            icon={SearchIcon}
            title="Enter a query to search knowledge"
            description="Type a clinical concept, medication brand, condition, or document filename above to search."
          />
        </Card>
      ) : isError ? (
        <Card>
          <ErrorState
            message="Search index query failed. Please verify backend connection."
            onRetry={() => refetch()}
          />
        </Card>
      ) : (
        <Card>
          <Tabs
            active={tab}
            onChange={(k) => setTab(k as Tab)}
            tabs={[
              {
                key: "entities",
                label: "Matched Entities",
                count: data?.entities.total ?? 0,
              },
              {
                key: "relations",
                label: "Matched Relations",
                count: data?.relations.total ?? 0,
              },
              {
                key: "documents",
                label: "Matched Documents",
                count: data?.documents.total ?? 0,
              },
              {
                key: "drugs",
                label: "Drug Intelligence (openFDA / DailyMed)",
                count: totalDrugCount,
              },
            ]}
          />

          {isLoading ? (
            <SkeletonRows rows={6} />
          ) : tab === "entities" ? (
            data!.entities.items.length === 0 ? (
              <EmptyState
                icon={Dna}
                title="No matching clinical entities found"
                description="Try broadening your query or selecting 'All entity categories'."
              />
            ) : (
              <ul className="divide-y divide-[var(--color-line)]">
                {data!.entities.items.map((e) => (
                  <li
                    key={e.id}
                    className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-[var(--color-canvas)]/60 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <EntityBadge type={e.entity_type} />
                      <span className="font-semibold text-[13px] text-[var(--color-ink)] truncate">
                        {e.entity_text}
                      </span>
                    </div>
                    <div className="flex items-center gap-5 shrink-0">
                      <ConfidenceMeter value={e.confidence} />
                      <Link
                        to={`/documents/${e.document_id}`}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-brand-600)] hover:underline"
                      >
                        Inspect note <ArrowRight className="size-3" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : tab === "relations" ? (
            data!.relations.items.length === 0 ? (
              <EmptyState
                icon={GitBranch}
                title="No matching clinical relations found"
                description="Try searching for linked terms like 'Metformin', 'dosage', or 'treated_by'."
              />
            ) : (
              <ul className="divide-y divide-[var(--color-line)]">
                {data!.relations.items.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-[var(--color-canvas)]/60 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="font-semibold text-[13px] text-[var(--color-ink)]">
                        {r.subject_entity.entity_text}
                      </span>
                      <span className="rounded bg-[var(--color-canvas)] border border-[var(--color-line)] px-2 py-0.5 font-mono text-[11px] text-[var(--color-brand-600)]">
                        {r.relation_type}
                      </span>
                      <span className="font-semibold text-[13px] text-[var(--color-ink)]">
                        {r.object_entity.entity_text}
                      </span>
                    </div>
                    <div className="flex items-center gap-5 shrink-0">
                      <ConfidenceMeter value={r.confidence} />
                      <Link
                        to={`/documents/${r.document_id}`}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--color-brand-600)] hover:underline"
                      >
                        Inspect note <ArrowRight className="size-3" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : tab === "documents" ? (
            data!.documents.items.length === 0 ? (
              <EmptyState
                icon={FileStack}
                title="No matching documents found"
                description="Verify your spelling or try searching for another filename."
              />
            ) : (
              <ul className="divide-y divide-[var(--color-line)]">
                {data!.documents.items.map((d) => (
                  <li key={d.id}>
                    <Link
                      to={`/documents/${d.id}`}
                      className="flex items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-[var(--color-canvas)]/60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="truncate text-[13px] font-semibold text-[var(--color-ink)]">
                          {d.filename}
                        </span>
                        <span className="rounded bg-[var(--color-canvas)] border border-[var(--color-line)] px-2 py-0.5 font-mono text-[10px] uppercase text-[var(--color-muted)]">
                          {d.file_type}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <StatusBadge status={d.status} />
                        <span className="text-[12px] text-[var(--color-muted)]">
                          {formatDateTime(d.created_at)}
                        </span>
                        <ArrowRight className="size-3.5 text-[var(--color-muted)]" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : (
            /* ─── Drug Intelligence Tab ─── */
            <div className="p-6 space-y-6">
              {/* Drug Q&A Search bar */}
              <div className="rounded-xl border border-white/[0.08] bg-[#070B14] p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#00E599]">
                  <Sparkles className="size-3.5" />
                  <span>Ask Natural-Language Drug Information (AI + FDA/DailyMed)</span>
                </div>
                <form onSubmit={handleAskDrugInfo} className="flex gap-2">
                  <input
                    type="text"
                    value={drugQuestion}
                    onChange={(e) => setDrugQuestion(e.target.value)}
                    placeholder={
                      debouncedQ
                        ? `What are indications, contraindications, and dosing for ${debouncedQ}?`
                        : "Ask about indications, adverse effects, or dosing..."
                    }
                    className="flex-1 rounded-lg border border-white/10 bg-[#0E1524] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-[#00E599] focus:outline-hidden"
                  />
                  <button
                    type="submit"
                    disabled={isAskingDrug || !drugQuestion.trim()}
                    className="flex items-center gap-1.5 rounded-lg bg-[#00E599] px-4 py-2 text-xs font-bold text-[#070B14] hover:bg-[#00c984] disabled:opacity-40 transition-all cursor-pointer"
                  >
                    {isAskingDrug ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Send className="size-3.5" />
                    )}
                    <span>Ask AI</span>
                  </button>
                </form>

                {drugQnaResult && (
                  <div className="rounded-lg border border-[#00E599]/30 bg-[#00E599]/10 p-3.5 text-xs text-slate-200 space-y-2 animate-in fade-in">
                    <p className="font-semibold text-[#00E599]">{drugQnaResult.question}</p>
                    <p className="text-slate-300 leading-relaxed text-[11.5px] whitespace-pre-wrap">
                      {drugQnaResult.answer}
                    </p>
                    <p className="text-[10px] text-slate-500 italic">
                      {drugQnaResult.disclaimer}
                    </p>
                  </div>
                )}
              </div>

              {/* Drug Search Results List */}
              {isDrugLoading ? (
                <SkeletonRows rows={5} />
              ) : isDrugError ? (
                <ErrorState message="Could not query external drug databases. Please check network connectivity." />
              ) : !drugData || (drugData.local_results.length === 0 && drugData.external_results.length === 0) ? (
                <EmptyState
                  icon={Pill}
                  title={`No drug monographs found for "${debouncedQ}"`}
                  description="Try typing a generic drug name (e.g. 'Metformin', 'Lisinopril', 'Amoxicillin') or brand name."
                />
              ) : (
                <div className="space-y-4">
                  {/* Local Clinic Matches */}
                  {drugData.local_results.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300 uppercase tracking-wider">
                        <Database className="size-3.5 text-[#00E599]" />
                        <span>Found in Local Patient Records ({drugData.local_results.length})</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {drugData.local_results.map((drug, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-xl border border-white/[0.08] bg-[#0E1524] space-y-1.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-sm text-white">{drug.drug_name}</span>
                              <span className="text-[10px] bg-[#00E599]/15 text-[#00E599] px-2 py-0.5 rounded-full font-mono">
                                Local Record
                              </span>
                            </div>
                            {drug.generic_name && (
                              <p className="text-xs text-slate-400">Generic: {drug.generic_name}</p>
                            )}
                            {drug.indications.length > 0 && (
                              <div className="text-[11px] text-slate-300">
                                <span className="text-slate-500">Documented indications: </span>
                                {drug.indications.join(", ")}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* External Regulatory Results (openFDA / DailyMed) */}
                  {drugData.external_results.length > 0 && (
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300 uppercase tracking-wider">
                          <ShieldCheck className="size-3.5 text-cyan-400" />
                          <span>
                            Official Regulatory Monographs ({drugData.external_results.length})
                          </span>
                        </div>
                        <span className="text-[10.5px] text-slate-500">
                          Sources: {drugData.sources_queried.join(", ")}
                        </span>
                      </div>

                      <div className="space-y-3">
                        {drugData.external_results.map((drug: DrugSearchResult, idx: number) => {
                          const isExpanded = expandedDrugIdx === idx;
                          return (
                            <div
                              key={idx}
                              className="rounded-xl border border-white/[0.08] bg-[#0E1524] overflow-hidden"
                            >
                              <div
                                onClick={() =>
                                  setExpandedDrugIdx(isExpanded ? null : idx)
                                }
                                className="flex items-start justify-between p-4 cursor-pointer hover:bg-white/[0.02]"
                              >
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h4 className="font-bold text-sm text-white">
                                      {drug.drug_name}
                                    </h4>
                                    <span className="text-[10px] bg-cyan-500/15 text-cyan-300 px-2 py-0.5 rounded-full font-mono border border-cyan-500/30">
                                      {drug.source.source_name}
                                    </span>
                                    {drug.manufacturer && (
                                      <span className="text-[11px] text-slate-400">
                                        • {drug.manufacturer}
                                      </span>
                                    )}
                                  </div>
                                  {drug.generic_name && (
                                    <p className="text-xs text-slate-400 font-mono">
                                      Generic: {drug.generic_name}
                                    </p>
                                  )}
                                  {drug.indications.length > 0 && (
                                    <p className="text-xs text-slate-300 line-clamp-2 mt-1">
                                      <strong className="text-slate-400">Indications: </strong>
                                      {drug.indications.join(" ")}
                                    </p>
                                  )}
                                </div>

                                <div className="shrink-0 pt-1 text-slate-400">
                                  {isExpanded ? (
                                    <ChevronUp className="size-4" />
                                  ) : (
                                    <ChevronDown className="size-4" />
                                  )}
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="p-4 border-t border-white/[0.06] bg-[#070B14]/80 space-y-3 text-xs">
                                  {drug.brand_names.length > 0 && (
                                    <div>
                                      <span className="font-semibold text-slate-400">
                                        Brand Names:{" "}
                                      </span>
                                      <span className="text-white">
                                        {drug.brand_names.join(", ")}
                                      </span>
                                    </div>
                                  )}

                                  {drug.active_ingredients.length > 0 && (
                                    <div>
                                      <span className="font-semibold text-slate-400">
                                        Active Ingredients:{" "}
                                      </span>
                                      <span className="text-emerald-400">
                                        {drug.active_ingredients.join(", ")}
                                      </span>
                                    </div>
                                  )}

                                  {drug.warnings.length > 0 && (
                                    <div className="p-2.5 rounded-lg border border-amber-500/20 bg-amber-500/[0.05]">
                                      <p className="font-bold text-amber-400 flex items-center gap-1 mb-1">
                                        <AlertTriangle className="size-3.5" /> Boxed Warnings & Precautions
                                      </p>
                                      <p className="text-amber-200/90 text-[11.5px] leading-relaxed">
                                        {drug.warnings.join(" ")}
                                      </p>
                                    </div>
                                  )}

                                  {drug.contraindications.length > 0 && (
                                    <div>
                                      <span className="font-semibold text-rose-400">
                                        Contraindications:{" "}
                                      </span>
                                      <p className="text-slate-300 text-[11.5px] mt-0.5">
                                        {drug.contraindications.join(" ")}
                                      </p>
                                    </div>
                                  )}

                                  {drug.adverse_reactions.length > 0 && (
                                    <div>
                                      <span className="font-semibold text-slate-400">
                                        Adverse Reactions:{" "}
                                      </span>
                                      <p className="text-slate-300 text-[11.5px] mt-0.5">
                                        {drug.adverse_reactions.join(" ")}
                                      </p>
                                    </div>
                                  )}

                                  {drug.dosage_forms.length > 0 && (
                                    <div className="flex flex-wrap gap-1 items-center pt-1">
                                      <span className="text-slate-400 text-[11px]">Forms: </span>
                                      {drug.dosage_forms.map((form, fIdx) => (
                                        <span
                                          key={fIdx}
                                          className="text-[10px] bg-white/[0.05] border border-white/10 px-2 py-0.5 rounded text-slate-300"
                                        >
                                          {form}
                                        </span>
                                      ))}
                                    </div>
                                  )}

                                  {drug.source.source_url && (
                                    <div className="pt-2">
                                      <a
                                        href={drug.source.source_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-400 hover:underline"
                                      >
                                        View Full FDA Regulatory Labeling{" "}
                                        <ExternalLink className="size-3" />
                                      </a>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Safety disclaimer */}
                  <div className="p-3 rounded-lg border border-white/[0.06] bg-white/[0.02] text-[10.5px] text-slate-500">
                    Regulatory drug data is retrieved from openFDA and DailyMed public endpoints for informational reference only. Not a substitute for professional clinical pharmacology evaluation.
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
