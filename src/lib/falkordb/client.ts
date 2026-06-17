/**
 * Frontend API client for graph persistence.
 *
 * All calls go through the Express API (/api/graph/*) which owns the actual
 * graph-store connection via a pluggable backend adapter (FalkorDB or
 * Memgraph). The frontend never talks to a graph database directly.
 *
 * Every call takes an optional `backend` so the UI can A/B-test FalkorDB vs
 * Memgraph per request. Omit it to use the server's default (GRAPH_BACKEND).
 */

import type { KnowledgeGraph } from "@/lib/graph/types";

const API = "/api";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GraphBackend = "falkordb" | "memgraph";

export interface BackendStatus {
  configured: boolean;
  backend: GraphBackend;
  host: string | null;
  port: string;
  /** URL of this backend's visual browser (FalkorDB Browser / Memgraph Lab). */
  browserUrl?: string;
}

export interface FalkorDBStatus extends BackendStatus {
  /** The server's default backend (from GRAPH_BACKEND). */
  defaultBackend?: GraphBackend;
  /** Status of every backend the server knows about (for the picker). */
  backends?: BackendStatus[];
}

export interface StoredGraph {
  name: string;
  nodeCount: number;
  edgeCount: number;
}

export interface PushResult {
  graphName: string;
  nodeCount: number;
  edgeCount: number;
  pushedAt: string;
  backend?: GraphBackend;
}

export interface QueryResult {
  header: string[];
  data: Record<string, unknown>[];
  metadata: Record<string, unknown>;
}

export interface GraphRAGResult extends QueryResult {
  question: string;
  cypher: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Append ?backend=… to a path when a backend is specified. */
function withBackend(path: string, backend?: GraphBackend): string {
  return backend ? `${path}${path.includes("?") ? "&" : "?"}backend=${backend}` : path;
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------

/** Check whether a graph backend is configured on the server. */
export async function getFalkorDBStatus(
  backend?: GraphBackend
): Promise<FalkorDBStatus> {
  const res = await fetch(withBackend(`${API}/graph/status`, backend));
  if (!res.ok) throw new Error(`Status check failed: ${res.status}`);
  return res.json();
}

/** List all graphs stored in the selected backend. */
export async function listStoredGraphs(
  backend?: GraphBackend
): Promise<StoredGraph[]> {
  const res = await fetch(withBackend(`${API}/graph/list`, backend));
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `List failed: ${res.status}`);
  }
  const data = await res.json();
  return data.graphs ?? [];
}

/**
 * Push (upsert) the given KnowledgeGraph under `graphName`.
 * If a graph with that name already exists it will be replaced.
 */
export async function pushGraphToFalkorDB(
  graphName: string,
  kg: Pick<KnowledgeGraph, "nodes" | "edges" | "stats">,
  backend?: GraphBackend
): Promise<PushResult> {
  const res = await fetch(`${API}/graph/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      graphName,
      nodes: kg.nodes,
      edges: kg.edges,
      stats: kg.stats,
      backend,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Push failed: ${res.status}`);
  }
  return res.json();
}

/** Run an OpenCypher query against a named graph in the selected backend. */
export async function runCypherQuery(
  graphName: string,
  cypher: string,
  backend?: GraphBackend
): Promise<QueryResult> {
  const res = await fetch(`${API}/graph/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ graphName, cypher, backend }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Query failed: ${res.status}`);
  }
  return res.json();
}

/**
 * GraphRAG: translate a natural-language question to Cypher via the LLM,
 * run it against the selected backend, and return the query + results.
 */
export async function askGraphRAG(
  graphName: string,
  question: string,
  backend?: GraphBackend
): Promise<GraphRAGResult> {
  const res = await fetch(`${API}/graph/graphrag`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ graphName, question, backend }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = body.cypher ? ` (generated: ${body.cypher})` : "";
    throw new Error((body.message ?? `GraphRAG failed: ${res.status}`) + detail);
  }
  return res.json();
}

/** Delete a named graph from the selected backend. */
export async function deleteStoredGraph(
  graphName: string,
  backend?: GraphBackend
): Promise<{ deleted: string }> {
  const res = await fetch(
    withBackend(`${API}/graph/${encodeURIComponent(graphName)}`, backend),
    { method: "DELETE" }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Delete failed: ${res.status}`);
  }
  return res.json();
}
