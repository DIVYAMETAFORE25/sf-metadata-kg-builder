# Phoenix V2 SHACL Certification Implementation Plan

**Purpose:** Add a formal SHACL-backed validation and certification layer at the end of the Salesforce Knowledge Graph extraction pipeline, so Phoenix can deterministically prove that the final graph conforms to a known structural contract before issuing the signed Migration Completeness Certificate.

**Audience:** Claude Code, Phoenix V2 engineers, backend/frontend implementers.

**Source context:** Phoenix V2 already has a pipeline that ingests Salesforce metadata, maps it to the shared `ec:` concept model, builds a provenance-rich knowledge graph, runs Verification, and issues a signed Migration Completeness Certificate. The existing brief describes Verification as a binary gate with roughly six blocking structural checks plus advisory checks, and says the product borrows a subset of SHACL-style structural checks from Metafore Phoenix. This document turns those SHACL-style checks into an actual SHACL validation layer.

---

## 1. Executive Summary

Implement **SHACL Certification** as a deterministic validation layer between the final Knowledge Graph extraction and certificate issuance.

Current proof flow:

```text
Salesforce Metadata
  -> Canonical JSON
  -> Relationships
  -> Concept Mapping
  -> Knowledge Graph with provenance
  -> Verification
  -> Signed Migration Completeness Certificate
```

Target proof flow:

```text
Salesforce Metadata
  -> Canonical JSON
  -> Relationships
  -> Concept Mapping
  -> Knowledge Graph with provenance
  -> RDF / JSON-LD serialization
  -> SHACL validation
  -> Reconciliation
  -> Signed Migration Completeness Certificate
```

SHACL should become part of Stage 6, **Verification**, and should feed into the final certificate evidence payload.

The certificate must only be issued when:

1. The blocking SHACL suite conforms.
2. The independent source census reconciles with the graph.
3. Field-set checksums match.
4. Required provenance is present.
5. No AI-only claim is counted as certified proof unless it is human-confirmed or source-backed.

---

## 2. Product Principle

Phoenix V2 sells proof, not a migration pipe.

Therefore, SHACL must be treated as a **proof mechanism**, not a decorative validation report.

The SHACL validation layer should answer:

> Does the final extracted Salesforce knowledge graph conform to the formal Phoenix `ec:` graph contract required for certification?

It should not answer:

> Is the AI enrichment semantically correct?

The proof must remain deterministic. AI-suggested or inferred data can exist in the graph, but certificate claims must clearly separate direct, human-confirmed, inferred, and AI-suggested facts.

---

## 3. Scope

### 3.1 In Scope

Implement:

- RDF / JSON-LD serialization of the final Phoenix Knowledge Graph.
- SHACL shapes for the Phoenix `ec:` graph contract.
- Backend SHACL validation service.
- Blocking vs advisory validation classification.
- Integration with existing Verification stage.
- Inclusion of SHACL validation report hash in the certificate evidence payload.
- UI display of SHACL conformance on the Verification and Certificate screens.
- Deterministic certificate blocking behavior when SHACL violations exist.
- Tests for conforming graph, invalid graph, advisory-only graph, and tamper detection.

### 3.2 Out of Scope for MVP

Do not implement in this phase:

- Full ontology reasoning.
- Multi-vendor adapters beyond Salesforce.
- AI mapping copilot.
- Approval gates or RBAC.
- Persistent certificate history.
- Full RDF editor UI.
- Public certificate verification portal.

---

## 4. Definitions

| Term | Meaning |
|---|---|
| `ec:` | Shared enterprise concept namespace used by Phoenix. |
| Knowledge Graph | The final graph generated from Salesforce metadata after canonicalization, relationship extraction, mapping, and provenance assignment. |
| RDF | Graph data representation used internally for SHACL validation. |
| SHACL | Shapes Constraint Language, used to validate RDF graph structure. |
| Shape | A formal validation rule applied to graph nodes or properties. |
| Blocking violation | A SHACL `sh:Violation`; certificate must not be issued. |
| Advisory warning | A SHACL `sh:Warning`; shown to user but does not block certificate. |
| Validation report hash | SHA-256 hash of the normalized SHACL validation report included in signed certificate evidence. |
| Certified graph | The deterministic graph subset that passed SHACL and reconciliation checks. |

---

## 5. Architecture

### 5.1 High-Level Architecture

```text
Frontend
  Verification page
  Certificate page
        |
        v
Node / Express API
  /api/verify
  /api/verify/shacl
  /api/certificates/issue
        |
        v
Certification Engine
  KG -> RDF serializer
  SHACL shape loader
  SHACL validator
  Report normalizer
  Evidence hasher
  Certificate signer
```

### 5.2 Recommended File Layout

Use the actual existing Phoenix repo layout if it differs. These paths are recommended defaults.

```text
server/
  src/
    certification/
      shacl/
        kgToRdf.ts
        validateShacl.ts
        normalizeShaclReport.ts
        shaclEvidence.ts
        shapeLoader.ts
        types.ts
      certificate/
        issueCertificate.ts
        verifyCertificate.ts
        certificateTypes.ts
    routes/
      verifyRoutes.ts
      certificateRoutes.ts
    tests/
      shacl/
        fixtures/
          valid-kg.json
          missing-provenance-kg.json
          advisory-ai-kg.json
          invalid-relationship-kg.json
        kgToRdf.test.ts
        validateShacl.test.ts
        certificateEvidence.test.ts
  shacl/
    prefixes.ttl
    entity-shapes.ttl
    field-shapes.ttl
    relationship-shapes.ttl
    provenance-shapes.ttl
    concept-mapping-shapes.ttl
    stable-id-shapes.ttl
    advisory-shapes.ttl
```

