/**
 * Stage 5 — Convert CanonicalIR → OntologyGraph (ec: RDF triples).
 *
 * Mapping rules (per spec §Phase-5):
 *
 *   CanonicalEntity       → ec:Entity
 *   CanonicalField        → ec:Field
 *   CanonicalRelationship → ec:Relationship
 *   CanonicalProcess      → ec:Process
 *   CanonicalCodeAsset    → ec:CodeAsset
 *   CanonicalRole         → ec:Role
 *   CanonicalPermission   → ec:Permission
 *
 * All triples use prefixed names (e.g. "sf:entity_Account") so the
 * companion toTurtle() emitter can write valid Turtle without IRI expansion.
 */

import type { CanonicalIR } from "../ir/types";
import type { OntologyGraph, OntologyTriple } from "./types";
import { prefixed, toLocalName } from "./namespaces";

const MAPPING_VERSION = "1.0.0";

// ---- Subject helpers ----------------------------------------------------------

function entitySubject(apiName: string): string {
  return prefixed("sf", `entity_${toLocalName(apiName)}`);
}

function fieldSubject(entityApiName: string, fieldApiName: string): string {
  return prefixed("sf", `field_${toLocalName(entityApiName)}_${toLocalName(fieldApiName)}`);
}

function relSubject(relId: string): string {
  const local = relId.replace(/^rel:/, "");
  return prefixed("sf", `rel_${toLocalName(local)}`);
}

function processSubject(apiName: string): string {
  return prefixed("sf", `process_${toLocalName(apiName)}`);
}

function codeSubject(apiName: string): string {
  return prefixed("sf", `code_${toLocalName(apiName)}`);
}

function roleSubject(apiName: string): string {
  return prefixed("sf", `role_${toLocalName(apiName)}`);
}

function permSubject(permId: string): string {
  const local = permId.replace(/^perm:/, "");
  return prefixed("sf", `perm_${toLocalName(local)}`);
}

// ---- Extract apiName from canonical ID (e.g. "entity:Account" → "Account") ----

function entityApiName(entityId: string): string {
  return entityId.replace(/^entity:/, "");
}

function roleApiName(roleId: string): string {
  return roleId.replace(/^role:/, "");
}

// ---- Triple builder helpers ----------------------------------------------------

function uri(subject: string, predicate: string, object: string, meta?: Partial<OntologyTriple>): OntologyTriple {
  return { subject, predicate, object, objectType: "uri", ...meta };
}

function literal(subject: string, predicate: string, object: string, meta?: Partial<OntologyTriple>): OntologyTriple {
  return { subject, predicate, object, objectType: "literal", ...meta };
}

function typedLiteral(subject: string, predicate: string, value: string, datatype: string, meta?: Partial<OntologyTriple>): OntologyTriple {
  return { subject, predicate, object: value, objectType: "literal", datatype, ...meta };
}

// ---- Mapping functions --------------------------------------------------------

function mapEntities(ir: CanonicalIR): OntologyTriple[] {
  const triples: OntologyTriple[] = [];
  for (const entity of ir.entities) {
    const s = entitySubject(entity.apiName);
    triples.push(uri(s, "rdf:type", "ec:Entity"));
    if (entity.label) triples.push(literal(s, "rdfs:label", entity.label));
    triples.push(literal(s, "ec:apiName", entity.apiName));
    triples.push(literal(s, "ec:sourceVendor", entity.sourceVendor));
    if (entity.sourceType) triples.push(literal(s, "ec:sourceType", entity.sourceType));
    if (entity.custom !== undefined)
      triples.push(typedLiteral(s, "ec:custom", String(entity.custom), "xsd:boolean"));
    if (entity.description)
      triples.push(literal(s, "rdfs:comment", entity.description));
  }
  return triples;
}

function mapFields(ir: CanonicalIR): OntologyTriple[] {
  const triples: OntologyTriple[] = [];
  for (const field of ir.fields) {
    const objApiName = entityApiName(field.entityId);
    const s = fieldSubject(objApiName, field.apiName);
    triples.push(uri(s, "rdf:type", "ec:Field"));
    if (field.label) triples.push(literal(s, "rdfs:label", field.label));
    triples.push(literal(s, "ec:apiName", field.apiName));
    triples.push(uri(s, "ec:belongsToEntity", entitySubject(objApiName)));
    if (field.dataType) triples.push(literal(s, "ec:dataType", field.dataType));
    if (field.required !== undefined)
      triples.push(typedLiteral(s, "ec:required", String(field.required), "xsd:boolean"));
    if (field.unique !== undefined)
      triples.push(typedLiteral(s, "ec:unique", String(field.unique), "xsd:boolean"));
    if (field.formula) triples.push(literal(s, "ec:formula", field.formula));
  }
  return triples;
}

