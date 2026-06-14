/**
 * Stage 5 - Claude-powered Knowledge Graph agent.
 *
 * Sends the parsed metadata to a Claude Sonnet model (via the local
 * `/api/kg-agent` proxy that holds the API key) and asks it to produce the full
 * ontology-typed node/edge set. The model's JSON is validated and normalised
 * against the ontology so it stays compatible with the rest of the app, and the
 * deterministic `buildKnowledgeGraph` is used as a fallback when the agent is
 * unavailable or returns something unusable.
 */

import type { ParsedMetadata } from "@/lib/parser";
import { buildKnowledgeGraph, GRAPH_BUILDER_VERSION } from "./builder";
import { EDGE_TYPES, NODE_TYPES } from "./ontology";
import type {
  Derivation,
  EdgeTypeId,
  GraphEdge,
  GraphNode,
  KnowledgeGraph,
  NodeTypeId,
} from "./types";

export const AGENT_VERSION = "claude-sonnet-4-5";

/** Default Sonnet model the agent asks the proxy to use. */
export const DEFAULT_AGENT_MODEL = "claude-sonnet-4-5";

export interface AgentOptions {
  /** Override the Claude model id. Defaults to {@link DEFAULT_AGENT_MODEL}. */
  model?: string;
  /** Proxy endpoint. Defaults to "/api/kg-agent". */
  endpoint?: string;
  /** Abort signal so callers can cancel a slow request. */
  signal?: AbortSignal;
}

export interface AgentResult {
  graph: KnowledgeGraph;
  /** True when the graph came from Claude; false when the fallback was used. */
  usedAgent: boolean;
  /** The Claude model that actually answered, when available. */
  model?: string;
  /** Populated when the agent failed and the deterministic fallback ran. */
  warning?: string;
}

const VALID_NODE_TYPES = new Set<NodeTypeId>(
  Object.keys(NODE_TYPES) as NodeTypeId[]
);
const VALID_EDGE_TYPES = new Set<EdgeTypeId>(
  Object.keys(EDGE_TYPES) as EdgeTypeId[]
);
const VALID_DERIVATIONS = new Set<Derivation>([
  "explicit",
  "structural",
  "inferred",
]);

/**
 * Generate the knowledge graph with the Claude agent, falling back to the
 * deterministic builder if anything goes wrong.
 */
export async function generateGraphWithAgent(
  metadata: ParsedMetadata,
  options: AgentOptions = {}
): Promise<AgentResult> {
  const endpoint = options.endpoint ?? "/api/kg-agent";
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        metadata: trimMetadata(metadata),
        model: options.model ?? DEFAULT_AGENT_MODEL,
      }),
      signal: options.signal,
    });

    if (!res.ok) {
      const detail = await safeError(res);
      throw new Error(detail);
    }

    const payload = (await res.json()) as { text?: string; model?: string };
    const parsed = parseAgentJson(payload.text ?? "");
    const graph = normaliseGraph(parsed, metadata, payload.model);
    return { graph, usedAgent: true, model: payload.model };
  } catch (err) {
    const warning =
      err instanceof DOMException && err.name === "AbortError"
        ? "Agent request cancelled."
        : `Claude agent unavailable (${
            (err as Error).message
          }). Showing deterministic graph instead.`;
    return {
      graph: buildKnowledgeGraph(metadata),
      usedAgent: false,
      warning,
    };
  }
}

/** Strip heavy/irrelevant fields to keep the prompt within token limits. */
function trimMetadata(metadata: ParsedMetadata): unknown {
  return {
    objects: metadata.objects.map((o) => ({
      apiName: o.apiName,
      label: o.label,
      custom: o.custom,
      sharingModel: o.sharingModel,
    })),
    fields: metadata.fields.map((f) => ({
      apiName: f.apiName,
      objectApiName: f.objectApiName,
      label: f.label,
      type: f.type,
      relationshipType: f.relationshipType,
      references: f.references.map((r) => r.referenceTo),
    })),
    recordTypes: metadata.recordTypes.map((r) => ({
      apiName: r.apiName,
      objectApiName: r.objectApiName,
      label: r.label,
    })),
    flows: metadata.flows.map((f) => ({
      apiName: f.apiName,
      label: f.label,
      processType: f.processType,
      triggerObject: f.triggerObject,
    })),
    apexClasses: metadata.apexClasses.map((a) => ({
      apiName: a.apiName,
      logicCategory: a.logicCategory,
      businessKeywords: a.businessKeywords,
      referencedObjects: a.referencedObjects,
    })),
    permissionSets: metadata.permissionSets.map((p) => ({
      apiName: p.apiName,
      label: p.label,
      objectPermissions: p.objectPermissions.map((op) => op.object),
    })),
    profiles: metadata.profiles.map((p) => ({
      apiName: p.apiName,
      objectPermissions: p.objectPermissions.map((op) => op.object),
    })),
  };
}

async function safeError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

