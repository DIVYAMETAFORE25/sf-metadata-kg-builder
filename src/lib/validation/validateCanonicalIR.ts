/**
 * Lightweight TypeScript validation for CanonicalIR.
 *
 * Checks declared in spec §Phase-9:
 *  IR-FIELD-001  Every field must reference an existing entity.
 *  IR-REL-001    Every relationship source entity must exist.
 *  IR-REL-002    Every relationship target entity should exist.
 *  IR-REL-003    Every relationship must have a confidence value.
 *  IR-PROC-001   Every process trigger entity should exist, if present.
 *  IR-PERM-001   Every permission role must exist.
 *  IR-PERM-002   Every permission target entity/field must exist, if present.
 *  IR-ENT-001    Every entity should carry a sourceVendor.
 *  IR-WARN-001   Warn if no permissions found.
 *  IR-WARN-002   Warn if no processes found.
 *  IR-WARN-003   Warn if no code assets found.
 */

import type { CanonicalIR } from "../ir/types";
import type { ValidationIssue } from "./types";

export function validateCanonicalIR(ir: CanonicalIR): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  const entityIds = new Set(ir.entities.map((e) => e.id));
  const fieldIds  = new Set(ir.fields.map((f) => f.id));
  const roleIds   = new Set(ir.roles.map((r) => r.id));

  // IR-FIELD-001: every field must reference an existing entity
  for (const field of ir.fields) {
    if (!entityIds.has(field.entityId)) {
      issues.push({
        id: "IR-FIELD-001",
        severity: "error",
        category: "schema",
        message: `Field "${field.apiName}" references unknown entity id "${field.entityId}".`,
        artifactId: field.id,
        suggestion: `Ensure the parent entity is included in the parsed metadata bundle.`,
      });
    }
  }

  // IR-REL-001: source entity must exist
  // IR-REL-002: target entity should exist
  // IR-REL-003: confidence must be present
  for (const rel of ir.relationships) {
    if (!entityIds.has(rel.sourceEntityId)) {
      issues.push({
        id: "IR-REL-001",
        severity: "error",
        category: "relationship",
        message: `Relationship "${rel.id}" has unknown source entity "${rel.sourceEntityId}".`,
        artifactId: rel.id,
        suggestion: "Verify that the source object type is included in the metadata upload.",
      });
    }

    if (!entityIds.has(rel.targetEntityId)) {
      issues.push({
        id: "IR-REL-002",
        severity: "warning",
        category: "relationship",
        message: `Relationship "${rel.id}" references unknown target entity "${rel.targetEntityId}".`,
        artifactId: rel.id,
        suggestion:
          "The target type may be a standard Salesforce object not present in the metadata bundle.",
      });
    }

    if (typeof rel.confidence !== "number") {
      issues.push({
        id: "IR-REL-003",
        severity: "error",
        category: "provenance",
        message: `Relationship "${rel.id}" is missing a confidence score.`,
        artifactId: rel.id,
        suggestion: "All relationships must carry a 0..1 confidence value.",
      });
    }
  }

  // IR-PROC-001: process trigger entity should exist
  for (const proc of ir.processes) {
    if (proc.triggerEntityId && !entityIds.has(proc.triggerEntityId)) {
      issues.push({
        id: "IR-PROC-001",
        severity: "warning",
        category: "relationship",
        message: `Process "${proc.apiName}" references unknown trigger entity "${proc.triggerEntityId}".`,
        artifactId: proc.id,
        suggestion:
          "Ensure the trigger object type is included in the metadata bundle.",
      });
    }
  }

  // IR-PERM-001: permission role must exist
  // IR-PERM-002: permission target entity/field must exist if present
  for (const perm of ir.permissions) {
    if (!roleIds.has(perm.roleId)) {
      issues.push({
        id: "IR-PERM-001",
        severity: "error",
        category: "permission",
        message: `Permission "${perm.id}" references unknown role id "${perm.roleId}".`,
        artifactId: perm.id,
        suggestion: "Ensure the profile or permission set is included in the metadata bundle.",
      });
    }

    if (perm.entityId && !entityIds.has(perm.entityId)) {
      issues.push({
        id: "IR-PERM-002",
        severity: "warning",
        category: "permission",
        message: `Permission "${perm.id}" targets unknown entity "${perm.entityId}".`,
        artifactId: perm.id,
        suggestion: "The target object may be a standard type absent from the upload.",
      });
    }

    if (perm.fieldId && !fieldIds.has(perm.fieldId)) {
      issues.push({
        id: "IR-PERM-002",
        severity: "warning",
        category: "permission",
        message: `Permission "${perm.id}" targets unknown field "${perm.fieldId}".`,
        artifactId: perm.id,
        suggestion: "The target field may belong to a standard object not included in the upload.",
      });
    }
  }

  // IR-ENT-001: every entity should carry sourceVendor
  for (const entity of ir.entities) {
    if (!entity.sourceVendor) {
      issues.push({
        id: "IR-ENT-001",
        severity: "warning",
        category: "provenance",
        message: `Entity "${entity.apiName}" is missing a sourceVendor.`,
        artifactId: entity.id,
        suggestion: "Set sourceVendor when creating CanonicalEntity records.",
      });
    }
  }

  // Advisory: coverage checks
  if (ir.permissions.length === 0) {
    issues.push({
      id: "IR-WARN-001",
      severity: "info",
      category: "permission",
      message: "No permissions found in the Canonical IR.",
      suggestion:
        "Upload a Salesforce metadata bundle that includes profiles or permission sets.",
    });
  }

  if (ir.processes.length === 0) {
    issues.push({
      id: "IR-WARN-002",
      severity: "info",
      category: "schema",
      message: "No processes (flows) found in the Canonical IR.",
      suggestion: "Include flow metadata in the upload to populate Stage 3 process nodes.",
    });
  }

  if (ir.codeAssets.length === 0) {
    issues.push({
      id: "IR-WARN-003",
      severity: "info",
      category: "schema",
      message: "No code assets (Apex classes) found in the Canonical IR.",
      suggestion:
        "Include Apex class metadata in the upload to capture code asset nodes.",
    });
  }

  return issues;
}
