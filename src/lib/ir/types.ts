/**
 * Stage 2 — Canonical IR type contracts.
 *
 * The Canonical IR is the platform-neutral, vendor-agnostic intermediate
 * representation produced by a VendorAdapter's `toCanonicalIR()` method.
 * Every downstream stage (relationship inference, classifier, graph generator,
 * validator, BRD generator) consumes this contract — never raw vendor JSON or
 * Salesforce-specific ParsedMetadata.
 *
 * Adding a new vendor means producing this shape from that vendor's raw data.
 * No other file needs to change.
 *
 * Aligned with the Phoenix LegacyAdapter IR (SchemaArtifacts + CodeArtifacts +
 * identity/policy) so the path to Phoenix's mapper package is a type widening,
 * not a rewrite.
 */

// ---- Vendor identity -----------------------------------------------------------

export type CanonicalSourceVendor = "salesforce" | "servicenow" | "workday";

// ---- Entities ------------------------------------------------------------------

/**
 * A named entity — an object, table, or top-level data container.
 * Maps from: Salesforce Object, ServiceNow Table, Workday Business Object.
 */
export interface CanonicalEntity {
  /** Stable canonical id. Format: `entity:<apiName>` */
  id: string;
  apiName: string;
  label?: string;
  description?: string;
  /** True when the entity was created by the customer (not the vendor platform). */
  custom?: boolean;
  sourcePath?: string;
  sourceVendor: CanonicalSourceVendor;
  /**
   * Broad source type hint used by the classifier (Stage 4).
   * Examples: "standard", "custom", "virtual", "external".
   */
  sourceType: string;
}

// ---- Fields --------------------------------------------------------------------

/**
 * A single field / attribute on an entity.
 * Maps from: Salesforce Field, ServiceNow Dictionary Entry, Workday Field.
 */
export interface CanonicalField {
  /** Stable canonical id. Format: `field:<objectApiName>.<fieldApiName>` */
  id: string;
  /** The id of the owning CanonicalEntity. */
  entityId: string;
  apiName: string;
  label?: string;
  /** Vendor-native data type string (e.g. "Currency", "reference", "Text"). */
  dataType?: string;
  required?: boolean;
  unique?: boolean;
  externalId?: boolean;
  formula?: string;
  picklistValues?: string[];
  sourcePath?: string;
}

// ---- Relationships -------------------------------------------------------------

/**
 * A directed relationship between two entities.
 *
 * Stage 2 (this file): explicit lookup/master-detail relationships from metadata.
 * Stage 3 will add inferred relationships (confidence < 1) to the same array.
 */
export interface CanonicalRelationship {
  /** Stable canonical id. Format: `rel:<sourceEntity>.<fieldApiName>.<targetEntity>` */
  id: string;
  /** id of the source CanonicalEntity. */
  sourceEntityId: string;
  /** id of the target CanonicalEntity. */
  targetEntityId: string;
  /** id of the CanonicalField that carries this relationship, when known. */
  fieldId?: string;
  relationshipName?: string;
  /** Relationship type string (e.g. "Lookup", "MasterDetail"). */
  relationshipType?: string;
  /**
   * How this relationship was derived.
   * - explicit:   declared directly in metadata (Lookup/MasterDetail field reference)
   * - structural: inferred from file-layout facts (e.g. object HAS_FIELD)
   * - inferred:   derived by Stage 3 name/keyword heuristics
   * - llm:        proposed by the language model
   * - hybrid:     agreed on by both rule engine and language model
   */
  derivation: "explicit" | "structural" | "inferred" | "llm" | "hybrid";
  /** 0.0–1.0. Explicit relationships from metadata always get 1.0. */
  confidence: number;
  /** Human-readable justification when confidence < 1.0. */
  evidence?: string;
}

// ---- Processes -----------------------------------------------------------------

/**
 * A process, flow, workflow, or automation in the source system.
 * Maps from: Salesforce Flow, ServiceNow Workflow, Workday Business Process.
 */
export interface CanonicalProcess {
  /** Stable canonical id. Format: `process:<apiName>` */
  id: string;
  apiName: string;
  label?: string;
  /** Platform-specific process type (e.g. "AutoLaunchedFlow", "Screen Flow"). */
  processType?: string;
  /** What triggers the process (e.g. "RecordBeforeSave", "Scheduled"). */
  triggerType?: string;
  /** id of the entity that triggers this process, when applicable. */
  triggerEntityId?: string;
  /** Flat list of operation/node names for quick scanning. */
  operations?: string[];
  sourcePath?: string;
}

