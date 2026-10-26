import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Sparkles,
  X,
  AlertTriangle,
  ShieldAlert,
  Info,
  CheckCircle2,
  FileText,
  User,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Pill,
  Activity,
  Layers,
} from "lucide-react";
import { recommendationsApi } from "../../api/recommendations";
import { patientsApi } from "../../api/patients";
import type { Recommendation, RecommendationsResponse } from "../../types/api";

interface RecommendationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPatientId?: string | null;
}

export function RecommendationsModal({
  isOpen,
  onClose,
  initialPatientId = null,
}: RecommendationsModalProps) {
  const [selectedPatientId, setSelectedPatientId] = useState<string>(initialPatientId || "");
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const { data: patientsData } = useQuery({
    queryKey: ["patientsListModal"],
    queryFn: () => patientsApi.list({ page_size: 50 }),
    enabled: isOpen,
  });

  // Select first patient automatically if none selected
  useEffect(() => {
    if (isOpen && !selectedPatientId && patientsData?.items && patientsData.items.length > 0) {
      setSelectedPatientId(patientsData.items[0].id);
    }
  }, [isOpen, selectedPatientId, patientsData]);

  const {
    data: recsData,
    isLoading,
    isError,
    refetch,
    isFetching,
  } = useQuery<RecommendationsResponse>({
    queryKey: ["patientRecommendations", selectedPatientId],
    queryFn: () => recommendationsApi.getByPatientId(selectedPatientId),
    enabled: isOpen && Boolean(selectedPatientId),
    staleTime: 30000,
  });

  if (!isOpen) return null;

  const getSeverityBadge = (sev: string) => {
    switch (sev.toLowerCase()) {
      case "critical":
        return (
          <span className="flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold text-rose-400 uppercase tracking-wider">
            <ShieldAlert className="size-3" />
            Critical
          </span>
        );
      case "warning":
        return (
          <span className="flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-400 uppercase tracking-wider">
            <AlertTriangle className="size-3" />
            Warning
          </span>
        );
      default:
        return (
          <span className="flex items-center gap-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2.5 py-0.5 text-[10px] font-bold text-cyan-400 uppercase tracking-wider">
            <Info className="size-3" />
            Advisory
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="flex flex-col w-full max-w-4xl max-h-[90vh] rounded-2xl border border-white/[0.1] bg-[#0E1524] shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-white/[0.08] bg-[#070B14]/60">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-[#00E599]/15 text-[#00E599] shadow-[0_0_15px_rgba(0,229,153,0.3)]">
              <Sparkles className="size-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-wide">
                  Clinical Recommendations & Quality Checks
                </h2>
                <span className="text-[10px] bg-[#00E599]/20 text-[#00E599] font-mono px-2 py-0.5 rounded-full border border-[#00E599]/30">
                  Evidence-Derived
                </span>
              </div>
              <p className="text-[11.5px] text-slate-400">
                Automated clinical gaps, drug contraindication alerts, and diagnostic review derived from patient records.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => refetch()}
              disabled={isFetching || !selectedPatientId}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 disabled:opacity-40 transition-colors cursor-pointer"
              title="Refresh recommendations"
            >
              <RefreshCw className={`size-4 ${isFetching ? "animate-spin text-[#00E599]" : ""}`} />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* Patient Selection Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-white/[0.06] bg-[#0A0F1D]">
          <div className="flex items-center gap-2.5">
            <User className="size-4 text-[#00E599]" />
            <span className="text-[12px] font-semibold text-slate-300">Select Patient:</span>
            <select
              value={selectedPatientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#070B14] px-3 py-1.5 text-[12px] text-white focus:border-[#00E599] focus:outline-hidden"
            >
              {patientsData?.items.map((p) => (
                <option key={p.id} value={p.id}>
                  Patient #{p.anonymized_identifier} ({p.document_count} doc{p.document_count === 1 ? "" : "s"})
                </option>
              ))}
            </select>
          </div>

          {recsData && (
            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span className="flex items-center gap-1">
                <FileText className="size-3 text-cyan-400" />
                {recsData.data_summary?.total_documents ?? 0} Docs
              </span>
              <span className="flex items-center gap-1">
                <Layers className="size-3 text-purple-400" />
                {recsData.data_summary?.total_entities ?? 0} Entities
              </span>
              <span className="flex items-center gap-1">
                <Pill className="size-3 text-emerald-400" />
                {recsData.data_summary?.medications_found?.length ?? 0} Meds
              </span>
              <span className="flex items-center gap-1">
                <Activity className="size-3 text-amber-400" />
                {recsData.data_summary?.conditions_found?.length ?? 0} Conditions
              </span>
            </div>
          )}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Clinical Safety Banner */}
          <div className="flex items-start gap-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.08] p-3.5 text-[11.5px] text-amber-200">
            <AlertTriangle className="size-4.5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-300">Clinical Decision Support Advisory</p>
              <p className="text-amber-200/90 leading-relaxed mt-0.5">
                {recsData?.disclaimer ||
                  "These recommendations are generated from clinical records for review by a qualified clinician. They do not constitute medical orders or prescriptions."}
              </p>
            </div>
          </div>

          {/* Loading State */}
          {isLoading && (
            <div className="py-12 text-center text-slate-400 space-y-3">
              <RefreshCw className="size-8 animate-spin mx-auto text-[#00E599]" />
              <p className="text-sm font-medium text-slate-300">
                Analyzing authorized clinical documents and entity relations...
              </p>
            </div>
          )}

          {/* Error State */}
          {isError && (
            <div className="py-8 text-center text-rose-400 space-y-2">
              <ShieldAlert className="size-8 mx-auto" />
              <p className="font-semibold text-sm">Failed to generate clinical recommendations.</p>
              <button
                onClick={() => refetch()}
                className="text-xs text-white bg-rose-500/20 border border-rose-500/40 px-3 py-1.5 rounded-lg hover:bg-rose-500/30"
              >
                Retry Analysis
              </button>
            </div>
          )}

          {/* Empty State */}
          {!isLoading && !isError && recsData?.recommendations?.length === 0 && (
            <div className="py-12 text-center text-slate-400 space-y-3 rounded-xl border border-dashed border-white/10 bg-white/[0.01]">
              <CheckCircle2 className="size-10 mx-auto text-[#00E599]" />
              <p className="text-sm font-semibold text-white">No Clinical Gaps Identified</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                No medication gaps, missing follow-ups, or unlinked symptoms were detected in the processed records for this patient.
              </p>
            </div>
          )}

          {/* Recommendations List */}
          {!isLoading && recsData?.recommendations && recsData.recommendations.length > 0 && (
            <div className="space-y-3">
              {recsData.recommendations.map((rec: Recommendation, idx: number) => {
                const isExpanded = expandedIndex === idx;
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-white/[0.08] bg-white/[0.02] hover:border-white/[0.15] transition-all overflow-hidden"
                  >
                    <div
                      onClick={() => setExpandedIndex(isExpanded ? null : idx)}
                      className="flex items-start justify-between p-4 cursor-pointer hover:bg-white/[0.02]"
                    >
                      <div className="space-y-1.5 pr-4">
                        <div className="flex flex-wrap items-center gap-2">
                          {getSeverityBadge(rec.severity)}
                          <span className="text-[11px] font-semibold text-[#00E599] bg-[#00E599]/10 px-2 py-0.5 rounded-md">
                            {rec.category}
                          </span>
                        </div>
                        <h4 className="text-[13px] font-bold text-white tracking-wide">
                          {rec.title}
                        </h4>
                        <p className="text-[12px] text-slate-300 leading-relaxed">
                          {rec.detail}
                        </p>
                      </div>

                      <div className="shrink-0 pt-1 text-slate-400">
                        {isExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                      </div>
                    </div>

                    {/* Expandable Evidence Details */}
                    {isExpanded && (
                      <div className="p-4 border-t border-white/[0.06] bg-[#070B14]/80 space-y-3 text-[11.5px]">
                        <div>
                          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                            Clinical Rationale:
                          </span>
                          <p className="text-slate-300 mt-1 leading-relaxed">
                            {rec.reasoning}
                          </p>
                        </div>

                        {rec.sources && rec.sources.length > 0 && (
                          <div className="space-y-1.5">
                            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#00E599]">
                              Evidence Sources Found in Patient Records ({rec.sources.length}):
                            </span>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-1">
                              {rec.sources.map((src, sIdx) => (
                                <div
                                  key={sIdx}
                                  className="p-2.5 rounded-lg border border-white/[0.06] bg-white/[0.02] space-y-1"
                                >
                                  {src.document_filename && (
                                    <div className="flex items-center gap-1.5 text-cyan-400 font-semibold text-[11px]">
                                      <FileText className="size-3" />
                                      {src.document_filename}
                                    </div>
                                  )}
                                  {src.entity_text && (
                                    <div className="text-slate-300">
                                      <span className="text-slate-500">Entity: </span>
                                      <span className="font-semibold text-white">{src.entity_text}</span>
                                      {src.entity_type && (
                                        <span className="ml-1 text-[10px] text-[#00E599] font-mono">
                                          [{src.entity_type}]
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {src.observation_type && (
                                    <div className="text-slate-300">
                                      <span className="text-slate-500">Observation: </span>
                                      <span>{src.observation_type} = {src.observation_value}</span>
                                    </div>
                                  )}
                                  {src.confidence && (
                                    <div className="text-[10px] text-slate-400 font-mono">
                                      NER Confidence: {(src.confidence * 100).toFixed(1)}%
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-white/[0.08] bg-[#070B14]/80 text-[11px] text-slate-400">
          <span>MediStruct Clinical Intelligence Engine • Stage 4 Protocol</span>
          <button
            onClick={onClose}
            className="rounded-xl bg-white/10 hover:bg-white/15 px-4 py-2 font-semibold text-white transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
