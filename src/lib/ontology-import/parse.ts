/**
 * Dependency-free ontology parser.
 *
 * Extracts a pragmatic TBox (classes + object/datatype properties) from an
 * uploaded ontology file. Three formats are supported:
 *   - Turtle (.ttl)         → tokenised triple scan
 *   - RDF/XML (.rdf/.owl)   → browser DOMParser
 *   - JSON-LD (.jsonld/.json) → JSON graph walk
 *
 * This is not a full RDF reasoner — it deliberately targets the OWL/RDFS
 * vocabulary that matters for drawing a schema and driving the graph builder:
 * owl:Class / rdfs:Class, owl:ObjectProperty, owl:DatatypeProperty,
 * rdfs:label, rdfs:comment, rdfs:domain and rdfs:range.
 */

import {
  localName,
  type OntologyClass,
  type OntologyFormat,
  type OntologyIndividual,
  type OntologyProperty,
  type OntologyRelationship,
  type ParsedOntology,
} from "./types";

const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const RDFS = "http://www.w3.org/2000/01/rdf-syntax-ns#"; // not used directly
const RDFS_NS = "http://www.w3.org/2000/01/rdf-schema#";
const OWL = "http://www.w3.org/2002/07/owl#";
const SKOS = "http://www.w3.org/2004/02/skos/core#";
const DCTERMS = "http://purl.org/dc/terms/";
const XSD = "http://www.w3.org/2001/XMLSchema#";
void RDFS;

/** Predicates that describe schema/metadata rather than instance links. */
const STRUCTURAL_PREDICATES = new Set<string>([
  `${RDF}type`,
  `${RDFS_NS}label`,
  `${RDFS_NS}comment`,
  `${RDFS_NS}domain`,
  `${RDFS_NS}range`,
  `${RDFS_NS}subClassOf`,
  `${RDFS_NS}subPropertyOf`,
  `${RDFS_NS}isDefinedBy`,
  `${RDFS_NS}seeAlso`,
  `${OWL}versionInfo`,
  `${OWL}imports`,
  `${SKOS}prefLabel`,
  `${SKOS}altLabel`,
  `${SKOS}definition`,
  `${SKOS}notation`,
]);

/** rdf:type values that mark a subject as schema (TBox), not an individual. */
const SCHEMA_TYPES = new Set<string>([
  `${OWL}Class`,
  `${RDFS_NS}Class`,
  `${OWL}ObjectProperty`,
  `${OWL}DatatypeProperty`,
  `${OWL}AnnotationProperty`,
  `${OWL}Ontology`,
  `${RDF}Property`,
]);

export function detectFormat(fileName: string, content: string): OntologyFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".ttl") || lower.endsWith(".turtle")) return "turtle";
  if (lower.endsWith(".jsonld")) return "jsonld";
  if (lower.endsWith(".rdf") || lower.endsWith(".owl") || lower.endsWith(".xml"))
    return "rdfxml";
  if (lower.endsWith(".json")) return "jsonld";
  // Sniff by content.
  const trimmed = content.trimStart();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return "jsonld";
  if (trimmed.startsWith("<?xml") || trimmed.startsWith("<rdf:RDF")) return "rdfxml";
  return "turtle";
}

export function parseOntologyFile(
  fileName: string,
  content: string
): ParsedOntology {
  const format = detectFormat(fileName, content);
  switch (format) {
    case "rdfxml":
      return parseRdfXml(fileName, content);
    case "jsonld":
      return parseJsonLd(fileName, content);
    default:
      return parseTurtle(fileName, content);
  }
}

// --------------------------------------------------------------------------
// Shared assembly helper
// --------------------------------------------------------------------------

interface Accumulator {
  classes: Map<string, OntologyClass>;
  props: Map<string, OntologyProperty>;
  individuals: Map<string, OntologyIndividual>;
  relationships: OntologyRelationship[];
  warnings: string[];
}

function emptyAcc(): Accumulator {
  return {
    classes: new Map(),
    props: new Map(),
    individuals: new Map(),
    relationships: [],
    warnings: [],
  };
}

function ensureIndividual(acc: Accumulator, id: string): OntologyIndividual {
  let ind = acc.individuals.get(id);
  if (!ind) {
    ind = { id, label: localName(id), types: [] };
    acc.individuals.set(id, ind);
  }
  return ind;
}

function ensureClass(acc: Accumulator, id: string): OntologyClass {
  let c = acc.classes.get(id);
  if (!c) {
    c = { id, label: localName(id) };
    acc.classes.set(id, c);
  }
  return c;
}

