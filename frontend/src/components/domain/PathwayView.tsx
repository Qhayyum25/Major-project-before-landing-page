import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  GitFork,
  CheckCircle2,
  Share2,
} from "lucide-react";
import { drugsApi } from "../../api/drugs";
import type { PathwayNode, PathwayEdge } from "../../types/api";

interface PathwayViewProps {
  drugName: string;
  targetName?: string;
  patientId?: string;
  patientLabel?: string;
  onBack: () => void;
}

interface PositionedNode extends PathwayNode {
  x: number;
  y: number;
  size: number;
  color: string;
  glow: string;
}

function getNodeColor(type: string): { color: string; glow: string } {
  switch (type.toLowerCase()) {
    case "medication":
    case "drug":
    case "medicine":
      return { color: "#3B82F6", glow: "#60A5FA" }; // Blue
    case "kinase":
      return { color: "#F59E0B", glow: "#FBBF24" }; // Amber
    case "gene":
      return { color: "#10B981", glow: "#34D399" }; // Emerald
    case "protein":
    case "receptor":
      return { color: "#EC4899", glow: "#F472B6" }; // Pink
    case "dosage":
    case "administration":
    case "route":
      return { color: "#06B6D4", glow: "#22D3EE" }; // Cyan
    case "disease":
    case "symptom":
      return { color: "#EF4444", glow: "#F87171" }; // Red
    default:
      return { color: "#8B5CF6", glow: "#A78BFA" }; // Purple
  }
}

