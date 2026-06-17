/**
 * VendorAdapter contract — the Phoenix-inspired interface that every vendor
 * adapter must satisfy.
 *
 * Design principles (from Phoenix spec §05):
 *  - The adapter owns all vendor-specific judgment (field-type mapping,
 *    ontology class assignment, entity classification).
 *  - Stages 2–5 consume only the typed IR and OntologyGraph contracts —
 *    never raw vendor JSON or ParsedMetadata directly.
 *  - authenticate is optional: upload-mode and CLI-mode adapters do not
 *    need OAuth; they produce a synthetic VendorSession from the file context.
 *
 * Adding a new vendor = implementing this interface. No other file changes.
 */

import type { ParsedMetadata } from "../parser/types";
import type { CanonicalIR } from "../ir/types";
import type { OntologyGraph } from "../ontology/types";

// ---- Session -------------------------------------------------------------------

/**
 * A live or synthetic session for a vendor connection.
 *
 * For upload / CLI modes this is synthesised from the bundle metadata
 * (no real credentials). For OAuth modes it wraps the vendor token response.
 */
export interface VendorSession {
  /** URI identifying the authenticated principal (mirrors Phoenix ec:Identity). */
  subject: string;
  /** Org / tenant slug derived from the bundle name or OAuth userinfo. */
  tenant: string;
  /**
   * Source system identifier, e.g. "org:salesforce-upload" or
   * "org:salesforce-prod" for a live OAuth connection.
   */
  sourceSystem: string;
  /**
   * Access scopes granted by this session.
   * For upload mode: ["metadata:read"] by convention.
   */
  scopes: string[];
  /** ISO 8601 timestamp of when this session was established. */
  connectedAt: string;
  /** Which connection mode produced this session. */
  connectionMode: string;
}

// ---- Adapter contract ----------------------------------------------------------

/**
 * The single interface every vendor adapter must implement.
 *
 * Method lifecycle maps to Phoenix's 7-phase pipeline:
 *
 *  Phase 1 (auth)      → authenticate()
 *  Phase 2 (parse)     → parseUploadedMetadata()
 *  Phase 3+4 (IR)      → toCanonicalIR()        [Stage 2 + 3 + 4]
 *  Phase 5+6 (graph)   → toOntologyGraph()       [Stage 5]
 */
export interface VendorAdapter {
  /** Must match the VendorDescriptor.id in registry.ts. */
  readonly id: string;
  /** Human-readable display name. */
  readonly label: string;

  /**
   * Authenticate with the vendor and return a session.
   *
   * Optional: upload-mode and CLI-mode adapters synthesise a session from
   * the file context via parseUploadedMetadata() instead. Omit this method
   * (or leave it undefined) if the adapter does not support live OAuth.
   */
  authenticate?: (credentials: unknown) => Promise<VendorSession>;

  /**
   * Parse a user-supplied metadata bundle (uploaded .zip or loose files)
   * and return a typed ParsedMetadata structure.
   *
   * This is the Stage 1 entry point for the upload / CLI connection modes.
   * Adapters that only support live OAuth may omit this method.
   */
  parseUploadedMetadata?: (input: { files: File[] }) => Promise<ParsedMetadata>;

  /**
   * Convert Stage 1 ParsedMetadata into a platform-neutral CanonicalIR.
   *
   * This is Stage 2's core transformation — the adapter owns all
   * Salesforce-specific judgment (field type → XSD mapping, entity → ec:class
   * resolution, relationship confidence scoring).
   *
   * The returned CanonicalIR is the input contract for Stage 3 (relationship
   * inference), Stage 4 (classifier), and Stage 5 (graph generator).
   */
  toCanonicalIR: (metadata: ParsedMetadata) => CanonicalIR;

  /**
   * Build an OntologyGraph from the CanonicalIR.
   *
   * This is Stage 5's core transformation — produces typed nodes, typed edges,
   * and confidence scores. Today backed by the in-memory KnowledgeGraph builder;
   * Phase 3 of the roadmap replaces this with ec: triple emission into Fuseki.
   */
  toOntologyGraph: (ir: CanonicalIR) => OntologyGraph;
}
