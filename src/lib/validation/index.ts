export type {
  IssueSeverity,
  IssueCategory,
  ValidationStatus,
  ValidationIssue,
  ValidationReport,
} from "./types";
export { deriveStatus } from "./types";
export { validateCanonicalIR } from "./validateCanonicalIR";
export { validateOntologyGraph } from "./validateOntologyGraph";

import type { CanonicalIR } from "../ir/types";
import type { OntologyGraph } from "../ontology/types";
import type { ValidationReport } from "./types";
import { validateCanonicalIR } from "./validateCanonicalIR";
import { validateOntologyGraph } from "./validateOntologyGraph";
import { deriveStatus } from "./types";

/**
 * Run both the IR and ontology validators and produce a single merged
 * ValidationReport.  This is the function called by PipelineContext after
 * both fromCanonicalIR and fromSalesforceParsed complete.
 */
export function validateAll(
  ir: CanonicalIR,
  ontologyGraph: OntologyGraph
): ValidationReport {
  const irIssues  = validateCanonicalIR(ir);
  const ogIssues  = validateOntologyGraph(ontologyGraph);
  const issues    = [...irIssues, ...ogIssues];

  const infoCount    = issues.filter((i) => i.severity === "info").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;
  const errorCount   = issues.filter((i) => i.severity === "error").length;

  return {
    status: deriveStatus(errorCount, warningCount),
    generatedAt: new Date().toISOString(),
    summary: { infoCount, warningCount, errorCount },
    issues,
  };
}