Frontend additions:

```text
web/
  src/
    components/
      verification/
        ShaclSummaryCard.tsx
        ShaclReportDrawer.tsx
      certificate/
        CertificateEvidencePanel.tsx
    types/
      shacl.ts
```

---

## 6. Data Flow

### 6.1 Verification Flow

```text
1. User completes Knowledge Graph stage.
2. Frontend calls POST /api/verify or existing verification route.
3. Backend runs current structural checks.
4. Backend serializes final KG to RDF / JSON-LD.
5. Backend loads Phoenix SHACL shapes.
6. Backend runs SHACL validation.
7. Backend classifies results:
   - sh:Violation => blocking
   - sh:Warning => advisory
   - sh:Info => informational
8. Backend returns binary verdict:
   - Verified iff blockingFailures.length === 0
   - Held otherwise
9. Frontend displays SHACL conformance as part of Verification.
```

### 6.2 Certificate Flow

```text
1. User requests certificate.
2. Backend re-runs or reuses cached verification result.
3. Backend ensures SHACL conforms.
4. Backend runs independent source census.
5. Backend calculates field-set checksums.
6. Backend normalizes and hashes SHACL validation report.
7. Backend adds SHACL evidence into certificate payload.
8. Backend signs payload using HMAC-SHA256 and PHOENIX_CERT_KEY.
9. Backend returns signed certificate.
```

Do not sign stale SHACL results. Either:

- Re-run SHACL at certificate issuance time, or
- Cache the verification result with a graph fingerprint and require the fingerprint to match before using the cached report.

MVP recommendation: **re-run SHACL during certificate issuance** for simplicity and trust.

---

## 7. Knowledge Graph RDF Contract

The internal KG can remain JSON. For validation, serialize it into RDF or JSON-LD.

### 7.1 Namespaces

Create `server/shacl/prefixes.ttl`:

```ttl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix ec: <https://metafore.ai/ec#> .
@prefix kg: <https://metafore.ai/kg/> .
```

### 7.2 Required Node Classes

At minimum, the serialized graph should use these classes:

```ttl
ec:Entity
ec:Field
ec:Relationship
ec:RecordType
ec:PermissionArtifact
ec:AutomationArtifact
ec:ProvenanceRecord
```

For MVP, only `ec:Entity`, `ec:Field`, and `ec:Relationship` are required for blocking certification. Additional classes may be added later.

### 7.3 Required Entity Properties

Every `ec:Entity` must have:

| Property | Required | Type | Notes |
|---|---:|---|---|
| `ec:id` | Yes | string | Stable Phoenix node ID. |
| `ec:nativeName` | Yes | string | Salesforce object API name. |
| `ec:concept` | Yes | IRI or string | Mapped `ec:` concept. |
| `ec:sourceArtifact` | Yes | string | Salesforce source artifact path/name. |
| `ec:nativeKind` | Yes | string | Example: `SalesforceObject`. |
| `ec:mappedBy` | Yes | string | `rule`, `human`, `ai`, `inferred`. |
| `ec:confidence` | Yes | decimal | 0.0 to 1.0. |
| `ec:provenanceStatus` | Yes | string | Direct / inferred / AI / human-confirmed status. |

### 7.4 Required Field Properties

Every `ec:Field` must have:

| Property | Required | Type | Notes |
|---|---:|---|---|
| `ec:id` | Yes | string | Stable Phoenix field node ID. |
| `ec:nativeName` | Yes | string | Salesforce field API name. |
| `ec:belongsTo` | Yes | IRI | Parent `ec:Entity`. |
| `ec:dataType` | Yes | string | Canonical field type. |
| `ec:sourceArtifact` | Yes | string | Salesforce field source artifact. |
| `ec:nativeKind` | Yes | string | Example: `SalesforceField`. |
| `ec:confidence` | Yes | decimal | Usually 1.0 for direct metadata. |
| `ec:provenanceStatus` | Yes | string | Direct / inferred / AI / human-confirmed status. |

### 7.5 Required Relationship Properties

Every `ec:Relationship` must have:

| Property | Required | Type | Notes |
|---|---:|---|---|
| `ec:id` | Yes | string | Stable relationship ID. |
| `ec:from` | Yes | IRI | Source entity. |
| `ec:to` | Yes | IRI | Target entity. |
| `ec:relationshipType` | Yes | string | Example: lookup, master-detail, inferred-business-link. |
| `ec:relationshipSource` | Yes | string | direct, inferred, ai, human-confirmed. |
| `ec:confidence` | Yes | decimal | 0.0 to 1.0. |
| `ec:sourceArtifact` | Conditionally | string | Required for direct and human-confirmed facts. |
| `ec:provenanceStatus` | Yes | string | Direct / inferred / AI / human-confirmed status. |

---

## 8. RDF Serialization Examples

### 8.1 Entity Example

