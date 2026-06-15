/**
 * Concept mapping type contracts — Stage 4.
 *
 * A concept mapping binds a Salesforce artifact (an object today; the engine is
 * deliberately type-agnostic so fields, relationships, etc. can follow) to a
 * shared ec: concept, with a confidence and a status so a human can confirm
 * anything uncertain.
 */
import type { DerivationStatus } from "@/lib/glossary";

export type ConceptDomain = "CRM" | "ITSM" | "HCM" | "Generic";

export interface ConceptClass {
  /** ec: identifier, e.g. "ec:Account". */
  id: string;
  /** Human label, e.g. "Account". */
  label: string;
  domain: ConceptDomain;
  /** Normalised match tokens (lower-case, alphanumerics only). */
  synonyms: string[];
  comment?: string;
}

/** A candidate concept for a source artifact, with its match score. */
export interface ConceptCandidate {
  classId: string;
  label: string;
  /** 0..1 strength of the name/signature match. */
  score: number;
}

export type MappingStatus = "mapped" | "review";

/** The kind of Salesforce artifact a mapping is for (extensible). */
export type SourceKind = "object";

export interface ConceptMapping {
  /** Parser id, e.g. "object:Account". */
  sourceId: string;
  /** API name, e.g. "Account" or "Churn_Risk__c". */
  sourceApiName: string;
  /** Human label. */
  sourceLabel: string;
  sourceKind: SourceKind;
  custom: boolean;
  /** Chosen concept id, e.g. "ec:Account" (or "ec:Custom" on fall-through). */
  targetClassId: string;
  targetLabel: string;
  targetDomain: ConceptDomain;
  /** 0..1 confidence in the chosen / closest real concept. */
  confidence: number;
  status: MappingStatus;
  /** How the mapping was derived (feeds provenance + the plain-English label). */
  derivation: DerivationStatus;
  /** One-line, plain-English reason for the mapping. */
  reason: string;
  /** Alternative concepts a reviewer might pick instead (excludes the target). */
  suggestions: ConceptCandidate[];
}

/**
 * Coverage of the other artifact kinds, which map to fixed ec: structural
 * classes rather than being individually scored — this is what makes the engine
 * "type-agnostic": objects get concepts, everything else gets its ec: class.
 */
export interface ConceptCoverage {
  fields: number; // → ec:Field
  relationships: number; // → ec:Relationship
  recordTypes: number; // → ec:EntityVariant / ec:RecordType
  flows: number; // → ec:Process
  apexClasses: number; // → ec:BehaviorRule / ec:Computation
}

export interface ConceptMappingResult {
  mappings: ConceptMapping[];
  coverage: ConceptCoverage;
  stats: {
    total: number;
    mapped: number;
    review: number;
    conceptsUsed: number;
  };
}
