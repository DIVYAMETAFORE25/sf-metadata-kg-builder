/**
 * Ontology-driven knowledge-graph builder.
 *
 * Given a user-supplied ontology (classes + object properties) and the parsed
 * Salesforce metadata, this produces a `KnowledgeGraph` whose schema is the
 * uploaded ontology rather than the built-in Salesforce ontology.
 *
 * Strategy (best-effort, deterministic name/keyword matching):
 *   1. Each ontology class becomes a graph node ("Concept"). Salesforce
 *      objects/flows/apex are matched to the closest class by token overlap and
 *      attached as members (and surfaced in the node properties + inspector).
 *   2. For every ontology object property (domain → range), we emit an edge
 *      between the corresponding class nodes when at least one class has mapped
 *      members — i.e. the relationship is grounded in the metadata.
 *
 * Confidence reflects how strongly the metadata supports the link: it scales
 * with the number of mapped members on each end.
 */

import type { ParsedMetadata } from "@/lib/parser";
import type {
  GraphEdge,
  GraphNode,
  KnowledgeGraph,
  NodeTypeId,
} from "@/lib/graph";
import { buildKnowledgeGraph, type BuildGraphOptions } from "@/lib/graph";
import {
  localName,
  type OntologyIndividual,
  type ParsedOntology,
} from "./types";