```ttl
kg:entity_Account
  a ec:Entity ;
  ec:id "entity_Account" ;
  ec:nativeName "Account" ;
  ec:concept ec:Account ;
  ec:sourceArtifact "objects/Account.object-meta.xml" ;
  ec:nativeKind "SalesforceObject" ;
  ec:mappedBy "rule" ;
  ec:confidence "1.0"^^xsd:decimal ;
  ec:provenanceStatus "DirectlyFromSalesforce" .
```

### 8.2 Field Example

```ttl
kg:field_Account_Name
  a ec:Field ;
  ec:id "field_Account_Name" ;
  ec:nativeName "Name" ;
  ec:belongsTo kg:entity_Account ;
  ec:dataType "string" ;
  ec:sourceArtifact "objects/Account/fields/Name.field-meta.xml" ;
  ec:nativeKind "SalesforceField" ;
  ec:confidence "1.0"^^xsd:decimal ;
  ec:provenanceStatus "DirectlyFromSalesforce" .
```

### 8.3 Relationship Example

```ttl
kg:relationship_Contact_Account
  a ec:Relationship ;
  ec:id "relationship_Contact_Account" ;
  ec:from kg:entity_Contact ;
  ec:to kg:entity_Account ;
  ec:relationshipType "lookup" ;
  ec:relationshipSource "direct" ;
  ec:sourceArtifact "objects/Contact/fields/AccountId.field-meta.xml" ;
  ec:confidence "1.0"^^xsd:decimal ;
  ec:provenanceStatus "DirectlyFromSalesforce" .
```

### 8.4 AI-Suggested Relationship Example

```ttl
kg:relationship_Opportunity_Case_AI
  a ec:Relationship ;
  ec:id "relationship_Opportunity_Case_AI" ;
  ec:from kg:entity_Opportunity ;
  ec:to kg:entity_Case ;
  ec:relationshipType "suggested-business-link" ;
  ec:relationshipSource "ai" ;
  ec:confidence "0.62"^^xsd:decimal ;
  ec:provenanceStatus "AISuggested" .
```

AI-suggested relationships may be allowed in the graph, but they must not count as certified direct proof unless human-confirmed.

---

## 9. SHACL Shape Suite

Create one shape file per validation category.

### 9.1 Shape Severity Policy

| SHACL severity | Phoenix classification | Certificate behavior |
|---|---|---|
| `sh:Violation` | Blocking failure | Blocks certificate. |
| `sh:Warning` | Advisory | Does not block certificate. |
| `sh:Info` | Informational | Does not block certificate. |

### 9.2 Blocking Shape 1: Entity Shape

File: `server/shacl/entity-shapes.ttl`

```ttl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix ec: <https://metafore.ai/ec#> .

:EntityShape
  a sh:NodeShape ;
  sh:targetClass ec:Entity ;

  sh:property [
    sh:path ec:id ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every entity must have exactly one stable Phoenix ID." ;
  ] ;

  sh:property [
    sh:path ec:nativeName ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every entity must have a Salesforce native object name." ;
  ] ;

  sh:property [
    sh:path ec:concept ;
    sh:minCount 1 ;
    sh:severity sh:Violation ;
    sh:message "Every entity must map to an ec: concept." ;
  ] ;

  sh:property [
    sh:path ec:sourceArtifact ;
    sh:minCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every certified entity must have source provenance." ;
  ] .
```

### 9.3 Blocking Shape 2: Field Shape

File: `server/shacl/field-shapes.ttl`

```ttl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix ec: <https://metafore.ai/ec#> .

:FieldShape
  a sh:NodeShape ;
  sh:targetClass ec:Field ;

  sh:property [
    sh:path ec:id ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every field must have exactly one stable Phoenix ID." ;
  ] ;

  sh:property [
    sh:path ec:nativeName ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every field must have a Salesforce native field name." ;
  ] ;

  sh:property [
    sh:path ec:belongsTo ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:class ec:Entity ;
    sh:severity sh:Violation ;
    sh:message "Every field must belong to a valid entity." ;
  ] ;

  sh:property [
    sh:path ec:dataType ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:in ("string" "number" "boolean" "date" "datetime" "enum" "reference" "currency" "percent" "textarea" "email" "phone" "url") ;
    sh:severity sh:Violation ;
    sh:message "Every field must have a normalized canonical data type." ;
  ] ;

  sh:property [
    sh:path ec:sourceArtifact ;
    sh:minCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every certified field must trace back to a Salesforce artifact." ;
  ] .
```

### 9.4 Blocking Shape 3: Relationship Shape

File: `server/shacl/relationship-shapes.ttl`

```ttl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix ec: <https://metafore.ai/ec#> .

:RelationshipShape
  a sh:NodeShape ;
  sh:targetClass ec:Relationship ;

  sh:property [
    sh:path ec:id ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every relationship must have exactly one stable Phoenix ID." ;
  ] ;

  sh:property [
    sh:path ec:from ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:class ec:Entity ;
    sh:severity sh:Violation ;
    sh:message "Every relationship must have a valid source entity." ;
  ] ;

  sh:property [
    sh:path ec:to ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:class ec:Entity ;
    sh:severity sh:Violation ;
    sh:message "Every relationship must have a valid target entity." ;
  ] ;

  sh:property [
    sh:path ec:relationshipType ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every relationship must declare its relationship type." ;
  ] ;

  sh:property [
    sh:path ec:relationshipSource ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:in ("direct" "inferred" "ai" "human-confirmed") ;
    sh:severity sh:Violation ;
    sh:message "Every relationship must declare whether it is direct, inferred, AI-suggested, or human-confirmed." ;
  ] ;

  sh:property [
    sh:path ec:confidence ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:decimal ;
    sh:minInclusive 0.0 ;
    sh:maxInclusive 1.0 ;
    sh:severity sh:Violation ;
    sh:message "Every relationship must have a confidence score between 0.0 and 1.0." ;
  ] .
```

