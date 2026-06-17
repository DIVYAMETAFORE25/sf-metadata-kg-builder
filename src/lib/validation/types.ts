/**
 * Stage 6 — Validation layer type contracts.
 *
 * ValidationReport is produced by validateCanonicalIR() and
 * validateOntologyGraph() after CanonicalIR and OntologyGraph have been built.
 *
 * Status rules:
 *   errorCount > 0              → "failed"
 *   warningCount > 0 (no errors) → "complete_with_warnings"
 *   else                        → "complete"
 *
 * In a later phase this report will be replaced by the full Phoenix SHACL
 * shapes + SPARQL audit pack output from the Fuseki endpoint. The shape here
 * is intentionally forward-compatible: the same status / summary / issues
 * structure is what Phoenix's validator emits.
 */

export type IssueSeverity = "info" | "warning" | "error";
export type IssueCategory =
  | "schema"
  | "relationship"
  | "ontology"
  | "permission"
  | "provenance";
export type ValidationStatus =
  | "complete"
  | "complete_with_warnings"
  | "failed";

/**
 * A single finding from either the IR validator or the ontology validator.
 */
export interface ValidationIssue {
  /** Stable machine-readable id (e.g. "IR-FIELD-001"). */
  id: string;
  severity: IssueSeverity;
  category: IssueCategory;
  /** Human-readable description of the problem. */
  message: string;
  /** The canonical artifact id this finding relates to, when applicable. */
  artifactId?: string;
  /** Actionable suggestion for the operator. */
  suggestion?: string;
}

/**
 * The complete validation report for one pipeline run.
 *
 * `status` is derived from summary counts — callers should not set it manually.
 * Use the `deriveStatus` helper below.
 */
export interface ValidationReport {
  status: ValidationStatus;
  generatedAt: string;
  summary: {
    infoCount: number;
    warningCount: number;
    errorCount: number;
  };
  issues: ValidationIssue[];
}

/**
 * Compute the ValidationStatus from issue counts.
 * Exported so validators can call it before constructing the report object.
 */
export function deriveStatus(
  errorCount: number,
  warningCount: number
): ValidationStatus {
  if (errorCount > 0) return "failed";
  if (warningCount > 0) return "complete_with_warnings";
  return "complete";
}
