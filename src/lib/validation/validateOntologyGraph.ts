/**
 * Lightweight TypeScript validation for OntologyGraph.
 *
 * Checks declared in spec §Phase-9:
 *  OG-001  At least one ec:Entity triple must exist.
 *  OG-002  At least one ec:Field triple must exist.
 *  OG-003  Each field must have an ec:belongsToEntity triple pointing to a known entity.
 *  OG-004  Each ec:Relationship must have both ec:sourceEntity and ec:targetEntity.
 *  OG-005  Each subject must have at least one rdf:type triple.
 *  OG-006  Confidence values on triples must be between 0 and 1 inclusive.
 */

import type { OntologyGraph, OntologyTriple } from "../ontology/types";
import type { ValidationIssue } from "./types";

function triplesWhere(
  triples: OntologyTriple[],
  pred: string,
  obj?: string
): OntologyTriple[] {
  return triples.filter(
    (t) => t.predicate === pred && (obj === undefined || t.object === obj)
  );
}

export function validateOntologyGraph(graph: OntologyGraph): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const triples = graph.triples;

  // OG-001: at least one ec:Entity
  const entityTypeTriples = triplesWhere(triples, "rdf:type", "ec:Entity");
  if (entityTypeTriples.length === 0) {
    issues.push({
      id: "OG-001",
      severity: "error",
      category: "ontology",
      message: "The ontology graph contains no ec:Entity subjects.",
      suggestion:
        "Ensure CanonicalIR has at least one entity before generating the ontology.",
    });
  }

  // OG-002: at least one ec:Field
  const fieldTypeTriples = triplesWhere(triples, "rdf:type", "ec:Field");
  if (fieldTypeTriples.length === 0) {
    issues.push({
      id: "OG-002",
      severity: "warning",
      category: "ontology",
      message: "The ontology graph contains no ec:Field subjects.",
      suggestion:
        "Include field metadata in the Salesforce upload to produce field triples.",
    });
  }

  // OG-003: each ec:Field subject must have ec:belongsToEntity pointing at a known entity subject
  const entitySubjects = new Set(entityTypeTriples.map((t) => t.subject));
  for (const fieldTriple of fieldTypeTriples) {
    const belongsTriples = triplesWhere(triples, "ec:belongsToEntity").filter(
      (t) => t.subject === fieldTriple.subject
    );
    if (belongsTriples.length === 0) {
      issues.push({
        id: "OG-003",
        severity: "error",
        category: "ontology",
        message: `Field subject "${fieldTriple.subject}" has no ec:belongsToEntity triple.`,
        artifactId: fieldTriple.subject,
        suggestion: "Every ec:Field must point to its owning ec:Entity.",
      });
    } else {
      for (const b of belongsTriples) {
        if (!entitySubjects.has(b.object)) {
          issues.push({
            id: "OG-003",
            severity: "warning",
            category: "ontology",
            message: `Field "${fieldTriple.subject}" belongs to unknown entity "${b.object}".`,
            artifactId: fieldTriple.subject,
            suggestion: "Verify the entity was included in the canonical IR.",
          });
        }
      }
    }
  }

  // OG-004: each ec:Relationship subject must have sourceEntity + targetEntity
  const relTypeTriples = triplesWhere(triples, "rdf:type", "ec:Relationship");
  for (const relTriple of relTypeTriples) {
    const srcTriples = triplesWhere(triples, "ec:sourceEntity").filter(
      (t) => t.subject === relTriple.subject
    );
    const tgtTriples = triplesWhere(triples, "ec:targetEntity").filter(
      (t) => t.subject === relTriple.subject
    );
    if (srcTriples.length === 0) {
      issues.push({
        id: "OG-004",
        severity: "error",
        category: "ontology",
        message: `Relationship "${relTriple.subject}" is missing ec:sourceEntity.`,
        artifactId: relTriple.subject,
        suggestion: "Every ec:Relationship triple must have source and target entities.",
      });
    }
    if (tgtTriples.length === 0) {
      issues.push({
        id: "OG-004",
        severity: "error",
        category: "ontology",
        message: `Relationship "${relTriple.subject}" is missing ec:targetEntity.`,
        artifactId: relTriple.subject,
        suggestion: "Every ec:Relationship triple must have source and target entities.",
      });
    }
  }

  // OG-005: each subject must have at least one rdf:type triple
  const typedSubjects = new Set(triplesWhere(triples, "rdf:type").map((t) => t.subject));
  const allSubjects = new Set(triples.map((t) => t.subject));
  for (const s of allSubjects) {
    if (!typedSubjects.has(s)) {
      issues.push({
        id: "OG-005",
        severity: "warning",
        category: "ontology",
        message: `Subject "${s}" has no rdf:type triple.`,
        artifactId: s,
        suggestion: "Every RDF resource should be typed to enable SHACL validation.",
      });
    }
  }

  // OG-006: confidence values must be 0..1
  for (const triple of triples) {
    if (triple.confidence !== undefined) {
      if (triple.confidence < 0 || triple.confidence > 1) {
        issues.push({
          id: "OG-006",
          severity: "error",
          category: "provenance",
          message: `Triple "${triple.subject} ${triple.predicate}" has out-of-range confidence ${triple.confidence}.`,
          artifactId: triple.subject,
          suggestion: "Confidence must be a decimal in [0, 1].",
        });
      }
    }
  }

  return issues;
}
