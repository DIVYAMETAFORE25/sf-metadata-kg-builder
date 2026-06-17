/**
 * Vendor registry — the single source of truth for which vendors the
 * application knows about and which connection modes each supports.
 *
 * To add a new vendor:
 *  1. Add its id to VendorId in types.ts.
 *  2. Add a VendorDescriptor entry here (implemented: false initially).
 *  3. Implement VendorAdapter in src/lib/vendor/adapters/<vendor>/index.ts.
 *  4. Flip implemented: true and register the adapter in the adapter map.
 */

import type { VendorDescriptor, VendorId } from "./types";

export const vendors: VendorDescriptor[] = [
  {
    id: "salesforce",
    label: "Salesforce",
    description:
      "Extracts objects, fields, flows, Apex classes, permission sets, and profiles from a Salesforce source-format metadata bundle or sfdx project.",
    implemented: true,
    supportedConnectionModes: ["metadataUpload", "salesforceCli", "oauthWeb"],
  },
  {
    id: "servicenow",
    label: "ServiceNow",
    description:
      "Future adapter — tables, dictionary fields, business rules, ACLs, and workflows via the ServiceNow REST API.",
    implemented: false,
    supportedConnectionModes: ["oauthWeb", "clientCredentials"],
  },
  {
    id: "workday",
    label: "Workday",
    description:
      "Future adapter — business objects, reports, security groups, and business processes via the Workday REST API.",
    implemented: false,
    supportedConnectionModes: ["oauthWeb", "clientCredentials"],
  },
];

/**
 * Look up a vendor descriptor by id.
 * Returns undefined when the id is not in the registry.
 */
export function vendorById(id: VendorId): VendorDescriptor | undefined {
  return vendors.find((v) => v.id === id);
}

/**
 * Returns only the vendors that have a working adapter implementation.
 */
export function implementedVendors(): VendorDescriptor[] {
  return vendors.filter((v) => v.implemented);
}