/** Tokenise an api/label name into comparable lowercase tokens. */
function tokenize(value: string): string[] {
  return value
    .replace(/__c$/i, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((t) => t.toLowerCase());
}

const STOP = new Set([
  "the",
  "of",
  "a",
  "an",
  "and",
  "to",
  "for",
  "is",
  "has",
  "class",
  "object",
  "entity",
  "thing",
]);

interface MappableArtifact {
  id: string;
  kind: "object" | "flow" | "apexClass";
  name: string;
  tokens: Set<string>;
}

function collectArtifacts(metadata: ParsedMetadata): MappableArtifact[] {
  const out: MappableArtifact[] = [];
  for (const o of metadata.objects) {
    const tokens = new Set<string>(tokenize(o.apiName));
    if (o.label) tokenize(o.label).forEach((t) => tokens.add(t));
    out.push({ id: o.id, kind: "object", name: o.label ?? o.apiName, tokens });
  }
  for (const f of metadata.flows) {
    const tokens = new Set<string>(tokenize(f.apiName));
    if (f.label) tokenize(f.label).forEach((t) => tokens.add(t));
    out.push({ id: f.id, kind: "flow", name: f.label ?? f.apiName, tokens });
  }
  for (const a of metadata.apexClasses) {
    const tokens = new Set<string>(tokenize(a.apiName));
    a.businessKeywords.forEach((k) => tokenize(k).forEach((t) => tokens.add(t)));
    out.push({ id: a.id, kind: "apexClass", name: a.apiName, tokens });
  }
  return out;
}

export interface OntologyBuildResult extends KnowledgeGraph {
  /** Number of metadata artifacts mapped onto at least one class. */
  mappedCount: number;
  /** Number of artifacts that matched no class. */
  unmappedCount: number;
  /** Ontology classes that received no metadata members. */
  emptyClassCount: number;
}

const CLASS_NODE_TYPE: NodeTypeId = "Object";

export function buildGraphFromOntology(
  ontology: ParsedOntology,
  metadata: ParsedMetadata
): OntologyBuildResult {
  const artifacts = collectArtifacts(metadata);

  // Pre-tokenise each ontology class (label + comment + local name).
  const classTokens = new Map<string, Set<string>>();
  for (const c of ontology.classes) {
    const tokens = new Set<string>();
    tokenize(c.label).forEach((t) => tokens.add(t));
    tokenize(localName(c.id)).forEach((t) => tokens.add(t));
    if (c.comment) tokenize(c.comment).forEach((t) => tokens.add(t));
    for (const s of STOP) tokens.delete(s);
    classTokens.set(c.id, tokens);
  }

  // Map each artifact to the best-matching class (highest token overlap).
  const membersByClass = new Map<string, MappableArtifact[]>();
  let mappedCount = 0;
  let unmappedCount = 0;
  for (const art of artifacts) {
    let bestId: string | null = null;
    let bestOverlap = 0;
    for (const c of ontology.classes) {
      const ct = classTokens.get(c.id)!;
      let overlap = 0;
      for (const t of art.tokens) if (ct.has(t)) overlap += 1;
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestId = c.id;
      }
    }
    if (bestId) {
      if (!membersByClass.has(bestId)) membersByClass.set(bestId, []);
      membersByClass.get(bestId)!.push(art);
      mappedCount += 1;
    } else {
      unmappedCount += 1;
    }
  }

  // --- Class nodes --------------------------------------------------------
  const nodes: GraphNode[] = [];
  let emptyClassCount = 0;
  for (const c of ontology.classes) {
    const members = membersByClass.get(c.id) ?? [];
    if (!members.length) emptyClassCount += 1;
    nodes.push({
      id: `class:${c.id}`,
      type: CLASS_NODE_TYPE,
      label: c.label,
      properties: {
        iri: c.id,
        comment: c.comment,
        mappedMembers: members.length,
        members: members.map((m) => `${m.kind}:${m.name}`),
      },
    });
  }

  // --- Edges from object properties --------------------------------------
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  for (const p of ontology.properties) {
    if (p.kind !== "object" || !p.domain || !p.range) continue;
    const domMembers = membersByClass.get(p.domain)?.length ?? 0;
    const rngMembers = membersByClass.get(p.range)?.length ?? 0;
    // Only draw relationships grounded in mapped metadata on at least one end.
    if (domMembers === 0 && rngMembers === 0) continue;
    const source = `class:${p.domain}`;
    const target = `class:${p.range}`;
    const id = `${source}|${p.id}|${target}`;
    if (seen.has(id)) continue;
    seen.add(id);
    // Confidence grows with how well both ends are populated.
    const support = Math.min(domMembers, rngMembers);
    const confidence = Number(
      Math.min(0.95, 0.4 + support * 0.12 + (domMembers + rngMembers) * 0.02).toFixed(2)
    );
    edges.push({
      id,
      type: "BUSINESS_RELATED",
      source,
      target,
      caption: p.label,
      derivation: "inferred",
      confidence,
      evidence: `ontology property "${p.label}" (${domMembers}+${rngMembers} mapped members)`,
    });
  }

  return {
    nodes,
    edges,
    mappedCount,
    unmappedCount,
    emptyClassCount,
    stats: computeOntologyStats(nodes, edges),
  };
}

// ===========================================================================
// Blueprint builder — metadata IS the graph, ontology is the blueprint
// ===========================================================================

export interface OntologyBlueprintResult extends KnowledgeGraph {
  /** How many metadata Object nodes were classified against an ontology class. */
  classifiedCount: number;
  /** How many ontology-shaped relationships were added between metadata nodes. */
  ontologyEdgeCount: number;
  /** Ontology classes that matched at least one metadata object. */
  usedClassCount: number;
}

/**
 * Build the knowledge graph **from the metadata** (objects, fields, flows,
 * apex, security are the nodes — exactly the default builder's output) and use
 * the uploaded ontology purely as a *blueprint*:
 *
 *   1. Each metadata Object node is classified against the closest ontology
 *      class by token overlap; the class label/IRI is attached to the node
 *      (`ontologyClass`) for inspection and downstream use.
 *   2. For every ontology object property (domainClass → rangeClass), we add a
 *      BUSINESS_RELATED edge between metadata Object nodes whose classes match
 *      the property's domain and range — i.e. the blueprint tells us which
 *      objects *should* be related and how.
 *
 * The metadata graph is never replaced; the ontology only annotates and links
 * it.
 */
