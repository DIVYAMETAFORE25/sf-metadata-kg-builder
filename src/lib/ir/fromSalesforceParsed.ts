/**
 * Stage 2 — Salesforce → Canonical IR transformer.
 *
 * Converts a Stage 1 ParsedMetadata (Salesforce-shaped) into a CanonicalIR
 * (vendor-neutral). This is the only file in the codebase that is allowed to
 * import from src/lib/parser/ — all downstream stages work against CanonicalIR.
 *
 * Mapping rules:
 *   ParsedObject          → CanonicalEntity
 *   ParsedField           → CanonicalField
 *   Field lookup/ref      → CanonicalRelationship (derivation "explicit", confidence 1.0)
 *   ParsedFlow            → CanonicalProcess
 *   ParsedApexClass       → CanonicalCodeAsset
 *   ParsedPermissionSet   → CanonicalRole (roleType "permissionSet")
 *   ParsedProfile         → CanonicalRole (roleType "profile")
 *   Object permissions    → CanonicalPermission (one per explicit action)
 *   Field permissions     → CanonicalPermission (one per explicit access kind)
 *   ParseWarning          → CanonicalWarning
 */

import type { ParsedMetadata, ObjectPermission } from "../parser/types";
import type {
  CanonicalIR,
  CanonicalEntity,
  CanonicalField,
  CanonicalRelationship,
  CanonicalProcess,
  CanonicalCodeAsset,
  CanonicalRole,
  CanonicalPermission,
  CanonicalWarning,
  CanonicalIRStats,
} from "./types";
import { computeStats } from "./stats";

/** Current schema version for the Canonical IR shape. Bump on breaking changes. */
const IR_VERSION = "2.0.0";

// ---- helpers -------------------------------------------------------------------

/** Build a stable entity id from an API name. */
const entityId = (apiName: string): string => `entity:${apiName}`;

/** Build a stable field id from object + field API names. */
const fieldId = (objectApiName: string, fieldApiName: string): string =>
  `field:${objectApiName}.${fieldApiName}`;

// ---- sub-transformers ----------------------------------------------------------

function mapEntities(metadata: ParsedMetadata): CanonicalEntity[] {
  return metadata.objects.map((obj) => ({
    id: entityId(obj.apiName),
    apiName: obj.apiName,
    label: obj.label,
    description: obj.description,
    custom: obj.custom,
    sourcePath: obj.sourcePath,
    sourceVendor: "salesforce" as const,
    sourceType: obj.custom ? "custom" : "standard",
  }));
}

function mapFields(metadata: ParsedMetadata): CanonicalField[] {
  return metadata.fields.map((field) => ({
    id: fieldId(field.objectApiName, field.apiName),
    entityId: entityId(field.objectApiName),
    apiName: field.apiName,
    label: field.label,
    dataType: field.type,
    required: field.required,
    unique: field.unique,
    externalId: field.externalId,
    formula: field.formula,
    picklistValues: field.picklistValues.length > 0 ? field.picklistValues : undefined,
    sourcePath: field.sourcePath,
  }));
}

function mapRelationships(metadata: ParsedMetadata): CanonicalRelationship[] {
  const relationships: CanonicalRelationship[] = [];

  for (const field of metadata.fields) {
    if (field.references.length === 0) continue;

    for (const ref of field.references) {
      relationships.push({
        id: `rel:${field.objectApiName}.${field.apiName}.${ref.referenceTo}`,
        sourceEntityId: entityId(field.objectApiName),
        targetEntityId: entityId(ref.referenceTo),
        fieldId: fieldId(field.objectApiName, field.apiName),
        relationshipName: ref.relationshipName ?? field.apiName,
        relationshipType: field.relationshipType,
        derivation: "explicit",
        confidence: 1,
      });
    }
  }

  return relationships;
}

function mapProcesses(metadata: ParsedMetadata): CanonicalProcess[] {
  return metadata.flows.map((flow) => ({
    id: `process:${flow.apiName}`,
    apiName: flow.apiName,
    label: flow.label,
    processType: flow.processType,
    triggerType: flow.triggerType,
    triggerEntityId: flow.triggerObject ? entityId(flow.triggerObject) : undefined,
    operations: [
      ...flow.decisions,
      ...flow.assignments,
      ...flow.recordOperations,
    ].filter(Boolean),
    sourcePath: flow.sourcePath,
  }));
}

function mapCodeAssets(metadata: ParsedMetadata): CanonicalCodeAsset[] {
  return metadata.apexClasses.map((cls) => ({
    id: `code:${cls.apiName}`,
    apiName: cls.apiName,
    assetType: "apexClass" as const,
    referencedEntityIds: cls.referencedObjects.map(entityId),
    category: cls.logicCategory,
    isTest: cls.isTest,
    sourcePath: cls.sourcePath,
  }));
}

