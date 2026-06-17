/**
 * Serialize the internal KnowledgeGraph + concept mapping into the neutral
 * "Phoenix graph" the SHACL shape suite validates. This is the one place that
 * knows how our Salesforce-flavoured node/edge model maps onto the formal ec:
 * graph contract (entities / fields / relationships with provenance).
 */
import type { KnowledgeGraph, GraphNode, GraphEdge } from "@/lib/graph";
import type { ConceptMappingResult } from "@/lib/concept-mapping";
import type { DerivationStatus } from "@/lib/glossary";
import type {
  PhoenixEntity,
  PhoenixField,
  PhoenixKnowledgeGraph,
  PhoenixRelationship,
  ProvenanceStatus,
} from "./types";

/** Map our derivation status → the certificate's provenance status enum. */
function provenanceStatus(status: DerivationStatus | undefined): ProvenanceStatus {
  switch (status) {
    case "human-confirmed":
      return "HumanConfirmed";
    case "synthesized":
      return "AISuggested";
    case "inferred":
      return "Inferred";
    case "deterministic":
    default:
      return "DirectlyFromSalesforce";
  }
}

/** Map our derivation status → how the concept mapping was made. */
function mappedBy(
  status: DerivationStatus | undefined
): PhoenixEntity["mappedBy"] {
  switch (status) {
    case "human-confirmed":
      return "human";
    case "synthesized":
      return "ai";
    case "inferred":
      return "inferred";
    case "deterministic":
    default:
      return "rule";
  }
}

/** Map an edge derivation → the relationship source enum. */
function relationshipSource(
  derivation: GraphEdge["derivation"]
): PhoenixRelationship["relationshipSource"] {
  switch (derivation) {
    case "llm":
      return "ai";
    case "inferred":
    case "hybrid":
      return "inferred";
    case "explicit":
    case "structural":
    default:
      return "direct";
  }
}

const RELATIONSHIP_PROVENANCE: Record<
  PhoenixRelationship["relationshipSource"],
  ProvenanceStatus
> = {
  direct: "DirectlyFromSalesforce",
  inferred: "Inferred",
  ai: "AISuggested",
  "human-confirmed": "HumanConfirmed",
};

/** Salesforce field types → the canonical data types the field shape allows. */
const DATA_TYPE_MAP: Record<string, string> = {
  text: "string",
  string: "string",
  textarea: "textarea",
  longtextarea: "textarea",
  richtextarea: "textarea",
  html: "textarea",
  picklist: "enum",
  multiselectpicklist: "enum",
  combobox: "enum",
  checkbox: "boolean",
  boolean: "boolean",
  number: "number",
  double: "number",
  int: "number",
  integer: "number",
  long: "number",
  percent: "percent",
  currency: "currency",
  date: "date",
  datetime: "datetime",
  time: "datetime",
  email: "email",
  phone: "phone",
  url: "url",
  reference: "reference",
  lookup: "reference",
  masterdetail: "reference",
  id: "string",
};

function normalizeDataType(raw: unknown): string {
  const key = String(raw ?? "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return DATA_TYPE_MAP[key] ?? "string";
}

/** Make an id safe for the kg: IRI (must match ^[A-Za-z0-9_:\-.]+$). */
function safeId(prefix: string, raw: string): string {
  return `${prefix}_${String(raw).replace(/[^A-Za-z0-9_:\-.]/g, "_")}`;
}

function prop<T = unknown>(node: GraphNode, key: string): T | undefined {
  return (node.properties as Record<string, unknown>)[key] as T | undefined;
}

/**
 * Build the Phoenix graph from the internal graph + concept mapping.
 * Only Object nodes become entities, Field nodes become fields, and REFERENCES
 * edges become relationships — the certified structural core of the contract.
 */
export function toPhoenixGraph(
  graph: KnowledgeGraph,
  mapping: ConceptMappingResult
): PhoenixKnowledgeGraph {
  const conceptByApiName = new Map(
    mapping.mappings.map((m) => [m.sourceApiName, m])
  );

  // Entity id per object api name, so fields/relationships can reference them.
  const entityIdByApiName = new Map<string, string>();

  const entities: PhoenixEntity[] = graph.nodes
    .filter((n) => n.type === "Object")
    .map((n) => {
      const apiName = prop<string>(n, "apiName") ?? n.label;
      const id = safeId("entity", apiName);
      entityIdByApiName.set(apiName, id);
      const m = conceptByApiName.get(apiName);
      const concept = m?.targetClassId ?? "ec:Custom";
      return {
        id,
        nativeName: apiName,
        concept,
        sourceArtifact: n.provenance?.sourceArtifact ?? n.sourcePath ?? apiName,
        nativeKind: n.provenance?.nativeKind ?? "SalesforceObject",
        mappedBy: mappedBy(m?.derivation ?? n.provenance?.status),
        confidence: n.provenance?.confidence ?? 1,
        provenanceStatus: provenanceStatus(n.provenance?.status),
      };
    });

  const fields: PhoenixField[] = graph.nodes
    .filter((n) => n.type === "Field")
    .map((n) => {
      const apiName = prop<string>(n, "apiName") ?? n.label;
      const object = prop<string>(n, "object") ?? "";
      const belongsTo = entityIdByApiName.get(object) ?? safeId("entity", object);
      return {
        id: safeId("field", `${object}.${apiName}`),
        nativeName: apiName,
        belongsTo,
        dataType: normalizeDataType(prop(n, "type")),
        sourceArtifact: n.provenance?.sourceArtifact ?? n.sourcePath ?? `${object}.${apiName}`,
        nativeKind: n.provenance?.nativeKind ?? "SalesforceField",
        confidence: n.provenance?.confidence ?? 1,
        provenanceStatus: provenanceStatus(n.provenance?.status),
      };
    });

  // Resolve an edge endpoint ("field:Obj.Field" | "object:Obj") to an entity id.
  const resolveEntity = (endpoint: string): string | null => {
    if (endpoint.startsWith("object:")) {
      const obj = endpoint.slice("object:".length);
      return entityIdByApiName.get(obj) ?? null;
    }
    if (endpoint.startsWith("field:")) {
      const obj = endpoint.slice("field:".length).split(".")[0];
      return entityIdByApiName.get(obj) ?? null;
    }
    return null;
  };

  const relationships: PhoenixRelationship[] = graph.edges
    .filter((e) => e.type === "REFERENCES")
    .map((e) => {
      const from = resolveEntity(e.source);
      const to = resolveEntity(e.target);
      if (!from || !to) return null;
      const source = relationshipSource(e.derivation);
      const relType =
        (e.properties?.relationshipType as string | undefined) ||
        e.caption ||
        "lookup";
      const rel: PhoenixRelationship = {
        id: safeId("relationship", e.id),
        from,
        to,
        relationshipType: relType,
        relationshipSource: source,
        confidence: e.confidence ?? 1,
        provenanceStatus: RELATIONSHIP_PROVENANCE[source],
      };
      if (source === "direct" || source === "human-confirmed") {
        rel.sourceArtifact = e.evidence ?? `${e.source}->${e.target}`;
      }
      return rel;
    })
    .filter((r): r is PhoenixRelationship => r !== null);

  return { entities, fields, relationships };
}
