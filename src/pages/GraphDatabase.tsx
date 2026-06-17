import { useCallback, useEffect, useState } from "react";
import {
  Database,
  Trash2,
  Play,
  RefreshCw,
  MessageSquare,
  Code2,
  Loader2,
  AlertCircle,
  CheckCircle,
  ChevronRight,
  ChevronDown,
  ServerCrash,
  ExternalLink,
} from "lucide-react";
import AppLayout, { PageHeader } from "@/components/layout/AppLayout";
import { Badge, Button, Card, StatTile } from "@/components/ui";
import { cn, formatNumber } from "@/lib/utils";
import { confidenceBand, confidencePct, DERIVATION_LABELS } from "@/lib/glossary";
import { DERIVATION_STYLES } from "@/lib/graph";
import {
  getFalkorDBStatus,
  listStoredGraphs,
  runCypherQuery,
  askGraphRAG,
  deleteStoredGraph,
  type FalkorDBStatus,
  type StoredGraph,
  type QueryResult,
  type GraphRAGResult,
  type GraphBackend,
} from "@/lib/falkordb/client";

const BACKENDS: { id: GraphBackend; label: string }[] = [
  { id: "falkordb", label: "FalkorDB" },
  { id: "memgraph", label: "Memgraph" },
];

// ---------------------------------------------------------------------------
// Sample Cypher queries for the quick-pick panel
// ---------------------------------------------------------------------------
const SAMPLE_QUERIES = [
  {
    label: "All objects",
    cypher: "MATCH (o:Object) RETURN o.label AS label, o.apiName AS apiName LIMIT 25",
  },
  {
    label: "Object fields",
    cypher:
      "MATCH (o:Object)-[:HAS_FIELD]->(f:Field)\nRETURN o.label AS object, f.label AS field, f.type AS fieldType\nLIMIT 50",
  },
  {
    label: "Lookup references",
    cypher:
      "MATCH (f:Field)-[:REFERENCES]->(o:Object)\nRETURN f.apiName AS field, o.label AS referencesTo\nLIMIT 30",
  },
  {
    label: "Flows by object",
    cypher:
      "MATCH (fl:Flow)-[:AUTOMATES]->(o:Object)\nRETURN fl.label AS flow, o.label AS object, fl.processType AS type",
  },
  {
    label: "Permission coverage",
    cypher:
      "MATCH (ps)-[:GRANTS_ACCESS]->(o:Object)\nWHERE ps:PermissionSet OR ps:Profile\nRETURN labels(ps)[0] AS kind, ps.label AS name, count(o) AS objectCount\nORDER BY objectCount DESC",
  },
  {
    label: "High-confidence edges",
    cypher:
      "MATCH (a)-[r]->(b)\nWHERE r.confidence >= 0.9\nRETURN type(r) AS rel, a.label AS from, b.label AS to, r.confidence AS confidence\nLIMIT 30",
  },
  {
    label: "Apex → Object connections",
    cypher:
      "MATCH (c:ApexClass)-[:OPERATES_ON]->(o:Object)\nRETURN c.label AS class, o.label AS object ORDER BY class",
  },
];

// ---------------------------------------------------------------------------
// Query results table — styled to match the Relationships page: confidence
// pills, derivation dots, mono relationship captions, and an expandable
// node-detail cell so whole-node results read clearly. Columns are arbitrary
// Cypher projections, so each cell is formatted by column name + value type.
// ---------------------------------------------------------------------------

type ColKind = "confidence" | "derivation" | "reltype" | "default";

function classifyColumn(name: string): ColKind {
  const n = name.toLowerCase();
  if (n === "confidence" || n === "conf") return "confidence";
  if (n === "derivation" || n === "source" || n === "status") return "derivation";
  if (["rel", "type", "reltype", "relationship", "relationshiptype"].includes(n))
    return "reltype";
  return "default";
}

/** Unified colour + label for a derivation value (edge styles or node status). */
function derivationStyle(value: string): { color: string; label: string } {
  const key = String(value ?? "").toLowerCase();
  const edge = DERIVATION_STYLES[key as keyof typeof DERIVATION_STYLES];
  if (edge) return { color: edge.color, label: edge.label };
  const node = DERIVATION_LABELS[value as keyof typeof DERIVATION_LABELS];
  if (node) return { color: node.color, label: node.plain };
  return { color: "#94a3b8", label: String(value) };
}

