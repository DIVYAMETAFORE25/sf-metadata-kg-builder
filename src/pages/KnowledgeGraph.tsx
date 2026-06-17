import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Network,
  UploadCloud,
  Download,
  Search,
  X,
  Sparkles,
  RotateCcw,
  Loader2,
  Brain,
  Info,
  Share2,
  Database,
  CheckCircle,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  StatTile,
  InfoTip,
  TechnicalDetail,
  SectionHeading,
  SegmentedControl,
  ErrorNotice,
} from "@/components/ui";
import GraphCanvas from "@/components/graph/GraphCanvas";
import {
  DERIVATION_LABELS,
  DERIVATION_LABEL_LIST,
  confidenceBand,
  confidencePct,
} from "@/lib/glossary";
import { usePipeline } from "@/store/PipelineContext";
import { downloadJson, formatNumber, cn } from "@/lib/utils";
import {
  buildKnowledgeGraph,
  mergeLlmRelationships,
  NODE_TYPE_LIST,
  NODE_TYPES,
  DERIVATION_STYLES,
  DERIVATION_STYLE_LIST,
  type BuildGraphOptions,
  type NodeTypeId,
  type LlmRelationship,
} from "@/lib/graph";
import { buildGraphWithOntologyBlueprint } from "@/lib/ontology-import";
import { enrichGraph, getLlmStatus, type LlmStatus } from "@/lib/llm/client";
import {
  getFalkorDBStatus,
  pushGraphToFalkorDB,
  type GraphBackend,
} from "@/lib/falkordb/client";

