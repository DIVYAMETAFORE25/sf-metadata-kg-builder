/**
 * Stage 5 — Ontology graph type contracts (RDF triple store).
 *
 * OntologyGraph is the in-browser RDF triple store produced by
 * fromCanonicalIR(). Each triple carries optional provenance metadata
 * (confidence, derivation, source) so downstream stages can reason about
 * certainty without a full SPARQL engine.
 *
 * The triple store uses prefixed names throughout (e.g. "sf:entity_Account")
 * so the companion toTurtle() serialiser can emit valid Turtle without any
 * IRI expansion logic — it simply emits @prefix declarations and writes the
 * prefixed names verbatim.
 *
 * Migration path:
 *   Current  → in-browser triple array (this file)
 *   Phase 3+ → POST the TTL to a Fuseki/TDB2 endpoint; OntologyGraph becomes
 *               a query-time projection backed by SPARQL SELECT.
 */

/**
 * A single RDF triple with optional provenance metadata.
 *
 * Subject and predicate are always prefixed-name URIs (e.g. "sf:entity_Account",
 * "ec:belongsToEntity").
 *
 * Object is:
 *  - a prefixed-name URI when objectType === "uri"
 *  - a plain string value when objectType === "literal" and datatype is absent
 *  - a typed literal value when objectType === "literal" and datatype is set
 *    (e.g. datatype: "xsd:decimal", object: "1.0")
 */
export interface OntologyTriple {
  subject: string;
  predicate: string;
  object: string;
  objectType: "uri" | "literal";
  /** xsd-prefixed datatype for typed literals, e.g. "xsd:decimal", "xsd:boolean". */
  datatype?: string;
  /** Source file or artifact id that produced this triple. */
  source?: string;
  /** 0..1 confidence in the triple. Omit when certainty is 1 (explicit). */
  confidence?: number;
  /** How the triple was derived: explicit | structural | inferred | llm | hybrid. */
  derivation?: string;
}

/** The in-browser ec: ontology graph produced from a CanonicalIR. */
export interface OntologyGraph {
  metadata: {
    /** ISO 8601 timestamp. */
    generatedAt: string;
    /** Semantic version of the ontology mapping (matches fromCanonicalIR MAPPING_VERSION). */
    ontologyVersion: string;
    /** e.g. "org:salesforce-my-tenant" */
    sourceSystem: string;
    /** Source vendor id, e.g. "salesforce". */
    vendor: string;
  };
  triples: OntologyTriple[];
  stats: {
    tripleCount: number;
    /** Number of distinct subjects in the triple store. */
    subjectCount: number;
  };
}
