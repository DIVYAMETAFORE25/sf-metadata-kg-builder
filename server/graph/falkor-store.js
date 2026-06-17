/**
 * FalkorGraphStore — the FalkorDB adapter.
 *
 * Implements the GraphStore interface by delegating to the existing, UNTOUCHED
 * falkordb.js service. This is deliberate: wrapping (not rewriting) keeps the
 * proven FalkorDB path exactly as-is while letting it sit behind the same
 * interface as the new Memgraph adapter.
 */

import {
  isFalkorDBConfigured,
  listGraphs,
  pushGraph,
  queryGraph,
  deleteGraph,
} from "../falkordb.js";

export class FalkorGraphStore {
  get backend() {
    return "falkordb";
  }

  isConfigured() {
    return isFalkorDBConfigured();
  }

  status() {
    return {
      configured: this.isConfigured(),
      backend: this.backend,
      host: process.env.FALKORDB_HOST || null,
      port: process.env.FALKORDB_PORT || "6379",
      // FalkorDB ships its visual browser on :3000 by default.
      browserUrl: "http://localhost:3000",
    };
  }

  listGraphs() {
    return listGraphs();
  }

  pushGraph(name, graph) {
    return pushGraph(name, graph);
  }

  async queryGraph(name, cypher) {
    const res = await queryGraph(name, cypher);
    // FalkorDB returns whole nodes/relationships as nested [key,value] pair
    // arrays. Flatten them to the same canonical entity shape Memgraph emits
    // ({ _kind, _labels/_type, ...props }) so the UI renders both identically.
    return { ...res, data: (res.data ?? []).map(coerceRow) };
  }

  deleteGraph(name) {
    return deleteGraph(name);
  }
}

// ---------------------------------------------------------------------------
// Normalize FalkorDB's raw value shapes into the canonical entity contract.
// ---------------------------------------------------------------------------

/** True for an array of [stringKey, value] pairs (FalkorDB's map encoding). */
function isPairArray(v) {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === "string")
  );
}

function fromPairs(pairs) {
  const out = {};
  for (const [k, val] of pairs) out[k] = coerceFalkorValue(val);
  return out;
}

/** Convert one FalkorDB result value into a clean JSON value / entity. */
function coerceFalkorValue(v) {
  if (isPairArray(v)) {
    const obj = fromPairs(v);
    // A node carries `labels` + `properties`; a relationship carries `type`.
    if (Array.isArray(obj.labels) && "properties" in obj) {
      const props = isPairArray(v.find((p) => p[0] === "properties")?.[1])
        ? fromPairs(v.find((p) => p[0] === "properties")[1])
        : obj.properties ?? {};
      return { _kind: "node", _labels: obj.labels, ...props };
    }
    if (typeof obj.type === "string" && "properties" in obj) {
      const props = isPairArray(v.find((p) => p[0] === "properties")?.[1])
        ? fromPairs(v.find((p) => p[0] === "properties")[1])
        : obj.properties ?? {};
      return { _kind: "rel", _type: obj.type, ...props };
    }
    return obj; // plain Cypher map projection
  }
  if (Array.isArray(v)) return v.map(coerceFalkorValue);
  return v;
}

/** Map a result row object, coercing every cell value. */
function coerceRow(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    return coerceFalkorValue(row);
  }
  const out = {};
  for (const [k, v] of Object.entries(row)) out[k] = coerceFalkorValue(v);
  return out;
}