export function buildGraphWithOntologyBlueprint(
  ontology: ParsedOntology,
  metadata: ParsedMetadata,
  options: BuildGraphOptions = {}
): OntologyBlueprintResult {
  // 1. Start from the real metadata-driven graph.
  const baseGraph = buildKnowledgeGraph(metadata, options);
  const nodes: GraphNode[] = baseGraph.nodes.map((n) => ({ ...n }));
  const edges: GraphEdge[] = [...baseGraph.edges];

  // 2. Pre-tokenise each ontology class for matching.
  const classTokens = new Map<string, Set<string>>();
  const classLabel = new Map<string, string>();
  for (const c of ontology.classes) {
    const tokens = new Set<string>();
    tokenize(c.label).forEach((t) => tokens.add(t));
    tokenize(localName(c.id)).forEach((t) => tokens.add(t));
    if (c.comment) tokenize(c.comment).forEach((t) => tokens.add(t));
    for (const s of STOP) tokens.delete(s);
    classTokens.set(c.id, tokens);
    classLabel.set(c.id, c.label);
  }

  // 3. Classify each metadata Object node against the closest ontology class.
  const objectClass = new Map<string, string>(); // node id -> class IRI
  const usedClasses = new Set<string>();
  let classifiedCount = 0;
  for (const node of nodes) {
    if (node.type !== "Object") continue;
    const apiName = String(node.properties.apiName ?? node.label);
    const artTokens = new Set<string>(tokenize(apiName));
    tokenize(node.label).forEach((t) => artTokens.add(t));

    let bestId: string | null = null;
    let bestOverlap = 0;
    for (const c of ontology.classes) {
      const ct = classTokens.get(c.id)!;
      let overlap = 0;
      for (const t of artTokens) if (ct.has(t)) overlap += 1;
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestId = c.id;
      }
    }
    if (bestId) {
      objectClass.set(node.id, bestId);
      usedClasses.add(bestId);
      classifiedCount += 1;
      node.properties = {
        ...node.properties,
        ontologyClass: classLabel.get(bestId) ?? localName(bestId),
        ontologyClassIri: bestId,
      };
    }
  }

  // 4. Index metadata Object nodes by their assigned ontology class.
  const nodesByClass = new Map<string, string[]>();
  for (const [nodeId, classId] of objectClass) {
    if (!nodesByClass.has(classId)) nodesByClass.set(classId, []);
    nodesByClass.get(classId)!.push(nodeId);
  }

  // 5. For each ontology object property, connect metadata Object nodes whose
  //    classes match the property's domain → range.
  const existing = new Set(edges.map((e) => e.id));
  let ontologyEdgeCount = 0;
  for (const p of ontology.properties) {
    if (p.kind !== "object" || !p.domain || !p.range) continue;
    const domainNodes = nodesByClass.get(p.domain) ?? [];
    const rangeNodes = nodesByClass.get(p.range) ?? [];
    if (!domainNodes.length || !rangeNodes.length) continue;
    for (const src of domainNodes) {
      for (const tgt of rangeNodes) {
        if (src === tgt) continue;
        const id = `${src}|ONTOLOGY:${p.id}|${tgt}`;
        if (existing.has(id)) continue;
        existing.add(id);
        edges.push({
          id,
          type: "BUSINESS_RELATED",
          source: src,
          target: tgt,
          caption: p.label,
          derivation: "inferred",
          confidence: 0.6,
          evidence: `ontology blueprint: ${classLabel.get(p.domain) ?? localName(
            p.domain
          )} —${p.label}→ ${classLabel.get(p.range) ?? localName(p.range)}`,
          properties: { ontologyProperty: p.id, blueprint: true },
        });
        ontologyEdgeCount += 1;
      }
    }
  }

  return {
    nodes,
    edges,
    classifiedCount,
    ontologyEdgeCount,
    usedClassCount: usedClasses.size,
    stats: computeOntologyStats(nodes, edges),
  };
}

