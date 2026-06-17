/**
 * SHACL Certification — deterministic structural validation of the final
 * Phoenix Knowledge Graph before the Migration Completeness Certificate is
 * signed.
 *
 * The browser serializes its KnowledgeGraph + concept mapping into a neutral
 * "Phoenix graph" (entities / fields / relationships with ec: properties); the
 * server turns that into RDF/Turtle, runs the versioned SHACL shape suite, and
 * normalizes + hashes the validation report. The report hash is folded into the
 * signed certificate evidence so any tampering breaks the signature.
 *
 * The shape suite lives in server/shacl/*.ttl. The validator is hidden behind
 * validateKnowledgeGraphWithShacl() so the engine can be swapped later.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import ParserN3 from "@rdfjs/parser-n3";
import SHACLValidator from "rdf-validate-shacl";
// Use the validator's own RDF environment (DataFactory + DatasetFactory +
// clownface) so the data graph, shapes graph, and validator share one factory.
import rdf from "rdf-validate-shacl/src/defaultEnv.js";
import { Readable } from "node:stream";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SHACL_DIR = path.join(__dirname, "shacl");

export const SHAPE_SUITE_VERSION = "phoenix-shacl-v1";

const SHAPE_FILES = [
  "prefixes.ttl",
  "entity-shapes.ttl",
  "field-shapes.ttl",
  "relationship-shapes.ttl",
  "provenance-shapes.ttl",
  "concept-mapping-shapes.ttl",
  "stable-id-shapes.ttl",
  "advisory-shapes.ttl",
];

const EC = "https://metafore.ai/ec#";
const KG = "https://metafore.ai/kg/";
const XSD = "http://www.w3.org/2001/XMLSchema#";

const ALLOWED_DATATYPES = new Set([
  "string", "number", "boolean", "date", "datetime", "enum", "reference",
  "currency", "percent", "textarea", "email", "phone", "url",
]);

function sha256(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

// --- Canonical JSON (sorted keys) for deterministic hashing ----------------
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

// --- Turtle helpers --------------------------------------------------------
function esc(str) {
  return String(str)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}

/** A Phoenix node IRI is built from a safe-charactered id under the kg: ns. */
function iri(id) {
  return `kg:${String(id).replace(/[^A-Za-z0-9_:\-.]/g, "_")}`;
}

function lit(value) {
  return `"${esc(value)}"`;
}

function decimalLit(value) {
  const n = Number(value);
  const safe = Number.isFinite(n) ? n : 0;
  // Always render with a decimal point so it is a valid xsd:decimal.
  const text = Number.isInteger(safe) ? `${safe}.0` : String(safe);
  return `"${text}"^^xsd:decimal`;
}

function sortById(items) {
  return [...(items || [])].sort((a, b) =>
    String(a.id).localeCompare(String(b.id))
  );
}

function entityToTurtle(e) {
  const lines = [`${iri(e.id)}`, `  a ec:Entity ;`];
  lines.push(`  ec:id ${lit(e.id)} ;`);
  if (e.nativeName != null) lines.push(`  ec:nativeName ${lit(e.nativeName)} ;`);
  if (e.concept != null) lines.push(`  ec:concept ${lit(e.concept)} ;`);
  if (e.sourceArtifact != null) lines.push(`  ec:sourceArtifact ${lit(e.sourceArtifact)} ;`);
  if (e.nativeKind != null) lines.push(`  ec:nativeKind ${lit(e.nativeKind)} ;`);
  if (e.mappedBy != null) lines.push(`  ec:mappedBy ${lit(e.mappedBy)} ;`);
  if (e.confidence != null) lines.push(`  ec:confidence ${decimalLit(e.confidence)} ;`);
  if (e.provenanceStatus != null) lines.push(`  ec:provenanceStatus ${lit(e.provenanceStatus)} ;`);
  return finishBlock(lines);
}

function fieldToTurtle(f) {
  const lines = [`${iri(f.id)}`, `  a ec:Field ;`];
  lines.push(`  ec:id ${lit(f.id)} ;`);
  if (f.nativeName != null) lines.push(`  ec:nativeName ${lit(f.nativeName)} ;`);
  if (f.belongsTo != null) lines.push(`  ec:belongsTo ${iri(f.belongsTo)} ;`);
  if (f.dataType != null) lines.push(`  ec:dataType ${lit(f.dataType)} ;`);
  if (f.sourceArtifact != null) lines.push(`  ec:sourceArtifact ${lit(f.sourceArtifact)} ;`);
  if (f.nativeKind != null) lines.push(`  ec:nativeKind ${lit(f.nativeKind)} ;`);
  if (f.confidence != null) lines.push(`  ec:confidence ${decimalLit(f.confidence)} ;`);
  if (f.provenanceStatus != null) lines.push(`  ec:provenanceStatus ${lit(f.provenanceStatus)} ;`);
  return finishBlock(lines);
}

function relationshipToTurtle(r) {
  const lines = [`${iri(r.id)}`, `  a ec:Relationship ;`];
  lines.push(`  ec:id ${lit(r.id)} ;`);
  if (r.from != null) lines.push(`  ec:from ${iri(r.from)} ;`);
  if (r.to != null) lines.push(`  ec:to ${iri(r.to)} ;`);
  if (r.relationshipType != null) lines.push(`  ec:relationshipType ${lit(r.relationshipType)} ;`);
  if (r.relationshipSource != null) lines.push(`  ec:relationshipSource ${lit(r.relationshipSource)} ;`);
  if (r.sourceArtifact != null) lines.push(`  ec:sourceArtifact ${lit(r.sourceArtifact)} ;`);
  if (r.confidence != null) lines.push(`  ec:confidence ${decimalLit(r.confidence)} ;`);
  if (r.provenanceStatus != null) lines.push(`  ec:provenanceStatus ${lit(r.provenanceStatus)} ;`);
  return finishBlock(lines);
}

