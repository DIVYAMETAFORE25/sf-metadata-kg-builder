import { useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Share2,
  Workflow,
  Boxes,
  GitBranch,
  Info,
  UploadCloud,
  FileCode2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  Download,
  Network,
  ChevronDown,
  ChevronUp,
  Database,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Button, Card } from "@/components/ui";
import GraphCanvas from "@/components/graph/GraphCanvas";
import { usePipeline } from "@/store/PipelineContext";
import { cn, downloadJson, downloadText, formatNumber } from "@/lib/utils";
import type { OntologyGraph } from "@/lib/ontology/types";
import {
  NODE_TYPE_LIST,
  EDGE_TYPE_LIST,
  DERIVATION_STYLES,
  DERIVATION_STYLE_LIST,
} from "@/lib/graph";
import {
  parseOntologyFile,
  buildGraphFromOntology,
  buildOntologyInstanceGraph,
  localName,
  type ParsedOntology,
  type OntologyBuildResult,
} from "@/lib/ontology-import";
import type { KnowledgeGraph } from "@/lib/graph";

/** SVG canvas size for the schema diagram. */
const W = 760;
const H = 560;
const CX = W / 2;
const CY = H / 2;
const RADIUS = 210;

/** A normalised, source-agnostic view of an ontology for the diagram + tables. */
interface ViewClass {
  id: string;
  label: string;
  /** Secondary text (plural label, or local IRI name). */
  sublabel?: string;
  color: string;
  ring: string;
  radius: number;
}

interface ViewLink {
  /** Unique render key. */
  key: string;
  /** Id used for hover/active matching (edge type id or property id). */
  id: string;
  label: string;
  from: string;
  to: string;
  color: string;
  dashed: boolean;
  /** Human label for the derivation / property kind. */
  sourceLabel: string;
  /** 0..1 confidence to show in the table. */
  confidence: number;
}

/** Colour palette used to give imported ontology classes distinct colours. */
const PALETTE: { color: string; ring: string }[] = [
  { color: "#2563eb", ring: "#1d4ed8" },
  { color: "#0ea5e9", ring: "#0284c7" },
  { color: "#8b5cf6", ring: "#7c3aed" },
  { color: "#10b981", ring: "#059669" },
  { color: "#f59e0b", ring: "#d97706" },
  { color: "#ef4444", ring: "#dc2626" },
  { color: "#ec4899", ring: "#db2777" },
  { color: "#14b8a6", ring: "#0d9488" },
  { color: "#6366f1", ring: "#4f46e5" },
  { color: "#84cc16", ring: "#65a30d" },
  { color: "#f97316", ring: "#ea580c" },
  { color: "#06b6d4", ring: "#0891b2" },
];

/**
 * Lay class ids out on a circle so the schema reads clearly regardless of how
 * many classes there are.
 */
function circlePositions(
  ids: string[]
): Record<string, { x: number; y: number }> {
  const pos: Record<string, { x: number; y: number }> = {};
  const n = Math.max(1, ids.length);
  // Shrink the radius a little for very large ontologies so labels fit.
  const radius = n > 9 ? RADIUS + Math.min(70, (n - 9) * 8) : RADIUS;
  ids.forEach((id, i) => {
    const angle = -Math.PI / 2 + (i / n) * Math.PI * 2;
    pos[id] = {
      x: CX + Math.cos(angle) * radius,
      y: CY + Math.sin(angle) * radius,
    };
  });
  return pos;
}

type OntologyTab = "imported" | "generated";

