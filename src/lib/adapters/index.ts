/**
 * Adapter registry — maps VendorId strings to their VendorAdapter instances.
 *
 * To add a new vendor:
 *   1. Implement VendorAdapter in src/lib/adapters/<vendor>/index.ts
 *   2. Import it here and add it to the registry below.
 *   3. Flip implemented: true in src/lib/vendor/registry.ts.
 */

import type { VendorId } from "@/lib/vendor/types";
import type { VendorAdapter } from "@/lib/vendor/contract";
import { salesforceAdapter } from "./salesforce/index";

export { salesforceAdapter };

/**
 * Look up the adapter for a given vendor.
 * Returns undefined when the vendor is not yet implemented.
 */
export const adapterRegistry: Partial<Record<VendorId, VendorAdapter>> = {
  salesforce: salesforceAdapter,
  // servicenow: servicenowAdapter,   // TODO Phase N
  // workday:    workdayAdapter,       // TODO Phase N
};

export function getAdapter(vendorId: VendorId): VendorAdapter | undefined {
  return adapterRegistry[vendorId];
}
