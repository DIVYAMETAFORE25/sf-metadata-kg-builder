/**
 * Public API for the vendor adapter layer.
 *
 * Import from here, not from sub-modules:
 *
 *   import type { VendorAdapter, VendorSession } from "@/lib/vendor";
 *   import { vendors, vendorById, implementedVendors } from "@/lib/vendor";
 */

export type { VendorId, ConnectionMode, VendorDescriptor } from "./types";
export type { VendorSession, VendorAdapter } from "./contract";
export { vendors, vendorById, implementedVendors } from "./registry";