export default function Ontology() {
  const navigate = useNavigate();
  const { metadata, status, setOntology, ontologyGraph, ontologyTTL } = usePipeline();
  const [activeTab, setActiveTab] = useState<OntologyTab>("imported");
  const [activeType, setActiveType] = useState<string | null>(null);
  const [activeEdge, setActiveEdge] = useState<string | null>(null);

  // --- Custom ontology ingestion ----------------------------------------
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [imported, setImported] = useState<ParsedOntology | null>(null);
  const [customGraph, setCustomGraph] = useState<OntologyBuildResult | null>(null);
  const [instanceGraph, setInstanceGraph] = useState<KnowledgeGraph | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const file = Array.from(files)[0];
      if (!file) return;
      setImporting(true);
      setImportError(null);
      try {
        const text = await file.text();
        const parsed = parseOntologyFile(file.name, text);
        if (
          !parsed.classes.length &&
          !parsed.properties.length &&
          !parsed.individuals.length
        ) {
          throw new Error(
            parsed.warnings[0] ??
              "No classes, properties or individuals could be extracted from this file."
          );
        }
        setImported(parsed);
        // Make this ontology the active schema for the whole pipeline, so the
        // Stage 5 Knowledge Graph is rebuilt against it instead of the built-in
        // Salesforce ontology.
        setOntology(parsed);
        // Render the ontology's own instance graph (individuals + relationships)
        // directly — this needs no Salesforce metadata.
        setInstanceGraph(
          parsed.individuals.length
            ? buildOntologyInstanceGraph(parsed)
            : null
        );
        // If metadata is already parsed, also build the metadata-projected graph.
        if (metadata) {
          setCustomGraph(buildGraphFromOntology(parsed, metadata));
        } else {
          setCustomGraph(null);
        }
        setSelectedId(null);
      } catch (e) {
        setImportError((e as Error).message);
        setImported(null);
        setCustomGraph(null);
        setInstanceGraph(null);
        setOntology(null);
      } finally {
        setImporting(false);
      }
    },
    [metadata, setOntology]
  );

  const clearImport = () => {
    setImported(null);
    setCustomGraph(null);
    setInstanceGraph(null);
    setOntology(null);
    setImportError(null);
    setSelectedId(null);
    setActiveType(null);
    setActiveEdge(null);
  };

  // Whether the viewer is showing the imported ontology or the built-in one.
  const usingImported = imported !== null;

  // --- View model: classes + links, from either ontology source ----------
  const viewClasses = useMemo<ViewClass[]>(() => {
    if (imported) {
      return imported.classes.map((c, i) => {
        const pal = PALETTE[i % PALETTE.length];
        return {
          id: c.id,
          label: c.label,
          sublabel: localName(c.id),
          color: pal.color,
          ring: pal.ring,
          radius: 22,
        };
      });
    }
    return NODE_TYPE_LIST.map((t) => ({
      id: t.id,
      label: t.id,
      sublabel: t.plural,
      color: t.color,
      ring: t.ring,
      radius: t.radius,
    }));
  }, [imported]);

  const classById = useMemo(() => {
    const m = new Map<string, ViewClass>();
    for (const c of viewClasses) m.set(c.id, c);
    return m;
  }, [viewClasses]);

  const positions = useMemo(
    () => circlePositions(viewClasses.map((c) => c.id)),
    [viewClasses]
  );

  const viewLinks = useMemo<ViewLink[]>(() => {
    if (imported) {
      const valid = new Set(imported.classes.map((c) => c.id));
      const out: ViewLink[] = [];
      for (const p of imported.properties) {
        if (p.kind !== "object" || !p.domain || !p.range) continue;
        if (!valid.has(p.domain) || !valid.has(p.range)) continue;
        out.push({
          key: `${p.id}:${p.domain}:${p.range}`,
          id: p.id,
          label: p.label,
          from: p.domain,
          to: p.range,
          color: "#7c3aed",
          dashed: false,
          sourceLabel: "Object property",
          confidence: 1,
        });
      }
      return out;
    }
    const out: ViewLink[] = [];
    for (const def of EDGE_TYPE_LIST) {
      const style = DERIVATION_STYLES[def.derivation];
      for (const from of def.from) {
        for (const to of def.to) {
          out.push({
            key: `${def.id}:${from}:${to}`,
            id: def.id,
            label: def.label,
            from,
            to,
            color: style?.color ?? "#94a3b8",
            dashed: style?.dashed ?? false,
            sourceLabel: style?.label ?? def.derivation,
            confidence: def.baseConfidence,
          });
        }
      }
    }
    return out;
  }, [imported]);

  const isTypeActive = (id: string) => {
    if (activeType) return id === activeType;
    if (activeEdge) {
      return viewLinks.some(
        (l) => l.id === activeEdge && (l.from === id || l.to === id)
      );
    }
    return true;
  };

  const isLinkActive = (link: ViewLink) => {
    if (activeEdge) return link.id === activeEdge;
    if (activeType) return link.from === activeType || link.to === activeType;
    return true;
  };

  const anyFocus = activeType !== null || activeEdge !== null;

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Stage 05 · Ontology"
        title="Graph Ontology"
        description={
          usingImported
            ? `Showing the imported ontology "${imported?.source}". The schema map, labels and relationships below reflect your uploaded file.`
            : "The declarative schema that drives the knowledge-graph builder: the node labels, the relationship types allowed between them, and how each link is derived and scored."
        }
        actions={
          <Badge tone={usingImported ? "success" : "brand"}>
            <Share2 size={12} /> {viewClasses.length} classes ·{" "}
            {viewLinks.length} relationships
          </Badge>
        }
      />

      {/* ---- Tab bar ---------------------------------------------------------- */}
      <div className="mb-5 flex gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1 w-fit">
        {(["imported", "generated"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              "rounded-lg px-4 py-1.5 text-sm font-medium transition-colors",
              activeTab === tab
                ? "bg-white text-gray-900 shadow-xs ring-1 ring-gray-200"
                : "text-gray-500 hover:text-gray-700"
            )}
          >
            {tab === "imported" ? "Imported / Built-in Ontology" : "Generated Ontology"}
            {tab === "generated" && ontologyGraph && (
              <span className="ml-2 rounded-full bg-success-100 px-1.5 py-0.5 text-[10px] font-semibold text-success-700">
                Ready
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ---- Generated Ontology tab ----------------------------------------- */}
      {activeTab === "generated" && (
        <GeneratedOntologyPanel
          ontologyGraph={ontologyGraph}
          ontologyTTL={ontologyTTL}
          onUploadClick={() => navigate("/upload")}
        />
      )}

      {/* ---- Imported / Built-in Ontology tab (all existing content) --------- */}
      {activeTab === "imported" && (
        <>

      {/* ---- Custom ontology ingestion ------------------------------------ */}
      <Card className="mb-6 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
          <UploadCloud size={16} className="text-brand-600" /> Ingest a custom
          ontology
        </div>
        <p className="mt-0.5 text-xs text-gray-500">
          Upload an ontology file (Turtle <code className="font-mono">.ttl</code>,
          RDF/XML <code className="font-mono">.rdf</code>/
          <code className="font-mono">.owl</code>, or JSON-LD{" "}
          <code className="font-mono">.jsonld</code>). The knowledge graph is then
          rebuilt against your ontology — Salesforce artifacts are mapped onto its
          classes and related using its object properties.
        </p>

        {!imported ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
              dragOver
                ? "border-brand-400 bg-brand-50"
                : "border-gray-300 bg-gray-50 hover:bg-gray-100"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".ttl,.turtle,.rdf,.owl,.xml,.jsonld,.json"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            {importing ? (
              <>
                <Loader2 size={22} className="animate-spin text-brand-500" />
                <p className="mt-2 text-sm font-medium text-gray-600">
                  Parsing ontology…
                </p>
              </>
            ) : (
              <>
                <FileCode2 size={22} className="text-gray-400" />
                <p className="mt-2 text-sm font-medium text-gray-700">
                  Drop an ontology file here, or click to browse
                </p>
                <p className="mt-0.5 text-xs text-gray-400">
                  .ttl · .rdf · .owl · .jsonld
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-success-200 bg-success-50 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={18} className="shrink-0 text-success-600" />
              <div className="text-sm">
                <p className="font-semibold text-success-800">
                  {imported.source}
                </p>
                <p className="text-xs text-success-700">
                  {imported.format.toUpperCase()} · {imported.classes.length}{" "}
                  classes · {imported.properties.length} properties
                  {imported.individuals.length > 0 &&
                    ` · ${imported.individuals.length} individuals · ${imported.relationships.length} relationships`}
                  {customGraph
                    ? ` · ${customGraph.mappedCount} artifacts mapped`
                    : ""}
                </p>
              </div>
            </div>
            <button
              onClick={clearImport}
              className="flex items-center gap-1 text-xs font-semibold text-success-700 hover:underline"
            >
              <X size={14} /> Remove
            </button>
          </div>
        )}

        {importError && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Could not import ontology</p>
              <p className="mt-0.5 text-error-600">{importError}</p>
            </div>
          </div>
        )}

        {imported && imported.warnings.length > 0 && (
          <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-700">
            <Info size={18} className="mt-0.5 shrink-0" />
            <div>
              {imported.warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          </div>
        )}

        {imported && !metadata && status !== "ready" && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
            <span className="flex items-center gap-2">
              <Info size={16} className="text-gray-400" />
              Upload &amp; parse a Salesforce metadata bundle to generate the graph
              from this ontology.
            </span>
            <Button
              variant="secondary"
              icon={UploadCloud}
              onClick={() => navigate("/upload")}
            >
              Upload metadata
            </Button>
          </div>
        )}
      </Card>

      {/* ---- Imported ontology's own instance graph ----------------------- */}
      {instanceGraph && instanceGraph.nodes.length > 0 && (
        <Card className="mb-6 overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                <Network size={16} className="text-brand-600" /> Ontology graph
                from{" "}
                <span className="font-mono text-brand-700">
                  {imported?.source}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-gray-500">
                {formatNumber(instanceGraph.nodes.length)} individuals ·{" "}
                {formatNumber(instanceGraph.edges.length)} relationships — the
                full instance graph declared in your file.
              </p>
            </div>
            <Button
              variant="secondary"
              icon={Download}
              onClick={() =>
                downloadJson(
                  {
                    ontology: imported,
                    nodes: instanceGraph.nodes,
                    edges: instanceGraph.edges,
                    stats: instanceGraph.stats,
                  },
                  "ontology_instance_graph.json"
                )
              }
            >
              Export
            </Button>
          </div>
          <div className="h-[620px] w-full bg-gray-50/60">
            <GraphCanvas
              nodes={instanceGraph.nodes}
              edges={instanceGraph.edges}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          </div>
        </Card>
      )}

      {/* ---- Ontology-driven graph result --------------------------------- */}
      {customGraph && (
        <Card className="mb-6 overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                <Network size={16} className="text-brand-600" /> Knowledge graph
                from{" "}
                <span className="font-mono text-brand-700">
                  {imported?.source}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-gray-500">
                {formatNumber(customGraph.nodes.length)} concept nodes ·{" "}
                {formatNumber(customGraph.edges.length)} relationships ·{" "}
                {customGraph.mappedCount} mapped /{" "}
                {customGraph.unmappedCount} unmapped artifacts ·{" "}
                {customGraph.emptyClassCount} empty classes
              </p>
            </div>
            <Button
              variant="secondary"
              icon={Download}
              onClick={() =>
                downloadJson(
                  {
                    ontology: imported,
                    nodes: customGraph.nodes,
                    edges: customGraph.edges,
                    stats: customGraph.stats,
                  },
                  "ontology_knowledge_graph.json"
                )
              }
            >
              Export
            </Button>
          </div>
          <div className="h-[560px] w-full bg-gray-50/60">
            {customGraph.nodes.length ? (
              <GraphCanvas
                nodes={customGraph.nodes}
                edges={customGraph.edges}
                selectedId={selectedId}
                onSelect={setSelectedId}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-400">
                No concept nodes were produced from this ontology.
              </div>
            )}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        {/* Schema diagram */}
        <Card className="relative overflow-hidden p-0">
          <div className="border-b border-gray-100 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
              <Workflow size={16} className="text-brand-600" /> Schema map
              {usingImported && (
                <Badge tone="success" className="ml-1">
                  Imported
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-gray-500">
              Hover a label or relationship to highlight its connections.
            </p>
          </div>
          <div className="bg-gray-50/60">
            {viewClasses.length === 0 ? (
              <div className="flex h-[520px] items-center justify-center text-sm text-gray-400">
                The imported ontology declares no classes to display.
              </div>
            ) : (
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="h-[520px] w-full"
                onMouseLeave={() => {
                  setActiveType(null);
                  setActiveEdge(null);
                }}
              >
                <defs>
                  <marker
                    id="onto-arrow"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6.5"
                    markerHeight="6.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 9 5 L 0 9 z" fill="#64748b" />
                  </marker>
                </defs>

                {/* Relationship edges */}
                {viewLinks.map((link) => {
                  const a = positions[link.from];
                  const b = positions[link.to];
                  const fromClass = classById.get(link.from);
                  const toClass = classById.get(link.to);
                  if (!a || !b || !fromClass || !toClass) return null;
                  const active = isLinkActive(link);
                  const ra = fromClass.radius + 6;
                  const rb = toClass.radius + 10;
                  const dx = b.x - a.x;
                  const dy = b.y - a.y;
                  const len = Math.sqrt(dx * dx + dy * dy) || 1;
                  const ux = dx / len;
                  const uy = dy / len;
                  const sx = a.x + ux * ra;
                  const sy = a.y + uy * ra;
                  const tx = b.x - ux * rb;
                  const ty = b.y - uy * rb;
                  const selfLoop = link.from === link.to;
                  let path: string;
                  let mx: number;
                  let my: number;
                  if (selfLoop) {
                    const r = fromClass.radius;
                    path = `M ${a.x - r * 0.6} ${a.y - r} C ${a.x - r * 2.4} ${
                      a.y - r * 3
                    }, ${a.x + r * 2.4} ${a.y - r * 3}, ${a.x + r * 0.6} ${
                      a.y - r
                    }`;
                    mx = a.x;
                    my = a.y - r * 2.4;
                  } else {
                    const bow = Math.min(46, len * 0.16);
                    const cx = (sx + tx) / 2 - uy * bow;
                    const cy = (sy + ty) / 2 + ux * bow;
                    path = `M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`;
                    mx = 0.25 * sx + 0.5 * cx + 0.25 * tx;
                    my = 0.25 * sy + 0.5 * cy + 0.25 * ty;
                  }
                  return (
                    <g
                      key={link.key}
                      opacity={anyFocus ? (active ? 1 : 0.08) : 0.85}
                      className="cursor-pointer"
                      onMouseEnter={() => {
                        setActiveEdge(link.id);
                        setActiveType(null);
                      }}
                    >
                      <path
                        d={path}
                        fill="none"
                        stroke={link.color}
                        strokeWidth={active ? 2.4 : 1.6}
                        strokeDasharray={link.dashed ? "5 5" : undefined}
                        markerEnd="url(#onto-arrow)"
                      />
                      {active && (
                        <g>
                          <rect
                            x={mx - (link.label.length * 3 + 8)}
                            y={my - 16}
                            width={link.label.length * 6 + 16}
                            height={15}
                            rx={7.5}
                            fill="#ffffff"
                            stroke={link.color}
                            strokeWidth={0.75}
                          />
                          <text
                            x={mx}
                            y={my - 5}
                            textAnchor="middle"
                            fontSize={9}
                            fontWeight={700}
                            fill="#334155"
                            className="select-none"
                          >
                            {link.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {/* Class bubbles */}
                {viewClasses.map((c) => {
                  const p = positions[c.id];
                  if (!p) return null;
                  const active = isTypeActive(c.id);
                  return (
                    <g
                      key={c.id}
                      transform={`translate(${p.x},${p.y})`}
                      opacity={anyFocus ? (active ? 1 : 0.18) : 1}
                      className="cursor-pointer"
                      onMouseEnter={() => {
                        setActiveType(c.id);
                        setActiveEdge(null);
                      }}
                    >
                      <circle
                        r={c.radius + 6}
                        fill={c.color}
                        stroke={activeType === c.id ? "#0f172a" : c.ring}
                        strokeWidth={activeType === c.id ? 3 : 1.5}
                      />
                      <text
                        textAnchor="middle"
                        dy={c.radius + 22}
                        fontSize={12}
                        fontWeight={700}
                        fill="#0f172a"
                        stroke="#f8fafc"
                        strokeWidth={3.5}
                        paintOrder="stroke"
                        className="select-none"
                      >
                        {truncate(c.label, 18)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>

          {/* Derivation legend (built-in ontology only) */}
          {!usingImported && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-gray-100 px-4 py-3">
              <span className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                Edge source
              </span>
              {DERIVATION_STYLE_LIST.map((d) => (
                <span
                  key={d.id}
                  className="flex items-center gap-1.5 text-xs text-gray-600"
                >
                  <svg width="22" height="6" className="shrink-0">
                    <line
                      x1="0"
                      y1="3"
                      x2="22"
                      y2="3"
                      stroke={d.color}
                      strokeWidth="2"
                      strokeDasharray={d.dashed ? "4 3" : undefined}
                    />
                  </svg>
                  {d.label}
                </span>
              ))}
            </div>
          )}
        </Card>

        {/* Class / node-label catalogue */}
        <Card className="flex flex-col p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
            <Boxes size={16} className="text-brand-600" />{" "}
            {usingImported ? "Ontology classes" : "Node labels"}
          </div>
          <p className="mt-0.5 text-xs text-gray-500">
            {usingImported
              ? "Classes declared in the imported ontology."
              : "The typed entities extracted from the metadata."}
          </p>
          <div className="mt-3 flex max-h-[440px] flex-col gap-1.5 overflow-y-auto">
            {viewClasses.map((c) => (
              <button
                key={c.id}
                onMouseEnter={() => {
                  setActiveType(c.id);
                  setActiveEdge(null);
                }}
                onMouseLeave={() => setActiveType(null)}
                className={cn(
                  "flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors",
                  activeType === c.id
                    ? "border-gray-300 bg-gray-50"
                    : "border-gray-100 hover:bg-gray-50"
                )}
              >
                <span
                  className="inline-block h-4 w-4 shrink-0 rounded-full ring-1"
                  style={{ background: c.color, borderColor: c.ring }}
                />
                <span className="truncate text-sm font-medium text-gray-800">
                  {c.label}
                </span>
                {c.sublabel && c.sublabel !== c.label && (
                  <span className="ml-auto truncate text-xs text-gray-400">
                    {c.sublabel}
                  </span>
                )}
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Relationship type table */}
      <Card className="mt-4 overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-3 text-sm font-semibold text-gray-800">
          <GitBranch size={16} className="text-brand-600" />{" "}
          {usingImported ? "Object properties" : "Relationship types"}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                <th className="px-4 py-2.5">Relationship</th>
                <th className="px-4 py-2.5">From</th>
                <th className="px-4 py-2.5">To</th>
                <th className="px-4 py-2.5">Source</th>
                <th className="px-4 py-2.5 text-right">
                  {usingImported ? "Type" : "Base confidence"}
                </th>
              </tr>
            </thead>
            <tbody>
              {viewLinks.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-center text-sm text-gray-400"
                  >
                    The imported ontology declares no object properties between
                    classes.
                  </td>
                </tr>
              )}
              {viewLinks.map((link) => {
                const fromClass = classById.get(link.from);
                const toClass = classById.get(link.to);
                return (
                  <tr
                    key={link.key}
                    onMouseEnter={() => {
                      setActiveEdge(link.id);
                      setActiveType(null);
                    }}
                    onMouseLeave={() => setActiveEdge(null)}
                    className={cn(
                      "border-b border-gray-50 transition-colors",
                      activeEdge === link.id
                        ? "bg-gray-50"
                        : "hover:bg-gray-50/60"
                    )}
                  >
                    <td className="px-4 py-2.5">
                      <span className="font-mono text-xs font-semibold text-brand-700">
                        {link.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {fromClass && <ClassChip cls={fromClass} />}
                    </td>
                    <td className="px-4 py-2.5">
                      {toClass && <ClassChip cls={toClass} />}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-1.5 text-xs text-gray-600">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ background: link.color }}
                        />
                        {link.sourceLabel}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span className="text-xs font-semibold text-gray-700">
                        {usingImported
                          ? "object"
                          : `${Math.round(link.confidence * 100)}%`}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mt-4 flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
        <Info size={18} className="mt-0.5 shrink-0 text-gray-400" />
        {usingImported ? (
          <p>
            This view reflects your imported ontology{" "}
            <span className="font-mono">{imported?.source}</span>. The knowledge
            graph above is built by mapping Salesforce artifacts onto these
            classes and connecting them with the ontology's object properties.
            Remove the import to return to the built-in Salesforce ontology.
          </p>
        ) : (
          <p>
            This ontology is the single source of truth shared by the graph
            builder, the viewer legend, and the inspector. Structural and
            explicit links come straight from the metadata; rule-inferred and LLM
            links are scored against the base confidence shown above and merged
            into <span className="font-semibold">hybrid</span> links when both
            agree.
          </p>
        )}
      </div>
        </>
      )}
    </AppLayout>
  );
}

function ClassChip({ cls }: { cls: ViewClass }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700">
      <span
        className="inline-block h-2.5 w-2.5 rounded-full"
        style={{ background: cls.color }}
      />
      {cls.label}
    </span>
  );
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

// ---- Generated Ontology panel -------------------------------------------------

function GeneratedOntologyPanel({
  ontologyGraph,
  ontologyTTL,
  onUploadClick,
}: {
  ontologyGraph: OntologyGraph | null;
  ontologyTTL: string | null;
  onUploadClick: () => void;
}) {
  const [ttlExpanded, setTtlExpanded] = useState(false);

  if (!ontologyGraph || !ontologyTTL) {
    return (
      <Card className="p-12">
        <div className="flex flex-col items-center justify-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-50 text-gray-400 ring-1 ring-gray-200">
            <Database size={26} />
          </div>
          <h3 className="mt-4 text-base font-semibold text-gray-900">
            No generated ontology yet
          </h3>
          <p className="mt-1 max-w-sm text-sm text-gray-500">
            Upload a Salesforce metadata bundle. The ec: ontology is generated
            automatically from the Canonical IR after Stage 2.
          </p>
          <Button className="mt-5" icon={UploadCloud} onClick={onUploadClick}>
            Upload metadata
          </Button>
        </div>
      </Card>
    );
  }

  const { metadata, stats } = ontologyGraph;
  const ttlLines = ontologyTTL.split("\n");
  const isLong = ttlLines.length > 80;
  const displayedTTL = ttlExpanded
    ? ontologyTTL
    : ttlLines.slice(0, 80).join("\n") + (isLong ? "\n\n# … (truncated)" : "");

  return (
    <div className="space-y-4">
      {/* Stats row */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: "Triples", value: formatNumber(stats.tripleCount) },
          { label: "Subjects", value: formatNumber(stats.subjectCount) },
          { label: "Vendor", value: metadata.vendor },
          { label: "Ontology version", value: metadata.ontologyVersion },
        ].map(({ label, value }) => (
          <Card key={label} className="p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {label}
            </div>
            <div className="mt-1 text-xl font-bold text-gray-900">{value}</div>
          </Card>
        ))}
      </div>

      {/* Source summary */}
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
              Source
            </div>
            <div className="mt-1 font-mono text-sm text-gray-900">
              {metadata.sourceSystem}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
              Generated at
            </div>
            <div className="mt-1 text-sm text-gray-700">
              {new Date(metadata.generatedAt).toLocaleString()}
            </div>
          </div>
          <Button
            icon={Download}
            variant="secondary"
            onClick={() =>
              downloadText(ontologyTTL, "metafore-salesforce-ontology.ttl", "text/turtle")
            }
          >
            Download .ttl
          </Button>
        </div>
      </Card>

      {/* Turtle preview */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <span className="text-sm font-semibold text-gray-800">
            Turtle preview — metafore-salesforce-ontology.ttl
          </span>
          <Button
            variant="secondary"
            icon={Download}
            onClick={() =>
              downloadText(ontologyTTL, "metafore-salesforce-ontology.ttl", "text/turtle")
            }
          >
            Download
          </Button>
        </div>
        <pre className={cn(
          "overflow-x-auto overflow-y-auto bg-gray-950 p-5 text-[11px] leading-relaxed text-gray-300",
          !ttlExpanded && "max-h-[440px]"
        )}>
          <code>{displayedTTL}</code>
        </pre>
        {isLong && (
          <button
            onClick={() => setTtlExpanded((v) => !v)}
            className="flex w-full items-center justify-center gap-1.5 border-t border-gray-800 bg-gray-900 py-2.5 text-xs font-medium text-gray-400 hover:text-gray-200 transition-colors"
          >
            {ttlExpanded ? (
              <><ChevronUp size={14} /> Collapse</>
            ) : (
              <><ChevronDown size={14} /> Show full Turtle ({formatNumber(ttlLines.length)} lines)</>
            )}
          </button>
        )}
      </Card>
    </div>
  );
}
