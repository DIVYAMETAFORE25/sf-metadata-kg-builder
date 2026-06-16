/**
 * Stage 6 — the hybrid verification checks.
 *
 * Blocking checks are structural must-pass rules (a curated subset of the kind
 * of SHACL shapes Phoenix runs; this set grows over time). Advisory checks are
 * quality flags driven by our confidence model. The verdict is VERIFIED only
 * when every blocking check passes.
 */
import type { KnowledgeGraph } from "@/lib/graph";
import type { ConceptMappingResult } from "@/lib/concept-mapping";
import { confidenceBand } from "@/lib/glossary";
import type { CheckResult, Finding, VerificationReport } from "./types";

const MAX_FINDINGS = 25;

function result(
  partial: Omit<CheckResult, "status"> & { findings: Finding[] }
): CheckResult {
  const status =
    partial.findings.length === 0
      ? "pass"
      : partial.severity === "blocking"
        ? "fail"
        : "flagged";
  return { ...partial, status };
}

// --- Blocking checks -------------------------------------------------------

function entityNamed(graph: KnowledgeGraph): CheckResult {
  const objects = graph.nodes.filter((n) => n.type === "Object");
  const findings: Finding[] = objects
    .filter((n) => !n.label || !n.label.trim())
    .map((n) => ({
      where: n.id,
      message: "This object has no name/label.",
      fix: "Give the object a label in Salesforce, then re-retrieve.",
    }));
  return result({
    id: "entity-named",
    title: "Every object has a name",
    description: "Each business object must carry a human-readable name.",
    severity: "blocking",
    checked: objects.length,
    findings,
  });
}

function fieldTyped(graph: KnowledgeGraph): CheckResult {
  const fields = graph.nodes.filter((n) => n.type === "Field");
  const findings: Finding[] = fields
    .filter((n) => {
      const t = (n.properties as Record<string, unknown>).type;
      return !t || !String(t).trim();
    })
    .slice(0, MAX_FINDINGS)
    .map((n) => ({
      where: n.provenance?.sourceArtifact ?? n.id,
      message: "This field has no data type.",
      fix: "Set a data type on the field in Salesforce.",
    }));
  return result({
    id: "field-typed",
    title: "Every field has a data type",
    description: "Each field must declare its data type so it can be migrated faithfully.",
    severity: "blocking",
    checked: fields.length,
    findings,
  });
}

function relationshipIntegrity(graph: KnowledgeGraph): CheckResult {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const findings: Finding[] = graph.edges
    .filter((e) => !ids.has(e.source) || !ids.has(e.target))
    .slice(0, MAX_FINDINGS)
    .map((e) => ({
      where: e.id,
      message: `Relationship points to a missing ${
        ids.has(e.source) ? "target" : "source"
      }.`,
      fix: "Remove or repair the dangling relationship.",
    }));
  return result({
    id: "relationship-integrity",
    title: "Relationships connect real objects",
    description: "Every relationship must link two objects that exist in the graph.",
    severity: "blocking",
    checked: graph.edges.length,
    findings,
  });
}

function conceptMapped(
  graph: KnowledgeGraph,
  mapping: ConceptMappingResult
): CheckResult {
  const mapped = new Set(mapping.mappings.map((m) => m.sourceApiName));
  const objects = graph.nodes.filter((n) => n.type === "Object");
  const findings: Finding[] = objects
    .filter((n) => {
      const apiName = (n.properties as Record<string, unknown>).apiName as string;
      return !mapped.has(apiName ?? n.label);
    })
    .map((n) => ({
      where: n.id,
      message: "This object isn't mapped to a shared concept.",
      fix: "Map it on the Concept Mapping tab.",
    }));
  return result({
    id: "concept-mapped",
    title: "Every object is concept-mapped",
    description: "Each object must map to a shared ec: concept (a real one or Custom).",
    severity: "blocking",
    checked: objects.length,
    findings,
  });
}

