/**
 * Namespace constants for the ec: ontology and companion namespaces.
 *
 * All IRI strings are full absolute URIs. When writing to Turtle the
 * toTurtle() serialiser emits these as @prefix declarations and uses the
 * short prefix:localName form throughout the file body.
 */

export const NS = {
  ec:   "https://metafore.ai/ontology/ec#",
  ecx:  "https://metafore.ai/ontology/ecx#",
  sf:   "https://metafore.ai/source/salesforce#",
  prov: "http://www.w3.org/ns/prov#",
  rdf:  "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  xsd:  "http://www.w3.org/2001/XMLSchema#",
} as const;

export type NsPrefix = keyof typeof NS;

/** Build a full URI from a prefix and local name. */
export function fullUri(prefix: NsPrefix, localName: string): string {
  return `${NS[prefix]}${localName}`;
}

/** Build a prefixed name string (e.g. "sf:entity_Account"). */
export function prefixed(prefix: NsPrefix, localName: string): string {
  return `${prefix}:${localName}`;
}

/**
 * Sanitise an arbitrary string for use as a URI local name.
 * Replaces anything that is not ASCII alphanumeric, hyphen, or underscore with
 * an underscore.  Ensures the result starts with a letter or underscore.
 */
export function toLocalName(value: string): string {
  const sanitised = value.replace(/[^a-zA-Z0-9_-]/g, "_");
  // Prefix with underscore if the result starts with a digit.
  return /^[0-9]/.test(sanitised) ? `_${sanitised}` : sanitised;
}

/**
 * Escape a string value for inclusion in a Turtle string literal.
 * Escapes backslashes and double-quotes; folds newlines to \\n.
 */
export function escapeLiteral(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r");
}
