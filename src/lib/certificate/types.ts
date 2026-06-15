/**
 * Phase 4 — Migration Completeness Certificate type contracts.
 *
 * The certificate is the product's headline: a signed statement that the
 * migration was Complete, Faithful, and Compliant.
 *
 *  - Complete  — nothing from the source was dropped (reconciliation: every
 *    source entity / field / relationship is present in the graph).
 *  - Faithful  — values preserved (per-entity field-name set checksums match
 *    between the independent source census and the built graph).
 *  - Compliant — the graph passed Verification (all blocking checks) and every
 *    node carries provenance.
 *
 * The reconciliation ledger is built in the browser (pure, no crypto). The
 * hashing + HMAC signing happen server-side (key never leaves the server), so
 * the certificate is re-verifiable offline by anyone holding the evidence key.
 */

export interface DimensionResult {
  /** "Entities" | "Fields" | "Relationships". */
  name: string;
  /** Count taken independently from the parsed source. */
  sourceCount: number;
  /** Count found in the built knowledge graph. */
  graphCount: number;
  /** How many source items were matched in the graph. */
  matched: number;
  /** True when nothing from the source was dropped. */
  complete: boolean;
  /** Up to a few examples of source items missing from the graph. */
  droppedSamples: string[];
}

/** Built in the browser, sent to the server to be hashed + signed. */
export interface ReconciliationLedger {
  tenant: string;
  vendor: string;
  /** Where the source came from, e.g. "uploaded bundle" or "live org: x". */
  method: string;
  dimensions: DimensionResult[];
  /** Per-entity sorted field-name sets, taken from the source census. */
  entityFieldSets: Record<string, string[]>;
  /** Canonical, sorted node+edge id string — the graph fingerprint input. */
  graphFingerprintInput: string;
  complete: boolean;
  faithful: boolean;
  compliant: boolean;
}

/** The signed certificate returned by the server. */
export interface Certificate {
  tenant: string;
  vendor: string;
  method: string;
  complete: boolean;
  faithful: boolean;
  compliant: boolean;
  dimensions: DimensionResult[];
  /** SHA-256 of each entity's field-name set (server-computed). */
  entityChecksums: Record<string, string>;
  /** sha256(tenant|vendor|ledgerHash|graphSha)[:24]. */
  certificateId: string;
  ledgerHash: string;
  graphSha: string;
  signature: string;
  algorithm: string;
  /** Short fingerprint of the evidence key used (not the key itself). */
  keyId: string;
  signedAt: string;
}

export interface VerifyResult {
  valid: boolean;
  reason?: string;
}