### 9.5 Blocking Shape 4: Provenance Shape

File: `server/shacl/provenance-shapes.ttl`

```ttl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix ec: <https://metafore.ai/ec#> .

:ProvenanceShape
  a sh:NodeShape ;
  sh:targetClass ec:Entity, ec:Field, ec:Relationship ;

  sh:property [
    sh:path ec:nativeKind ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:string ;
    sh:severity sh:Violation ;
    sh:message "Every certified node must declare its native source kind." ;
  ] ;

  sh:property [
    sh:path ec:provenanceStatus ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:in ("DirectlyFromSalesforce" "Inferred" "AISuggested" "HumanConfirmed") ;
    sh:severity sh:Violation ;
    sh:message "Every certified node must declare its provenance status." ;
  ] ;

  sh:property [
    sh:path ec:confidence ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:decimal ;
    sh:minInclusive 0.0 ;
    sh:maxInclusive 1.0 ;
    sh:severity sh:Violation ;
    sh:message "Every certified node must have a confidence score between 0.0 and 1.0." ;
  ] .
```

Implementation note: Some SHACL engines do not support comma-separated multi-class targets exactly as shown above. If the validator complains, create three separate node shapes: `EntityProvenanceShape`, `FieldProvenanceShape`, and `RelationshipProvenanceShape`.

### 9.6 Blocking Shape 5: Concept Mapping Shape

File: `server/shacl/concept-mapping-shapes.ttl`

```ttl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix ec: <https://metafore.ai/ec#> .

:ConceptMappingShape
  a sh:NodeShape ;
  sh:targetClass ec:Entity ;

  sh:property [
    sh:path ec:concept ;
    sh:minCount 1 ;
    sh:severity sh:Violation ;
    sh:message "Every entity must be mapped to an ec: concept before certification." ;
  ] ;

  sh:property [
    sh:path ec:mappedBy ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:in ("rule" "human" "ai" "inferred") ;
    sh:severity sh:Violation ;
    sh:message "Every entity concept mapping must declare how it was mapped." ;
  ] .
```

Recommended policy:

- `mappedBy = rule` is certifiable if confidence is high and provenance is direct.
- `mappedBy = human` is certifiable.
- `mappedBy = inferred` may pass structural validation but may produce an advisory.
- `mappedBy = ai` should be advisory unless human-confirmed.

### 9.7 Blocking Shape 6: Stable ID Shape

File: `server/shacl/stable-id-shapes.ttl`

```ttl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix ec: <https://metafore.ai/ec#> .

:StableIdShape
  a sh:NodeShape ;
  sh:targetClass ec:Entity, ec:Field, ec:Relationship ;

  sh:property [
    sh:path ec:id ;
    sh:minCount 1 ;
    sh:maxCount 1 ;
    sh:datatype xsd:string ;
    sh:minLength 1 ;
    sh:pattern "^[A-Za-z0-9_:\\-.]+$" ;
    sh:severity sh:Violation ;
    sh:message "Every certified node must have a non-empty stable ID using safe characters." ;
  ] .
```

Again, split into per-class shapes if the SHACL engine does not support multi-target classes in this style.

### 9.8 Advisory Shape: AI and Inferred Facts

File: `server/shacl/advisory-shapes.ttl`

```ttl
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix ec: <https://metafore.ai/ec#> .

:LowConfidenceRelationshipShape
  a sh:NodeShape ;
  sh:targetClass ec:Relationship ;

  sh:property [
    sh:path ec:confidence ;
    sh:minInclusive 0.75 ;
    sh:datatype xsd:decimal ;
    sh:severity sh:Warning ;
    sh:message "Relationship confidence is below the recommended advisory threshold." ;
  ] .
```

Note: This warning will apply to all relationships below 0.75, including valid inferred or AI relationships. It should not block certification.

For stricter AI handling, implement code-level policy rather than relying only on SHACL:

```text
If relationshipSource === "ai" and provenanceStatus !== "HumanConfirmed":
  - allow in graph
  - exclude from certified relationship census
  - show advisory warning
```

---

## 10. Backend Implementation

### 10.1 TypeScript Types

File: `server/src/certification/shacl/types.ts`

```ts
export type ShaclSeverity = 'Violation' | 'Warning' | 'Info';

export interface ShaclValidationFinding {
  id: string;
  severity: ShaclSeverity;
  focusNode: string;
  resultPath?: string;
  sourceShape?: string;
  message: string;
  value?: string;
}

export interface ShaclValidationSummary {
  conforms: boolean;
  blockingViolationCount: number;
  advisoryWarningCount: number;
  infoCount: number;
  validationReportHash: string;
}

export interface ShaclValidationResult {
  summary: ShaclValidationSummary;
  blockingFailures: ShaclValidationFinding[];
  advisories: ShaclValidationFinding[];
  info: ShaclValidationFinding[];
  normalizedReport: unknown;
}
```