/** Extract the JSON object from the model's text, tolerating stray prose/fences. */
function parseAgentJson(text: string): {
  nodes: unknown[];
  edges: unknown[];
} {
  let candidate = text.trim();
  // Strip ```json fences if the model added them despite instructions.
  const fence = candidate.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidate = fence[1].trim();
  // Otherwise slice from the first "{" to the last "}".
  if (!candidate.startsWith("{")) {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start !== -1 && end !== -1) candidate = candidate.slice(start, end + 1);
  }
  const obj = JSON.parse(candidate) as { nodes?: unknown; edges?: unknown };
  return {
    nodes: Array.isArray(obj.nodes) ? obj.nodes : [],
    edges: Array.isArray(obj.edges) ? obj.edges : [],
  };
}

/**
 * Validate and coerce the model output into a well-formed KnowledgeGraph:
 * drop unknown node/edge types, clamp confidence, and discard edges whose
 * endpoints don't resolve to an emitted node.
 */
function normaliseGraph(
  parsed: { nodes: unknown[]; edges: unknown[] },
  metadata: ParsedMetadata,
  model?: string
): KnowledgeGraph {
  const nodes: GraphNode[] = [];
  const seenNodeIds = new Set<string>();

  for (const raw of parsed.nodes) {
    const n = raw as Partial<GraphNode>;
    if (!n || typeof n.id !== "string" || typeof n.type !== "string") continue;
    if (!VALID_NODE_TYPES.has(n.type as NodeTypeId)) continue;
    if (seenNodeIds.has(n.id)) continue;
    seenNodeIds.add(n.id);
    nodes.push({
      id: n.id,
      type: n.type as NodeTypeId,
      label: typeof n.label === "string" && n.label ? n.label : n.id,
      properties:
        n.properties && typeof n.properties === "object" ? n.properties : {},
      sourcePath: typeof n.sourcePath === "string" ? n.sourcePath : undefined,
    });
  }

  // If the model emitted no usable nodes, fall back entirely.
  if (!nodes.length) return buildKnowledgeGraph(metadata);

  const edges: GraphEdge[] = [];
  const seenEdgeIds = new Set<string>();
  for (const raw of parsed.edges) {
    const e = raw as Partial<GraphEdge>;
    if (
      !e ||
      typeof e.type !== "string" ||
      typeof e.source !== "string" ||
      typeof e.target !== "string"
    )
      continue;
    if (!VALID_EDGE_TYPES.has(e.type as EdgeTypeId)) continue;
    if (!seenNodeIds.has(e.source) || !seenNodeIds.has(e.target)) continue;

    const id = `${e.source}|${e.type}|${e.target}`;
    if (seenEdgeIds.has(id)) continue;
    seenEdgeIds.add(id);

    const derivation: Derivation = VALID_DERIVATIONS.has(
      e.derivation as Derivation
    )
      ? (e.derivation as Derivation)
      : "inferred";
    const confidence =
      typeof e.confidence === "number"
        ? Math.max(0, Math.min(1, e.confidence))
        : EDGE_TYPES[e.type as EdgeTypeId].baseConfidence;

    edges.push({
      id,
      type: e.type as EdgeTypeId,
      source: e.source,
      target: e.target,
      caption:
        typeof e.caption === "string" && e.caption
          ? e.caption
          : EDGE_TYPES[e.type as EdgeTypeId].label,
      derivation,
      confidence,
      evidence: typeof e.evidence === "string" ? e.evidence : undefined,
      properties:
        e.properties && typeof e.properties === "object"
          ? e.properties
          : undefined,
    });
  }

  return { nodes, edges, stats: computeStats(nodes, edges, model) };
}

function computeStats(
  nodes: GraphNode[],
  edges: GraphEdge[],
  model?: string
): KnowledgeGraph["stats"] {
  const nodesByType = {} as Record<NodeTypeId, number>;
  const edgesByType = {} as Record<EdgeTypeId, number>;
  let inferredEdgeCount = 0;
  let llmEdgeCount = 0;
  let hybridEdgeCount = 0;
  let confidenceSum = 0;
  for (const n of nodes) nodesByType[n.type] = (nodesByType[n.type] ?? 0) + 1;
  for (const e of edges) {
    edgesByType[e.type] = (edgesByType[e.type] ?? 0) + 1;
    if (e.derivation === "inferred") inferredEdgeCount += 1;
    if (e.derivation === "llm") llmEdgeCount += 1;
    if (e.derivation === "hybrid") hybridEdgeCount += 1;
    confidenceSum += e.confidence ?? 0;
  }
  return {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    nodesByType,
    edgesByType,
    inferredEdgeCount,
    llmEdgeCount,
    hybridEdgeCount,
    avgConfidence: edges.length
      ? Number((confidenceSum / edges.length).toFixed(2))
      : 0,
    enriched: llmEdgeCount > 0 || hybridEdgeCount > 0,
    generatedAt: new Date().toISOString(),
    builderVersion: `${GRAPH_BUILDER_VERSION}+${model ?? AGENT_VERSION}`,
  };
}
