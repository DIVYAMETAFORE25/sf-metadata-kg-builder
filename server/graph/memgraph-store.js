/**
 * MemgraphGraphStore — the Memgraph adapter.
 *
 * Talks to Memgraph over the Bolt protocol via `neo4j-driver` (Memgraph is
 * Bolt/Cypher compatible). Implements the same GraphStore interface as the
 * FalkorDB adapter, so it is a drop-in alternative — switch with GRAPH_BACKEND
 * or the per-request `backend` selector; nothing in the graph pipeline changes.
 *
 * Named-graph emulation
 * ---------------------
 * FalkorDB hosts many named graphs in one instance. Memgraph (community) is a
 * single graph database, so we emulate named graphs by stamping every node with
 * a `_graph` property and scoping push/delete/list to that value:
 *   - pushGraph(name)  wipes ONLY that namespace, then recreates it.
 *   - listGraphs()     groups node/edge counts by distinct `_graph`.
 *   - deleteGraph(name) removes only that namespace.
 *   - queryGraph()     runs raw Cypher against the whole store. For the common
 *     single-active-graph demo this is enough; load one graph at a time, or add
 *     a `WHERE n._graph = '<name>'` filter to scope a multi-graph query.
 *
 * Unlike FalkorDB v4, Memgraph supports query PARAMETERS, so values are passed
 * as bound params (`$rows`, `$g`) rather than inlined Cypher literals.
 */

import neo4j from "neo4j-driver";

let _driver = null;

function getDriver() {
  if (_driver) return _driver;
  const host = process.env.MEMGRAPH_HOST || "localhost";
  const port = parseInt(process.env.MEMGRAPH_PORT || "7687", 10);
  const user = process.env.MEMGRAPH_USER || "";
  const password = process.env.MEMGRAPH_PASSWORD || "";
  const uri = `bolt://${host}:${port}`;
  _driver = neo4j.driver(
    uri,
    user ? neo4j.auth.basic(user, password) : neo4j.auth.none(),
    // Return JS numbers instead of neo4j.Integer objects (our counts are small).
    { disableLosslessIntegers: true }
  );
  console.log(`[memgraph] driver created for ${uri}`);
  return _driver;
}

/** Run a Cypher statement in a short-lived session. */
async function run(cypher, params = {}) {
  const session = getDriver().session();
  try {
    return await session.run(cypher, params);
  } finally {
    await session.close();
  }
}

export class MemgraphGraphStore {
  get backend() {
    return "memgraph";
  }

  isConfigured() {
    return Boolean(process.env.MEMGRAPH_HOST);
  }

  status() {
    return {
      configured: this.isConfigured(),
      backend: this.backend,
      host: process.env.MEMGRAPH_HOST || null,
      port: process.env.MEMGRAPH_PORT || "7687",
      // Memgraph Lab — defaults to :3001 in docker-compose (FalkorDB owns :3000).
      // Override with MEMGRAPH_LAB_URL if you run Lab on a different port/host.
      browserUrl: process.env.MEMGRAPH_LAB_URL || "http://localhost:3001",
    };
  }

  async listGraphs() {
    const [nodeRes, edgeRes] = await Promise.all([
      run(
        "MATCH (n) WHERE n._graph IS NOT NULL RETURN n._graph AS name, count(n) AS c"
      ),
      run(
        "MATCH (a)-[r]->(b) WHERE a._graph IS NOT NULL RETURN a._graph AS name, count(r) AS c"
      ),
    ]);
    const edgeCounts = {};
    for (const rec of edgeRes.records) {
      edgeCounts[rec.get("name")] = toNum(rec.get("c"));
    }
    return nodeRes.records.map((rec) => {
      const name = rec.get("name");
      return {
        name,
        nodeCount: toNum(rec.get("c")),
        edgeCount: edgeCounts[name] ?? 0,
      };
    });
  }

