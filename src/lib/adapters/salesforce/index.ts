/**
 * Salesforce VendorAdapter implementation.
 *
 * Wraps the existing Stage 1→2→5 transformation functions in the Phoenix-style
 * adapter contract so the pipeline can be driven polymorphically by vendor id.
 *
 * Current capabilities:
 *   - toCanonicalIR:    fromSalesforceParsed (Stage 2)
 *   - toOntologyGraph:  fromCanonicalIR      (Stage 5)
 *   - parseUploadedMetadata: stubbed (PipelineContext drives this today)
 *
 * authenticate is omitted — upload mode and CLI mode do not require OAuth.
 * When an OAuth Web Login connection mode is implemented it will be added here.
 */

import type { VendorAdapter } from "@/lib/vendor/contract";
import { fromSalesforceParsed } from "@/lib/ir";
import { fromCanonicalIR } from "@/lib/ontology";

export const salesforceAdapter: VendorAdapter = {
  id: "salesforce",
  label: "Salesforce",
  toCanonicalIR: fromSalesforceParsed,
  toOntologyGraph: fromCanonicalIR,
};
