/**
 * GraphStore — a backend-agnostic graph-persistence interface.
 *
 * Adapters implement this so the rest of the app (the /api/graph endpoints and
 * the GraphRAG layer) never depends on FalkorDB- or Memgraph-specific code.
 * Adding a backend means writing one adapter — the Salesforce → KnowledgeGraph
 * pipeline is untouched.
 *
 *   Salesforce Metadata Parser
 *         ↓
 *   Deterministic Knowledge Graph Builder
 *         ↓
 *   KnowledgeGraph JSON
 *         ↓
 *   GraphStore (this interface)  ← FalkorGraphStore | MemgraphGraphStore
 *         ↓
 *   Cypher Query API → GraphRAG API → Metafore UI
 *
 * Every adapter exposes:
 *   get backend(): string                              // "falkordb" | "memgraph"
 *   isConfigured(): boolean
 *   status(): GraphStoreStatus
 *   listGraphs(): Promise<StoredGraph[]>
 *   pushGraph(name, { nodes, edges, stats }): Promise<PushResult>
 *   queryGraph(name, cypher): Promise<QueryResult>
 *   deleteGraph(name): Promise<{ deleted: string }>
 *
 * @typedef {Object} GraphStoreStatus
 * @property {boolean} configured
 * @property {string}  backend
 * @property {string|null} host
 * @property {string}  port
 * @property {string} [browserUrl]   URL of the backend's visual browser, if any.
 *
 * @typedef {Object} StoredGraph
 * @property {string} name
 * @property {number} nodeCount
 * @property {number} edgeCount
 *
 * @typedef {Object} QueryResult
 * @property {string[]} header
 * @property {Record<string, unknown>[]} data
 * @property {unknown} metadata
 */

import { FalkorGraphStore } from "./falkor-store.js";
import { MemgraphGraphStore } from "./memgraph-store.js";

/** Known backends. Add a string here + an adapter to support a new store. */
export const GRAPH_BACKENDS = ["falkordb", "memgraph"];

/** Cache one adapter instance per backend (each owns a pooled connection). */
const _instances = new Map();

/** The default backend, from GRAPH_BACKEND (falls back to falkordb). */
export function defaultBackend() {
  const b = String(process.env.GRAPH_BACKEND || "falkordb").toLowerCase();
  return GRAPH_BACKENDS.includes(b) ? b : "falkordb";
}

/**
 * Resolve which backend a request targets, in priority order:
 *   ?backend=  →  body.backend  →  X-Graph-Backend header  →  GRAPH_BACKEND env.
 * This lets the UI A/B-test FalkorDB vs Memgraph per request, no restart needed.
 */
export function resolveBackend(req) {
  const raw =
    req?.query?.backend ||
    req?.body?.backend ||
    (typeof req?.get === "function" ? req.get("x-graph-backend") : "") ||
    "";
  const b = String(raw).toLowerCase();
  return GRAPH_BACKENDS.includes(b) ? b : defaultBackend();
}

/** Get (and memoize) the adapter for a backend name. */
export function getGraphStore(backend = defaultBackend()) {
  const name = GRAPH_BACKENDS.includes(backend) ? backend : defaultBackend();
  if (_instances.has(name)) return _instances.get(name);
  const store =
    name === "memgraph" ? new MemgraphGraphStore() : new FalkorGraphStore();
  _instances.set(name, store);
  return store;
}

/** Status for every known backend — used by the UI's backend picker. */
export function allBackendStatuses() {
  return GRAPH_BACKENDS.map((b) => getGraphStore(b).status());
}
