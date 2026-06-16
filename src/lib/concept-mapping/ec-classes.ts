/**
 * The ec: entity-class catalogue — the canonical "shared concepts" a Salesforce
 * object can be mapped onto. Mirrors the entity-class discriminators declared in
 * the bundled `ec-core.ttl` (§6), enriched with the synonyms that let us match a
 * vendor object name to the right concept.
 *
 * Synonyms are stored as normalised tokens (lower-case, alphanumerics only) so
 * the matcher can compare them directly against a normalised object name.
 */
import type { ConceptClass } from "./types";

export const EC_CONCEPT_CLASSES: ConceptClass[] = [
  // --- CRM ---
  { id: "ec:Account", label: "Account", domain: "CRM", synonyms: ["account", "customer", "organization", "organisation", "company", "client", "business"] },
  { id: "ec:Contact", label: "Contact", domain: "CRM", synonyms: ["contact", "person", "individual", "people"] },
  { id: "ec:Lead", label: "Lead", domain: "CRM", synonyms: ["lead", "prospect", "inquiry", "enquiry"] },
  { id: "ec:Opportunity", label: "Opportunity", domain: "CRM", synonyms: ["opportunity", "deal", "oppty", "sale", "pipeline"] },
  { id: "ec:Case", label: "Case", domain: "CRM", synonyms: ["case", "ticket", "support", "complaint"] },
  { id: "ec:Campaign", label: "Campaign", domain: "CRM", synonyms: ["campaign", "marketing", "promotion"] },
  { id: "ec:Product", label: "Product", domain: "CRM", synonyms: ["product", "product2", "item", "sku", "catalog", "offering"] },

  // --- ITSM ---
  { id: "ec:Incident", label: "Incident", domain: "ITSM", synonyms: ["incident", "outage"] },
  { id: "ec:Change", label: "Change", domain: "ITSM", synonyms: ["change", "changerequest", "rfc"] },
  { id: "ec:Problem", label: "Problem", domain: "ITSM", synonyms: ["problem", "rootcause"] },
  { id: "ec:ConfigItem", label: "Configuration Item", domain: "ITSM", synonyms: ["configitem", "configurationitem", "asset", "ci", "device"] },
  { id: "ec:ServiceRequest", label: "Service Request", domain: "ITSM", synonyms: ["servicerequest", "request", "servicereq"] },

  // --- HCM / Financials ---
  { id: "ec:Worker", label: "Worker", domain: "HCM", synonyms: ["worker", "employee", "staff", "personnel"] },
  { id: "ec:Position", label: "Position", domain: "HCM", synonyms: ["position", "jobposition", "seat"] },
  { id: "ec:Organization", label: "Organization", domain: "HCM", synonyms: ["organization", "department", "businessunit", "division", "team", "unit"] },
  { id: "ec:JobProfile", label: "Job Profile", domain: "HCM", synonyms: ["jobprofile", "jobrole", "jobtitle"] },
  { id: "ec:Compensation", label: "Compensation", domain: "HCM", synonyms: ["compensation", "salary", "pay", "payroll"] },

  // --- Generic / supporting ---
  { id: "ec:User", label: "User", domain: "Generic", synonyms: ["user", "member", "login", "agent"] },
  { id: "ec:Queue", label: "Queue", domain: "Generic", synonyms: ["queue", "group", "workqueue"] },
];

/** The fall-through concept for source objects with no canonical peer. */
export const EC_CUSTOM: ConceptClass = {
  id: "ec:Custom",
  label: "Custom Entity",
  domain: "Generic",
  synonyms: [],
  comment:
    "Escape hatch for source-specific custom objects with no canonical concept; the native name is carried alongside.",
};

export function conceptById(id: string): ConceptClass | undefined {
  if (id === EC_CUSTOM.id) return EC_CUSTOM;
  return EC_CONCEPT_CLASSES.find((c) => c.id === id);
}