export function PathwayView({
  drugName,
  targetName,
  patientId,
  patientLabel,
  onBack,
}: PathwayViewProps) {
  const [zoom, setZoom] = useState(1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Filters for node types in legend
  const [filterDrugs, setFilterDrugs] = useState(true);
  const [filterKinases, setFilterKinases] = useState(true);
  const [filterGenes, setFilterGenes] = useState(true);
  const [filterProteins, setFilterProteins] = useState(true);

  // Effective drug query
  const queryDrug = drugName || "Cetuximab";

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["drug-pathway", queryDrug, targetName, patientId],
    queryFn: () => drugsApi.getPathway(queryDrug, patientId, targetName),
  });

  // Calculate coordinates for graph layout
  const { positionedNodes, edges } = useMemo(() => {
    if (!data || !data.nodes || data.nodes.length === 0) {
      return { positionedNodes: [] as PositionedNode[], edges: [] as PathwayEdge[] };
    }

    const rawNodes = data.nodes;
    const rawEdges = data.edges || [];

    // Filter nodes according to legend checkboxes
    const visibleNodes = rawNodes.filter((n) => {
      const t = n.entity_type.toLowerCase();
      if (["medication", "drug", "medicine"].includes(t)) return filterDrugs;
      if (t === "kinase") return filterKinases;
      if (t === "gene") return filterGenes;
      if (["protein", "receptor"].includes(t)) return filterProteins;
      return true;
    });

    const visibleNodeIds = new Set(visibleNodes.map((n) => n.id));
    const visibleEdges = rawEdges.filter(
      (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)
    );

    // Identify primary drug node
    const drugNode =
      visibleNodes.find(
        (n) =>
          ["medication", "drug"].includes(n.entity_type.toLowerCase()) ||
          n.label.toLowerCase() === queryDrug.toLowerCase()
      ) || visibleNodes[0];

    const otherNodes = visibleNodes.filter((n) => n.id !== drugNode?.id);

    const cx = 330;
    const cy = 250;

    const result: PositionedNode[] = [];

    if (drugNode) {
      const styles = getNodeColor(drugNode.entity_type);
      result.push({
        ...drugNode,
        x: cx,
        y: cy + 40,
        size: 52,
        color: styles.color,
        glow: styles.glow,
      });
    }

    // Position other nodes in concentric arcs / ring
    const totalOthers = otherNodes.length;
    otherNodes.forEach((node, index) => {
      const styles = getNodeColor(node.entity_type);
      let angle: number;
      let radius: number;

      if (totalOthers === 1) {
        angle = -Math.PI / 2;
        radius = 140;
      } else {
        // Arrange in upper semi-circle & orbits
        const span = Math.PI * 1.3;
        const startAngle = -Math.PI / 2 - span / 2;
        angle = startAngle + (span * (index + 0.5)) / totalOthers;
        radius = index % 2 === 0 ? 150 : 185;
      }

      result.push({
        ...node,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
        size: node.is_target ? 36 : 28,
        color: styles.color,
        glow: styles.glow,
      });
    });

    return { positionedNodes: result, edges: visibleEdges };
  }, [data, queryDrug, filterDrugs, filterKinases, filterGenes, filterProteins]);

  // Current selected node
  const activeNode = useMemo(() => {
    if (!positionedNodes.length) return null;
    if (selectedNodeId) {
      return positionedNodes.find((n) => n.id === selectedNodeId) || positionedNodes[0];
    }
    // Default to target node or first node
    const target = positionedNodes.find((n) => n.is_target);
    return target || positionedNodes[0];
  }, [positionedNodes, selectedNodeId]);

  // Connected relations for currently active node
  const connectedRelations = useMemo(() => {
    if (!activeNode || !edges) return [];
    return edges.filter(
      (e) => e.source === activeNode.id || e.target === activeNode.id
    );
  }, [activeNode, edges]);

  return (
    <div className="relative flex flex-col xl:flex-row items-stretch gap-6 select-none bg-[#05080E] text-white">
      {/* ─── Left / Main Visualizer Canvas ─────────────────────────── */}
      <div className="relative flex-1 rounded-3xl border border-white/[0.08] bg-[#070B14] overflow-hidden p-6 shadow-2xl flex flex-col justify-between min-h-[640px]">
        {/* Top Header Controls */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="group flex items-center gap-2 rounded-xl border border-white/10 bg-[#0E1524] px-3.5 py-2 text-[13px] font-bold text-slate-300 hover:text-white hover:border-[#00E599] hover:bg-[#131E33] transition-all cursor-pointer shadow-lg"
              title="Return to Concentric Clinical Knowledge Map"
            >
              <ArrowLeft className="size-4 text-[#00E599] group-hover:-translate-x-0.5 transition-transform" />
              <span>‹ Back to Knowledge Map</span>
            </button>

            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold text-cyan-300">
                <Sparkles className="size-3 text-cyan-400" />
                Biological Pathway Analysis
              </span>
              {data?.pharm_class && (
                <span className="hidden md:inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-400">
                  {data.pharm_class}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {patientLabel && (
              <span className="rounded-lg border border-white/10 bg-[#0E1524] px-2.5 py-1 text-[11px] font-mono text-slate-400">
                Patient: <span className="text-white font-bold">{patientLabel}</span>
              </span>
            )}
            <span className="rounded-full bg-white/5 border border-white/10 px-3 py-1 text-[11px] font-mono text-[#00E599]">
              {positionedNodes.length} Nodes • {edges.length} Connections
            </span>
          </div>
        </div>

        {/* ─── Center Display: Loading / Error / Empty / Graph ──────── */}
        <div className="relative my-auto flex items-center justify-center py-6 min-h-[440px]">
          {isLoading && (
            <div className="flex flex-col items-center justify-center space-y-4 text-center">
              <div className="relative flex size-20 items-center justify-center">
                <div className="absolute inset-0 rounded-full border-2 border-cyan-500/20 border-t-[#00E599] animate-spin" />
                <div className="size-12 rounded-full bg-[#0E1524] border border-cyan-500/40 shadow-[0_0_20px_rgba(0,229,153,0.4)] flex items-center justify-center">
                  <GitFork className="size-6 text-[#00E599] animate-pulse" />
                </div>
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  Loading Pathway Relationships...
                </h3>
                <p className="text-xs text-slate-400 max-w-sm mt-1">
                  Querying MediStruct extracted relations and verified openFDA molecular target evidence for{" "}
                  <span className="text-cyan-300 font-semibold">{queryDrug}</span>
                </p>
              </div>
            </div>
          )}

          {isError && (
            <div className="flex flex-col items-center justify-center p-8 text-center max-w-md rounded-2xl border border-rose-500/30 bg-[#0E1524]">
              <AlertCircle className="size-10 text-rose-400 mb-3" />
              <h3 className="text-base font-bold text-white">
                Unable to Retrieve Pathway Data
              </h3>
              <p className="text-xs text-slate-400 mt-2">
                {error instanceof Error ? error.message : "An unexpected API error occurred while querying pathway relations."}
              </p>
              <button
                onClick={() => refetch()}
                className="mt-4 flex items-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-bold text-white hover:bg-cyan-500 transition-colors cursor-pointer"
              >
                <RefreshCw className="size-3.5" />
                Retry Query
              </button>
            </div>
          )}

          {!isLoading && !isError && positionedNodes.length === 0 && (
            <div className="flex flex-col items-center justify-center p-8 text-center max-w-md rounded-2xl border border-white/10 bg-[#0E1524]">
              <div className="flex size-14 items-center justify-center rounded-2xl border border-white/10 bg-white/5 mb-3 text-slate-400">
                <GitFork className="size-7" />
              </div>
              <h3 className="text-base font-bold text-white">
                No Pathway Relationships Found
              </h3>
              <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                Neither MediStruct local clinical relations nor openFDA drug labeling contain verified pathway interactions or molecular targets for{" "}
                <span className="text-white font-semibold">"{queryDrug}"</span>.
              </p>
              <div className="mt-4 flex gap-3">
                <button
                  onClick={onBack}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold text-slate-300 hover:text-white hover:border-[#00E599] transition-all cursor-pointer"
                >
                  ‹ Back to Knowledge Map
                </button>
              </div>
            </div>
          )}

          {!isLoading && !isError && positionedNodes.length > 0 && (
            <svg
              viewBox="0 0 660 500"
              className="w-full max-w-[660px] overflow-visible"
              style={{ transform: `scale(${zoom})`, transition: "transform 200ms ease" }}
            >
              <defs>
                {/* Outer sphere glow lens */}
                <radialGradient id="pathwayLens" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#0B1A3A" stopOpacity="0.3" />
                  <stop offset="60%" stopColor="#09142A" stopOpacity="0.75" />
                  <stop offset="85%" stopColor="#0284C7" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.8" />
                </radialGradient>

                {/* Glowing filter */}
                <filter id="pathwayGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="5" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>

                {/* Arrowhead marker */}
                <marker
                  id="pathwayArrow"
                  viewBox="0 0 10 10"
                  refX="18"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M0,2 L8,5 L0,8 z" fill="#38BDF8" opacity="0.9" />
                </marker>
              </defs>

              {/* Background Celestial Orbit Lens */}
              <circle
                cx="330"
                cy="250"
                r="220"
                fill="url(#pathwayLens)"
                stroke="#0284C7"
                strokeWidth="1.5"
                opacity="0.8"
                className="drop-shadow-[0_0_40px_rgba(2,132,199,0.4)]"
              />
              <circle
                cx="330"
                cy="250"
                r="160"
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="4 4"
              />
              <circle
                cx="330"
                cy="250"
                r="95"
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="4 4"
              />

              {/* Render Connecting Edges */}
              {edges.map((edge) => {
                const src = positionedNodes.find((n) => n.id === edge.source);
                const dst = positionedNodes.find((n) => n.id === edge.target);
                if (!src || !dst) return null;

                const isConnectedToActive =
                  activeNode && (activeNode.id === src.id || activeNode.id === dst.id);

                const mx = (src.x + dst.x) / 2;
                const my = (src.y + dst.y) / 2;

                return (
                  <g key={edge.id} className="transition-opacity duration-200">
                    {/* Directed edge line */}
                    <line
                      x1={src.x}
                      y1={src.y}
                      x2={dst.x}
                      y2={dst.y}
                      stroke={isConnectedToActive ? "#00E599" : "#38BDF8"}
                      strokeWidth={isConnectedToActive ? 2.2 : 1.3}
                      strokeDasharray={isConnectedToActive ? "none" : "3 3"}
                      markerEnd="url(#pathwayArrow)"
                      opacity={isConnectedToActive ? 0.95 : 0.6}
                    />

                    {/* Edge Predicate Label Badge */}
                    <rect
                      x={mx - 38}
                      y={my - 9}
                      width={76}
                      height={18}
                      rx={9}
                      fill="#070B14"
                      stroke={isConnectedToActive ? "#00E599" : "rgba(56, 189, 248, 0.4)"}
                      strokeWidth={1}
                      className="shadow-sm"
                    />
                    <text
                      x={mx}
                      y={my + 3.5}
                      textAnchor="middle"
                      fill={isConnectedToActive ? "#00E599" : "#93C5FD"}
                      fontSize="8.5"
                      fontWeight="bold"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {edge.relation_type.length > 12
                        ? edge.relation_type.slice(0, 11) + "…"
                        : edge.relation_type}
                    </text>
                  </g>
                );
              })}

              {/* Render Positioned Nodes */}
              {positionedNodes.map((n) => {
                const isSelected = activeNode?.id === n.id;
                const isCentralDrug =
                  n.entity_type.toLowerCase() === "medication" ||
                  n.label.toLowerCase() === queryDrug.toLowerCase();

                return (
                  <g
                    key={n.id}
                    transform={`translate(${n.x}, ${n.y})`}
                    className="cursor-pointer group"
                    onClick={() => setSelectedNodeId(n.id)}
                  >
                    {/* Concentric pulsing target ring if selected */}
                    {isSelected && (
                      <circle
                        r={n.size / 2 + 8}
                        fill="none"
                        stroke="#00E599"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                        className="animate-spin"
                        style={{ animationDuration: "12s" }}
                      />
                    )}

                    {/* Outer halo circle */}
                    <circle
                      r={n.size / 2 + 3}
                      fill="none"
                      stroke={isSelected ? "#00E599" : n.color}
                      strokeWidth="1"
                      opacity={isSelected ? 0.9 : 0.4}
                      className="group-hover:opacity-100 transition-opacity"
                    />

                    {/* Node Core Shape */}
                    {isCentralDrug ? (
                      <polygon
                        points="0,-24 21,-12 21,12 0,24 -21,12 -21,-12"
                        fill={n.color}
                        stroke={isSelected ? "#00E599" : n.glow}
                        strokeWidth={isSelected ? 2.5 : 1.5}
                        filter="url(#pathwayGlow)"
                        className="transition-transform group-hover:scale-110"
                      />
                    ) : (
                      <circle
                        r={n.size / 2}
                        fill={n.color}
                        stroke={isSelected ? "#00E599" : n.glow}
                        strokeWidth={isSelected ? 2.5 : 1.2}
                        filter="url(#pathwayGlow)"
                        className="transition-transform group-hover:scale-115"
                      />
                    )}

                    {/* Node Center Label */}
                    <text
                      y={4}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={isCentralDrug ? "10" : "9"}
                      fontWeight="bold"
                      fontFamily="Inter, sans-serif"
                    >
                      {n.label.length > 9 ? n.label.slice(0, 8) + "…" : n.label}
                    </text>

                    {/* Label Pill Below Node */}
                    <rect
                      x="-38"
                      y={n.size / 2 + 5}
                      width="76"
                      height="16"
                      rx="8"
                      fill="#070B14"
                      stroke={isSelected ? "#00E599" : "rgba(255,255,255,0.18)"}
                      strokeWidth={isSelected ? 1.5 : 1}
                    />
                    <text
                      y={n.size / 2 + 16}
                      textAnchor="middle"
                      fill={isSelected ? "#00E599" : "#E2E8F0"}
                      fontSize="8.5"
                      fontWeight="bold"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {n.label.length > 12 ? n.label.slice(0, 11) + "…" : n.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* ─── Bottom Floating Legend & Zoom Controls ───────────────── */}
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 pt-3 border-t border-white/[0.06]">
          {/* Legend with interactive toggles */}
          <div className="rounded-2xl border border-white/10 bg-[#0E1524]/90 p-3 backdrop-blur-xl shadow-xl flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-bold text-slate-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <span className="size-2.5 rounded-full bg-[#3B82F6] shadow-[0_0_6px_#3B82F6]" />
              <span>Drugs</span>
              <input
                type="checkbox"
                checked={filterDrugs}
                onChange={() => setFilterDrugs(!filterDrugs)}
                className="accent-[#00E599] ml-1"
              />
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <span className="size-2.5 rounded-full bg-[#F59E0B] shadow-[0_0_6px_#F59E0B]" />
              <span>Kinases</span>
              <input
                type="checkbox"
                checked={filterKinases}
                onChange={() => setFilterKinases(!filterKinases)}
                className="accent-[#00E599] ml-1"
              />
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <span className="size-2.5 rounded-full bg-[#10B981] shadow-[0_0_6px_#10B981]" />
              <span>Genes</span>
              <input
                type="checkbox"
                checked={filterGenes}
                onChange={() => setFilterGenes(!filterGenes)}
                className="accent-[#00E599] ml-1"
              />
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <span className="size-2.5 rounded-full bg-[#EC4899] shadow-[0_0_6px_#EC4899]" />
              <span>Proteins</span>
              <input
                type="checkbox"
                checked={filterProteins}
                onChange={() => setFilterProteins(!filterProteins)}
                className="accent-[#00E599] ml-1"
              />
            </label>
          </div>

          {/* Zoom controls */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setZoom((z) => Math.min(1.6, z + 0.1))}
              className="flex size-8 items-center justify-center rounded-xl border border-white/10 bg-[#0E1524] text-slate-300 hover:text-white hover:border-[#00E599] transition-all cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="size-3.5" />
            </button>
            <button
              onClick={() => setZoom((z) => Math.max(0.6, z - 0.1))}
              className="flex size-8 items-center justify-center rounded-xl border border-white/10 bg-[#0E1524] text-slate-300 hover:text-white hover:border-[#00E599] transition-all cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              onClick={() => setZoom(1)}
              className="flex size-8 items-center justify-center rounded-xl border border-white/10 bg-[#0E1524] text-slate-300 hover:text-white hover:border-[#00E599] transition-all cursor-pointer"
              title="Reset Zoom"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ─── Right Sidebar: Node & Relationship Inspector ─────────── */}
      <div className="w-full xl:w-[380px] rounded-3xl border border-white/[0.08] bg-[#0E1524] p-6 shadow-2xl flex flex-col justify-between space-y-6">
        <div className="space-y-5">
          {/* Inspector Header */}
          <div className="pb-3 border-b border-white/[0.06]">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#00E599] block mb-1">
              Node & Relation Inspector
            </span>
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black text-white tracking-tight break-words">
                {activeNode ? activeNode.label : queryDrug}
              </h2>
              {activeNode && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: `${getNodeColor(activeNode.entity_type).color}22`,
                    color: getNodeColor(activeNode.entity_type).color,
                    border: `1px solid ${getNodeColor(activeNode.entity_type).color}44`,
                  }}
                >
                  {activeNode.entity_type}
                </span>
              )}
            </div>
          </div>

          {activeNode ? (
            <div className="space-y-4">
              {/* Biological Role / Description */}
              <div className="rounded-xl border border-white/[0.06] bg-[#070B14] p-3.5 space-y-1">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">
                  Biological Role & Evidence
                </span>
                <p className="text-xs text-slate-200 leading-relaxed">
                  {activeNode.description ||
                    (activeNode.is_target
                      ? "Direct molecular target of pharmacological intervention"
                      : "Clinical entity extracted from patient record or pharmacological evidence")}
                </p>
              </div>

              {/* Node Source Attribution */}
              <div className="flex items-center justify-between text-xs rounded-xl border border-white/[0.06] bg-[#070B14] px-3.5 py-2.5">
                <span className="text-slate-400 text-[11px]">Source Attribution</span>
                <span className="font-semibold text-cyan-300 flex items-center gap-1 text-[11px]">
                  <ShieldCheck className="size-3.5 text-[#00E599]" />
                  {activeNode.source || "MediStruct Knowledge Base"}
                </span>
              </div>

              {/* Connected Relationships in Graph */}
              <div className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                  <span>Connected Relationships ({connectedRelations.length})</span>
                  <Share2 className="size-3 text-slate-500" />
                </h4>

                {connectedRelations.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">
                    No connected edges for this specific node.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {connectedRelations.map((rel) => {
                      const isSource = rel.source === activeNode.id;
                      const otherId = isSource ? rel.target : rel.source;
                      const otherNode = positionedNodes.find((n) => n.id === otherId);

                      return (
                        <div
                          key={rel.id}
                          onClick={() => setSelectedNodeId(otherId)}
                          className="group flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#070B14] p-2.5 text-xs hover:border-[#00E599]/40 hover:bg-[#111A2B] transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="size-2 rounded-full bg-[#00E599]" />
                            <div className="truncate">
                              <span className="text-[10px] uppercase text-cyan-400 font-bold block">
                                {rel.relation_type}
                              </span>
                              <span className="text-white font-medium truncate block">
                                {otherNode ? otherNode.label : otherId}
                              </span>
                            </div>
                          </div>

                          {rel.confidence && (
                            <span className="text-[10px] font-mono text-slate-400">
                              {(rel.confidence * 100).toFixed(0)}%
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Evidence Attribution References */}
              {data?.sources && data.sources.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Documented Evidence Sources
                  </span>
                  {data.sources.map((s, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300 truncate">{s.title}</span>
                      {s.url ? (
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#00E599] hover:underline flex items-center gap-0.5"
                        >
                          <span>{s.source_name}</span>
                          <ExternalLink className="size-2.5" />
                        </a>
                      ) : (
                        <span className="text-slate-500 font-mono">{s.source_name}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-400">Select any node on the canvas to inspect its details.</p>
          )}
        </div>

        {/* Close / Return CTA Button */}
        <div className="pt-4 border-t border-white/[0.06]">
          <button
            onClick={onBack}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#00E599] px-5 py-3 text-[14px] font-bold text-[#05080E] shadow-[0_0_20px_rgba(0,229,153,0.35)] hover:bg-[#00c985] hover:scale-[1.01] transition-all cursor-pointer"
          >
            <CheckCircle2 className="size-4" />
            <span>Return to Clinical Map</span>
          </button>
        </div>
      </div>
    </div>
  );
}