function toScalarString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** A node/relationship object cell — a summary chip that expands to all props. */
function ObjectCell({ value }: { value: Record<string, unknown> }) {
  const [open, setOpen] = useState(false);
  const labels =
    (value._labels as string[] | undefined) ??
    (value._type ? [String(value._type)] : []);
  const primary =
    value.label ??
    value.name ??
    value.apiName ??
    value.id ??
    value.evidence ??
    value._type ??
    "(item)";
  const entries = Object.entries(value).filter(([k]) => !k.startsWith("_"));

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 py-1 text-left transition-colors hover:border-brand-300 hover:bg-brand-50"
      >
        {labels[0] && (
          <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-gray-500">
            {labels[0]}
          </span>
        )}
        <span className="truncate text-xs font-medium text-gray-800">
          {String(primary)}
        </span>
        <ChevronDown
          size={13}
          className={cn(
            "shrink-0 text-gray-400 transition-transform",
            open && "rotate-180"
          )}
        />
      </button>
      {open && (
        <div className="mt-1.5 space-y-1 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
          {entries.map(([k, v]) => (
            <div key={k} className="flex items-start gap-2">
              <span className="shrink-0 font-mono text-[11px] font-semibold text-gray-400">
                {k}
              </span>
              <span className="break-words text-[11px] text-gray-700">
                {toScalarString(v) || "—"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Cell({
  value,
  kind,
  first,
}: {
  value: unknown;
  kind: ColKind;
  first: boolean;
}) {
  if (value === null || value === undefined)
    return <span className="text-gray-300">—</span>;

  // Confidence → High/Med/Low pill (exact % on hover), like Relationships.
  if (kind === "confidence" && typeof value === "number") {
    const band = confidenceBand(value);
    return (
      <span title={confidencePct(value)}>
        <Badge tone={band.tone}>
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ background: band.color }}
          />
          {band.label}
        </Badge>
      </span>
    );
  }

  // Derivation / source / status → coloured dot + plain label.
  if (kind === "derivation" && typeof value === "string") {
    const style = derivationStyle(value);
    return (
      <span className="flex items-center gap-1.5 text-xs text-gray-600">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full"
          style={{ background: style.color }}
        />
        {style.label}
      </span>
    );
  }

  // Relationship type / label → mono brand caption.
  if (kind === "reltype" && typeof value === "string") {
    return (
      <span className="font-mono text-[11px] font-semibold text-brand-700">
        {value}
      </span>
    );
  }

  // Node / relationship object → expandable detail chip.
  if (typeof value === "object" && !Array.isArray(value)) {
    return <ObjectCell value={value as Record<string, unknown>} />;
  }

  // Array of entities → stacked detail chips; array of scalars → chips.
  if (Array.isArray(value)) {
    const allObjects =
      value.length > 0 &&
      value.every((x) => x && typeof x === "object" && !Array.isArray(x));
    if (allObjects) {
      return (
        <div className="flex flex-col gap-1">
          {value.map((item, i) => (
            <ObjectCell key={i} value={item as Record<string, unknown>} />
          ))}
        </div>
      );
    }
    return (
      <span className="flex flex-wrap gap-1">
        {value.map((item, i) => (
          <span
            key={i}
            className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600"
          >
            {toScalarString(item)}
          </span>
        ))}
      </span>
    );
  }

  if (typeof value === "number") {
    return (
      <span className="tabular-nums font-medium text-gray-800">
        {formatNumber(value)}
      </span>
    );
  }

  if (typeof value === "boolean") {
    return (
      <Badge tone={value ? "success" : "gray"}>{value ? "true" : "false"}</Badge>
    );
  }

  // Default string.
  const str = String(value);
  return (
    <span
      className={cn(
        "block max-w-[320px] truncate",
        first ? "font-medium text-gray-800" : "text-gray-700"
      )}
      title={str}
    >
      {str}
    </span>
  );
}

function ResultsTable({ result }: { result: QueryResult }) {
  const cols = result.header ?? [];
  const rows = result.data ?? [];
  const kinds = cols.map(classifyColumn);
  const hasDerivation = kinds.includes("derivation");

  if (!rows.length) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 py-10 text-center">
        <Database size={20} className="mx-auto text-gray-300" />
        <p className="mt-2 text-sm font-medium text-gray-500">
          Query returned 0 rows.
        </p>
      </div>
    );
  }

  return (
    <Card accent className="overflow-hidden p-0">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
              {cols.map((col) => (
                <th key={col} className="px-4 py-2.5">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="border-b border-gray-50 hover:bg-gray-50/60">
                {cols.map((col, ci) => (
                  <td key={col} className="px-4 py-2.5 align-top">
                    <Cell value={row[col]} kind={kinds[ci]} first={ci === 0} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/60 px-4 py-2">
        <span className="text-[11px] text-gray-400">
          {rows.length} row{rows.length !== 1 ? "s" : ""} · {cols.length} column
          {cols.length !== 1 ? "s" : ""}
        </span>
        {hasDerivation && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {["explicit", "structural", "inferred", "llm", "hybrid"].map((d) => {
              const s = derivationStyle(d);
              return (
                <span
                  key={d}
                  className="flex items-center gap-1 text-[11px] text-gray-500"
                >
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ background: s.color }}
                  />
                  {s.label}
                </span>
              );
            })}
          </span>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Stored graph card
// ---------------------------------------------------------------------------
function GraphCard({
  graph,
  active,
  backend,
  onSelect,
  onDelete,
}: {
  graph: StoredGraph;
  active: boolean;
  backend: GraphBackend;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(`Delete graph "${graph.name}"? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await deleteStoredGraph(graph.name, backend);
      onDelete();
    } catch {
      setDeleting(false);
    }
  };

  return (
    <div
      onClick={onSelect}
      className={cn(
        "group flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3.5 transition-colors",
        active
          ? "border-brand-300 bg-brand-50"
          : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50"
      )}
    >
      <Database
        size={18}
        className={active ? "text-brand-600" : "text-gray-400"}
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm font-semibold",
            active ? "text-brand-900" : "text-gray-800"
          )}
        >
          {graph.name}
        </p>
        <p className="mt-0.5 text-xs text-gray-500">
          {formatNumber(graph.nodeCount)} nodes · {formatNumber(graph.edgeCount)} edges
        </p>
      </div>
      {active && (
        <Badge tone="brand">
          <ChevronRight size={11} /> active
        </Badge>
      )}
      <button
        onClick={handleDelete}
        disabled={deleting}
        title="Delete graph"
        className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-gray-300 transition-colors hover:bg-error-50 hover:text-error-600 disabled:opacity-40"
      >
        {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
type QueryTab = "cypher" | "graphrag";

export default function GraphDatabase() {
  // Active graph backend (FalkorDB or Memgraph) — switchable per request.
  const [backend, setBackend] = useState<GraphBackend>("falkordb");

  // Graph-store status
  const [status, setStatus] = useState<FalkorDBStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  // Stored graphs list
  const [graphs, setGraphs] = useState<StoredGraph[]>([]);
  const [graphsLoading, setGraphsLoading] = useState(false);
  const [activeGraph, setActiveGraph] = useState<string | null>(null);

  // Query state
  const [tab, setTab] = useState<QueryTab>("cypher");
  const [cypher, setCypher] = useState(SAMPLE_QUERIES[0].cypher);
  const [question, setQuestion] = useState("");
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [ragResult, setRagResult] = useState<GraphRAGResult | null>(null);

  // Load status whenever the selected backend changes.
  useEffect(() => {
    setStatusLoading(true);
    setQueryResult(null);
    setRagResult(null);
    setQueryError(null);
    setActiveGraph(null);
    getFalkorDBStatus(backend)
      .then(setStatus)
      .catch(() =>
        setStatus({ configured: false, backend, host: null, port: "" })
      )
      .finally(() => setStatusLoading(false));
  }, [backend]);

  // Load graph list when status is confirmed configured.
  const loadGraphs = useCallback(async () => {
    setGraphsLoading(true);
    try {
      const list = await listStoredGraphs(backend);
      setGraphs(list);
      if (list.length && !activeGraph) setActiveGraph(list[0].name);
    } catch {
      setGraphs([]);
    } finally {
      setGraphsLoading(false);
    }
  }, [activeGraph, backend]);

  useEffect(() => {
    if (status?.configured) loadGraphs();
  }, [status, loadGraphs]);

  const runCypher = async () => {
    if (!activeGraph || !cypher.trim()) return;
    setQueryLoading(true);
    setQueryError(null);
    setQueryResult(null);
    try {
      const result = await runCypherQuery(activeGraph, cypher.trim(), backend);
      setQueryResult(result);
    } catch (e) {
      setQueryError((e as Error).message);
    } finally {
      setQueryLoading(false);
    }
  };

  const runGraphRAG = async () => {
    if (!activeGraph || !question.trim()) return;
    setQueryLoading(true);
    setQueryError(null);
    setRagResult(null);
    try {
      const result = await askGraphRAG(activeGraph, question.trim(), backend);
      setRagResult(result);
    } catch (e) {
      setQueryError((e as Error).message);
    } finally {
      setQueryLoading(false);
    }
  };

  // Segmented backend picker — shared across all render branches.
  const backendToggle = (
    <div className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1">
      {BACKENDS.map((b) => {
        const cfg = status?.backends?.find((s) => s.backend === b.id);
        const isActive = backend === b.id;
        return (
          <button
            key={b.id}
            onClick={() => setBackend(b.id)}
            title={
              cfg && !cfg.configured
                ? `${b.label} is not configured on the server`
                : `Use ${b.label}`
            }
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
              isActive
                ? "bg-white text-gray-900 shadow-xs ring-1 ring-gray-200"
                : "text-gray-500 hover:text-gray-700"
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                cfg?.configured ? "bg-green-500" : "bg-gray-300"
              )}
            />
            {b.label}
          </button>
        );
      })}
    </div>
  );

  const browserUrl = status?.browserUrl ?? "http://localhost:3000";
  const browserLabel = backend === "memgraph" ? "Memgraph Lab" : "FalkorDB Browser";

  // ---------------------------------------------------------------------------
  // Render: loading / not configured
  // ---------------------------------------------------------------------------
  if (statusLoading) {
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Graph Store"
          title="Graph Database"
          description="Persist knowledge graphs and query them with Cypher or natural language."
          actions={backendToggle}
        />
        <div className="flex items-center justify-center py-20">
          <Loader2 size={24} className="animate-spin text-gray-300" />
        </div>
      </AppLayout>
    );
  }

  if (!status?.configured) {
    const isMem = backend === "memgraph";
    const startCmd = isMem
      ? "docker run -p 7687:7687 memgraph/memgraph-mage"
      : "docker run -p 6379:6379 -p 3000:3000 falkordb/falkordb";
    const envCmd = isMem
      ? "MEMGRAPH_HOST=localhost\nMEMGRAPH_PORT=7687"
      : "FALKORDB_HOST=localhost\nFALKORDB_PORT=6379";
    const label = isMem ? "Memgraph" : "FalkorDB";
    return (
      <AppLayout>
        <PageHeader
          eyebrow="Graph Store"
          title="Graph Database"
          description="Persist knowledge graphs and query them with Cypher or natural language."
          actions={backendToggle}
        />
        <div className="mx-auto max-w-xl space-y-5">
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 px-8 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-gray-400 shadow-sm ring-1 ring-gray-200">
              <ServerCrash size={22} />
            </div>
            <h3 className="mt-4 text-base font-semibold text-gray-900">{label} not configured</h3>
            <p className="mt-1 text-sm text-gray-500">
              Follow the two steps below to enable graph persistence and visualization.
            </p>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white divide-y divide-gray-100">
            <div className="px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">1</span>
                <p className="font-semibold text-gray-800">Start {label}</p>
              </div>
              <pre className="mt-2 rounded-lg bg-gray-950 px-4 py-3 text-xs text-green-400 overflow-x-auto">
                {startCmd}
              </pre>
              <p className="mt-1.5 text-xs text-gray-400">
                Or use <code className="font-mono">docker compose up</code>
                {isMem ? " --profile memgraph" : ""} — both backends are in the compose file.
              </p>
            </div>
            <div className="px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">2</span>
                <p className="font-semibold text-gray-800">Add to <code className="font-mono text-sm">.env</code> and restart API</p>
              </div>
              <pre className="mt-2 rounded-lg bg-gray-950 px-4 py-3 text-xs text-green-400 overflow-x-auto">
                {envCmd}
              </pre>
              <p className="mt-1.5 text-xs text-gray-400">
                Then restart with <code className="font-mono">npm run dev:all</code> or restart the
                API container.
              </p>
            </div>
          </div>
        </div>
      </AppLayout>
    );
  }

  // ---------------------------------------------------------------------------
  // Render: main UI
  // ---------------------------------------------------------------------------
  const totalNodes = graphs.reduce((s, g) => s + g.nodeCount, 0);
  const totalEdges = graphs.reduce((s, g) => s + g.edgeCount, 0);

  return (
    <AppLayout>
      <PageHeader
        eyebrow={`Graph Store · ${backend === "memgraph" ? "Memgraph" : "FalkorDB"}`}
        title="Graph Database"
        description={`Connected to ${backend === "memgraph" ? "Memgraph" : "FalkorDB"} at ${status.host}:${status.port} — persisted knowledge graphs ready for Cypher + GraphRAG queries.`}
        actions={
          <>
            {backendToggle}
            <Badge tone="success">
              <CheckCircle size={12} /> Connected · {status.host}:{status.port}
            </Badge>
            <a
              href={browserUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50"
            >
              <ExternalLink size={14} />
              {browserLabel}
            </a>
            <Button
              variant="secondary"
              icon={graphsLoading ? undefined : RefreshCw}
              onClick={loadGraphs}
              disabled={graphsLoading}
            >
              {graphsLoading ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Loading…
                </>
              ) : (
                "Refresh"
              )}
            </Button>
          </>
        }
      />

      {/* Stats row */}
      <div className="mb-6 grid grid-cols-3 gap-4">
        <StatTile
          code="GRAPHS"
          value={graphs.length}
          label="Stored graphs"
          icon={Database}
          highlight
        />
        <StatTile
          code="NODES"
          value={formatNumber(totalNodes)}
          label="Total nodes"
          caption="Across all graphs"
        />
        <StatTile
          code="EDGES"
          value={formatNumber(totalEdges)}
          label="Total edges"
          caption="Across all graphs"
        />
      </div>

      {/* Visual browser callout */}
      <div className="mb-5 flex items-start gap-4 rounded-xl border border-brand-200 bg-brand-50 px-5 py-4">
        <Database size={20} className="mt-0.5 shrink-0 text-brand-600" />
        <div className="flex-1">
          <p className="font-semibold text-brand-900">
            Visualize graphs in {browserLabel}
          </p>
          <p className="mt-0.5 text-sm text-brand-700">
            {backend === "memgraph" ? "Memgraph Lab" : "FalkorDB"} ships with a
            built-in graph browser at <strong>{browserUrl.replace(/^https?:\/\//, "")}</strong>.
            {backend === "memgraph"
              ? " It quick-connects to the Memgraph instance — "
              : " Connect with host "}
            {backend === "memgraph" ? null : (
              <>
                <code className="rounded bg-brand-100 px-1 font-mono text-xs">{status.host}</code>,
                port{" "}
                <code className="rounded bg-brand-100 px-1 font-mono text-xs">{status.port}</code>,
                then{" "}
              </>
            )}
            select a graph and run{" "}
            <code className="rounded bg-brand-100 px-1 font-mono text-xs">
              MATCH (n) RETURN n LIMIT 100
            </code>{" "}
            to see the full interactive visualization with force-layout, node
            colors, and relationship arrows.
          </p>
        </div>
        <a
          href={browserUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex shrink-0 items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800"
        >
          <ExternalLink size={14} /> Open Browser
        </a>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_1fr]">
        {/* Left: graph list */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700">Stored Graphs</h2>
            <span className="text-xs text-gray-400">{graphs.length} total</span>
          </div>

          {graphs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center">
              <Database size={22} className="mx-auto text-gray-300" />
              <p className="mt-2 text-sm font-medium text-gray-500">No graphs yet</p>
              <p className="mt-1 text-xs text-gray-400">
                Open the Knowledge Graph page and click "Save to Graph DB".
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {graphs.map((g) => (
                <GraphCard
                  key={g.name}
                  graph={g}
                  active={activeGraph === g.name}
                  backend={backend}
                  onSelect={() => {
                    setActiveGraph(g.name);
                    setQueryResult(null);
                    setRagResult(null);
                    setQueryError(null);
                  }}
                  onDelete={() => {
                    setGraphs((prev) => prev.filter((x) => x.name !== g.name));
                    if (activeGraph === g.name) {
                      const next = graphs.find((x) => x.name !== g.name);
                      setActiveGraph(next?.name ?? null);
                    }
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right: query panel */}
        <div className="space-y-4">
          {!activeGraph ? (
            <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-gray-200 bg-gray-50">
              <p className="text-sm text-gray-400">Select a graph to query it.</p>
            </div>
          ) : (
            <>
              {/* Tab bar */}
              <div className="flex items-center gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1">
                <button
                  onClick={() => setTab("cypher")}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
                    tab === "cypher"
                      ? "bg-white text-gray-900 shadow-xs ring-1 ring-gray-200"
                      : "text-gray-500 hover:text-gray-700"
                  )}
                >
                  <Code2 size={15} />
                  Cypher Query
                </button>
                <button
                  onClick={() => setTab("graphrag")}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
                    tab === "graphrag"
                      ? "bg-white text-gray-900 shadow-xs ring-1 ring-gray-200"
                      : "text-gray-500 hover:text-gray-700"
                  )}
                >
                  <MessageSquare size={15} />
                  GraphRAG
                </button>
              </div>

              {/* Cypher tab */}
              {tab === "cypher" && (
                <Card className="p-4 space-y-3">
                  {/* Sample picker */}
                  <div className="flex flex-wrap gap-1.5">
                    {SAMPLE_QUERIES.map((s) => (
                      <button
                        key={s.label}
                        onClick={() => setCypher(s.cypher)}
                        className="rounded-full border border-gray-200 bg-white px-2.5 py-0.5 text-xs text-gray-600 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    value={cypher}
                    onChange={(e) => setCypher(e.target.value)}
                    rows={5}
                    spellCheck={false}
                    className="w-full rounded-xl border border-gray-300 bg-gray-950 px-4 py-3 font-mono text-sm text-green-400 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100 resize-y"
                    placeholder="MATCH (n) RETURN n LIMIT 10"
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                        e.preventDefault();
                        runCypher();
                      }
                    }}
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-400">
                      Active graph:{" "}
                      <span className="font-semibold text-gray-600">{activeGraph}</span>
                      {" · "}Ctrl+Enter to run
                    </span>
                    <Button
                      icon={queryLoading ? undefined : Play}
                      onClick={runCypher}
                      disabled={queryLoading || !cypher.trim()}
                    >
                      {queryLoading ? (
                        <>
                          <Loader2 size={14} className="animate-spin" /> Running…
                        </>
                      ) : (
                        "Run Query"
                      )}
                    </Button>
                  </div>
                </Card>
              )}

              {/* GraphRAG tab */}
              {tab === "graphrag" && (
                <Card className="p-4 space-y-3">
                  <div className="rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-700">
                    <p className="font-semibold">Ask in plain English — get Cypher + results</p>
                    <p className="mt-0.5 text-brand-600">
                      The LLM translates your question into an OpenCypher query and runs it against{" "}
                      <span className="font-semibold">{activeGraph}</span>. Requires an LLM key in .env.
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <input
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="Which Apex classes operate on the Account object?"
                      className="flex-1 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          runGraphRAG();
                        }
                      }}
                    />
                    <Button
                      icon={queryLoading ? undefined : MessageSquare}
                      onClick={runGraphRAG}
                      disabled={queryLoading || !question.trim()}
                    >
                      {queryLoading ? (
                        <>
                          <Loader2 size={14} className="animate-spin" /> Thinking…
                        </>
                      ) : (
                        "Ask"
                      )}
                    </Button>
                  </div>

                  {/* Show generated Cypher */}
                  {ragResult?.cypher && (
                    <div>
                      <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                        Generated Cypher
                      </div>
                      <pre className="rounded-xl bg-gray-950 px-4 py-3 font-mono text-xs text-green-400 overflow-x-auto">
                        {ragResult.cypher}
                      </pre>
                    </div>
                  )}
                </Card>
              )}

              {/* Error */}
              {queryError && (
                <div className="flex items-start gap-3 rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <p>{queryError}</p>
                </div>
              )}

              {/* Results */}
              {(queryResult || ragResult) && !queryError && (
                <div className="space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                    Query Results
                  </div>
                  <ResultsTable result={(ragResult ?? queryResult)!} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
