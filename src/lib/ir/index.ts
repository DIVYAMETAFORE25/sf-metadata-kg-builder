/**
 * Public API for the Canonical IR layer.
 *
 * Import from here, not from sub-modules:
 *
 *   import type { CanonicalIR, CanonicalEntity } from "@/lib/ir";
 *   import { fromSalesforceParsed, computeStats } from "@/lib/ir";
 */

// Types
export type {
  CanonicalSourceVendor,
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

// Transformer
export { fromSalesforceParsed } from "./fromSalesforceParsed";

// Stats utilities
export {
  computeStats,
  refreshStats,
  formatIRSummary,
  relationshipBreakdown,
} from "./stats";
export type { RelationshipBreakdown } from "./stats";