### 10.2 KG to RDF Serializer

File: `server/src/certification/shacl/kgToRdf.ts`

Responsibilities:

- Accept final Phoenix KG JSON.
- Convert entities, fields, and relationships into Turtle or JSON-LD.
- Preserve source provenance fields.
- Use deterministic ordering for output stability.

Pseudo-code:

```ts
export function kgToTurtle(kg: PhoenixKnowledgeGraph): string {
  const triples: string[] = [];

  triples.push(prefixes());

  for (const entity of sortById(kg.entities)) {
    triples.push(entityToTurtle(entity));
  }

  for (const field of sortById(kg.fields)) {
    triples.push(fieldToTurtle(field));
  }

  for (const relationship of sortById(kg.relationships)) {
    triples.push(relationshipToTurtle(relationship));
  }

  return triples.join('\n\n');
}
```

Key requirements:

- Escape string literals correctly.
- Convert internal IDs into safe IRIs.
- Keep output deterministic.
- Do not include non-deterministic timestamps in the RDF used for validation hashing.

### 10.3 Shape Loader

File: `server/src/certification/shacl/shapeLoader.ts`

Responsibilities:

- Load all `.ttl` files from `server/shacl`.
- Concatenate them into a single shape graph.
- Cache file contents in production if desired.

Pseudo-code:

```ts
const SHAPE_FILES = [
  'prefixes.ttl',
  'entity-shapes.ttl',
  'field-shapes.ttl',
  'relationship-shapes.ttl',
  'provenance-shapes.ttl',
  'concept-mapping-shapes.ttl',
  'stable-id-shapes.ttl',
  'advisory-shapes.ttl',
];

export async function loadShaclShapes(): Promise<string> {
  const parts = await Promise.all(
    SHAPE_FILES.map((file) => fs.promises.readFile(path.join(SHACL_DIR, file), 'utf8'))
  );

  return parts.join('\n\n');
}
```

### 10.4 SHACL Validator

File: `server/src/certification/shacl/validateShacl.ts`

Recommended options:

#### Option A: Node-native validator

Use a Node-compatible SHACL library if already compatible with the repo constraints.

Potential packages to evaluate:

- `rdf-validate-shacl`
- `n3`
- `rdf-ext`

#### Option B: pySHACL sidecar

If Node SHACL support becomes painful, run `pyshacl` in a small Python sidecar or as a backend child process.

MVP recommendation:

- Try Node-native first.
- Keep validator behind a clean interface so implementation can be swapped later.

Interface:

```ts
export async function validateKnowledgeGraphWithShacl(
  kg: PhoenixKnowledgeGraph
): Promise<ShaclValidationResult> {
  const dataGraphTurtle = kgToTurtle(kg);
  const shapesGraphTurtle = await loadShaclShapes();
  const rawReport = await runShaclValidator(dataGraphTurtle, shapesGraphTurtle);
  const normalizedReport = normalizeShaclReport(rawReport);
  const validationReportHash = hashNormalizedReport(normalizedReport);

  return classifyReport(normalizedReport, validationReportHash);
}
```

### 10.5 Report Normalizer

File: `server/src/certification/shacl/normalizeShaclReport.ts`

Responsibilities:

- Convert raw SHACL engine output into stable JSON.
- Sort findings deterministically by severity, focusNode, resultPath, message.
- Remove non-deterministic metadata.
- Produce a stable hash input.

Stable normalized report shape:

```json
{
  "engine": "rdf-validate-shacl",
  "shapeSuiteVersion": "phoenix-shacl-v1",
  "conforms": true,
  "results": [
    {
      "severity": "Warning",
      "focusNode": "kg:relationship_Opportunity_Case_AI",
      "resultPath": "ec:confidence",
      "sourceShape": ":LowConfidenceRelationshipShape",
      "message": "Relationship confidence is below the recommended advisory threshold."
    }
  ]
}
```

Hashing:

```ts
export function hashNormalizedReport(report: unknown): string {
  const canonicalJson = stableStringify(report);
  return `sha256:${sha256(canonicalJson)}`;
}
```

Use an existing stable stringify dependency or implement deterministic recursive key sorting.

### 10.6 Verification Route

Add or modify:

```text
POST /api/verify/shacl
```

Request:

```json
{
  "knowledgeGraph": {
    "entities": [],
    "fields": [],
    "relationships": []
  },
  "mode": "certificate"
}
```

Response:

```json
{
  "conforms": true,
  "verdict": "Verified",
  "summary": {
    "blockingViolationCount": 0,
    "advisoryWarningCount": 2,
    "infoCount": 0,
    "validationReportHash": "sha256:abc123..."
  },
  "blockingFailures": [],
  "advisories": [
    {
      "id": "warning-1",
      "severity": "Warning",
      "focusNode": "kg:relationship_Opportunity_Case_AI",
      "resultPath": "ec:confidence",
      "message": "Relationship confidence is below the recommended advisory threshold."
    }
  ]
}
```

For non-conforming graph:

