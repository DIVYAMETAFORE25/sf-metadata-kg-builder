/**
 * Phase 4 — reconciliation.
 *
 * Builds an INDEPENDENT census straight from the parsed metadata (a separate
 * code path from the graph builder) and reconciles it against the built graph
 * across three dimensions: entities, fields, relationships. This is the non-
 * circular check — it proves the graph faithfully represents the source, rather
 * than just being internally consistent. Pure JS; the hashing/signing is done
 * server-side.
 */
import type { ParsedMetadata } from "@/lib/parser";
import type { KnowledgeGraph } from "@/lib/graph";
import type { DimensionResult, ReconciliationLedger } from "./types";

const SAMPLE = 5;

function dimension(
  name: string,
  source: string[],
  graph: Set<string>
): DimensionResult {
  const dropped = source.filter((s) => !graph.has(s));
  return {
    name,
    sourceCount: source.length,
    graphCount: graph.size,
    matched: source.length - dropped.length,
    complete: dropped.length === 0,
    droppedSamples: dropped.slice(0, SAMPLE),
  };
}

/**
 * Build the reconciliation ledger. `compliant` is the Verification verdict
 * (passed in) so the certificate's third pillar reflects the gate.
 */
export function buildLedger(
  metadata: ParsedMetadata,
  graph: KnowledgeGraph,
  options: { tenant: string; method: string; compliant: boolean }
): ReconciliationLedger {
  // --- Independent source census (straight from parsed metadata) ----------
  const srcEntities = metadata.objects.map((o) => o.apiName);
  const srcFields = metadata.fields.map(
    (f) => `${f.objectApiName}.${f.apiName}`
  );
  const srcRelationships = metadata.fields
    .filter((f) => f.relationshipType || (f.references && f.references.length > 0))
    .flatMap((f) =>
      (f.references.length ? f.references : [{ referenceTo: "?" }]).map(
        (r) => `${f.objectApiName}.${f.apiName}->${r.referenceTo}`
      )
    );

  // --- Graph view ---------------------------------------------------------
  const graphEntities = new Set(
    graph.nodes
      .filter((n) => n.type === "Object")
      .map((n) => (n.properties as Record<string, unknown>).apiName as string)
  );
  const graphFields = new Set(
    graph.nodes
      .filter((n) => n.type === "Field")
      .map((n) => {
        const p = n.properties as Record<string, unknown>;
        return `${p.object}.${p.apiName}`;
      })
  );
  const graphRelationships = new Set(
    graph.edges
      .filter((e) => e.type === "REFERENCES")
      .map((e) => {
        // source is "field:Obj.Field" (or "object:Obj"); target is "object:Ref".
        const from = e.source.replace(/^field:/, "").replace(/^object:/, "");
        const to = e.target.replace(/^object:/, "");
        return `${from}->${to}`;
      })
  );

  const dimensions: DimensionResult[] = [
    dimension("Entities", srcEntities, graphEntities),
    dimension("Fields", srcFields, graphFields),
    dimension("Relationships", srcRelationships, graphRelationships),
  ];

  // --- Per-entity field-name sets (source) — the faithfulness evidence ----
  const entityFieldSets: Record<string, string[]> = {};
  for (const o of metadata.objects) entityFieldSets[o.apiName] = [];
  for (const f of metadata.fields) {
    (entityFieldSets[f.objectApiName] ??= []).push(f.apiName);
  }
  for (const k of Object.keys(entityFieldSets)) {
    entityFieldSets[k] = entityFieldSets[k].slice().sort();
  }

  // Faithful: every source field is present in the graph's field set (i.e. the
  // Fields dimension dropped nothing — no field renamed/lost during the build).
  const faithful = dimensions.find((d) => d.name === "Fields")?.complete ?? false;
  const complete = dimensions.every((d) => d.complete);

  // --- Canonical graph fingerprint input ----------------------------------
  const nodeIds = graph.nodes.map((n) => n.id).sort();
  const edgeIds = graph.edges.map((e) => e.id).sort();
  const graphFingerprintInput = `${nodeIds.join(",")}||${edgeIds.join(",")}`;

  return {
    tenant: options.tenant,
    vendor: "Salesforce",
    method: options.method,
    dimensions,
    entityFieldSets,
    graphFingerprintInput,
    complete,
    faithful,
    compliant: options.compliant,
  };
}
