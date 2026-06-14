/**
 * Types for the user-supplied ontology import flow.
 *
 * A `ParsedOntology` is a lightweight TBox view of an uploaded ontology file
 * (Turtle, RDF/XML or JSON-LD): the classes it declares and the properties
 * (object + datatype) between them. It is intentionally framework-neutral so
 * the ontology-driven graph builder can consume it without knowing the wire
 * format it came from.
 */

export type OntologyFormat = "turtle" | "rdfxml" | "jsonld";

export interface OntologyClass {
  /** Full IRI (or best-effort identifier) of the class. */
  id: string;
  /** Human label — rdfs:label when present, otherwise the local name. */
  label: string;
  /** Optional rdfs:comment / description. */
  comment?: string;
}

export interface OntologyProperty {
  id: string;
  label: string;
  /** Class id this property applies to (rdfs:domain), when declared. */
  domain?: string;
  /** Class id this property points at (rdfs:range), for object properties. */
  range?: string;
  /** Object properties link two classes; datatype properties are attributes. */
  kind: "object" | "datatype";
  comment?: string;
}

/**
 * An ABox individual (named instance) declared in the ontology — e.g. a
 * `skos:Concept`, a reified mapping, or anything that participates in a
 * relationship. Captured so instance-heavy ontologies (crosswalks, datasets)
 * can be visualised as a real graph rather than just their schema.
 */
export interface OntologyIndividual {
  /** Full IRI of the individual. */
  id: string;
  /** Human label — skos:prefLabel / rdfs:label when present, else local name. */
  label: string;
  /** rdf:type IRIs declared on the individual (excluding schema/TBox types). */
  types: string[];
  /** Optional comment / note. */
  comment?: string;
}

/** A directed relationship between two individuals (an ABox object triple). */
export interface OntologyRelationship {
  /** Subject IRI. */
  source: string;
  /** Predicate IRI. */
  predicate: string;
  /** Object IRI. */
  target: string;
  /** Readable predicate label (local name). */
  label: string;
}

export interface ParsedOntology {
  classes: OntologyClass[];
  properties: OntologyProperty[];
  /** Named instances found in the ontology (ABox). */
  individuals: OntologyIndividual[];
  /** Relationships between individuals (ABox object triples). */
  relationships: OntologyRelationship[];
  format: OntologyFormat;
  /** Original file name. */
  source: string;
  /** Non-fatal warnings collected while parsing. */
  warnings: string[];
}

/** Strip an IRI / prefixed name down to its readable local name. */
export function localName(id: string): string {
  if (!id) return id;
  const hash = id.lastIndexOf("#");
  if (hash >= 0 && hash < id.length - 1) return id.slice(hash + 1);
  const slash = id.lastIndexOf("/");
  if (slash >= 0 && slash < id.length - 1) return id.slice(slash + 1);
  const colon = id.lastIndexOf(":");
  if (colon >= 0 && colon < id.length - 1) return id.slice(colon + 1);
  return id;
}