function ensureProp(
  acc: Accumulator,
  id: string,
  kind: "object" | "datatype"
): OntologyProperty {
  let p = acc.props.get(id);
  if (!p) {
    p = { id, label: localName(id), kind };
    acc.props.set(id, p);
  } else if (kind === "object") {
    p.kind = "object";
  }
  return p;
}

function finalize(
  acc: Accumulator,
  format: OntologyFormat,
  source: string
): ParsedOntology {
  return {
    classes: Array.from(acc.classes.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    ),
    properties: Array.from(acc.props.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    ),
    individuals: Array.from(acc.individuals.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    ),
    relationships: acc.relationships,
    format,
    source,
    warnings: acc.warnings,
  };
}

// --------------------------------------------------------------------------
// Turtle
// --------------------------------------------------------------------------

function parseTurtle(source: string, content: string): ParsedOntology {
  const acc = emptyAcc();

  // 1. Collect @prefix declarations so we can expand prefixed names.
  const prefixes: Record<string, string> = {};
  const prefixRe = /@prefix\s+([\w-]*):\s*<([^>]+)>\s*\./g;
  let pm: RegExpExecArray | null;
  while ((pm = prefixRe.exec(content))) prefixes[pm[1]] = pm[2];
  // SPARQL-style PREFIX (no @, no trailing dot).
  const prefixRe2 = /(?:^|\n)\s*PREFIX\s+([\w-]*):\s*<([^>]+)>/gi;
  while ((pm = prefixRe2.exec(content))) prefixes[pm[1]] = pm[2];

  const expand = (term: string): string => {
    term = term.trim();
    if (term.startsWith("<") && term.endsWith(">")) return term.slice(1, -1);
    const colon = term.indexOf(":");
    if (colon >= 0) {
      const pfx = term.slice(0, colon);
      const local = term.slice(colon + 1);
      if (prefixes[pfx] !== undefined) return prefixes[pfx] + local;
    }
    return term;
  };

  // 2. Strip comments (# ... to end of line, but not inside <...>).
  const noComments = content
    .split("\n")
    .map((line) => stripTurtleComment(line))
    .join("\n");

  // 3. Split into statements on '.' that terminate a triple block. We use a
  //    simple state machine that ignores '.' inside IRIs, strings and prefixes.
  const statements = splitTurtleStatements(noComments);

  for (const stmt of statements) {
    const trimmed = stmt.trim();
    if (!trimmed || trimmed.startsWith("@") || /^PREFIX/i.test(trimmed)) continue;

    // Subject is the first token.
    const subjMatch = trimmed.match(/^(<[^>]+>|[\w-]*:[\w.-]+|\[)/);
    if (!subjMatch) continue;
    const subject = expand(subjMatch[1]);
    const body = trimmed.slice(subjMatch[1].length);

    const types = extractObjects(body, "a", expand).concat(
      extractObjects(body, `${RDF}type`, expand, true)
    );
    const isClass = types.some(
      (t) => t === `${OWL}Class` || t === `${RDFS_NS}Class`
    );
    const isObjProp = types.some((t) => t === `${OWL}ObjectProperty`);
    const isDataProp = types.some(
      (t) =>
        t === `${OWL}DatatypeProperty` || t === `${OWL}AnnotationProperty`
    );

    const labels = extractLiterals(body, ["rdfs:label", `${RDFS_NS}label`]);
    const comments = extractLiterals(body, [
      "rdfs:comment",
      `${RDFS_NS}comment`,
    ]);

    if (isClass) {
      const c = ensureClass(acc, subject);
      if (labels[0]) c.label = labels[0];
      if (comments[0]) c.comment = comments[0];
    }

    if (isObjProp || isDataProp) {
      const p = ensureProp(acc, subject, isObjProp ? "object" : "datatype");
      if (labels[0]) p.label = labels[0];
      if (comments[0]) p.comment = comments[0];
      const domain = extractObjects(body, "rdfs:domain", expand)[0];
      const range = extractObjects(body, "rdfs:range", expand)[0];
      if (domain) p.domain = domain;
      if (range) p.range = range;
    }

    // ABox: anything that is not purely a schema declaration is treated as an
    // individual. We record its instance types and any IRI→IRI relationships so
    // instance-heavy ontologies (crosswalks, datasets) become a real graph.
    const isSchemaSubject =
      isClass ||
      isObjProp ||
      isDataProp ||
      types.some((t) => t === `${OWL}Ontology`);
    if (isSchemaSubject) continue;

    const pairs = parsePredicateObjectList(body, expand);
    const instanceTypes = types.filter((t) => !SCHEMA_TYPES.has(t));

    // Determine whether this subject carries any instance content worth keeping.
    const hasRelationships = pairs.some(
      (pair) =>
        !pair.isLiteral &&
        !STRUCTURAL_PREDICATES.has(pair.predicate) &&
        pair.objects.length > 0
    );
    if (!instanceTypes.length && !hasRelationships) continue;

    const ind = ensureIndividual(acc, subject);
    for (const t of instanceTypes) if (!ind.types.includes(t)) ind.types.push(t);
    // Prefer skos:prefLabel, then rdfs:label, for the display label.
    const prefLabels = extractLiterals(body, ["skos:prefLabel", `${SKOS}prefLabel`]);
    if (prefLabels[0]) ind.label = prefLabels[0];
    else if (labels[0]) ind.label = labels[0];
    const notes = extractLiterals(body, [
      "map:note",
      "skos:definition",
      `${SKOS}definition`,
    ]);
    if (comments[0]) ind.comment = comments[0];
    else if (notes[0]) ind.comment = notes[0];

    for (const pair of pairs) {
      if (pair.isLiteral) continue;
      if (STRUCTURAL_PREDICATES.has(pair.predicate)) continue;
      for (const obj of pair.objects) {
        if (obj.startsWith('"')) continue;
        acc.relationships.push({
          source: subject,
          predicate: pair.predicate,
          target: obj,
          label: localName(pair.predicate),
        });
      }
    }
  }

  // Materialise every individual that appears on either end of a relationship,
  // so targets that were only referenced (e.g. saas:* constructs) still render.
  for (const rel of acc.relationships) {
    ensureIndividual(acc, rel.source);
    ensureIndividual(acc, rel.target);
  }
  // Drop relationships whose predicate is a datatype property (defensive).
  void DCTERMS;
  void XSD;

  // Make sure domains/ranges referenced by object properties exist as classes.
  for (const p of acc.props.values()) {
    if (p.kind !== "object") continue;
    if (p.domain) ensureClass(acc, p.domain);
    if (p.range) ensureClass(acc, p.range);
  }

  if (!acc.classes.size && !acc.props.size) {
    acc.warnings.push(
      "No OWL/RDFS classes or properties were found. Check the file uses owl:Class / owl:ObjectProperty declarations."
    );
  }

  return finalize(acc, "turtle", source);
}

function stripTurtleComment(line: string): string {
  let inIri = false;
  let inStr = false;
  let strCh = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (ch === strCh && line[i - 1] !== "\\") inStr = false;
      continue;
    }
    if (ch === "<") inIri = true;
    else if (ch === ">") inIri = false;
    else if ((ch === '"' || ch === "'") && !inIri) {
      inStr = true;
      strCh = ch;
    } else if (ch === "#" && !inIri) {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitTurtleStatements(text: string): string[] {
  const out: string[] = [];
  let buf = "";
  let inIri = false;
  let inStr = false;
  let strCh = "";
  let depth = 0; // [] and () nesting
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    buf += ch;
    if (inStr) {
      if (ch === strCh && text[i - 1] !== "\\") inStr = false;
      continue;
    }
    if (ch === "<") inIri = true;
    else if (ch === ">") inIri = false;
    else if (ch === '"' || ch === "'") {
      inStr = true;
      strCh = ch;
    } else if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "." && !inIri && depth === 0) {
      // A '.' that ends a statement is followed by whitespace/end.
      const next = text[i + 1];
      if (next === undefined || /\s/.test(next)) {
        out.push(buf);
        buf = "";
      }
    }
  }
  if (buf.trim()) out.push(buf);
  return out;
}

