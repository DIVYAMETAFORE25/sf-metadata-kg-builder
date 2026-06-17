/**
 * Stage 2 — Canonical IR statistics utilities.
 *
 * `computeStats` is called at the end of any IR builder (e.g. fromSalesforceParsed)
 * and by Stage 3 (Relationship Inference) after it augments the relationship array
 * with inferred edges, so the stats always reflect the current IR state.
 *
 * `formatIRSummary` produces a human-readable one-liner for logging and the UI.
 */

import type { CanonicalIR, CanonicalIRStats } from "./types";

/** Input accepted by computeStats — the data arrays without metadata/stats. */
type IRArrays = Pick<
  CanonicalIR,
  | "entities"
  | "fields"
  | "relationships"
  | "processes"
  | "codeAssets"
  | "roles"
  | "permissions"
  | "warnings"
>;

/**
 * Derive a fresh CanonicalIRStats from the IR's data arrays.
 *
 * Accepts either a full CanonicalIR or just the data arrays so it can be called
 * before the stats field itself is set (e.g. inside a builder function).
 */
export function computeStats(ir: IRArrays): CanonicalIRStats {
  return {
    entityCount:       ir.entities.length,
    fieldCount:        ir.fields.length,
    relationshipCount: ir.relationships.length,
    processCount:      ir.processes.length,
    codeAssetCount:    ir.codeAssets.length,
    roleCount:         ir.roles.length,
    permissionCount:   ir.permissions.length,
    warningCount:      ir.warnings.length,
  };
}

/**
 * Produce a fresh CanonicalIRStats from a complete CanonicalIR.
 * Useful after a stage mutates or augments the IR and needs to refresh stats.
 */
export function refreshStats(ir: CanonicalIR): CanonicalIR {
  return { ...ir, stats: computeStats(ir) };
}

/**
 * One-line summary string suitable for console output or the pipeline overview UI.
 *
 * Example:
 *   "salesforce | acme-consulting | 42 entities · 318 fields · 87 rels · 12 processes · 8 code · 5 roles · 214 permissions | 2 warnings"
 */
export function formatIRSummary(ir: CanonicalIR): string {
  const { stats, metadata } = ir;
  const vendor = metadata.vendor;
  const tenant = metadata.tenant ?? "unknown";

  const parts = [
    `${stats.entityCount} entities`,
    `${stats.fieldCount} fields`,
    `${stats.relationshipCount} rels`,
    `${stats.processCount} processes`,
    `${stats.codeAssetCount} code`,
    `${stats.roleCount} roles`,
    `${stats.permissionCount} permissions`,
  ];

  const warnPart =
    stats.warningCount > 0 ? `${stats.warningCount} warning${stats.warningCount === 1 ? "" : "s"}` : null;

  return [
    `${vendor} | ${tenant}`,
    parts.join(" · "),
    ...(warnPart ? [warnPart] : []),
  ].join(" | ");
}

/**
 * Break down relationships by derivation source.
 * Useful for the pipeline overview UI and audit trail.
 */
export interface RelationshipBreakdown {
  explicit:   number;
  structural: number;
  inferred:   number;
  llm:        number;
  hybrid:     number;
  total:      number;
}

export function relationshipBreakdown(ir: CanonicalIR): RelationshipBreakdown {
  const counts = { explicit: 0, structural: 0, inferred: 0, llm: 0, hybrid: 0 };
  for (const rel of ir.relationships) {
    counts[rel.derivation] = (counts[rel.derivation] ?? 0) + 1;
  }
  return { ...counts, total: ir.relationships.length };
}