```json
{
  "conforms": false,
  "verdict": "Held",
  "summary": {
    "blockingViolationCount": 1,
    "advisoryWarningCount": 0,
    "infoCount": 0,
    "validationReportHash": "sha256:def456..."
  },
  "blockingFailures": [
    {
      "id": "violation-1",
      "severity": "Violation",
      "focusNode": "kg:field_Account_Name",
      "resultPath": "ec:sourceArtifact",
      "message": "Every certified field must trace back to a Salesforce artifact."
    }
  ],
  "advisories": []
}
```

---

## 11. Certificate Integration

### 11.1 Existing Certificate Claim Mapping

Phoenix certificate claims:

| Claim | Meaning | Evidence |
|---|---|---|
| Complete | Nothing was dropped. | Independent source census reconciled against graph. |
| Faithful | Fields were preserved. | Per-entity field-set SHA-256 checksums. |
| Compliant | Verification passed and provenance exists. | SHACL conformance + provenance checks. |

SHACL primarily supports the **Compliant** claim.

### 11.2 Add SHACL Evidence to Certificate Payload

Extend certificate evidence schema:

```ts
export interface CertificateEvidence {
  sourceCensusHash: string;
  graphFingerprint: string;
  fieldSetChecksums: Record<string, string>;
  reconciliation: {
    entities: ReconciliationDimension;
    fields: ReconciliationDimension;
    relationships: ReconciliationDimension;
  };
  shacl: {
    shapeSuiteVersion: string;
    conforms: boolean;
    validationReportHash: string;
    blockingViolationCount: number;
    advisoryWarningCount: number;
  };
}
```

Certificate payload example:

```json
{
  "certificateVersion": "2.1",
  "sourceSystem": "Salesforce",
  "issuedAt": "2026-06-17T12:00:00.000Z",
  "claims": {
    "complete": true,
    "faithful": true,
    "compliant": true
  },
  "evidence": {
    "sourceCensusHash": "sha256:...",
    "graphFingerprint": "sha256:...",
    "fieldSetChecksums": {
      "Account": "sha256:...",
      "Contact": "sha256:..."
    },
    "reconciliation": {
      "entities": { "sourceCount": 4, "graphCount": 4, "matched": true },
      "fields": { "sourceCount": 53, "graphCount": 53, "matched": true },
      "relationships": { "sourceCount": 8, "graphCount": 8, "matched": true }
    },
    "shacl": {
      "shapeSuiteVersion": "phoenix-shacl-v1",
      "conforms": true,
      "validationReportHash": "sha256:...",
      "blockingViolationCount": 0,
      "advisoryWarningCount": 2
    }
  },
  "signature": {
    "alg": "HMAC-SHA256",
    "keyId": "PHOENIX_CERT_KEY:v1",
    "value": "..."
  }
}
```

### 11.3 Certificate Issuance Guard

Before signing:

```ts
if (!shaclResult.summary.conforms) {
  throw new CertificateBlockedError({
    reason: 'SHACL validation failed',
    blockingFailures: shaclResult.blockingFailures,
  });
}

if (reconciliation.hasMismatch) {
  throw new CertificateBlockedError({
    reason: 'Source census does not reconcile with graph',
    reconciliation,
  });
}

if (!provenanceCoverage.meetsThreshold) {
  throw new CertificateBlockedError({
    reason: 'Required provenance coverage missing',
    provenanceCoverage,
  });
}
```

### 11.4 Certificate Verification

Update offline verification logic to include SHACL fields in the signed payload.

Verification should fail if any signed field is modified, including:

- `evidence.shacl.conforms`
- `evidence.shacl.validationReportHash`
- `evidence.shacl.blockingViolationCount`
- `claims.compliant`

---

## 12. AI / Inferred Data Certification Policy

The Phoenix brief states that the proof is deterministic and AI guesses must never be certified.

Implement this policy explicitly.

### 12.1 Relationship Certification Policy

| Relationship source | Included in graph | Included in certificate census | Blocks certificate? |
|---|---:|---:|---:|
| `direct` | Yes | Yes | No, if valid. |
| `human-confirmed` | Yes | Yes | No, if valid. |
| `inferred` | Yes | Optional / advisory | No, unless required relationship is missing. |
| `ai` | Yes | No, unless human-confirmed | No, but warning. |

### 12.2 Implementation Rule

Add a helper:

```ts
export function isCertifiableRelationship(rel: RelationshipNode): boolean {
  return (
    rel.relationshipSource === 'direct' ||
    rel.relationshipSource === 'human-confirmed' ||
    rel.provenanceStatus === 'HumanConfirmed'
  );
}
```

Use this helper in:

- Reconciliation.
- Certificate evidence generation.
- Relationship counts shown as certified.
- UI labels.

### 12.3 UI Copy

Use copy like:

```text
AI-suggested relationships are visible in the graph but are not counted as certified proof unless human-confirmed.
```

---

## 13. Frontend Implementation

### 13.1 Verification Page

Add a SHACL card to the existing Verification page.

Card states:

#### Conforming

```text
SHACL: Conforms
Blocking violations: 0
Advisories: 2
Report hash: sha256:abc123...
```

#### Held

```text
SHACL: Failed
Blocking violations: 3
Certificate is held until these issues are fixed.
```

### 13.2 SHACL Report Drawer

Component: `ShaclReportDrawer.tsx`

Columns:

| Column | Example |
|---|---|
| Severity | Blocking / Advisory |
| Node | `kg:field_Account_Name` |
| Path | `ec:sourceArtifact` |
| Message | Every certified field must trace back to a Salesforce artifact. |
| Suggested fix | Add provenance to the field node. |

