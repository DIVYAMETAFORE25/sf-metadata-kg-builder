/**
 * SHACL Certification — type contracts (frontend).
 *
 * The browser serializes its KnowledgeGraph + concept mapping into a neutral
 * "Phoenix graph" of entities / fields / relationships carrying the ec:
 * properties the SHACL shape suite validates. The server turns that into RDF,
 * runs the shapes, and returns a binary verdict + findings + a report hash that
 * is bound into the signed Migration Completeness Certificate.
 */

export type ShaclSeverity = "Violation" | "Warning" | "Info";

/** A single SHACL validation finding, already shortened for display. */
export interface ShaclFinding {
  id: string;
  severity: ShaclSeverity;
  focusNode: string;
  resultPath?: string;
  sourceShape?: string;
  message: string;
  value?: string;
}

export interface ShaclSummary {
  conforms: boolean;
  blockingViolationCount: number;
  advisoryWarningCount: number;
  infoCount: number;
  validationReportHash: string;
  shapeSuiteVersion: string;
}

/** Response of POST /api/verify/shacl. */
export interface ShaclValidationResponse {
  conforms: boolean;
  verdict: "Verified" | "Held";
  summary: ShaclSummary;
  blockingFailures: ShaclFinding[];
  advisories: ShaclFinding[];
  info: ShaclFinding[];
}

// --- Neutral "Phoenix graph" sent to the server -----------------------------

export interface PhoenixEntity {
  id: string;
  nativeName: string;
  concept: string;
  sourceArtifact: string;
  nativeKind: string;
  mappedBy: "rule" | "human" | "ai" | "inferred";
  confidence: number;
  provenanceStatus: ProvenanceStatus;
}

export interface PhoenixField {
  id: string;
  nativeName: string;
  belongsTo: string;
  dataType: string;
  sourceArtifact: string;
  nativeKind: string;
  confidence: number;
  provenanceStatus: ProvenanceStatus;
}

export interface PhoenixRelationship {
  id: string;
  from: string;
  to: string;
  relationshipType: string;
  relationshipSource: "direct" | "inferred" | "ai" | "human-confirmed";
  sourceArtifact?: string;
  confidence: number;
  provenanceStatus: ProvenanceStatus;
}

export type ProvenanceStatus =
  | "DirectlyFromSalesforce"
  | "Inferred"
  | "AISuggested"
  | "HumanConfirmed";

export interface PhoenixKnowledgeGraph {
  entities: PhoenixEntity[];
  fields: PhoenixField[];
  relationships: PhoenixRelationship[];
}