function mapRelationships(ir: CanonicalIR): OntologyTriple[] {
  const triples: OntologyTriple[] = [];
  for (const rel of ir.relationships) {
    const s = relSubject(rel.id);
    const srcApiName = entityApiName(rel.sourceEntityId);
    const tgtApiName = entityApiName(rel.targetEntityId);

    triples.push(uri(s, "rdf:type", "ec:Relationship"));
    triples.push(uri(s, "ec:sourceEntity", entitySubject(srcApiName)));
    triples.push(uri(s, "ec:targetEntity", entitySubject(tgtApiName)));

    if (rel.fieldId) {
      // fieldId format: "field:Account.OwnerId"
      const fieldLocal = rel.fieldId.replace(/^field:/, "");
      const [objPart, ...fieldParts] = fieldLocal.split(".");
      const fieldApiN = fieldParts.join(".");
      triples.push(uri(s, "ec:throughField", fieldSubject(objPart, fieldApiN)));
    }

    if (rel.relationshipName)
      triples.push(literal(s, "ec:relationshipName", rel.relationshipName));
    if (rel.relationshipType)
      triples.push(literal(s, "ec:relationshipType", rel.relationshipType));

    triples.push(
      typedLiteral(s, "ec:confidence", String(rel.confidence), "xsd:decimal",
        { derivation: rel.derivation, confidence: rel.confidence })
    );
    triples.push(literal(s, "ec:derivation", rel.derivation, { derivation: rel.derivation }));
  }
  return triples;
}

function mapProcesses(ir: CanonicalIR): OntologyTriple[] {
  const triples: OntologyTriple[] = [];
  for (const proc of ir.processes) {
    const s = processSubject(proc.apiName);
    triples.push(uri(s, "rdf:type", "ec:Process"));
    if (proc.label) triples.push(literal(s, "rdfs:label", proc.label));
    triples.push(literal(s, "ec:apiName", proc.apiName));
    if (proc.processType) triples.push(literal(s, "ec:processType", proc.processType));
    if (proc.triggerType) triples.push(literal(s, "ec:triggerType", proc.triggerType));
    if (proc.triggerEntityId) {
      const trigApiName = entityApiName(proc.triggerEntityId);
      triples.push(uri(s, "ec:triggerEntity", entitySubject(trigApiName)));
    }
  }
  return triples;
}

function mapCodeAssets(ir: CanonicalIR): OntologyTriple[] {
  const triples: OntologyTriple[] = [];
  for (const asset of ir.codeAssets) {
    const s = codeSubject(asset.apiName);
    triples.push(uri(s, "rdf:type", "ec:CodeAsset"));
    triples.push(literal(s, "rdfs:label", asset.apiName));
    triples.push(literal(s, "ec:apiName", asset.apiName));
    triples.push(literal(s, "ec:assetType", asset.assetType));
    if (asset.category) triples.push(literal(s, "ec:category", asset.category));
    if (asset.isTest !== undefined)
      triples.push(typedLiteral(s, "ec:isTest", String(asset.isTest), "xsd:boolean"));
    for (const refEntityId of asset.referencedEntityIds) {
      const refApiName = entityApiName(refEntityId);
      triples.push(uri(s, "ec:referencesEntity", entitySubject(refApiName)));
    }
  }
  return triples;
}

function mapRoles(ir: CanonicalIR): OntologyTriple[] {
  const triples: OntologyTriple[] = [];
  for (const role of ir.roles) {
    const s = roleSubject(role.apiName);
    triples.push(uri(s, "rdf:type", "ec:Role"));
    if (role.label) triples.push(literal(s, "rdfs:label", role.label));
    triples.push(literal(s, "ec:apiName", role.apiName));
    triples.push(literal(s, "ec:roleType", role.roleType));
  }
  return triples;
}

function mapPermissions(ir: CanonicalIR): OntologyTriple[] {
  const triples: OntologyTriple[] = [];
  for (const perm of ir.permissions) {
    const s = permSubject(perm.id);
    triples.push(uri(s, "rdf:type", "ec:Permission"));

    const rApiName = roleApiName(perm.roleId);
    triples.push(uri(s, "ec:grantedTo", roleSubject(rApiName)));

    if (perm.entityId) {
      const eApiName = entityApiName(perm.entityId);
      triples.push(uri(s, "ec:targetEntity", entitySubject(eApiName)));
    }

    if (perm.fieldId) {
      // fieldId format: "field:Account.OwnerId"
      const fieldLocal = perm.fieldId.replace(/^field:/, "");
      const [objPart, ...fieldParts] = fieldLocal.split(".");
      const fieldApiN = fieldParts.join(".");
      triples.push(uri(s, "ec:targetField", fieldSubject(objPart, fieldApiN)));
    }

    triples.push(literal(s, "ec:action", perm.action));
    triples.push(typedLiteral(s, "ec:allowed", String(perm.allowed), "xsd:boolean"));
  }
  return triples;
}

// ---- Public API ---------------------------------------------------------------

/**
 * Convert a CanonicalIR into an in-browser ec: RDF triple store.
 *
 * The resulting OntologyGraph can be:
 *   1. Serialised to Turtle with toTurtle()
 *   2. Projected back into a visual KnowledgeGraph with fromOntologyGraph()
 *   3. Validated by validateOntologyGraph()
 */
export function fromCanonicalIR(ir: CanonicalIR): OntologyGraph {
  const triples: OntologyTriple[] = [
    ...mapEntities(ir),
    ...mapFields(ir),
    ...mapRelationships(ir),
    ...mapProcesses(ir),
    ...mapCodeAssets(ir),
    ...mapRoles(ir),
    ...mapPermissions(ir),
  ];

  const subjectCount = new Set(triples.map((t) => t.subject)).size;

  return {
    metadata: {
      generatedAt: new Date().toISOString(),
      ontologyVersion: MAPPING_VERSION,
      sourceSystem: ir.metadata.sourceSystem,
      vendor: ir.metadata.vendor,
    },
    triples,
    stats: {
      tripleCount: triples.length,
      subjectCount,
    },
  };
}
