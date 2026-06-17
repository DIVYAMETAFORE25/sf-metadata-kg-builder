/**
 * Frontend client for the workflow planner + runner endpoints. The browser
 * never holds an LLM key; it asks our own /api routes (proxied to the Node
 * service) to plan and run workflows.
 */
import type {
  PlanResponse,
  RunResponse,
  ToolCatalogResponse,
  Workflow,
  WorkflowContext,
} from "./types";

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (body?.message) return body.message as string;
  } catch {
    /* keep fallback */
  }
  return `${fallback} (${res.status})`;
}

/** Fetch the tool catalog and whether an LLM is configured server-side. */
export async function getWorkflowTools(): Promise<ToolCatalogResponse> {
  const res = await fetch("/api/workflow/tools");
  if (!res.ok) throw new Error(await readError(res, "Could not load workflow tools"));
  return (await res.json()) as ToolCatalogResponse;
}

/** Ask the planner agent to draft a workflow from a goal + UI config. */
export async function planWorkflow(
  goal: string,
  config: Record<string, unknown> = {}
): Promise<PlanResponse> {
  const res = await fetch("/api/workflow/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ goal, config }),
  });
  if (!res.ok) throw new Error(await readError(res, "Could not plan the workflow"));
  return (await res.json()) as PlanResponse;
}

/** Run a workflow against the browser-supplied context (graph etc.). */
export async function runWorkflow(
  workflow: Workflow,
  context: WorkflowContext
): Promise<RunResponse> {
  const res = await fetch("/api/workflow/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workflow, context }),
  });
  if (!res.ok) throw new Error(await readError(res, "Could not run the workflow"));
  return (await res.json()) as RunResponse;
}