/** Replace the trailing " ;" of the last property with " ." to close the block. */
function finishBlock(lines) {
  const last = lines.length - 1;
  lines[last] = lines[last].replace(/ ;$/, " .");
  return lines.join("\n");
}

function prefixes() {
  return [
    `@prefix ec: <${EC}> .`,
    `@prefix kg: <${KG}> .`,
    `@prefix xsd: <${XSD}> .`,
  ].join("\n");
}

/** Serialize a Phoenix graph to deterministic Turtle. */
export function kgToTurtle(kg) {
  const parts = [prefixes()];
  for (const e of sortById(kg.entities)) parts.push(entityToTurtle(e));
  for (const f of sortById(kg.fields)) parts.push(fieldToTurtle(f));
  for (const r of sortById(kg.relationships)) parts.push(relationshipToTurtle(r));
  return parts.join("\n\n");
}

// --- Shape loading ---------------------------------------------------------
let shapesCache = null;
function loadShaclShapes() {
  if (shapesCache) return shapesCache;
  const parts = SHAPE_FILES.map((file) =>
    fs.readFileSync(path.join(SHACL_DIR, file), "utf8")
  );
  shapesCache = parts.join("\n\n");
  return shapesCache;
}

// --- Turtle -> RDF dataset -------------------------------------------------
async function parseTurtle(turtle) {
  const parser = new ParserN3({ factory: rdf });
  const stream = parser.import(Readable.from([turtle]));
  const quads = [];
  for await (const quad of stream) quads.push(quad);
  return rdf.dataset(quads);
}

function localName(term) {
  if (!term) return undefined;
  const value = term.value || "";
  const hashed = value.split("#");
  if (hashed.length > 1) return hashed[hashed.length - 1];
  const slashed = value.split("/");
  return slashed[slashed.length - 1] || value;
}

function severityName(term) {
  const ln = localName(term);
  if (ln === "Violation" || ln === "Warning" || ln === "Info") return ln;
  return "Violation";
}

// --- Normalize the SHACL report into stable JSON ---------------------------
function normalizeReport(report) {
  const results = report.results.map((r) => ({
    severity: severityName(r.severity),
    focusNode: r.focusNode ? r.focusNode.value : "",
    resultPath: r.path ? r.path.value : undefined,
    sourceShape:
      r.sourceShape && r.sourceShape.termType === "NamedNode"
        ? r.sourceShape.value
        : undefined,
    message: (r.message || [])
      .map((m) => m.value)
      .join(" ")
      .trim(),
    value: r.value && r.value.value !== undefined ? r.value.value : undefined,
  }));

  results.sort((a, b) => {
    const order = { Violation: 0, Warning: 1, Info: 2 };
    return (
      (order[a.severity] - order[b.severity]) ||
      a.focusNode.localeCompare(b.focusNode) ||
      String(a.resultPath || "").localeCompare(String(b.resultPath || "")) ||
      a.message.localeCompare(b.message)
    );
  });

  return {
    engine: "rdf-validate-shacl",
    shapeSuiteVersion: SHAPE_SUITE_VERSION,
    conforms: report.conforms,
    results,
  };
}

function toFinding(r, index) {
  return {
    id: `${r.severity.toLowerCase()}-${index + 1}`,
    severity: r.severity,
    focusNode: shortIri(r.focusNode),
    resultPath: shortIri(r.resultPath),
    sourceShape: shortIri(r.sourceShape),
    message: r.message,
    value: r.value,
  };
}

function shortIri(value) {
  if (value == null) return value;
  return String(value).replace(KG, "kg:").replace(EC, "ec:");
}

/**
 * Validate a Phoenix knowledge graph against the SHACL shape suite.
 * Returns blocking failures (Violation), advisories (Warning), info, a stable
 * normalized report, and a SHA-256 validationReportHash.
 */
export async function validateKnowledgeGraphWithShacl(kg) {
  if (!kg || typeof kg !== "object") {
    throw new Error("Invalid knowledge graph payload.");
  }
  const graph = {
    entities: Array.isArray(kg.entities) ? kg.entities : [],
    fields: Array.isArray(kg.fields) ? kg.fields : [],
    relationships: Array.isArray(kg.relationships) ? kg.relationships : [],
  };

  const dataTurtle = kgToTurtle(graph);
  const shapesTurtle = loadShaclShapes();

  const [dataDataset, shapesDataset] = await Promise.all([
    parseTurtle(dataTurtle),
    parseTurtle(shapesTurtle),
  ]);

  const validator = new SHACLValidator(shapesDataset, { factory: rdf });
  const report = validator.validate(dataDataset);
  const normalized = normalizeReport(report);

  const validationReportHash = `sha256:${sha256(canonical(normalized))}`;

  const blockingFailures = [];
  const advisories = [];
  const info = [];
  normalized.results.forEach((r, i) => {
    const finding = toFinding(r, i);
    if (r.severity === "Violation") blockingFailures.push(finding);
    else if (r.severity === "Warning") advisories.push(finding);
    else info.push(finding);
  });

  const conforms = blockingFailures.length === 0;

  return {
    summary: {
      conforms,
      blockingViolationCount: blockingFailures.length,
      advisoryWarningCount: advisories.length,
      infoCount: info.length,
      validationReportHash,
      shapeSuiteVersion: SHAPE_SUITE_VERSION,
    },
    blockingFailures,
    advisories,
    info,
    normalizedReport: normalized,
  };
}

export { ALLOWED_DATATYPES };