  async pushGraph(graphName, { nodes, edges, stats }) {
    // 1. Wipe only this namespace (other named graphs stay intact).
    await run("MATCH (n {_graph: $g}) DETACH DELETE n", { g: graphName });

    // 2. Nodes — grouped by label so each CREATE uses the right Memgraph label.
    const nodesByType = {};
    for (const node of nodes) {
      const label = sanitizeLabel(node.type);
      (nodesByType[label] ??= []).push(buildNodeProps(node, graphName));
    }
    for (const [label, rows] of Object.entries(nodesByType)) {
      for (const chunk of chunkArray(rows, 500)) {
        await run(`UNWIND $rows AS p CREATE (n:\`${label}\`) SET n = p`, {
          rows: chunk,
        });
      }
    }

    // 3. Edges — grouped by relationship type; matched within this namespace.
    const edgesByType = {};
    for (const edge of edges) {
      const rel = sanitizeLabel(edge.type);
      (edgesByType[rel] ??= []).push({
        src: edge.source,
        tgt: edge.target,
        confidence: edge.confidence ?? 1,
        derivation: edge.derivation ?? "structural",
        evidence: edge.evidence ?? "",
      });
    }
    for (const [rel, rows] of Object.entries(edgesByType)) {
      for (const chunk of chunkArray(rows, 500)) {
        await run(
          `UNWIND $rows AS r
           MATCH (a {id: r.src, _graph: $g}), (b {id: r.tgt, _graph: $g})
           CREATE (a)-[e:\`${rel}\`]->(b)
           SET e.confidence = r.confidence, e.derivation = r.derivation, e.evidence = r.evidence`,
          { rows: chunk, g: graphName }
        );
      }
    }

    return {
      graphName,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      pushedAt: new Date().toISOString(),
      stats,
    };
  }

  async queryGraph(graphName, cypher) {
    const res = await run(cypher);
    const header = res.records.length
      ? res.records[0].keys.map(String)
      : [];
    const data = res.records.map((rec) => {
      const obj = {};
      for (const key of rec.keys) obj[key] = normalizeValue(rec.get(key));
      return obj;
    });
    return {
      header,
      data,
      metadata: { backend: "memgraph", graphName },
    };
  }

  async deleteGraph(graphName) {
    await run("MATCH (n {_graph: $g}) DETACH DELETE n", { g: graphName });
    return { deleted: graphName };
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Flatten a GraphNode into a primitive-only property bag for Memgraph.
 * Memgraph properties must be primitives or lists of primitives, so arrays are
 * comma-joined and nested objects are JSON-stringified (parity with FalkorDB).
 * The `_graph` property namespaces the node to its named graph.
 */
function buildNodeProps(node, graphName) {
  const props = {
    _graph: graphName,
    id: node.id,
    label: node.label,
    nodeType: node.type,
    sourcePath: node.sourcePath ?? "",
    confidence: node.provenance?.confidence ?? 1,
    derivation: node.provenance?.status ?? "deterministic",
    sourceArtifact: node.provenance?.sourceArtifact ?? node.id,
    nativeKind: node.provenance?.nativeKind ?? node.type,
  };
  for (const [k, v] of Object.entries(node.properties ?? {})) {
    if (v === null || v === undefined) continue;
    if (Array.isArray(v)) {
      props[k] = v
        .map((x) => (typeof x === "object" ? JSON.stringify(x) : x))
        .join(", ");
    } else if (typeof v === "object") {
      props[k] = JSON.stringify(v);
    } else {
      props[k] = v;
    }
  }
  return props;
}

/** Cypher labels/rel-types can't be parameterized — restrict to a safe set. */
function sanitizeLabel(value) {
  const cleaned = String(value || "").replace(/[^A-Za-z0-9_]/g, "_");
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `_${cleaned}`;
}

/** Convert a neo4j-driver value into a plain JSON-friendly value. */
function normalizeValue(v) {
  if (v === null || v === undefined) return null;
  const t = typeof v;
  if (t === "string" || t === "boolean") return v;
  if (t === "number") return v;
  if (neo4j.isInt(v)) return v.toNumber();
  if (Array.isArray(v)) return v.map(normalizeValue);
  // Node / Relationship carry a `.properties` map. Emit the canonical entity
  // shape the frontend expects: flat business props + `_kind` + `_labels`/`_type`.
  if (v && typeof v === "object" && "properties" in v) {
    const out = mapProps(v.properties);
    if ("labels" in v) {
      out._kind = "node";
      out._labels = v.labels;
    } else if ("type" in v) {
      out._kind = "rel";
      out._type = v.type;
    }
    return out;
  }
  if (t === "object") return mapProps(v);
  return v;
}

function mapProps(props) {
  const out = {};
  for (const [k, val] of Object.entries(props ?? {})) out[k] = normalizeValue(val);
  return out;
}

function toNum(v) {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  if (neo4j.isInt(v)) return v.toNumber();
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}
