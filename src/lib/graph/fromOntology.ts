/**
 * Stage 8 — Convert OntologyGraph triples → KnowledgeGraph (visual).
 *
 * Mapping (per spec §Phase-8):
 *   ec:Entity    → Object node
 *   ec:Field     → Field node
 *   ec:Process   → Flow node
 *   ec:CodeAsset → ApexClass node
 *   ec:Role      → Profile (roleType=profile) | PermissionSet (else)
 *
 * Edges:
 *   ec:belongsToEntity  → HAS_FIELD   (entity → field)
 *   ec:Relationship subjects → REFERENCES (sourceEntity → targetEntity)
 *   ec:triggerEntity    → OPERATES_ON (process → entity)
 *   ec:grantedTo        → GRANTS_ACCESS (role → entity via ec:targetEntity)
 *
 * The ontology graph is the authoritative second source alongside the existing
 * rules-built graph. The visual KnowledgeGraph stays identical in shape so the
 * existing GraphCanvas component renders it without changes.
 */

import type { OntologyGraph, OntologyTriple } from "../ontology/types";
import type {
  KnowledgeGraph,
  GraphNode,
  GraphEdge,
  NodeTypeId,
  EdgeTypeId,
  Derivation,
} from "./types";

const BUILDER_VERSION = "ontology-1.0";

// ---- Triple index helpers -----------------------------------------------------

type TripleIndex = Map<string, OntologyTriple[]>;

function indexBy(
  triples: OntologyTriple[],
  key: keyof OntologyTriple
): TripleIndex {
  const map = new Map<string, OntologyTriple[]>();
  for (const t of triples) {
    const k = t[key] as string;
    const existing = map.get(k);
    if (existing) existing.push(t);
    else map.set(k, [t]);
  }
  return map;
}

function firstValue(
  triples: OntologyTriple[],
  predicate: string
): string | undefined {
  return triples.find((t) => t.predicate === predicate)?.object;
}

function allValues(
  triples: OntologyTriple[],
  predicate: string
): string[] {
  return triples.filter((t) => t.predicate === predicate).map((t) => t.object);
}

// ---- ec: type → KG node type --------------------------------------------------

const EC_TYPE_TO_NODE_TYPE: Record<string, NodeTypeId> = {
  "ec:Entity":    "Object",
  "ec:Field":     "Field",
  "ec:Process":   "Flow",
  "ec:CodeAsset": "ApexClass",
};

function ecTypeToNodeType(
  ecType: string,
  roleType?: string
): NodeTypeId | null {
  if (ecType === "ec:Role") {
    return roleType === "profile" ? "Profile" : "PermissionSet";
  }
  return EC_TYPE_TO_NODE_TYPE[ecType] ?? null;
}

// ---- Main converter -----------------------------------------------------------

/**
 * Build a KnowledgeGraph from an OntologyGraph.
 *
 * The resulting graph can be passed directly to the GraphCanvas component.
 * Default source remains the metadata-built graph; this is the alternate view.
 */
