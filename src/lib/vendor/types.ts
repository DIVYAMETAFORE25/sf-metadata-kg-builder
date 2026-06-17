/**
 * Vendor identity types.
 *
 * Defines the supported vendors and the connection modes each one can support.
 * Adding a new vendor means extending VendorId and adding a VendorDescriptor
 * entry in registry.ts — nothing else changes.
 */

/**
 * Canonical vendor identifiers.
 * Kept in sync with the Phoenix adapter package names
 * (packages/adapters/{salesforce,servicenow,workday}).
 */
export type VendorId = "salesforce" | "servicenow" | "workday";

/**
 * How the current user / session is connected to (or extracting data from)
 * a vendor system.
 *
 * - metadataUpload    User uploads a .zip bundle or loose files (browser, no auth)
 * - salesforceCli     Data was extracted by sfdx/sf CLI and dropped as a folder
 * - oauthWeb          Full OAuth 2.0 web flow (future — requires backend)
 * - clientCredentials OAuth 2.0 client-credentials grant (server-to-server, future)
 * - jwtBearer         OAuth 2.0 JWT bearer flow used for Salesforce Connected Apps (future)
 */
export type ConnectionMode =
  | "metadataUpload"
  | "salesforceCli"
  | "oauthWeb"
  | "clientCredentials"
  | "jwtBearer";

/**
 * Static descriptor for a vendor — capabilities the app knows about at
 * compile time, independent of any live session.
 */
export interface VendorDescriptor {
  id: VendorId;
  label: string;
  description: string;
  /** Whether a VendorAdapter implementation exists for this vendor. */
  implemented: boolean;
  supportedConnectionModes: ConnectionMode[];
}
