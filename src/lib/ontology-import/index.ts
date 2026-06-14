export * from "./types";
export { parseOntologyFile, detectFormat } from "./parse";
export {
  buildGraphFromOntology,
  buildGraphWithOntologyBlueprint,
  buildOntologyInstanceGraph,
  type OntologyBuildResult,
  type OntologyBlueprintResult,
} from "./build";
