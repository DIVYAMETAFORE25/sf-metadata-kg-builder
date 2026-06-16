/**
 * Stage 2 — Canonical model type contracts.
 *
 * The canonical model is a stable, platform-neutral representation of the parsed
 * metadata: Salesforce-specific shapes are normalized (field types, relationship
 * kinds) and each entity is tagged with its shared ec: concept. It's the clean
 * contract that downstream stages (graph, verification, certificate) build on,
 * and the thing a non-Salesforce reader can actually understand.
 */

export type CanonicalType =
  | "id"
  | "string"
  | "text"
  | "number"
  | "currency"
  | "percent"
  | "boolean"
  | "date"
  | "datetime"
  | "enum"
  | "reference"
  | "email"
  | "phone"
  | "url"
  | "formula"
  | "unknown";

export interface CanonicalField {
  name: string;
  label?: string;
  /** Normalized, vendor-neutral type. */
  type: CanonicalType;
  /** Original Salesforce type, kept for traceability. */
  sourceType?: string;
  required: boolean;
  unique?: boolean;
  /** Enumerated values for enum fields. */
  values?: string[];
  /** Target entities for reference fields. */
  referenceTo?: string[];
}

export interface CanonicalRelationship {
  name: string;
  from: string;
  to: string;
  kind: "lookup" | "master-detail" | "reference";
}

export interface CanonicalEntity {
  apiName: string;
  label: string;
  custom: boolean;
  /** Shared concept this entity maps to. */
  concept: { id: string; label: string };
  fields: CanonicalField[];
  relationships: CanonicalRelationship[];
}

export interface CanonicalModel {
  source: {
    vendor: "salesforce";
    bundle?: string;
    entityCount: number;
    fieldCount: number;
    relationshipCount: number;
  };
  entities: CanonicalEntity[];
}
