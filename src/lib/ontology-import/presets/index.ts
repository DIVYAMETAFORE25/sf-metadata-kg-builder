/**
 * Built-in ontology presets that can be loaded as the active target vocabulary
 * without uploading a file.
 *
 * The headline preset is the Metafore **ec:** (Enterprise Concept) ontology —
 * the fixed, public concept model every legacy system is mapped onto. Adopting
 * it as our target vocabulary is what lets a Salesforce Account, a ServiceNow
 * user, and a Workday worker all answer to the same shared concept, and it is
 * the vocabulary the Verification checks and the Migration Completeness
 * Certificate are expressed against.
 *
 * The `.ttl` files are bundled at build time via Vite's `?raw` import, so the
 * preset works fully offline with no network fetch.
 */
import ecCoreTtl from "./ec-core.ttl?raw";
import ecExtTtl from "./ec-ext.ttl?raw";

export interface OntologyPreset {
  id: string;
  /** Short title shown on the load button / card. */
  title: string;
  /** One-line plain-English description. */
  description: string;
  /** File name used as the parsed ontology's `source`. */
  fileName: string;
  /** The Turtle text handed to `parseOntologyFile`. */
  text: string;
}

/**
 * The Metafore ec: concept model. We load the core vocabulary (the five layers
 * + entity-class discriminators) as the schema; the ecx: extension is appended
 * so its provenance/richness properties resolve in the same parse.
 */
export const EC_CONCEPT_MODEL: OntologyPreset = {
  id: "ec-core",
  title: "Metafore ec: concept model",
  description:
    "The shared Enterprise Concept vocabulary every system maps onto — the target our verification and certificate are proven against.",
  fileName: "ec-core.ttl",
  text: `${ecCoreTtl}\n\n${ecExtTtl}`,
};

export const ONTOLOGY_PRESETS: OntologyPreset[] = [EC_CONCEPT_MODEL];
