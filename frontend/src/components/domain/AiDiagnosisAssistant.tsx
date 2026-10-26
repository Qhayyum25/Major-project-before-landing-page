import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bot,
  Sparkles,
  Send,
  Loader2,
  Trash2,
  AlertTriangle,
  User,
  ShieldCheck,
  FileText,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { assistantApi } from "../../api/assistant";
import { patientsApi } from "../../api/patients";
import type { AssistantMessage, AssistantResponse, SourceReference } from "../../types/api";

interface AiDiagnosisAssistantProps {
  initialPatientId?: string | null;
  compact?: boolean;
}

const QUICK_PROMPTS = [
  "Analyze recent labs and indicators",
  "Summarize active conditions & medications",
  "Check drug interactions or contraindications",
  "Highlight missing diagnostic follow-ups",
];

export function AiDiagnosisAssistant({
  initialPatientId = null,
  compact = false,
}: AiDiagnosisAssistantProps) {
  const [selectedPatientId, setSelectedPatientId] = useState<string>(initialPatientId || "");
  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [history, setHistory] = useState<
    Array<{
      role: "user" | "assistant";
      text: string;
      sources?: SourceReference[];
      mode?: string;
      confidence?: number;
    }>
  >([
    {
      role: "assistant",
      text: "Hello, I am your MediStruct AI Clinical Assistant. Ask me clinical questions or select a patient record to synthesize insights directly from authorized clinical documents and entity graphs.",
    },
  ]);
  const [expandedSourceIndex, setExpandedSourceIndex] = useState<number | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: statusData } = useQuery({
    queryKey: ["assistantStatus"],
    queryFn: () => assistantApi.getStatus(),
    staleTime: 60000,
  });

  const { data: patientsData } = useQuery({
    queryKey: ["patientsListMinimal"],
    queryFn: () => patientsApi.list({ page_size: 50 }),
    staleTime: 60000,
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [history, isLoading]);

  const handleSend = async (messageToSend?: string) => {
    const text = (messageToSend || inputMessage).trim();
    if (!text || isLoading) return;

    setInputMessage("");

    // Add user message to state
    const userMsg: { role: "user"; text: string } = { role: "user", text };
    setHistory((prev) => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const convHistory: AssistantMessage[] = history.slice(-6).map((m) => ({
        role: m.role,
        content: m.text,
      }));

      const res: AssistantResponse = await assistantApi.ask({
        message: text,
        patient_id: selectedPatientId || undefined,
        conversation_history: convHistory,
      });

      setHistory((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.answer,
          sources: res.sources,
          mode: res.mode,
        },
      ]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to receive assistant response.";
      setHistory((prev) => [
        ...prev,
        {
          role: "assistant",
          text: `Error: ${msg}. Please ensure your query is valid or try again.`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClear = () => {
    setHistory([
      {
        role: "assistant",
        text: "Conversation cleared. Ready for your next clinical question.",
      },
    ]);
  };

  return (
    <div
      className={`flex flex-col h-full rounded-2xl border border-white/[0.08] bg-[#0E1524] shadow-xl text-white ${
        compact ? "p-4" : "p-4 lg:p-5"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <span className="flex size-7.5 items-center justify-center rounded-lg bg-[#00E599]/15 text-[#00E599] shadow-[0_0_12px_rgba(0,229,153,0.25)]">
            <Bot className="size-4" />
          </span>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[12.5px] font-bold text-white tracking-wide">
                AI Diagnosis Assistant
              </span>
              <span
                className={`text-[8.5px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                  statusData?.llm_available
                    ? "bg-purple-500/20 text-purple-300 border border-purple-500/30"
                    : "bg-[#00E599]/15 text-[#00E599] border border-[#00E599]/30"
                }`}
              >
                {statusData?.llm_available ? "Neural RAG" : "Evidence Mode"}
              </span>
            </div>
            <p className="text-[10px] text-slate-400">
              Evidence-based clinical decision support
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {history.length > 1 && (
            <button
              onClick={handleClear}
              title="Clear conversation"
              className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
          <span className="flex items-center gap-1.5 text-[10.5px] text-[#00E599] font-medium bg-[#00E599]/10 px-2 py-0.5 rounded-full">
            <span className="size-1.5 rounded-full bg-[#00E599] animate-pulse" />
            Active
          </span>
        </div>
      </div>

      {/* Patient Scope Selector */}
      <div className="mt-2.5 flex items-center gap-2">
        <label className="text-[10.5px] text-slate-400 flex items-center gap-1 shrink-0">
          <User className="size-3 text-slate-400" />
          Scope:
        </label>
        <select
          value={selectedPatientId}
          onChange={(e) => setSelectedPatientId(e.target.value)}
          className="w-full rounded-lg border border-white/10 bg-[#070B14] px-2 py-1 text-[10.5px] text-slate-200 focus:border-[#00E599] focus:outline-hidden"
        >
          <option value="">General Knowledge / No Patient Filter</option>
          {patientsData?.items.map((p) => (
            <option key={p.id} value={p.id}>
              Patient {p.anonymized_identifier} ({p.document_count} doc{p.document_count === 1 ? "" : "s"})
            </option>
          ))}
        </select>
      </div>

      {/* Messages Scroll Area */}
      <div
        ref={scrollRef}
        className={`my-2 flex-1 overflow-y-auto space-y-2.5 pr-1 text-[11.5px] scrollbar-thin scrollbar-thumb-white/10 ${
          compact ? "max-h-28 min-h-20" : "max-h-80 min-h-60"
        }`}
      >
        {history.map((msg, idx) => (
          <div
            key={idx}
            className={`flex flex-col ${
              msg.role === "user" ? "items-end" : "items-start"
            }`}
          >
            <div
              className={`max-w-[92%] rounded-xl p-3 leading-relaxed text-[11.5px] ${
                msg.role === "user"
                  ? "bg-[#00E599]/15 text-slate-100 border border-[#00E599]/30 rounded-br-xs"
                  : "bg-white/[0.04] text-slate-200 border border-white/[0.06] rounded-bl-xs"
              }`}
            >
              {msg.role === "assistant" && (
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-[#00E599] mb-1">
                  <Sparkles className="size-3" />
                  <span>MediStruct AI</span>
                  {msg.mode && (
                    <span className="text-[9px] font-mono font-normal text-slate-400">
                      ({msg.mode})
                    </span>
                  )}
                </div>
              )}
              <div className="whitespace-pre-wrap">{msg.text}</div>

              {/* Citations & Sources */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-white/[0.08]">
                  <button
                    onClick={() =>
                      setExpandedSourceIndex(expandedSourceIndex === idx ? null : idx)
                    }
                    className="flex items-center gap-1 text-[10px] font-semibold text-[#00E599] hover:underline"
                  >
                    <ShieldCheck className="size-3" />
                    <span>
                      {msg.sources.length} Evidence Source
                      {msg.sources.length === 1 ? "" : "s"} Cited
                    </span>
                    {expandedSourceIndex === idx ? (
                      <ChevronUp className="size-3" />
                    ) : (
                      <ChevronDown className="size-3" />
                    )}
                  </button>

                  {expandedSourceIndex === idx && (
                    <div className="mt-1.5 space-y-1.5 pl-2 border-l border-[#00E599]/30">
                      {msg.sources.map((src, sIdx) => (
                        <div
                          key={sIdx}
                          className="text-[10px] text-slate-300 bg-black/20 p-1.5 rounded-sm"
                        >
                          <div className="font-semibold text-slate-200 flex items-center gap-1">
                            <FileText className="size-2.5 text-cyan-400" />
                            {src.source_label}
                          </div>
                          {src.detail && (
                            <p className="text-slate-400 mt-0.5 line-clamp-2">
                              {src.detail}
                            </p>
                          )}
                          {src.confidence && (
                            <span className="text-[9px] text-[#00E599] font-mono">
                              Conf: {(src.confidence * 100).toFixed(1)}%
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center gap-2 text-slate-400 text-[11px] p-2 bg-white/[0.02] rounded-xl border border-white/[0.04]">
            <Loader2 className="size-3.5 animate-spin text-[#00E599]" />
            <span>Consulting clinical records and NLP graph...</span>
          </div>
        )}
      </div>

      {/* Suggested Quick Prompts */}
      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.slice(0, compact ? 2 : 3).map((prompt, pIdx) => (
          <button
            key={pIdx}
            disabled={isLoading}
            onClick={() => handleSend(prompt)}
            className="rounded-full bg-white/[0.03] hover:bg-[#00E599]/10 border border-white/[0.06] hover:border-[#00E599]/30 px-2.5 py-1 text-[10px] text-slate-300 hover:text-[#00E599] transition-all cursor-pointer text-left truncate max-w-full"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="flex items-center gap-2 pt-1"
      >
        <input
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder="Ask AI Clinical Assistant..."
          disabled={isLoading}
          className={`flex-1 rounded-xl border border-white/10 bg-[#070B14] placeholder-slate-500 focus:border-[#00E599] focus:outline-hidden disabled:opacity-50 ${
            compact ? "px-3 py-2 text-[11px]" : "px-3.5 py-2.5 text-[12px] text-white"
          }`}
        />
        <button
          type="submit"
          disabled={isLoading || !inputMessage.trim()}
          className={`shrink-0 flex items-center justify-center rounded-xl bg-[#00E599] text-[#070B14] hover:bg-[#00c984] disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shadow-[0_0_12px_rgba(0,229,153,0.3)] ${
            compact ? "size-8" : "size-9.5"
          }`}
        >
          <Send className={compact ? "size-3.5" : "size-4"} />
        </button>
      </form>

      {/* Medical Disclaimer */}
      <div className="mt-2.5 flex items-center gap-1.5 text-[9.5px] text-slate-500">
        <AlertTriangle className="size-3 text-amber-500/80 shrink-0" />
        <span className="truncate">
          Clinical decision support only. Verify with full medical records.
        </span>
      </div>
    </div>
  );
}
