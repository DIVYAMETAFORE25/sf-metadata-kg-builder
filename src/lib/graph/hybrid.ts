/**
 * Hybrid merge — blends LLM-proposed relationships into the rule-built graph.
 *
 * The deterministic rule engine (builder.ts) produces the base graph. This
 * module overlays the language model's business-logic relationships on top.
 *
 * === Invariants (do not break) ===
 *
 * 1. EXPLICIT / STRUCTURAL EDGES ARE PROTECTED.
 *    If an LLM suggestion agrees with an edge whose derivation is "explicit" or
 *    "structural", the edge's confidence stays at its original rule-determined
 *    value (typically 1.0). It is promoted to "hybrid" for provenance tracking,
 *    but the metadata fact is never downgraded.  This protects Lookup /
 *    MasterDetail relationships (confidence 1, derivation "explicit") from being
 *    overwritten by a model that might assign a lower score.
 *
 * 2. NEW LLM EDGES ARE CAPPED.
 *    Edges the rules did not find are added as derivation "llm" and capped at
 *    LLM_CONFIDENCE_CAP (0.9).  They can never outrank a confirmed metadata edge.
 *
 * 3. LLM CAN ONLY CREATE CERTAIN EDGE TYPES.
 *    Only AUTOMATES, OPERATES_ON, and BUSINESS_RELATED edges may be proposed.
 *    HAS_FIELD and REFERENCES (structural / metadata edges) are off-limits.
 *
 * 4. RATIONALE IS PRESERVED.
 *    Every LLM or hybrid edge carries the model's rationale string so the UI
 *    can surface "why did the model suggest this?" to the operator.
 *
 * 5. RULE EDGES NOT MENTIONED BY LLM ARE UNCHANGED.
 *    Graceful fallback — enrichment is purely additive, never destructive.
 */

import { EDGE_TYPES } from "./ontology";
import { computeStats } from "./builder";
import type { EdgeTypeId, GraphEdge, KnowledgeGraph } from "./types";

export interface LlmRelationship {
  from: string;
  to: string;
  type: string;
  confidence: number;
  rationale?: string;
}

/** Two independent signals agreeing: 1 - (1-a)(1-b). */
function noisyOr(a: number, b: number): number {
  return 1 - (1 - a) * (1 - b);
}

/**
 * Maximum confidence a purely LLM-proposed edge may receive.
 * Ensures no unverified model suggestion can equal or outrank an explicit
 * metadata edge (confidence 1.0).
 */
const LLM_CONFIDENCE_CAP = 0.9;

/**
 * Edge types that the LLM is permitted to propose.
 * HAS_FIELD and REFERENCES are excluded — these are determined by the metadata
 * and must never be created or modified solely by a language model.
 */
const LLM_EDGE_TYPES: EdgeTypeId[] = [
  "AUTOMATES",
  "OPERATES_ON",
  "BUSINESS_RELATED",
];

export function mergeLlmRelationships(
  base: KnowledgeGraph,
  relationships: LlmRelationship[]
): KnowledgeGraph {
  const nodeIds = new Set(base.nodes.map((n) => n.id));
  const edgeById = new Map<string, GraphEdge>();
  // Clone edges so the base graph stays immutable.
  for (const e of base.edges) edgeById.set(e.id, { ...e });

  for (const rel of relationships) {
    const type = rel.type as EdgeTypeId;
    if (!LLM_EDGE_TYPES.includes(type)) continue;
    if (!nodeIds.has(rel.from) || !nodeIds.has(rel.to)) continue;
    if (rel.from === rel.to) continue;

    const id = `${rel.from}|${type}|${rel.to}`;
    const llmConfidence = Math.max(0, Math.min(1, rel.confidence));
    const existing = edgeById.get(id);

    if (existing) {
      const ruleConfidence = existing.confidence;
      // Explicit metadata facts are already certain; agreement keeps them at 1.
      // Invariant 1: explicit/structural edges keep their original confidence.
      const blended =
        existing.derivation === "explicit" || existing.derivation === "structural"
          ? existing.confidence
          : Number(Math.min(0.99, noisyOr(ruleConfidence, llmConfidence)).toFixed(2));
      edgeById.set(id, {
        ...existing,
        derivation: "hybrid",
        ruleConfidence,
        llmConfidence,
        confidence: blended,
        rationale: rel.rationale,
      });
    } else {
      const def = EDGE_TYPES[type];
      edgeById.set(id, {
        id,
        type,
        source: rel.from,
        target: rel.to,
        caption: def.label,
        derivation: "llm",
        // Invariant 2: new LLM edges are capped at LLM_CONFIDENCE_CAP.
        confidence: Number(Math.min(LLM_CONFIDENCE_CAP, llmConfidence).toFixed(2)),
        llmConfidence,
        rationale: rel.rationale,
      });
    }
  }

  const edges = Array.from(edgeById.values());
  return {
    nodes: base.nodes,
    edges,
    stats: computeStats(base.nodes, edges),
  };
}
