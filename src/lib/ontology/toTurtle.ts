/**
 * Serialise an OntologyGraph as valid Turtle (text/turtle).
 *
 * The emitter:
 *  1. Writes @prefix declarations for all NS entries.
 *  2. Groups triples by subject.
 *  3. Renders each group in the compact predicate-object list form:
 *       subject
 *           predicate1 obj1 ;
 *           predicate2 obj2 .
 *  4. Uses the shorthand `a` for rdf:type.
 *  5. URI objects are written as prefixed names (no angle brackets needed since
 *     all URIs in the store already use the declared prefixes).
 *  6. Literal objects are double-quoted; typed literals append ^^datatype.
 *
 * This is a pure string-manipulation serialiser — no external RDF library.
 */

import type { OntologyGraph, OntologyTriple } from "./types";
import { NS, escapeLiteral } from "./namespaces";

// ---- Rendering helpers -------------------------------------------------------

function renderObject(triple: OntologyTriple): string {
  if (triple.objectType === "uri") return triple.object;
  const escaped = escapeLiteral(triple.object);
  if (triple.datatype) return `"${escaped}"^^${triple.datatype}`;
  return `"${escaped}"`;
}

function renderPredicate(predicate: string): string {
  if (predicate === "rdf:type") return "a";
  return predicate;
}

// ---- Main serialiser ---------------------------------------------------------

/**
 * Convert an OntologyGraph to a Turtle string.
 *
 * @param graph - The ontology graph produced by fromCanonicalIR().
 * @returns Valid Turtle text that can be saved as .ttl or POSTed to Fuseki.
 */
export function toTurtle(graph: OntologyGraph): string {
  const lines: string[] = [];

  // Header comment
  lines.push(`# Metafore ec: ontology export`);
  lines.push(`# generatedAt: ${graph.metadata.generatedAt}`);
  lines.push(`# sourceSystem: ${graph.metadata.sourceSystem}`);
  lines.push(`# vendor: ${graph.metadata.vendor}`);
  lines.push(`# ontologyVersion: ${graph.metadata.ontologyVersion}`);
  lines.push(`# triples: ${graph.stats.tripleCount}  subjects: ${graph.stats.subjectCount}`);
  lines.push("");

  // @prefix declarations
  for (const [prefix, iri] of Object.entries(NS)) {
    lines.push(`@prefix ${prefix}: <${iri}> .`);
  }
  lines.push("");

  if (graph.triples.length === 0) {
    lines.push("# (no triples)");
    return lines.join("\n");
  }

  // Group triples by subject (preserve insertion order for readability)
  const bySubject = new Map<string, OntologyTriple[]>();
  for (const triple of graph.triples) {
    const existing = bySubject.get(triple.subject);
    if (existing) {
      existing.push(triple);
    } else {
      bySubject.set(triple.subject, [triple]);
    }
  }

  // Emit each subject block
  for (const [subject, subjectTriples] of bySubject) {
    lines.push(subject);
    subjectTriples.forEach((triple, idx) => {
      const pred = renderPredicate(triple.predicate);
      const obj = renderObject(triple);
      const isLast = idx === subjectTriples.length - 1;
      lines.push(`    ${pred} ${obj}${isLast ? " ." : " ;"}`);
    });
    lines.push("");
  }

  return lines.join("\n");
}

/**
 * Return a truncated preview of the Turtle output (first N lines).
 * Useful for the Generated Ontology tab preview panel.
 */
export function toTurtlePreview(graph: OntologyGraph, maxLines = 120): string {
  const full = toTurtle(graph);
  const allLines = full.split("\n");
  if (allLines.length <= maxLines) return full;
  return allLines.slice(0, maxLines).join("\n") + `\n\n# … (${allLines.length - maxLines} more lines)`;
}