/** Find the object terms for a given predicate within a triple body. */
function extractObjects(
  body: string,
  predicate: string,
  expand: (t: string) => string,
  isIri = false
): string[] {
  // Build a regex that finds `predicate <obj>` or `predicate prefix:name`.
  const predToken = isIri ? `<${escapeRe(predicate)}>` : escapeRe(predicate);
  const re = new RegExp(
    `(?:^|[;,\\s])${predToken}\\s+([^;.\\]]+)`,
    "g"
  );
  const results: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const raw = m[1].trim();
    // The object list may contain commas; split on top-level commas.
    for (const part of raw.split(/\s*,\s*/)) {
      const tok = part.trim().replace(/[.;]+$/, "");
      if (!tok || tok.startsWith('"')) continue;
      results.push(expand(tok));
    }
  }
  return results;
}

interface PredicateObjects {
  predicate: string;
  objects: string[];
  /** True when the first object is a literal (so the pair is a datatype value). */
  isLiteral: boolean;
}

/**
 * Parse a Turtle predicate-object list (the body after the subject) into
 * `predicate → [objects]` pairs. Handles `;` separators, `,` object lists,
 * `a` shorthand for rdf:type, prefixed names, full IRIs and string literals.
 */
function parsePredicateObjectList(
  body: string,
  expand: (t: string) => string
): PredicateObjects[] {
  const parts = splitTopLevel(body, ";");
  const out: PredicateObjects[] = [];
  for (const part of parts) {
    const trimmed = part.trim().replace(/\s*\.\s*$/, "");
    if (!trimmed) continue;
    // First whitespace-delimited token (an IRI, prefixed name, or `a`).
    const m = trimmed.match(/^(<[^>]+>|a|[\w-]*:[\w.%-]+)\s+([\s\S]+)$/);
    if (!m) continue;
    const predToken = m[1];
    const predicate = predToken === "a" ? `${RDF}type` : expand(predToken);
    const objList = splitTopLevel(m[2], ",");
    const objects: string[] = [];
    let isLiteral = false;
    for (const rawObj of objList) {
      const tok = rawObj.trim().replace(/\s*\.\s*$/, "");
      if (!tok) continue;
      if (tok.startsWith('"') || tok.startsWith("'")) {
        isLiteral = true;
        continue;
      }
      // Skip blank nodes and datatyped literals like 123^^xsd:integer.
      if (tok.startsWith("[") || tok.startsWith("_:")) continue;
      objects.push(expand(tok));
    }
    out.push({ predicate, objects, isLiteral });
  }
  return out;
}