function computeOntologyStats(
  nodes: GraphNode[],
  edges: GraphEdge[]
): KnowledgeGraph["stats"] {
  const nodesByType = {} as Record<NodeTypeId, number>;
  for (const n of nodes) nodesByType[n.type] = (nodesByType[n.type] ?? 0) + 1;
  const edgesByType = {} as KnowledgeGraph["stats"]["edgesByType"];
  let confidenceSum = 0;
  let inferredEdgeCount = 0;
  for (const e of edges) {
    edgesByType[e.type] = (edgesByType[e.type] ?? 0) + 1;
    if (e.derivation === "inferred") inferredEdgeCount += 1;
    confidenceSum += e.confidence;
  }
  return {
    nodeCount: nodes.length,
    edgeCount: edges.length,
    nodesByType,
    edgesByType,
    inferredEdgeCount,
    llmEdgeCount: 0,
    hybridEdgeCount: 0,
    avgConfidence: edges.length
      ? Number((confidenceSum / edges.length).toFixed(2))
      : 0,
    enriched: false,
    generatedAt: new Date().toISOString(),
    builderVersion: "ontology-blueprint-1.0.0",
  };
}

// ===========================================================================
// Instance graph (ABox) builder
// ===========================================================================

/**
 * Build a knowledge graph directly from the ontology's *individuals* and the
 * relationships between them. Unlike `buildGraphFromOntology` (which projects
 * Salesforce metadata onto an ontology's schema), this renders instance-heavy
 * ontologies — crosswalks, SKOS concept schemes, reified mappings — as the
 * graph they already describe, with no metadata required.
 */
export function buildOntologyInstanceGraph(
  ontology: ParsedOntology
): KnowledgeGraph {
  const classLabel = new Map<string, string>();
  for (const c of ontology.classes) classLabel.set(c.id, c.label);

  const nodes: GraphNode[] = [];
  const nodeIds = new Set<string>();
  for (const ind of ontology.individuals) {
    const id = `ind:${ind.id}`;
    nodeIds.add(id);
    const typeLabels = ind.types.map((t) => classLabel.get(t) ?? localName(t));
    nodes.push({
      id,
      type: nodeTypeForIndividual(ind),
      label: ind.label,
      properties: {
        iri: ind.id,
        types: typeLabels,
        comment: ind.comment,
      },
    });
  }

  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  for (const rel of ontology.relationships) {
    const source = `ind:${rel.source}`;
    const target = `ind:${rel.target}`;
    // Only keep relationships whose endpoints are real nodes in the graph.
    if (!nodeIds.has(source) || !nodeIds.has(target)) continue;
    const id = `${source}|${rel.predicate}|${target}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const isMatch = /match/i.test(localName(rel.predicate));
    edges.push({
      id,
      type: "BUSINESS_RELATED",
      source,
      target,
      caption: rel.label,
      derivation: isMatch ? "inferred" : "explicit",
      confidence: isMatch ? 0.7 : 0.95,
      evidence: `ontology relationship "${rel.label}"`,
    });
  }

  return {
    nodes,
    edges,
    stats: computeOntologyStats(nodes, edges),
  };
}

/**
 * Pick a node colour bucket for an individual. We reuse the fixed viewer node
 * types purely for their distinct colours, keyed off the individual's IRI
 * namespace / instance type so source, target and mapping nodes are visually
 * separable.
 */
function nodeTypeForIndividual(ind: OntologyIndividual): NodeTypeId {
  const iri = ind.id.toLowerCase();
  const types = ind.types.map((t) => t.toLowerCase());
  const isMapping = types.some((t) => /mapping/.test(t)) || /\bm_|mapping/.test(iri);
  if (isMapping) return "RecordType"; // purple — reified mappings
  if (types.some((t) => /concept/.test(t)) || /sfdc/.test(iri)) return "Object"; // blue — source concepts
  if (/saas/.test(iri)) return "Flow"; // green — target constructs
  return "ApexClass"; // amber — anything else
}
