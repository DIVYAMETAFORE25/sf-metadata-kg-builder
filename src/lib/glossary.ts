/**
 * Plain-English glossary layer.
 *
 * Our guardrail is: lead with language a non-technical client understands, and
 * keep the technical term one click away. This module is the single source of
 * truth for those plain-English translations — the jargon → plain map, the
 * provenance/derivation labels, and the confidence bands — so every screen
 * (Concept Mapping, Knowledge Graph provenance, Verification, Certificate)
 * speaks with one voice.
 *
 * Pure data + helpers only (no React) so it can be used anywhere.
 */

export interface GlossaryEntry {
  /** The short, client-friendly phrasing. */
  plain: string;
  /** A one-sentence explanation surfaced in a tooltip / "what's this?". */
  tooltip: string;
}

/**
 * Technical / `ec:` terms a client shouldn't have to decode, mapped to plain
 * language. Keys are lower-cased; look them up via {@link glossary}.
 */
const GLOSSARY: Record<string, GlossaryEntry> = {
  "ec:": {
    plain: "shared concept model",
    tooltip:
      "The Metafore Enterprise Concept (ec:) vocabulary — one shared set of business concepts that every source system is mapped onto.",
  },
  "ec:entity": {
    plain: "business object",
    tooltip: "A typed business object such as an Account, Contact, or Case.",
  },
  "ec:field": {
    plain: "field",
    tooltip: "A single attribute of a business object, with its data type.",
  },
  "ec:relationship": {
    plain: "relationship",
    tooltip: "A typed link between two business objects (e.g. Account → Contact).",
  },
  "ec:class": {
    plain: "shared concept",
    tooltip:
      "The canonical concept a Salesforce object is bound to, so different systems' objects line up on the same concept.",
  },
  provenance: {
    plain: "where this came from",
    tooltip:
      "The origin of each item — which Salesforce artifact produced it, how it was derived, and how confident we are.",
  },
  reconciliation: {
    plain: "source-vs-result check",
    tooltip:
      "An independent count of the source compared against the built graph, to prove nothing was dropped.",
  },
  shacl: {
    plain: "structural rule check",
    tooltip:
      "A rule that checks the graph is well-formed (for example, every field has a data type).",
  },
  eligibility: {
    plain: "ready to certify",
    tooltip:
      "A graph is eligible only when every blocking check passes — then it can be certified.",
  },
  materialize: {
    plain: "build the graph",
    tooltip: "Turn the mapped concepts into the actual knowledge graph.",
  },
  certificate: {
    plain: "signed proof",
    tooltip:
      "A cryptographically signed statement that the migration was complete, faithful, and compliant — re-checkable offline.",
  },
  lineage: {
    plain: "origin trail",
    tooltip: "The chain from a graph item back to the exact Salesforce artifact it came from.",
  },
};

/** Look up the plain-English entry for a technical term (case-insensitive). */
export function glossary(term: string): GlossaryEntry | undefined {
  return GLOSSARY[term.trim().toLowerCase()];
}

// ---------------------------------------------------------------------------
// Provenance / derivation — how an item was produced (decided in Step 3:
// plain-English labels + colour, with the ec: term kept for the detail toggle).
// ---------------------------------------------------------------------------

export type DerivationStatus =
  | "deterministic"
  | "inferred"
  | "synthesized"
  | "human-confirmed";

export interface DerivationLabel {
  /** Plain-English label shown to the client. */
  plain: string;
  /** The underlying ec:/ecx: term, shown in the technical-detail toggle. */
  technical: string;
  /** Tailwind-ish tone token reused by badges/legend. */
  tone: "success" | "info" | "ai" | "confirmed";
  /** Hex for graph encoding / legend dots. */
  color: string;
  tooltip: string;
}

export const DERIVATION_LABELS: Record<DerivationStatus, DerivationLabel> = {
  deterministic: {
    plain: "Directly from Salesforce",
    technical: "deterministic",
    tone: "success",
    color: "#16a34a",
    tooltip: "Read straight from the Salesforce metadata — a mechanical, 1:1 fact.",
  },
  inferred: {
    plain: "Inferred from structure",
    technical: "inferred",
    tone: "info",
    color: "#2563eb",
    tooltip: "Derived from the org's structure by rules, not stated explicitly.",
  },
  synthesized: {
    plain: "AI-suggested",
    technical: "synthesized",
    tone: "ai",
    color: "#7c3aed",
    tooltip: "Proposed by the AI assistant; should be reviewed before it is relied on.",
  },
  "human-confirmed": {
    plain: "Human-confirmed",
    technical: "human-confirmed",
    tone: "confirmed",
    color: "#0d9488",
    tooltip: "A person reviewed and confirmed this mapping.",
  },
};

export const DERIVATION_LABEL_LIST: (DerivationLabel & {
  status: DerivationStatus;
})[] = (Object.keys(DERIVATION_LABELS) as DerivationStatus[]).map((status) => ({
  status,
  ...DERIVATION_LABELS[status],
}));

// ---------------------------------------------------------------------------
// Confidence bands — turn a 0..1 score into a plain High / Medium / Low badge
// (exact % is shown on hover per the Step 2 decision).
// ---------------------------------------------------------------------------

export type ConfidenceTier = "high" | "medium" | "low";

export interface ConfidenceBand {
  tier: ConfidenceTier;
  /** Plain label. */
  label: string;
  /** Badge tone. */
  tone: "success" | "warning" | "error";
  color: string;
}

const BANDS: Record<ConfidenceTier, ConfidenceBand> = {
  high: { tier: "high", label: "High", tone: "success", color: "#16a34a" },
  medium: { tier: "medium", label: "Medium", tone: "warning", color: "#d97706" },
  low: { tier: "low", label: "Low", tone: "error", color: "#dc2626" },
};

/** Map a 0..1 confidence to its plain band. High ≥ 0.85, Medium ≥ 0.6, else Low. */
export function confidenceBand(value: number): ConfidenceBand {
  if (value >= 0.85) return BANDS.high;
  if (value >= 0.6) return BANDS.medium;
  return BANDS.low;
}

/** Format a 0..1 confidence as a whole-percent string for the hover detail. */
export function confidencePct(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}