// ---- Code assets ---------------------------------------------------------------

/**
 * A code-level asset: an Apex class, a script, a business rule, or similar.
 * Maps from: Salesforce Apex Class, ServiceNow Script Include, Workday workflow code.
 */
export interface CanonicalCodeAsset {
  /** Stable canonical id. Format: `code:<apiName>` */
  id: string;
  apiName: string;
  assetType: "apexClass" | "script" | "businessRule" | "workflowCode" | "unknown";
  /** ids of CanonicalEntity objects this asset references. */
  referencedEntityIds: string[];
  /**
   * Broad logic category, e.g. "Trigger Handler", "Integration",
   * "Scoring / Intelligence". Vendor adapter sets this from its analysis.
   */
  category?: string;
  isTest?: boolean;
  sourcePath?: string;
}

// ---- Identity + Policy ---------------------------------------------------------

/**
 * A role, profile, or permission set — a named principal that holds permissions.
 * Maps from: Salesforce Profile/PermissionSet, ServiceNow Role, Workday Security Group.
 */
export interface CanonicalRole {
  /** Stable canonical id. Uses the parsed artifact id (e.g. `permissionset:PS_CSM`). */
  id: string;
  apiName: string;
  label?: string;
  roleType: "profile" | "permissionSet" | "securityGroup" | "role" | "unknown";
  sourcePath?: string;
}

/**
 * A single granted (or denied) permission on an entity or field.
 *
 * One CanonicalPermission is emitted per (role, entity/field, action) triple.
 * Only permissions that are explicitly set in the source metadata are emitted;
 * undefined permissions are dropped rather than emitted as allowed:false.
 */
export interface CanonicalPermission {
  /**
   * Stable canonical id.
   * Format: `perm:<roleId>.<entityOrFieldApiName>.<action>`
   */
  id: string;
  /** id of the owning CanonicalRole. */
  roleId: string;
  /** id of the affected CanonicalEntity, when this is an object-level permission. */
  entityId?: string;
  /** id of the affected CanonicalField, when this is a field-level permission. */
  fieldId?: string;
  /**
   * Action name. Object-level: "read", "create", "edit", "delete", "viewAll",
   * "modifyAll". Field-level: "readable", "editable".
   */
  action: string;
  allowed: boolean;
  /** Permission scope qualifier when applicable (e.g. "all", "owned"). */
  scope?: string;
  sourcePath?: string;
}

// ---- Warnings ------------------------------------------------------------------

/** A non-fatal issue carried forward from Stage 1 parsing. */
export interface CanonicalWarning {
  type: string;
  message: string;
  severity: "low" | "medium" | "high";
  /** The artifact id that triggered this warning (when available). */
  artifact?: string;
}

// ---- Stats ---------------------------------------------------------------------

export interface CanonicalIRStats {
  entityCount: number;
  fieldCount: number;
  relationshipCount: number;
  processCount: number;
  codeAssetCount: number;
  roleCount: number;
  permissionCount: number;
  warningCount: number;
}

// ---- Top-level -----------------------------------------------------------------

/**
 * The complete Canonical IR produced by a VendorAdapter.
 *
 * Stage 2's primary output. Stages 3–7 consume only this shape; none of them
 * import anything from src/lib/parser/.
 */
export interface CanonicalIR {
  metadata: {
    vendor: CanonicalSourceVendor;
    /** Stable source-system identifier, e.g. "org:salesforce-acme-consulting". */
    sourceSystem: string;
    /** Org / tenant slug (e.g. "acme-consulting"). */
    tenant?: string;
    /** ISO 8601 timestamp of when this IR was produced. */
    generatedAt: string;
    /**
     * Semver for the CanonicalIR schema.
     * Downstream stages check this to detect and handle shape changes.
     */
    irVersion: string;
  };

  entities: CanonicalEntity[];
  fields: CanonicalField[];
  relationships: CanonicalRelationship[];
  processes: CanonicalProcess[];
  codeAssets: CanonicalCodeAsset[];
  roles: CanonicalRole[];
  permissions: CanonicalPermission[];
  warnings: CanonicalWarning[];

  stats: CanonicalIRStats;
}
