/**
 * Stage 2 — Canonical model builder.
 *
 * Normalizes parsed Salesforce metadata into the platform-neutral canonical
 * model: field types are mapped to a vendor-neutral whitelist, relationships are
 * classified, and each entity is tagged with its ec: concept.
 */
import type { ParsedField, ParsedMetadata } from "@/lib/parser";
import { mapObjectsToConcepts } from "@/lib/concept-mapping";
import type {
  CanonicalEntity,
  CanonicalField,
  CanonicalModel,
  CanonicalRelationship,
  CanonicalType,
} from "./types";

/** Map a Salesforce field type to the vendor-neutral canonical type. */
function normalizeType(field: ParsedField): CanonicalType {
  const refLike =
    field.relationshipType || (field.references && field.references.length > 0);
  if (refLike) return "reference";
  if (field.formula) return "formula";
  const t = (field.type || "").toLowerCase();
  if (!t) return "unknown";
  if (t === "id") return "id";
  if (t.includes("multiselect") || t.includes("picklist")) return "enum";
  if (t === "checkbox" || t === "boolean") return "boolean";
  if (t === "currency") return "currency";
  if (t === "percent") return "percent";
  if (t === "datetime") return "datetime";
  if (t === "date" || t === "time") return "date";
  if (t === "email") return "email";
  if (t === "phone") return "phone";
  if (t === "url") return "url";
  if (["number", "double", "int", "integer", "long", "decimal"].includes(t))
    return "number";
  if (["text", "string", "picklistentry"].includes(t)) return "string";
  if (["textarea", "longtextarea", "html", "richtext"].includes(t)) return "text";
  return "unknown";
}

function relationshipKind(
  field: ParsedField
): CanonicalRelationship["kind"] {
  if (field.relationshipType === "MasterDetail") return "master-detail";
  if (field.relationshipType === "Lookup") return "lookup";
  return "reference";
}

export function buildCanonicalModel(metadata: ParsedMetadata): CanonicalModel {
  const mapping = mapObjectsToConcepts(metadata);
  const conceptByObject = new Map(
    mapping.mappings.map((m) => [
      m.sourceApiName,
      { id: m.targetClassId, label: m.targetLabel },
    ])
  );

  const fieldsByObject = new Map<string, ParsedField[]>();
  for (const f of metadata.fields) {
    (fieldsByObject.get(f.objectApiName) ??
      fieldsByObject.set(f.objectApiName, []).get(f.objectApiName)!)!.push(f);
  }

  let relationshipCount = 0;
  const entities: CanonicalEntity[] = metadata.objects.map((obj) => {
    const objFields = fieldsByObject.get(obj.apiName) ?? [];
    const fields: CanonicalField[] = objFields.map((f) => ({
      name: f.apiName,
      label: f.label,
      type: normalizeType(f),
      sourceType: f.type,
      required: f.required,
      unique: f.unique,
      values: f.picklistValues.length ? f.picklistValues : undefined,
      referenceTo: f.references.length
        ? f.references.map((r) => r.referenceTo)
        : undefined,
    }));

    const relationships: CanonicalRelationship[] = objFields
      .filter((f) => f.relationshipType || f.references.length)
      .flatMap((f) =>
        f.references.map((r) => ({
          name: f.apiName,
          from: obj.apiName,
          to: r.referenceTo,
          kind: relationshipKind(f),
        }))
      );
    relationshipCount += relationships.length;

    return {
      apiName: obj.apiName,
      label: obj.label ?? obj.apiName,
      custom: obj.custom,
      concept: conceptByObject.get(obj.apiName) ?? {
        id: "ec:Custom",
        label: "Custom Entity",
      },
      fields,
      relationships,
    };
  });

  return {
    source: {
      vendor: "salesforce",
      bundle: metadata.org.bundleName,
      entityCount: entities.length,
      fieldCount: metadata.fields.length,
      relationshipCount,
    },
    entities,
  };
}