function mapRoles(metadata: ParsedMetadata): CanonicalRole[] {
  return [
    ...metadata.permissionSets.map((ps) => ({
      id: ps.id,
      apiName: ps.apiName,
      label: ps.label,
      roleType: "permissionSet" as const,
      sourcePath: ps.sourcePath,
    })),
    ...metadata.profiles.map((profile) => ({
      id: profile.id,
      apiName: profile.apiName,
      roleType: "profile" as const,
      sourcePath: profile.sourcePath,
    })),
  ];
}

/** Object-level action definitions. Each maps a ParsedMetadata key to a canonical action name. */
const OBJECT_ACTIONS: ReadonlyArray<{
  key: keyof ObjectPermission;
  action: string;
}> = [
  { key: "allowRead",      action: "read"      },
  { key: "allowCreate",    action: "create"    },
  { key: "allowEdit",      action: "edit"      },
  { key: "allowDelete",    action: "delete"    },
  { key: "viewAllRecords", action: "viewAll"   },
  { key: "modifyAllRecords", action: "modifyAll" },
];

function mapPermissionsForRole(
  roleId: string,
  objectPermissions: ParsedMetadata["permissionSets"][number]["objectPermissions"],
  fieldPermissions: ParsedMetadata["permissionSets"][number]["fieldPermissions"],
  sourcePath: string,
): CanonicalPermission[] {
  const permissions: CanonicalPermission[] = [];

  for (const objPerm of objectPermissions) {
    for (const { key, action } of OBJECT_ACTIONS) {
      const value = objPerm[key];
      if (value === undefined) continue;
      permissions.push({
        id: `perm:${roleId}.${objPerm.object}.${action}`,
        roleId,
        entityId: entityId(objPerm.object),
        action,
        allowed: Boolean(value),
        sourcePath,
      });
    }
  }

  for (const fldPerm of fieldPermissions) {
    if (fldPerm.readable !== undefined) {
      permissions.push({
        id: `perm:${roleId}.${fldPerm.field}.readable`,
        roleId,
        fieldId: `field:${fldPerm.field}`,
        action: "readable",
        allowed: Boolean(fldPerm.readable),
        sourcePath,
      });
    }
    if (fldPerm.editable !== undefined) {
      permissions.push({
        id: `perm:${roleId}.${fldPerm.field}.editable`,
        roleId,
        fieldId: `field:${fldPerm.field}`,
        action: "editable",
        allowed: Boolean(fldPerm.editable),
        sourcePath,
      });
    }
  }

  return permissions;
}

function mapPermissions(metadata: ParsedMetadata): CanonicalPermission[] {
  const permissions: CanonicalPermission[] = [];

  for (const ps of metadata.permissionSets) {
    permissions.push(
      ...mapPermissionsForRole(
        ps.id,
        ps.objectPermissions,
        ps.fieldPermissions,
        ps.sourcePath,
      ),
    );
  }

  for (const profile of metadata.profiles) {
    permissions.push(
      ...mapPermissionsForRole(
        profile.id,
        profile.objectPermissions,
        profile.fieldPermissions,
        profile.sourcePath,
      ),
    );
  }

  return permissions;
}

function mapWarnings(metadata: ParsedMetadata): CanonicalWarning[] {
  return metadata.warnings.map((w) => ({
    type: w.type,
    message: w.message,
    severity: w.severity,
    artifact: w.artifact,
  }));
}

// ---- main export ---------------------------------------------------------------

/**
 * Convert a Salesforce Stage 1 ParsedMetadata into a vendor-neutral CanonicalIR.
 *
 * This is the only entry point for Stage 2 in the Salesforce adapter path.
 * The returned CanonicalIR is the stable contract consumed by Stages 3–7.
 */
export function fromSalesforceParsed(metadata: ParsedMetadata): CanonicalIR {
  const tenant = metadata.org.bundleName ?? "salesforce-org";

  const entities = mapEntities(metadata);
  const fields = mapFields(metadata);
  const relationships = mapRelationships(metadata);
  const processes = mapProcesses(metadata);
  const codeAssets = mapCodeAssets(metadata);
  const roles = mapRoles(metadata);
  const permissions = mapPermissions(metadata);
  const warnings = mapWarnings(metadata);

  const partialIR = {
    entities,
    fields,
    relationships,
    processes,
    codeAssets,
    roles,
    permissions,
    warnings,
  };

  const stats: CanonicalIRStats = computeStats(partialIR);

  return {
    metadata: {
      vendor: "salesforce",
      sourceSystem: `org:salesforce-${tenant}`,
      tenant,
      generatedAt: new Date().toISOString(),
      irVersion: IR_VERSION,
    },
    ...partialIR,
    stats,
  };
}