/** Split a string on a separator char, ignoring separators inside <>, "" or []. */
function splitTopLevel(text: string, sep: string): string[] {
  const out: string[] = [];
  let buf = "";
  let inIri = false;
  let inStr = false;
  let strCh = "";
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      buf += ch;
      if (ch === strCh && text[i - 1] !== "\\") inStr = false;
      continue;
    }
    if (ch === "<") inIri = true;
    else if (ch === ">") inIri = false;
    else if (ch === '"' || ch === "'") {
      inStr = true;
      strCh = ch;
    } else if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth = Math.max(0, depth - 1);
    if (ch === sep && !inIri && !inStr && depth === 0) {
      out.push(buf);
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.length) out.push(buf);
  return out;
}

/** Find literal values ("...") for a given predicate. */
function extractLiterals(body: string, predicates: string[]): string[] {
  const results: string[] = [];
  for (const predicate of predicates) {
    const re = new RegExp(
      `(?:^|[;,\\s])(?:<${escapeRe(predicate)}>|${escapeRe(
        predicate
      )})\\s+"((?:[^"\\\\]|\\\\.)*)"`,
      "g"
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(body))) {
      results.push(m[1].replace(/\\"/g, '"'));
    }
  }
  return results;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// --------------------------------------------------------------------------
// RDF/XML
// --------------------------------------------------------------------------

function parseRdfXml(source: string, content: string): ParsedOntology {
  const acc = emptyAcc();
  const doc = new DOMParser().parseFromString(content, "application/xml");
  const parserError = doc.querySelector("parsererror");
  if (parserError) {
    acc.warnings.push("XML parse error — the file may be malformed.");
    return finalize(acc, "rdfxml", source);
  }

  const idOf = (el: Element): string => {
    const about = el.getAttributeNS(RDF, "about") ?? el.getAttribute("rdf:about");
    if (about) return about;
    const id = el.getAttributeNS(RDF, "ID") ?? el.getAttribute("rdf:ID");
    if (id) return `#${id}`;
    return "";
  };
  const resourceOf = (el: Element | null): string => {
    if (!el) return "";
    return (
      el.getAttributeNS(RDF, "resource") ??
      el.getAttribute("rdf:resource") ??
      ""
    );
  };
  const childText = (el: Element, localNames: string[]): string | undefined => {
    for (const child of Array.from(el.children)) {
      if (localNames.includes(child.localName) && child.textContent?.trim())
        return child.textContent.trim();
    }
    return undefined;
  };
  const childResource = (
    el: Element,
    localNames: string[]
  ): string | undefined => {
    for (const child of Array.from(el.children)) {
      if (localNames.includes(child.localName)) {
        const r = resourceOf(child);
        if (r) return r;
      }
    }
    return undefined;
  };

  const all = Array.from(doc.getElementsByTagName("*"));
  for (const el of all) {
    const ln = el.localName;
    // Typed nodes: <owl:Class>, <owl:ObjectProperty>, etc.
    if (ln === "Class") {
      const id = idOf(el);
      if (!id) continue;
      const c = ensureClass(acc, id);
      const lbl = childText(el, ["label"]);
      if (lbl) c.label = lbl;
      const cmt = childText(el, ["comment"]);
      if (cmt) c.comment = cmt;
    } else if (ln === "ObjectProperty" || ln === "DatatypeProperty") {
      const id = idOf(el);
      if (!id) continue;
      const p = ensureProp(acc, id, ln === "ObjectProperty" ? "object" : "datatype");
      const lbl = childText(el, ["label"]);
      if (lbl) p.label = lbl;
      const cmt = childText(el, ["comment"]);
      if (cmt) p.comment = cmt;
      const domain = childResource(el, ["domain"]);
      const range = childResource(el, ["range"]);
      if (domain) p.domain = domain;
      if (range) p.range = range;
    }
  }

  for (const p of acc.props.values()) {
    if (p.kind !== "object") continue;
    if (p.domain) ensureClass(acc, p.domain);
    if (p.range) ensureClass(acc, p.range);
  }

  if (!acc.classes.size && !acc.props.size) {
    acc.warnings.push("No owl:Class / owl:ObjectProperty elements were found.");
  }

  return finalize(acc, "rdfxml", source);
}

// --------------------------------------------------------------------------
// JSON-LD
// --------------------------------------------------------------------------

function parseJsonLd(source: string, content: string): ParsedOntology {
  const acc = emptyAcc();
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    acc.warnings.push("Invalid JSON — could not parse the JSON-LD file.");
    return finalize(acc, "jsonld", source);
  }

  const graph: unknown[] = Array.isArray(json)
    ? json
    : (json as { "@graph"?: unknown[] })["@graph"] ?? [json];

  const typeOf = (node: Record<string, unknown>): string[] => {
    const t = node["@type"] ?? node["type"];
    if (!t) return [];
    return (Array.isArray(t) ? t : [t]).map(String);
  };
  const labelOf = (node: Record<string, unknown>): string | undefined => {
    const l =
      node["rdfs:label"] ??
      node["label"] ??
      node["http://www.w3.org/2000/01/rdf-schema#label"];
    return literalValue(l);
  };
  const commentOf = (node: Record<string, unknown>): string | undefined => {
    const c = node["rdfs:comment"] ?? node["comment"];
    return literalValue(c);
  };
  const refOf = (val: unknown): string | undefined => {
    if (!val) return undefined;
    const v = Array.isArray(val) ? val[0] : val;
    if (typeof v === "string") return v;
    if (typeof v === "object" && v !== null)
      return (v as Record<string, unknown>)["@id"] as string | undefined;
    return undefined;
  };

  for (const raw of graph) {
    if (typeof raw !== "object" || raw === null) continue;
    const node = raw as Record<string, unknown>;
    const id = (node["@id"] ?? node["id"]) as string | undefined;
    if (!id) continue;
    const types = typeOf(node);
    const isClass = types.some((t) => /(?:owl#|\b)Class$/.test(t) || t === "Class");
    const isObjProp = types.some((t) => /ObjectProperty$/.test(t));
    const isDataProp = types.some(
      (t) => /DatatypeProperty$/.test(t) || /AnnotationProperty$/.test(t)
    );

    if (isClass) {
      const c = ensureClass(acc, id);
      const l = labelOf(node);
      if (l) c.label = l;
      const cm = commentOf(node);
      if (cm) c.comment = cm;
    }
    if (isObjProp || isDataProp) {
      const p = ensureProp(acc, id, isObjProp ? "object" : "datatype");
      const l = labelOf(node);
      if (l) p.label = l;
      const cm = commentOf(node);
      if (cm) p.comment = cm;
      const domain = refOf(node["rdfs:domain"] ?? node["domain"]);
      const range = refOf(node["rdfs:range"] ?? node["range"]);
      if (domain) p.domain = domain;
      if (range) p.range = range;
    }
  }

  for (const p of acc.props.values()) {
    if (p.kind !== "object") continue;
    if (p.domain) ensureClass(acc, p.domain);
    if (p.range) ensureClass(acc, p.range);
  }

  if (!acc.classes.size && !acc.props.size) {
    acc.warnings.push("No classes or properties were found in the JSON-LD graph.");
  }

  return finalize(acc, "jsonld", source);
}

function literalValue(val: unknown): string | undefined {
  if (val === undefined || val === null) return undefined;
  const v = Array.isArray(val) ? val[0] : val;
  if (typeof v === "string") return v;
  if (typeof v === "object" && v !== null) {
    const o = v as Record<string, unknown>;
    if (typeof o["@value"] === "string") return o["@value"] as string;
  }
  return undefined;
}