function provenancePresent(graph: KnowledgeGraph): CheckResult {
  const findings: Finding[] = graph.nodes
    .filter((n) => !n.provenance)
    .slice(0, MAX_FINDINGS)
    .map((n) => ({
      where: n.id,
      message: "This node has no provenance (origin unknown).",
      fix: "Rebuild the graph so provenance is attached.",
    }));
  return result({
    id: "provenance-present",
    title: "Every node has provenance",
    description: "Each node must record where it came from, for traceability and the certificate.",
    severity: "blocking",
    checked: graph.nodes.length,
    findings,
  });
}

function uniqueIds(graph: KnowledgeGraph): CheckResult {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const n of graph.nodes) {
    if (seen.has(n.id)) dupes.add(n.id);
    seen.add(n.id);
  }
  const findings: Finding[] = Array.from(dupes)
    .slice(0, MAX_FINDINGS)
    .map((id) => ({
      where: id,
      message: "Duplicate node identifier.",
      fix: "Resolve the duplicate so each node is unique.",
    }));
  return result({
    id: "unique-ids",
    title: "No duplicate identifiers",
    description: "Every node must have a unique id so nothing is silently merged.",
    severity: "blocking",
    checked: graph.nodes.length,
    findings,
  });
}

// --- Advisory checks (confidence-driven — our edge) ------------------------

function mappingConfidence(mapping: ConceptMappingResult): CheckResult {
  const findings: Finding[] = mapping.mappings
    .filter((m) => m.status === "review")
    .slice(0, MAX_FINDINGS)
    .map((m) => ({
      where: m.sourceApiName,
      message: `Mapped to “${m.targetLabel}” at ${
        confidenceBand(m.confidence).label
      } confidence.`,
      fix: "Confirm or remap on the Concept Mapping tab.",
    }));
  return result({
    id: "mapping-confidence",
    title: "Concept mappings are high-confidence",
    description: "Mappings below High confidence are worth a human glance before certifying.",
    severity: "advisory",
    checked: mapping.mappings.length,
    findings,
  });
}

function inferredRelationships(graph: KnowledgeGraph): CheckResult {
  const findings: Finding[] = graph.edges
    .filter((e) => e.derivation === "inferred" || e.derivation === "llm")
    .slice(0, MAX_FINDINGS)
    .map((e) => ({
      where: e.id,
      message: `Relationship is ${e.derivation}, not declared in metadata.`,
      fix: "Review the link; confirm it reflects real behavior.",
    }));
  return result({
    id: "inferred-relationships",
    title: "Relationships are declared, not guessed",
    description: "Inferred / AI links aren't stated in the metadata — flagged for review.",
    severity: "advisory",
    checked: graph.edges.length,
    findings,
  });
}

function customFallback(mapping: ConceptMappingResult): CheckResult {
  const findings: Finding[] = mapping.mappings
    .filter((m) => m.targetClassId === "ec:Custom")
    .slice(0, MAX_FINDINGS)
    .map((m) => ({
      where: m.sourceApiName,
      message: "No standard concept matched — mapped to Custom.",
      fix: "Map to a standard concept if one fits.",
    }));
  return result({
    id: "custom-fallback",
    title: "Objects map to standard concepts",
    description: "Objects that fell through to Custom may have a better standard match.",
    severity: "advisory",
    checked: mapping.mappings.length,
    findings,
  });
}

/** Run the full hybrid verification and compute the eligibility verdict. */
export function runVerification(
  graph: KnowledgeGraph,
  mapping: ConceptMappingResult
): VerificationReport {
  const checks: CheckResult[] = [
    entityNamed(graph),
    fieldTyped(graph),
    relationshipIntegrity(graph),
    conceptMapped(graph, mapping),
    provenancePresent(graph),
    uniqueIds(graph),
    mappingConfidence(mapping),
    inferredRelationships(graph),
    customFallback(mapping),
  ];

  const blocking = checks.filter((c) => c.severity === "blocking");
  const advisory = checks.filter((c) => c.severity === "advisory");
  const blockingFailed = blocking.filter((c) => c.status === "fail").length;
  const advisoryFlagged = advisory.filter((c) => c.status === "flagged").length;

  return {
    verdict: blockingFailed === 0 ? "verified" : "held",
    checks,
    stats: {
      blockingTotal: blocking.length,
      blockingPassed: blocking.length - blockingFailed,
      blockingFailed,
      advisoryTotal: advisory.length,
      advisoryFlagged,
    },
  };
}