const FILTER_OPTIONS: { id: NodeTypeId; key: keyof BuildGraphOptions }[] = [
  { id: "Field", key: "includeFields" },
  { id: "RecordType", key: "includeRecordTypes" },
  { id: "Flow", key: "includeFlows" },
  { id: "ApexClass", key: "includeApex" },
  { id: "PermissionSet", key: "includeSecurity" },
];

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export default function KnowledgeGraph() {
  const navigate = useNavigate();
  const { metadata, status, bundleName, ontology } = usePipeline();
  const [options, setOptions] = useState<BuildGraphOptions>({
    includeFields: false,
    includeRecordTypes: true,
    includeFlows: true,
    includeApex: true,
    includeSecurity: true,
  });
  const [hiddenTypes, setHiddenTypes] = useState<Set<NodeTypeId>>(new Set());
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Graph-store persistence state (FalkorDB or Memgraph).
  const [graphBackend, setGraphBackend] = useState<GraphBackend>("falkordb");
  const [falkorConfigured, setFalkorConfigured] = useState(false);
  const [falkorStatusLoaded, setFalkorStatusLoaded] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [pushSuccess, setPushSuccess] = useState<string | null>(null);
  const [pushError, setPushError] = useState<string | null>(null);
  const [savedGraphName, setSavedGraphName] = useState<string | null>(null);

  // LLM enrichment state.
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);
  const [llmRelationships, setLlmRelationships] = useState<LlmRelationship[]>([]);
  const [enriching, setEnriching] = useState(false);
  const [enrichError, setEnrichError] = useState<string | null>(null);
  const [enrichInfo, setEnrichInfo] = useState<string | null>(null);
  const [egressAck, setEgressAck] = useState(false);

  useEffect(() => {
    getLlmStatus().then(setLlmStatus);
  }, []);

  // Re-check graph-store status whenever the chosen backend changes.
  useEffect(() => {
    setFalkorStatusLoaded(false);
    getFalkorDBStatus(graphBackend)
      .then((s) => {
        setFalkorConfigured(s.configured);
      })
      .catch(() => setFalkorConfigured(false))
      .finally(() => setFalkorStatusLoaded(true));
  }, [graphBackend]);

  // Rule-built base graph. The graph is always built FROM the metadata. When a
  // custom ontology is uploaded it is used only as a *blueprint*: metadata
  // objects are classified against its classes and connected using its object
  // properties — the metadata artifacts remain the nodes.
  const base = useMemo(() => {
    if (!metadata) return null;
    if (ontology) return buildGraphWithOntologyBlueprint(ontology, metadata, options);
    return buildKnowledgeGraph(metadata, options);
  }, [metadata, options, ontology]);

  // Hybrid graph: base graph with LLM relationships merged in (if any).
  const graph = useMemo(() => {
    if (!base) return null;
    if (!llmRelationships.length) return base;
    return mergeLlmRelationships(base, llmRelationships);
  }, [base, llmRelationships]);

  const filtered = useMemo(() => {
    if (!graph) return { nodes: [], edges: [] };
    const q = query.trim().toLowerCase();
    const visibleNodes = graph.nodes.filter((n) => {
      if (hiddenTypes.has(n.type)) return false;
      if (q && !n.label.toLowerCase().includes(q) && !n.id.toLowerCase().includes(q))
        return false;
      return true;
    });
    const ids = new Set(visibleNodes.map((n) => n.id));
    const visibleEdges = graph.edges.filter(
      (e) => ids.has(e.source) && ids.has(e.target)
    );
    return { nodes: visibleNodes, edges: visibleEdges };
  }, [graph, hiddenTypes, query]);

  const selectedNode = useMemo(
    () => graph?.nodes.find((n) => n.id === selectedId) ?? null,
    [graph, selectedId]
  );
  const selectedEdges = useMemo(() => {
    if (!graph || !selectedId) return [];
    return graph.edges.filter(
      (e) => e.source === selectedId || e.target === selectedId
    );
  }, [graph, selectedId]);

  if (status !== "ready" || !metadata || !graph || !base) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Stage 05 · Knowledge Graph"
          title="Knowledge Graph Generator"
          description="Builds typed nodes and relationships from the parsed metadata using ontology rules plus optional LLM enrichment."
        />
        <EmptyState
          icon={Network}
          title="No metadata to graph"
          description="Upload and parse a Salesforce metadata bundle first. The knowledge graph is generated from the Stage 1 parser output."
          action={
            <Button icon={UploadCloud} onClick={() => navigate("/upload")}>
              Upload metadata
            </Button>
          }
        />
      </AppLayout>
    );
  }

  const toggleOption = (key: keyof BuildGraphOptions) =>
    setOptions((o) => ({ ...o, [key]: !o[key] }));

  const toggleHidden = (id: NodeTypeId) =>
    setHiddenTypes((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const runEnrich = async () => {
    if (!metadata || !base) return;
    // Privacy gate: enrichment sends metadata off-machine to the LLM provider.
    if (!egressAck) {
      const provider = llmStatus?.model || "your configured model";
      const ok = window.confirm(
        `Heads up: AI enrichment sends this org's metadata (object / field / flow / Apex names) ` +
          `to ${provider}. Don't do this with confidential company metadata unless it's approved.\n\n` +
          `The rule-built graph already works fully offline. Continue with AI enrichment?`
      );
      if (!ok) return;
      setEgressAck(true);
    }
    setEnriching(true);
    setEnrichError(null);
    setEnrichInfo(null);
    try {
      const result = await enrichGraph(metadata, base);
      setLlmRelationships(result.relationships);
      setEnrichInfo(
        `${result.relationships.length} business relationships from ${result.model}.`
      );
    } catch (e) {
      setEnrichError((e as Error).message);
    } finally {
      setEnriching(false);
    }
  };

  const clearEnrich = () => {
    setLlmRelationships([]);
    setEnrichInfo(null);
    setEnrichError(null);
  };

  const backendLabel = graphBackend === "memgraph" ? "Memgraph" : "FalkorDB";

  const saveToFalkorDB = async () => {
    if (!graph) return;
    const defaultName = (bundleName ?? "sfdc-org")
      .replace(/[^a-zA-Z0-9_-]/g, "-")
      .toLowerCase();
    const name = window.prompt(
      `Graph name in ${backendLabel} (letters, numbers, hyphens):`,
      defaultName
    );
    if (!name?.trim()) return;
    setPushing(true);
    setPushSuccess(null);
    setPushError(null);
    try {
      const result = await pushGraphToFalkorDB(name.trim(), graph, graphBackend);
      setSavedGraphName(result.graphName);
      setPushSuccess(
        `Saved "${result.graphName}" to ${backendLabel} — ${result.nodeCount} nodes, ${result.edgeCount} edges.`
      );
    } catch (e) {
      setPushError((e as Error).message);
    } finally {
      setPushing(false);
    }
  };

  const configured = llmStatus?.llmConfigured ?? false;
  const enriched = graph.stats.enriched;
  const aiLinks = graph.stats.llmEdgeCount + graph.stats.hybridEdgeCount;

  return (
    <AppLayout>
      <PageHeader
        eyebrow="Stage 05 · Knowledge Graph"
        title="Knowledge Graph"
        description={`Hybrid graph from ${
          bundleName ?? "the parsed bundle"
        } — ${
          ontology
            ? `blueprinted by "${ontology.source}"`
            : "ontology rules"
        }${enriched ? " + LLM business logic" : ""}.`}
        actions={
          <>
            <Badge tone={enriched ? "success" : "brand"}>
              <Sparkles size={12} /> Builder v{graph.stats.builderVersion}
            </Badge>
            <SegmentedControl<GraphBackend>
              size="sm"
              options={[
                { value: "falkordb", label: "FalkorDB" },
                { value: "memgraph", label: "Memgraph" },
              ]}
              value={graphBackend}
              onChange={setGraphBackend}
            />
            <Button
              variant="secondary"
              icon={pushing ? undefined : Database}
              onClick={saveToFalkorDB}
              disabled={!falkorConfigured || pushing}
              title={
                falkorConfigured
                  ? `Persist this graph to ${backendLabel} for Cypher querying`
                  : `Set ${graphBackend === "memgraph" ? "MEMGRAPH_HOST" : "FALKORDB_HOST"} in .env and restart to enable`
              }
            >
              {pushing ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Saving…
                </>
              ) : (
                "Save to Graph DB"
              )}
            </Button>
            <Button
              variant="secondary"
              icon={Share2}
              onClick={() => navigate("/ontology")}
            >
              Ontology
            </Button>
            <Button
              variant="secondary"
              icon={Download}
              onClick={() =>
                downloadJson(
                  { nodes: graph.nodes, edges: graph.edges, stats: graph.stats },
                  "knowledge_graph.json"
                )
              }
            >
              Export
            </Button>
            <Button
              icon={enriching ? undefined : Brain}
              onClick={runEnrich}
              disabled={!configured || enriching}
              title={
                configured
                  ? "Enrich the graph with LLM-inferred business relationships"
                  : "Add OPENAI_API_KEY to .env and restart the API to enable this"
              }
            >
              {enriching ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Analyzing…
                </>
              ) : enriched ? (
                "Re-run AI"
              ) : (
                "Enhance with AI"
              )}
            </Button>
          </>
        }
      />

      {/* ── Actionable notices ─────────────────────────────────────────────
          Only blocking / call-to-action states render as full notices. Every
          informational + success state is summarized in the compact status
          strip below, so the wall of banners no longer pushes the graph down. */}

      {/* AI enrichment not configured — actionable CTA. */}
      {!configured && llmStatus && (
        <ErrorNotice
          tone="warning"
          title="AI enrichment is off — showing the rules-only graph"
          message={
            <>
              Add <code className="font-mono text-xs">OPENAI_API_KEY</code> to your{" "}
              <code className="font-mono text-xs">.env</code> file and restart the
              API service to enable LLM business-logic inference.
            </>
          }
        />
      )}

      {/* Graph store not configured — actionable CTA. */}
      {falkorStatusLoaded && !falkorConfigured && (
        <ErrorNotice
          tone="warning"
          title={`${backendLabel} not configured — "Save to Graph DB" is disabled`}
          message={
            <>
              Add{" "}
              <code className="rounded bg-warning-100 px-1 py-0.5 font-mono text-xs">
                {graphBackend === "memgraph" ? "MEMGRAPH_HOST=localhost" : "FALKORDB_HOST=localhost"}
              </code>{" "}
              to your{" "}
              <code className="rounded bg-warning-100 px-1 py-0.5 font-mono text-xs">.env</code>{" "}
              file and restart the API server. {backendLabel} must be running on
              port{" "}
              <code className="rounded bg-warning-100 px-1 py-0.5 font-mono text-xs">
                {graphBackend === "memgraph" ? "7687" : "6379"}
              </code>
              . Quick start:{" "}
              <code className="font-mono text-xs">
                {graphBackend === "memgraph"
                  ? "docker run -p 7687:7687 memgraph/memgraph-mage"
                  : "docker run -p 6379:6379 -p 3000:3000 falkordb/falkordb"}
              </code>
            </>
          }
        />
      )}

      {/* AI enrichment failed — actionable error. */}
      {enrichError && (
        <ErrorNotice title="AI enrichment failed" message={enrichError} />
      )}

      {/* Graph store push failed — actionable error. */}
      {pushError && (
        <ErrorNotice title={`${backendLabel} push failed`} message={pushError} />
      )}

      {/* ── Compact status strip ───────────────────────────────────────────
          Collapses the ontology-blueprint note, the local/privacy reminder and
          the enrich / push success messages into a single row of badges. The
          full success detail (Cypher snippet, links) sits behind a disclosure. */}
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        {ontology && (
          <Badge tone="brand">
            <Share2 size={12} /> Blueprint: {ontology.source} ·{" "}
            {ontology.classes.length} classes
          </Badge>
        )}
        {configured && !enriched && (
          <Badge tone="warning">
            <Info size={12} /> AI off · rule-built graph is fully local
          </Badge>
        )}
        {enrichInfo && !enrichError && (
          <Badge tone="success">
            <Sparkles size={12} /> {enrichInfo}
          </Badge>
        )}
        {pushSuccess && (
          <Badge tone="success">
            <CheckCircle size={12} /> {pushSuccess}
          </Badge>
        )}

        {/* Inline actions that used to live in the success banners. */}
        {enrichInfo && !enrichError && (
          <button
            onClick={clearEnrich}
            className="font-semibold text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline"
          >
            Clear AI links
          </button>
        )}
        {ontology && (
          <button
            onClick={() => navigate("/ontology")}
            className="font-semibold text-gray-500 underline-offset-2 hover:text-gray-700 hover:underline"
          >
            Manage ontology
          </button>
        )}
        {configured && !enriched && (
          <span className="text-gray-400">
            “Enhance with AI” sends metadata to {llmStatus?.model} — keep off for
            confidential metadata unless approved.
          </span>
        )}
      </div>

      {/* Push-success detail (links + Cypher) tucked behind a disclosure. */}
      {pushSuccess && (
        <TechnicalDetail label="query instructions" className="mt-2">
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={graphBackend === "memgraph" ? "http://localhost:3001" : "http://localhost:3000"}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-brand-700 underline-offset-2 hover:underline"
            >
              {graphBackend === "memgraph" ? "Memgraph Lab" : "FalkorDB Browser"}
            </a>
            <button
              onClick={() => navigate("/falkordb")}
              className="font-semibold text-brand-700 underline-offset-2 hover:underline"
            >
              Query in app →
            </button>
          </div>
          {savedGraphName && (
            <p className="mt-2">
              {graphBackend === "memgraph" ? (
                <>Open Memgraph Lab (localhost:3001), then run: </>
              ) : (
                <>Connect to localhost:6379 in FalkorDB Browser, then run: </>
              )}
              <code className="rounded bg-gray-200 px-1">
                {graphBackend === "memgraph"
                  ? `MATCH (n {_graph: '${savedGraphName}'}) RETURN n LIMIT 50`
                  : "MATCH (n) RETURN n LIMIT 50"}
              </code>
              {graphBackend !== "memgraph" && (
                <>
                  {" "}
                  on graph{" "}
                  <code className="rounded bg-gray-200 px-1">{savedGraphName}</code>
                </>
              )}
            </p>
          )}
        </TechnicalDetail>
      )}

      <div className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile
          code="NODES"
          value={formatNumber(filtered.nodes.length)}
          label="Visible nodes"
          caption={`${graph.stats.nodeCount} total`}
          icon={Network}
          highlight
        />
        <StatTile
          code="EDGES"
          value={formatNumber(filtered.edges.length)}
          label="Relationships"
          caption={`${graph.stats.edgeCount} total`}
        />
        <StatTile
          code="CONFIDENCE"
          value={pct(graph.stats.avgConfidence)}
          label="Avg confidence"
          caption="Across all edges"
        />
        <StatTile
          code="AI LINKS"
          value={formatNumber(aiLinks)}
          label="LLM-derived"
          caption={`${graph.stats.hybridEdgeCount} confirmed · ${graph.stats.llmEdgeCount} new`}
        />
      </div>

      {/* Controls */}
      <Card className="mt-5 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search nodes…"
              className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_OPTIONS.map((opt) => {
              const on = options[opt.key] ?? false;
              return (
                <button
                  key={opt.key}
                  onClick={() => toggleOption(opt.key)}
                  className={cn(
                    "rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors",
                    on
                      ? "bg-brand-50 text-brand-700 ring-brand-200"
                      : "bg-white text-gray-500 ring-gray-200 hover:bg-gray-50"
                  )}
                >
                  {on ? "− " : "+ "}
                  {NODE_TYPES[opt.id].plural}
                </button>
              );
            })}
          </div>
        </div>

        {/* Legends tucked behind a disclosure to reclaim vertical space. */}
        <TechnicalDetail label="legend" className="mt-3 border-t border-gray-100 pt-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <SectionHeading
              title="Edge source"
              className="mb-0 mr-1 w-full sm:w-auto"
            />
            {DERIVATION_STYLE_LIST.map((d) => (
              <span key={d.id} className="flex items-center gap-1.5 text-xs text-gray-600">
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

          {/* Node provenance legend (border style = how a node was derived). */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <SectionHeading
              title="Node source"
              tip="A node's border shows how it was derived: solid = directly from Salesforce or human-confirmed; dashed = inferred or AI-suggested."
              className="mb-0 mr-1 w-full sm:w-auto"
            />
            {DERIVATION_LABEL_LIST.map((d) => {
              const dashed = d.status === "inferred" || d.status === "synthesized";
              return (
                <span
                  key={d.status}
                  className="flex items-center gap-1.5 text-xs text-gray-600"
                >
                  <svg width="14" height="14" className="shrink-0">
                    <rect
                      x="1.5"
                      y="1.5"
                      width="11"
                      height="11"
                      rx="3"
                      fill="none"
                      stroke={d.color}
                      strokeWidth="1.5"
                      strokeDasharray={dashed ? "3 2" : undefined}
                    />
                  </svg>
                  {d.plain}
                </span>
              );
            })}
          </div>
        </TechnicalDetail>
      </Card>

      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        {/* Canvas */}
        <Card className="relative overflow-hidden p-0">
          <div className="h-[620px] w-full bg-gray-50/60">
            <GraphCanvas
              nodes={filtered.nodes}
              edges={filtered.edges}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          </div>

          {/* Legend overlay */}
          <div className="absolute left-3 top-3 rounded-xl border border-gray-200 bg-white/95 p-3 shadow-sm backdrop-blur">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-gray-400">
              Node labels
            </div>
            <div className="flex flex-col gap-1.5">
              {NODE_TYPE_LIST.map((t) => {
                const count = graph.stats.nodesByType[t.id] ?? 0;
                if (!count) return null;
                const hidden = hiddenTypes.has(t.id);
                return (
                  <button
                    key={t.id}
                    onClick={() => toggleHidden(t.id)}
                    className={cn(
                      "flex items-center gap-2 text-left text-xs transition-opacity",
                      hidden && "opacity-35"
                    )}
                  >
                    <span
                      className="inline-block h-3 w-3 rounded-full ring-1"
                      style={{ background: t.color, borderColor: t.ring }}
                    />
                    <span className="font-medium text-gray-700">{t.id}</span>
                    <span className="text-gray-400">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="absolute bottom-3 right-3 rounded-lg border border-gray-200 bg-white/90 px-2.5 py-1.5 text-[10px] text-gray-400 shadow-sm">
            Drag nodes · scroll to zoom · drag background to pan
          </div>
        </Card>

        {/* Inspector */}
        <Card className="flex flex-col p-4">
          {selectedNode ? (
            <>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block h-3.5 w-3.5 rounded-full ring-1"
                    style={{
                      background: NODE_TYPES[selectedNode.type].color,
                      borderColor: NODE_TYPES[selectedNode.type].ring,
                    }}
                  />
                  <Badge tone="gray">{selectedNode.type}</Badge>
                </div>
                <button
                  onClick={() => setSelectedId(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X size={16} />
                </button>
              </div>
              <h3 className="mt-3 break-words text-base font-semibold text-gray-900">
                {selectedNode.label}
              </h3>
              <code className="mt-0.5 block break-all text-[11px] text-gray-400">
                {selectedNode.id}
              </code>

              {selectedNode.provenance && (
                <div className="mt-4">
                  <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                    Where this came from
                    <InfoTip text="The origin of this node — which Salesforce artifact it came from, how it was derived, and how confident we are." />
                  </div>
                  {(() => {
                    const p = selectedNode.provenance;
                    const d = DERIVATION_LABELS[p.status];
                    const band = confidenceBand(p.confidence);
                    return (
                      <div className="mt-2 rounded-lg border border-gray-100 bg-gray-50 p-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ background: d.color }}
                          />
                          <span className="text-sm font-semibold text-gray-800">
                            {d.plain}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 text-xs">
                          <span className="text-gray-500">Confidence</span>
                          <Badge tone={band.tone}>{band.label}</Badge>
                          <span className="text-gray-400">
                            {confidencePct(p.confidence)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-snug text-gray-500">
                          {d.tooltip}
                        </p>
                        <TechnicalDetail label="source detail" className="mt-2">
                          <div>sourceArtifact: {p.sourceArtifact}</div>
                          <div>nativeKind: {p.nativeKind}</div>
                          <div>mappedBy: {p.mappedBy}</div>
                          <div>status: {p.status}</div>
                        </TechnicalDetail>
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="mt-4 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                Properties
              </div>
              <dl className="mt-2 space-y-1.5">
                {Object.entries(selectedNode.properties)
                  .filter(([, v]) => v !== undefined && v !== null && v !== "")
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3 text-xs">
                      <dt className="shrink-0 text-gray-500">{k}</dt>
                      <dd className="break-words text-right font-medium text-gray-800">
                        {formatValue(v)}
                      </dd>
                    </div>
                  ))}
              </dl>

              <div className="mt-4 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                Relationships ({selectedEdges.length})
              </div>
              <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
                {selectedEdges.map((e) => {
                  const outgoing = e.source === selectedId;
                  const other = outgoing ? e.target : e.source;
                  const style = DERIVATION_STYLES[e.derivation];
                  return (
                    <div
                      key={e.id}
                      className="rounded-lg border border-gray-100 px-2.5 py-2 transition-colors hover:bg-gray-50/60"
                    >
                      <button
                        onClick={() => setSelectedId(other)}
                        className="flex w-full items-center gap-2 text-left text-xs"
                      >
                        <span className="text-gray-400">{outgoing ? "→" : "←"}</span>
                        <span className="font-mono text-[10px] text-brand-700">
                          {e.caption}
                        </span>
                        <span className="ml-auto truncate text-gray-600">
                          {other.replace(/^[a-z]+:/i, "")}
                        </span>
                      </button>

                      {/* Confidence bar + source */}
                      <div className="mt-1.5 flex items-center gap-2">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ background: style?.color }}
                          title={style?.label}
                        />
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: pct(e.confidence),
                              background: style?.color,
                            }}
                          />
                        </div>
                        <span className="w-9 text-right text-[10px] font-semibold text-gray-500">
                          {pct(e.confidence)}
                        </span>
                      </div>

                      {(e.rationale || e.evidence) && (
                        <p className="mt-1.5 text-[11px] leading-snug text-gray-500">
                          {e.rationale ?? e.evidence}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-gray-400">
                <Network size={20} />
              </div>
              <p className="mt-3 text-sm font-medium text-gray-700">
                Select a node
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Click any node to inspect its properties and scored relationships.
              </p>
              {(query || hiddenTypes.size > 0) && (
                <Button
                  className="mt-4"
                  variant="ghost"
                  icon={RotateCcw}
                  onClick={() => {
                    setQuery("");
                    setHiddenTypes(new Set());
                  }}
                >
                  Reset filters
                </Button>
              )}
            </div>
          )}
        </Card>
      </div>
    </AppLayout>
  );
}

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}
