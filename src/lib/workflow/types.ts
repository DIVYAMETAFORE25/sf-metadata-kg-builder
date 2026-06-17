/**
 * Agent-driven workflow type contracts (frontend).
 *
 * A workflow is DATA: a JSON DAG of typed steps drawn from a server-defined
 * tool catalog. The planner agent drafts it from a natural-language goal; the
 * server runner executes it deterministically against the browser-supplied
 * context (the built graph + Phoenix graph + a metadata summary).
 */

/** A single configurable parameter of a tool, as described by the catalog. */
export interface ToolParamSpec {
  kind: "string" | "stringList" | "enum" | "boolean" | "any" | "ref" | "filter";
  required?: boolean;
  values?: string[];
  note?: string;
}

/** One tool the planner/UI may use as a workflow step. */
export interface ToolSpec {
  type: string;
  title: string;
  summary: string;
  params: Record<string, ToolParamSpec>;
}

export interface ToolCatalogResponse {
  tools: ToolSpec[];
  llmConfigured: boolean;
  emailConfigured: boolean;
}

/** A configured step in a workflow DAG. */
export interface WorkflowStep {
  id: string;
  type: string;
  label: string;
  params: Record<string, unknown>;
  dependsOn: string[];
}

export interface Workflow {
  name: string;
  description: string;
  steps: WorkflowStep[];
}

export interface PlanResponse {
  workflow: Workflow;
  model: string;
}

/** Context the browser provides to the server runner. */
export interface WorkflowContext {
  graph?: { nodes: unknown[]; edges: unknown[] };
  phoenixGraph?: unknown;
  metadataSummary?: Record<string, unknown>;
}

export interface RunLogEntry {
  id: string;
  type: string;
  label: string;
  status: "ok" | "error";
  ms: number;
  error?: string;
  preview?: {
    kind: "list" | "object" | "scalar";
    count?: number;
    sample?: unknown[];
    value?: unknown;
  };
  output?: unknown;
}

export interface RunResponse {
  ok: boolean;
  workflow: Workflow;
  log: RunLogEntry[];
}