Suggested fix can be generated with deterministic mapping from message/path, not AI.

### 13.3 Certificate Page

Add SHACL evidence section:

```text
Compliant: Passed
SHACL: Conforms
Shape suite: phoenix-shacl-v1
Blocking violations: 0
Advisories: 2
Validation report hash: sha256:...
```

If SHACL fails, hide or disable issue button and show:

```text
Certificate held: SHACL validation found blocking structural violations.
```

---

## 14. API Contracts

### 14.1 `POST /api/verify/shacl`

Request:

```ts
interface VerifyShaclRequest {
  knowledgeGraph: PhoenixKnowledgeGraph;
  mode?: 'draft' | 'certificate';
}
```

Response:

```ts
interface VerifyShaclResponse {
  conforms: boolean;
  verdict: 'Verified' | 'Held';
  summary: ShaclValidationSummary;
  blockingFailures: ShaclValidationFinding[];
  advisories: ShaclValidationFinding[];
  info: ShaclValidationFinding[];
}
```

### 14.2 `POST /api/certificates/issue`

Update existing request only if needed.

Response should include extended evidence:

```ts
interface IssueCertificateResponse {
  certificate: MigrationCompletenessCertificate;
  verification: {
    shacl: ShaclValidationSummary;
    reconciliation: ReconciliationSummary;
  };
}
```

Error when blocked:

```ts
interface CertificateBlockedResponse {
  error: 'CERTIFICATE_BLOCKED';
  reason: string;
  blockingFailures?: ShaclValidationFinding[];
  reconciliation?: ReconciliationSummary;
}
```

---

## 15. Testing Plan

### 15.1 Unit Tests

#### `kgToRdf.test.ts`

Test cases:

1. Serializes entity with required properties.
2. Serializes field with parent entity reference.
3. Serializes relationship with from/to references.
4. Escapes strings safely.
5. Produces deterministic output for same input order-independent graph.

#### `validateShacl.test.ts`

Fixtures:

- `valid-kg.json`: all blocking checks pass.
- `missing-provenance-kg.json`: fails provenance shape.
- `invalid-relationship-kg.json`: relationship references missing target.
- `advisory-ai-kg.json`: conforms with warning.

Assertions:

```text
valid-kg => conforms true, violations 0
missing-provenance => conforms false, violations > 0
invalid-relationship => conforms false, violations > 0
advisory-ai => conforms true, warnings > 0
```

#### `certificateEvidence.test.ts`

Test cases:

1. Certificate includes `evidence.shacl.validationReportHash`.
2. Certificate is blocked when SHACL does not conform.
3. Tampering with SHACL evidence invalidates signature.
4. Advisory warnings do not block certificate.

### 15.2 Integration Tests

End-to-end happy path:

```text
Load sample Salesforce org
Run pipeline through Knowledge Graph
Run Verification
Assert SHACL conforms
Issue certificate
Verify certificate signature
Assert certificate evidence includes SHACL hash
```

Held path:

```text
Load graph with missing field provenance
Run Verification
Assert verdict = Held
Assert certificate issue fails with CERTIFICATE_BLOCKED
```

AI advisory path:

```text
Load graph with AI-suggested relationship
Run Verification
Assert warnings > 0
Assert certificate can be issued if all blocking checks pass
Assert AI relationship is excluded from certified relationship census unless human-confirmed
```

---

## 16. Acceptance Criteria

### 16.1 Backend Acceptance Criteria

- [ ] Final KG can be serialized to RDF / Turtle or JSON-LD.
- [ ] SHACL shape suite exists under `server/shacl`.
- [ ] Backend can run SHACL validation from the final KG.
- [ ] Validation result separates blocking failures from advisories.
- [ ] Any `sh:Violation` causes Verification verdict `Held`.
- [ ] Advisory warnings do not block certification.
- [ ] Certificate issuance re-runs or verifies freshness of SHACL validation.
- [ ] Certificate payload includes SHACL conformance and validation report hash.
- [ ] Certificate signature covers the SHACL evidence.
- [ ] Tampering with SHACL evidence breaks verification.

### 16.2 Frontend Acceptance Criteria

- [ ] Verification page shows SHACL status.
- [ ] Verification page shows blocking and advisory counts.
- [ ] User can inspect SHACL findings.
- [ ] Certificate page shows SHACL evidence.
- [ ] Certificate issue button is disabled or blocked when SHACL fails.
- [ ] AI-suggested graph elements are clearly labeled as non-certified unless human-confirmed.

### 16.3 Product Acceptance Criteria

- [ ] Demo can say: “The final knowledge graph passed a formal SHACL conformance suite before certification.”
- [ ] Demo can show: “SHACL: Conforms, 0 blocking violations.”
- [ ] Demo can show the SHACL validation report hash in the certificate.
- [ ] Demo can prove tamper detection still works after SHACL evidence is added.

---

## 17. Suggested Claude Code Task Breakdown

Use the following tasks as sequential Claude Code prompts.

### Task 1: Inspect Current Verification and Certificate Code

Prompt:

```text
Inspect the current Phoenix V2 repo and identify the existing verification pipeline, knowledge graph data model, and certificate issuance/signature code. Produce a short implementation map showing which files should be changed to add SHACL validation and SHACL evidence into the certificate.
```