export function fromOntologyGraph(ontologyGraph: OntologyGraph): KnowledgeGraph {
  const triples = ontologyGraph.triples;

  // Index by subject so we can look up all predicates for a given subject.
  const bySubject: TripleIndex = indexBy(triples, "subject");

  // Track all typed subjects we've emitted as nodes so edge builders can
  // validate both endpoints exist.
  const nodeIds = new Set<string>();
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  // Used for edge id de-duplication.
  const edgeSeen = new Set<string>();

  // ---- Step 1: emit nodes from ec: type triples --------------------------------

  const typeTriples = triples.filter((t) => t.predicate === "rdf:type");

  for (const typeTri of typeTriples) {
    const subject = typeTri.subject;
    const subjectTriples = bySubject.get(subject) ?? [];

    const ecType = typeTri.object;
    const roleType = firstValue(subjectTriples, "ec:roleType");
    const nodeType = ecTypeToNodeType(ecType, roleType);
    if (!nodeType) continue;

    const label =
      firstValue(subjectTriples, "rdfs:label") ??
      firstValue(subjectTriples, "ec:apiName") ??
      subject;

    const apiName = firstValue(subjectTriples, "ec:apiName") ?? subject;
    const dataType = firstValue(subjectTriples, "ec:dataType");
    const assetType = firstValue(subjectTriples, "ec:assetType");

    nodes.push({
      id: subject,
      type: nodeType,
      label,
      properties: {
        apiName,
        sourceVendor: firstValue(subjectTriples, "ec:sourceVendor"),
        ...(dataType && { dataType }),
        ...(assetType && { assetType }),
        ...(roleType && { roleType }),
        source: "ontology",
      },
    });

    nodeIds.add(subject);
  }

  // ---- Step 2: HAS_FIELD edges (ec:Field → ec:belongsToEntity → ec:Entity) ----

  for (const t of triples) {
    if (t.predicate !== "ec:belongsToEntity") continue;
    const fieldSubj = t.subject;   // Field subject
    const entityObj = t.object;    // Entity subject (object of the triple)
    if (!nodeIds.has(fieldSubj) || !nodeIds.has(entityObj)) continue;

    const edgeId = `HAS_FIELD:${entityObj}→${fieldSubj}`;
    if (edgeSeen.has(edgeId)) continue;
    edgeSeen.add(edgeId);

    edges.push(makeEdge(edgeId, entityObj, fieldSubj, "HAS_FIELD", "structural", 1));
  }

  // ---- Step 3: REFERENCES edges from ec:Relationship subjects -----------------

  const relTypeTriples = typeTriples.filter((t) => t.object === "ec:Relationship");
  for (const relTri of relTypeTriples) {
    const relSubj = relTri.subject;
    const subjectTriples = bySubject.get(relSubj) ?? [];

    const src = firstValue(subjectTriples, "ec:sourceEntity");
    const tgt = firstValue(subjectTriples, "ec:targetEntity");
    if (!src || !tgt) continue;
    if (!nodeIds.has(src) || !nodeIds.has(tgt)) continue;

    const confidenceStr = subjectTriples.find(
      (t) => t.predicate === "ec:confidence"
    )?.object;
    const confidence = confidenceStr ? parseFloat(confidenceStr) : 1;
    const derivation = (firstValue(subjectTriples, "ec:derivation") ?? "explicit") as Derivation;

    const edgeId = `REFERENCES:${src}→${tgt}`;
    if (edgeSeen.has(edgeId)) {
      continue;
    }
    edgeSeen.add(edgeId);

    edges.push(makeEdge(edgeId, src, tgt, "REFERENCES", derivation, confidence));
  }

  // ---- Step 4: OPERATES_ON edges (ec:Process → ec:triggerEntity → ec:Entity) --

  const processTypeTriples = typeTriples.filter((t) => t.object === "ec:Process");
  for (const procTri of processTypeTriples) {
    const procSubj = procTri.subject;
    const subjectTriples = bySubject.get(procSubj) ?? [];

    const triggerEntities = allValues(subjectTriples, "ec:triggerEntity");
    for (const tgt of triggerEntities) {
      if (!nodeIds.has(tgt)) continue;
      const edgeId = `OPERATES_ON:${procSubj}→${tgt}`;
      if (edgeSeen.has(edgeId)) continue;
      edgeSeen.add(edgeId);
      edges.push(makeEdge(edgeId, procSubj, tgt, "OPERATES_ON", "explicit", 1));
    }
  }

  // ---- Step 5: GRANTS_ACCESS edges (ec:Permission grantedTo role + targetEntity) --

  const permTypeTriples = typeTriples.filter((t) => t.object === "ec:Permission");
  for (const permTri of permTypeTriples) {
    const permSubj = permTri.subject;
    const subjectTriples = bySubject.get(permSubj) ?? [];

    const roleSubj = firstValue(subjectTriples, "ec:grantedTo");
    const entitySubj = firstValue(subjectTriples, "ec:targetEntity");
    if (!roleSubj || !entitySubj) continue;
    if (!nodeIds.has(roleSubj) || !nodeIds.has(entitySubj)) continue;

    const edgeId = `GRANTS_ACCESS:${roleSubj}→${entitySubj}`;
    if (edgeSeen.has(edgeId)) continue;
    edgeSeen.add(edgeId);
    edges.push(makeEdge(edgeId, roleSubj, entitySubj, "GRANTS_ACCESS", "explicit", 1));
  }

  // ---- Step 6: stats -----------------------------------------------------------

  const nodesByType = {} as Record<NodeTypeId, number>;
  const edgesByType = {} as Record<EdgeTypeId, number>;

  const nodeTypeIds: NodeTypeId[] = [
    "Object", "Field", "RecordType", "Flow", "ApexClass", "PermissionSet", "Profile",
  ];
  const edgeTypeIds: EdgeTypeId[] = [
    "HAS_FIELD", "REFERENCES", "RECORD_TYPE_OF", "AUTOMATES", "OPERATES_ON",
    "GRANTS_ACCESS", "BUSINESS_RELATED",
  ];
  for (const t of nodeTypeIds) nodesByType[t] = 0;
  for (const t of edgeTypeIds) edgesByType[t] = 0;

  for (const n of nodes) nodesByType[n.type] = (nodesByType[n.type] ?? 0) + 1;
  for (const e of edges) edgesByType[e.type] = (edgesByType[e.type] ?? 0) + 1;

  const totalConfidence = edges.reduce((sum, e) => sum + e.confidence, 0);
  const avgConfidence = edges.length > 0 ? totalConfidence / edges.length : 0;

  return {
    nodes,
    edges,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      nodesByType,
      edgesByType,
      inferredEdgeCount: edges.filter((e) => e.derivation === "inferred").length,
      llmEdgeCount: 0,
      hybridEdgeCount: 0,
      avgConfidence,
      enriched: false,
      generatedAt: ontologyGraph.metadata.generatedAt,
      builderVersion: BUILDER_VERSION,
    },
  };
}

// ---- Utility ------------------------------------------------------------------

function makeEdge(
  id: string,
  source: string,
  target: string,
  type: EdgeTypeId,
  derivation: Derivation,
  confidence: number
): GraphEdge {
  return {
    id,
    type,
    source,
    target,
    caption: type,
    derivation,
    confidence,
  };
}
