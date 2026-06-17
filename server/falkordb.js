/**
 * FalkorDB service layer — uses the `falkordb` npm package v4 (CJS module).
 *
 * API: the package exports a Redis-compatible client (`createClient`) plus a
 * `Graph` extension. After connecting, graph commands are on `client.graph`:
 *   - client.graph.QUERY(graphName, cypher)  → { headers, data, metadata }
 *   - client.graph.LIST()                    → string[]
 *   - client.graph.DELETE(graphName)
 *
 * IMPORTANT: parameterized queries (`$var` style) are broken in v4.x.
 * Values are inlined as Cypher literals via `toCypher()` instead.
 *
 * Push strategy:
 *   1. Wipe the graph (MATCH (n) DETACH DELETE n).
 *   2. For each node type, UNWIND an inline list literal to batch-create.
 *   3. For each edge type, UNWIND an inline list to batch MATCH + CREATE.
 */

// falkordb is a CJS module — default export has createClient + Graph.
import pkg from "falkordb";
const { createClient } = pkg;

let _client = null;

export function isFalkorDBConfigured() {
  return Boolean(process.env.FALKORDB_HOST);
}

async function getClient() {
  if (_client) return _client;
  const host = process.env.FALKORDB_HOST || "localhost";
  const port = parseInt(process.env.FALKORDB_PORT || "6379", 10);
  const client = createClient({ socket: { host, port } });
  await client.connect();
  _client = client;
  console.log(`[falkordb] connected to ${host}:${port}`);
  return client;
}

// ---------------------------------------------------------------------------
// Public operations
// ---------------------------------------------------------------------------

export async function listGraphs() {
  const client = await getClient();
  const names = await client.graph.LIST();
  const graphs = await Promise.all(
    names.map(async (name) => {
      try {
        const [nr, er] = await Promise.all([
          client.graph.QUERY(name, "MATCH (n) RETURN count(n) AS c"),
          client.graph.QUERY(name, "MATCH ()-[r]->() RETURN count(r) AS c"),
        ]);
        return {
          name,
          nodeCount: nr.data?.[0]?.[0] ?? 0,
          edgeCount: er.data?.[0]?.[0] ?? 0,
        };
      } catch {
        return { name, nodeCount: 0, edgeCount: 0 };
      }
    })
  );
  return graphs;
}

export async function pushGraph(graphName, { nodes, edges, stats }) {
  const client = await getClient();

  // 1. Wipe the graph.
  try {
    await client.graph.QUERY(graphName, "MATCH (n) DETACH DELETE n");
  } catch {
    // Graph may not exist yet — that's fine.
  }

  // 2. Nodes — group by type so each batch uses the right label.
  const nodesByType = {};
  for (const node of nodes) {
    if (!nodesByType[node.type]) nodesByType[node.type] = [];
    nodesByType[node.type].push(buildNodeProps(node));
  }

  for (const [label, propsArr] of Object.entries(nodesByType)) {
    // Batch in chunks of 200 to stay within FalkorDB's query size limits.
    for (const chunk of chunkArray(propsArr, 200)) {
      const listLiteral = chunk.map(propMap).join(", ");
      await client.graph.QUERY(
        graphName,
        `UNWIND [${listLiteral}] AS p CREATE (n:${label}) SET n = p`
      );
    }
  }

  // 3. Edges — group by type.
  const edgesByType = {};
  for (const edge of edges) {
    if (!edgesByType[edge.type]) edgesByType[edge.type] = [];
    edgesByType[edge.type].push(edge);
  }

  for (const [relType, edgeArr] of Object.entries(edgesByType)) {
    for (const chunk of chunkArray(edgeArr, 200)) {
      const listLiteral = chunk
        .map((e) =>
          propMap({
            src: e.source,
            tgt: e.target,
            confidence: e.confidence ?? 1,
            derivation: e.derivation ?? "structural",
            evidence: e.evidence ?? "",
          })
        )
        .join(", ");
      await client.graph.QUERY(
        graphName,
        `UNWIND [${listLiteral}] AS r
         MATCH (a {id: r.src}), (b {id: r.tgt})
         CREATE (a)-[:${relType} {confidence: r.confidence, derivation: r.derivation, evidence: r.evidence}]->(b)`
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

export async function queryGraph(graphName, cypher) {
  const client = await getClient();
  const result = await client.graph.QUERY(graphName, cypher);
  // Normalize to { header, data } so the frontend table always works.
  const header = result.headers ?? [];
  const rawData = result.data ?? [];
  // Each row is an array; zip with headers to make a plain object.
  const data = rawData.map((row) => {
    if (!Array.isArray(row)) return row;
    const obj = {};
    header.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
  return { header, data, metadata: result.metadata ?? [] };
}

export async function deleteGraph(graphName) {
  const client = await getClient();
  await client.graph.DELETE(graphName);
  return { deleted: graphName };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Flatten a GraphNode into a plain string-keyed object for Cypher inlining. */
function buildNodeProps(node) {
  const props = {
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
    if (Array.isArray(v)) props[k] = v.join(", ");
    else if (typeof v === "object") props[k] = JSON.stringify(v);
    else props[k] = v;
  }
  return props;
}

/**
 * Serialize a plain object to a Cypher map literal, e.g.
 * {id: 'object:Account', custom: false, confidence: 1}
 * All string values are single-quote escaped.
 */
function propMap(obj) {
  const pairs = Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => `${k}: ${toCypher(v)}`);
  return `{${pairs.join(", ")}}`;
}

/** Convert a JS value to a Cypher literal. */
function toCypher(v) {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return v.toString();
  if (typeof v === "number") return Number.isFinite(v) ? v.toString() : "null";
  if (typeof v === "string")
    return `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  if (Array.isArray(v)) return `[${v.map(toCypher).join(", ")}]`;
  return `'${JSON.stringify(v).replace(/'/g, "\\'")}'`;
}

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}