Expected output:

- Existing verification entrypoint.
- Existing KG type definitions.
- Existing certificate issuance code.
- Proposed file changes.

### Task 2: Add SHACL Types and Shape Files

Prompt:

```text
Add a server/shacl directory with Phoenix SHACL shape files for Entity, Field, Relationship, Provenance, Concept Mapping, Stable ID, and Advisory checks. Add TypeScript types for SHACL validation results under the certification module. Do not integrate the validator yet.
```

Expected output:

- Shape files created.
- TS types created.
- No route changes yet.

### Task 3: Implement KG to RDF Serialization

Prompt:

```text
Implement a deterministic KG-to-Turtle serializer for the existing Phoenix knowledge graph model. It should serialize entities, fields, and relationships with ec: properties needed by the SHACL shapes. Add unit tests for deterministic output and required triples.
```

Expected output:

- `kgToRdf.ts` or equivalent.
- Unit tests.
- Passing test suite.

### Task 4: Implement SHACL Validator Wrapper

Prompt:

```text
Implement a SHACL validator wrapper behind a clean validateKnowledgeGraphWithShacl(kg) function. Use a Node-native SHACL library if practical. Normalize the validation report into stable JSON, split Violation/Warning/Info, and compute a SHA-256 validationReportHash. Add tests using valid and invalid KG fixtures.
```

Expected output:

- Validator wrapper.
- Report normalizer.
- Hashing helper.
- Tests.

### Task 5: Integrate SHACL Into Verification

Prompt:

```text
Integrate validateKnowledgeGraphWithShacl into the existing Verification stage. The final verification verdict should be Held if any SHACL Violation exists and Verified if all blocking checks pass. Advisory SHACL warnings should be displayed but must not block certification.
```

Expected output:

- Verification response includes SHACL summary.
- Held/Verified behavior updated.
- Existing tests updated.

### Task 6: Add SHACL Evidence to Certificate

Prompt:

```text
Update certificate issuance so it re-runs or verifies fresh SHACL validation before signing. Add evidence.shacl to the certificate payload with shapeSuiteVersion, conforms, validationReportHash, blockingViolationCount, and advisoryWarningCount. Ensure this evidence is covered by the HMAC signature. Add tests proving tampering with SHACL evidence invalidates the certificate.
```

Expected output:

- Certificate schema updated.
- Signature payload updated.
- Tamper detection test updated.

### Task 7: Update Frontend UI

Prompt:

```text
Update the Verification and Certificate screens to show SHACL conformance, blocking violation count, advisory count, and validation report hash. Add a drawer or expandable panel to inspect SHACL findings. Ensure certificate issuance is disabled or visibly held when SHACL has blocking violations.
```

Expected output:

- Verification SHACL card.
- Certificate SHACL evidence section.
- Findings drawer/table.

### Task 8: End-to-End Demo Check

Prompt:

```text
Run the Phoenix V2 sample Salesforce org through the full pipeline. Confirm that SHACL conforms, the certificate includes the validation report hash, certificate verification succeeds, and modifying the SHACL evidence breaks verification.
```

Expected output:

- Build/test output.
- Demo notes.
- Any remaining gaps.

---

## 18. Implementation Guardrails

1. **Never certify AI guesses.**
   AI-suggested relationships may be visible, but do not count them as certified proof unless human-confirmed.

2. **Do not make SHACL non-deterministic.**
   No timestamps or random IDs in validation report hashes.

3. **Do not rely only on graph self-consistency.**
   SHACL validates structure. Completeness still requires independent source census reconciliation.

4. **Do not sign raw full metadata.**
   The existing privacy stance says certificate signing sends only hashes, not data. Keep this invariant.

5. **Do not make advisories block certification.**
   Only `sh:Violation` blocks.

6. **Keep shape suite versioned.**
   Include `shapeSuiteVersion` in the report and certificate evidence.

7. **Keep validation swappable.**
   Hide validator implementation behind a TypeScript interface so the team can switch from Node-native SHACL to pySHACL if needed.

---

## 19. Rollout Plan

### Phase 1: Backend Proof MVP

- KG to RDF serializer.
- Six blocking SHACL shapes.
- SHACL validator wrapper.
- Certificate evidence integration.
- Tests.

### Phase 2: UI

- Verification SHACL status card.
- SHACL findings drawer.
- Certificate SHACL evidence panel.

### Phase 3: Hardening

- Shape suite versioning.
- More precise Salesforce-specific shapes.
- Better fix suggestions.
- Optional report export.
- Certificate history integration later.

---

## 20. Final Target Behavior

When the final Salesforce Knowledge Graph extraction completes, Phoenix should do this:

```text
1. Serialize final KG to RDF.
2. Run Phoenix SHACL shape suite.
3. If SHACL violations exist:
   - mark Verification as Held
   - show exact failures and suggested fixes
   - block certificate issuance
4. If SHACL conforms:
   - run independent reconciliation
   - compute field-set checksums
   - hash normalized SHACL validation report
   - include SHACL hash in signed certificate payload
   - issue Migration Completeness Certificate
5. Verify certificate offline by recomputing HMAC over the signed payload.
```

The result is a stronger Phoenix proof story:

> The Salesforce knowledge graph was not only extracted and reconciled; it also passed a formal SHACL conformance suite before the Migration Completeness Certificate was signed.

