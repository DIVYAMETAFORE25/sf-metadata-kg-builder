/**
 * Agent-driven workflows — planner + deterministic runner.
 *
 * The product principle: a workflow is DATA (a JSON DAG of typed steps), never
 * hardcoded integration code. An LLM "planner" turns a natural-language goal +
 * UI config into that JSON, constrained to a fixed tool catalog so it can only
 * emit valid, runnable steps. A deterministic "runner" then executes the DAG
 * step-by-step against a tool registry — repeatable and inspectable.
 *
 * New behaviour comes from the agent COMPOSING existing tools, not from new
 * static routes. The only non-deterministic step type is `llm.generate`, which
 * is itself an explicit, declared step the planner chose.
 */
import { validateKnowledgeGraphWithShacl } from "./shacl.js";
import { sendEmail, emailConfigured } from "./email.js";

// ---------------------------------------------------------------------------
// Tool catalog — the only step types a workflow may use. Each tool declares
// its params so the planner (and the UI) know how to configure it.
// ---------------------------------------------------------------------------
export const TOOL_CATALOG = [
  {
    type: "graph.query",
    title: "Query the knowledge graph",
    summary:
      "Select nodes or edges from the built knowledge graph, optionally filtered.",
    params: {
      select: { kind: "enum", values: ["nodes", "edges"], required: true },
      where: {
        kind: "filter",
        required: false,
        note: "Optional { field, op, value } applied to each item.",
      },
    },
  },
  {
    type: "transform.filter",
    title: "Filter a list",
    summary: "Keep only the items matching a condition.",
    params: {
      input: { kind: "ref", required: true, note: "A list (e.g. a prior step output)." },
      field: { kind: "string", required: true },
      op: {
        kind: "enum",
        values: ["eq", "ne", "gt", "lt", "gte", "lte", "contains", "exists"],
        required: true,
      },
      value: { kind: "any", required: false },
    },
  },
  {
    type: "transform.map",
    title: "Map / pick fields",
    summary: "Project each item to a subset of fields.",
    params: {
      input: { kind: "ref", required: true },
      select: { kind: "stringList", required: true, note: "Field names to keep." },
    },
  },
  {
    type: "transform.aggregate",
    title: "Aggregate a list",
    summary: "Reduce a list to a count or numeric aggregate, optionally grouped.",
    params: {
      input: { kind: "ref", required: true },
      op: {
        kind: "enum",
        values: ["count", "sum", "avg", "min", "max"],
        required: true,
      },
      field: { kind: "string", required: false, note: "Required for sum/avg/min/max." },
      groupBy: { kind: "string", required: false },
    },
  },
  {
    type: "shacl.validate",
    title: "Validate with SHACL",
    summary:
      "Run the SHACL shape suite over the graph and return the conformance summary.",
    params: {},
  },
  {
    type: "llm.generate",
    title: "Ask the agent",
    summary:
      "Run a natural-language instruction over an input and return text or JSON.",
    params: {
      prompt: { kind: "string", required: true },
      input: { kind: "ref", required: false, note: "Optional data to reason over." },
      json: { kind: "boolean", required: false, note: "Return strict JSON when true." },
    },
  },
  {
    type: "email.send",
    title: "Send an email",
    summary:
      "Send a real email via the server's SMTP transport (recipients, subject, body).",
    params: {
      to: {
        kind: "string",
        required: true,
        note: "Recipient address(es), comma-separated.",
      },
      subject: { kind: "string", required: false, note: "Subject line. If omitted, a leading 'Subject:' line in the body is used." },
      body: {
        kind: "ref",
        required: true,
        note: "The email body — plain text or a prior step's output.",
      },
    },
  },
];

const TOOL_TYPES = new Set(TOOL_CATALOG.map((t) => t.type));

// ---------------------------------------------------------------------------
// Provider-neutral model call. Reuses the same env keys as the enrichment
// proxy; OpenAI is tried first when configured, else Claude.
// ---------------------------------------------------------------------------
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";

function cleanKey(value) {
  return value && value.trim() ? value.trim() : null;
}

export function llmConfigured() {
  return Boolean(cleanKey(process.env.OPENAI_API_KEY) || cleanKey(process.env.ANTHROPIC_API_KEY));
}

/** Call the model and return its text. `json` forces a JSON-object response. */
async function callModel({ system, user, json }) {
  const openaiKey = cleanKey(process.env.OPENAI_API_KEY);
  const anthropicKey = cleanKey(process.env.ANTHROPIC_API_KEY);

  if (openaiKey) {
    const model = process.env.OPENAI_MODEL || "gpt-4o";
    const res = await fetch(OPENAI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        ...(json ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OpenAI request failed (${res.status}): ${text.slice(0, 300)}`);
    }
    const data = await res.json();
    return { text: data?.choices?.[0]?.message?.content ?? "", model: data.model ?? model };
  }

  if (anthropicKey) {
    const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6";
    const res = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": anthropicKey,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: json
          ? `${system}\n\nRespond ONLY with strict, valid JSON. No prose, no code fences.`
          : system,
        messages: [{ role: "user", content: user }],
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Anthropic request failed (${res.status}): ${text.slice(0, 300)}`);
    }
    const data = await res.json();
    const text = Array.isArray(data?.content)
      ? data.content.find((b) => b.type === "text")?.text ?? ""
      : "";
    return { text, model: data?.model ?? model };
  }

  throw new Error(
    "No OPENAI_API_KEY or ANTHROPIC_API_KEY configured on the server. Add one to .env and restart."
  );
}

/** Pull the first JSON object/array out of a model response (tolerates fences). */
function extractJson(text) {
  const trimmed = String(text || "").trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1].trim() : trimmed;
  try {
    return JSON.parse(body);
  } catch {
    const start = body.search(/[[{]/);
    const end = Math.max(body.lastIndexOf("]"), body.lastIndexOf("}"));
    if (start !== -1 && end > start) {
      return JSON.parse(body.slice(start, end + 1));
    }
    throw new Error("Model did not return valid JSON.");
  }
}

// ---------------------------------------------------------------------------
// Planner — natural-language goal + config -> validated workflow JSON.
// ---------------------------------------------------------------------------
const PLANNER_SYSTEM = `You are a workflow planner for a Salesforce-to-knowledge-graph migration tool.

You design workflows as a JSON DAG of typed steps. You may ONLY use the tools in the provided catalog. Never invent tool types or parameters.

A workflow has this shape:
{
  "name": "short title",
  "description": "one sentence",
  "steps": [
    { "id": "step1", "type": "<tool type>", "label": "human label", "params": { ... }, "dependsOn": [] }
  ]
}

Rules:
- Every step "type" MUST be one of the catalog tool types.
- "id" is a short unique slug (letters, digits, underscores).
- To use the output of an earlier step as a parameter, reference it with the string "{{steps.<id>.output}}".
- To use workflow context, reference "{{context.graph}}", "{{context.phoenixGraph}}", or "{{context.metadataSummary}}".
- "dependsOn" lists the ids of steps whose output this step references. Keep the DAG acyclic.
- Prefer the smallest number of steps that satisfies the goal.
- Use "llm.generate" only when reasoning/summarisation is genuinely needed.

Respond ONLY with the workflow JSON.`;

export async function planWorkflow({ goal, config }) {
  if (!goal || !String(goal).trim()) {
    throw new Error("Provide a goal describing what the workflow should do.");
  }
  const user = JSON.stringify({
    goal: String(goal).trim(),
    config: config ?? {},
    toolCatalog: TOOL_CATALOG,
    context: {
      available: ["graph", "phoenixGraph", "metadataSummary"],
      note: "graph has { nodes, edges }; phoenixGraph has { entities, fields, relationships }.",
    },
  });

  const { text, model } = await callModel({ system: PLANNER_SYSTEM, user, json: true });
  const parsed = extractJson(text);
  const workflow = normalizeWorkflow(parsed);
  return { workflow, model };
}

/** Validate + clean a planned workflow so the runner can trust it. */
export function normalizeWorkflow(raw) {
  if (!raw || typeof raw !== "object") throw new Error("Planner returned no workflow.");
  const steps = Array.isArray(raw.steps) ? raw.steps : [];
  if (!steps.length) throw new Error("Planner returned a workflow with no steps.");

  const seen = new Set();
  const cleanSteps = steps.map((s, i) => {
    const type = String(s?.type ?? "");
    if (!TOOL_TYPES.has(type)) {
      throw new Error(`Unknown tool type "${type}" in step ${i + 1}.`);
    }
    let id = String(s?.id ?? `step${i + 1}`).replace(/[^A-Za-z0-9_]/g, "_");
    if (!id || seen.has(id)) id = `step${i + 1}`;
    seen.add(id);
    return {
      id,
      type,
      label: typeof s?.label === "string" ? s.label : type,
      params: s?.params && typeof s.params === "object" ? s.params : {},
      dependsOn: Array.isArray(s?.dependsOn) ? s.dependsOn.map(String) : [],
    };
  });

  return {
    name: typeof raw.name === "string" ? raw.name : "Untitled workflow",
    description: typeof raw.description === "string" ? raw.description : "",
    steps: cleanSteps,
  };
}

// ---------------------------------------------------------------------------
// Runner — deterministic execution of the workflow DAG.
// ---------------------------------------------------------------------------

/** Topologically order steps by dependsOn; detect cycles. */
function orderSteps(steps) {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const visited = new Set();
  const temp = new Set();
  const out = [];
  const visit = (id) => {
    if (visited.has(id)) return;
    if (temp.has(id)) throw new Error(`Workflow has a dependency cycle at "${id}".`);
    const step = byId.get(id);
    if (!step) return;
    temp.add(id);
    for (const dep of step.dependsOn) visit(dep);
    temp.delete(id);
    visited.add(id);
    out.push(step);
  };
  for (const s of steps) visit(s.id);
  return out;
}

/** Resolve "{{steps.x.output}}" / "{{context.y}}" references in params. */
function resolveValue(value, scope) {
  if (typeof value === "string") {
    const whole = value.match(/^\{\{\s*([\w.]+)\s*\}\}$/);
    if (whole) return lookup(whole[1], scope);
    // Inline templating inside a larger string.
    return value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => {
      const v = lookup(path, scope);
      return typeof v === "string" ? v : JSON.stringify(v);
    });
  }
  if (Array.isArray(value)) return value.map((v) => resolveValue(v, scope));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = resolveValue(v, scope);
    return out;
  }
  return value;
}

function lookup(path, scope) {
  const parts = path.split(".");
  let node = scope;
  for (const p of parts) {
    if (node == null) return undefined;
    node = node[p];
  }
  return node;
}

function asList(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  if (typeof value === "object") return Object.values(value);
  return [value];
}

function compare(op, a, b) {
  switch (op) {
    case "eq": return a === b;
    case "ne": return a !== b;
    case "gt": return Number(a) > Number(b);
    case "lt": return Number(a) < Number(b);
    case "gte": return Number(a) >= Number(b);
    case "lte": return Number(a) <= Number(b);
    case "contains":
      return String(a ?? "").toLowerCase().includes(String(b ?? "").toLowerCase());
    case "exists": return a !== undefined && a !== null;
    default: return false;
  }
}

function getField(item, field) {
  if (!field) return item;
  return lookup(field, item);
}

// --- Tool implementations --------------------------------------------------
const TOOLS = {
  "graph.query": (params, ctx) => {
    const graph = ctx.context.graph || { nodes: [], edges: [] };
    const list = params.select === "edges" ? graph.edges || [] : graph.nodes || [];
    if (params.where && params.where.field && params.where.op) {
      const { field, op, value } = params.where;
      return list.filter((item) => compare(op, getField(item, field), value));
    }
    return list;
  },
  "transform.filter": (params) => {
    const list = asList(params.input);
    return list.filter((item) => compare(params.op, getField(item, params.field), params.value));
  },
  "transform.map": (params) => {
    const list = asList(params.input);
    const fields = Array.isArray(params.select) ? params.select : [params.select];
    return list.map((item) => {
      const out = {};
      for (const f of fields) out[f] = getField(item, f);
      return out;
    });
  },
  "transform.aggregate": (params) => {
    const list = asList(params.input);
    const reduce = (items) => {
      if (params.op === "count") return items.length;
      const nums = items.map((i) => Number(getField(i, params.field))).filter((n) => !Number.isNaN(n));
      if (!nums.length) return 0;
      switch (params.op) {
        case "sum": return nums.reduce((a, b) => a + b, 0);
        case "avg": return nums.reduce((a, b) => a + b, 0) / nums.length;
        case "min": return Math.min(...nums);
        case "max": return Math.max(...nums);
        default: return 0;
      }
    };
    if (params.groupBy) {
      const groups = {};
      for (const item of list) {
        const key = String(getField(item, params.groupBy));
        (groups[key] ??= []).push(item);
      }
      const out = {};
      for (const [k, items] of Object.entries(groups)) out[k] = reduce(items);
      return out;
    }
    return reduce(list);
  },
  "shacl.validate": async (_params, ctx) => {
    const pg = ctx.context.phoenixGraph;
    if (!pg) throw new Error("No phoenixGraph in context to validate.");
    const result = await validateKnowledgeGraphWithShacl(pg);
    return result.summary;
  },
  "llm.generate": async (params) => {
    const userParts = [String(params.prompt ?? "")];
    if (params.input !== undefined) {
      userParts.push("\n\nInput:\n" + JSON.stringify(params.input).slice(0, 12000));
    }
    const { text } = await callModel({
      system: "You are a precise assistant inside a data workflow. Be concise.",
      user: userParts.join(""),
      json: Boolean(params.json),
    });
    return params.json ? extractJson(text) : text;
  },
  "email.send": async (params) => {
    // The body may be a string or any prior step output; coerce to text.
    let body =
      typeof params.body === "string"
        ? params.body
        : params.body == null
          ? ""
          : JSON.stringify(params.body, null, 2);

    // Allow the subject to be carried as a leading "Subject:" line in the body
    // (common when the body came straight from an llm.generate email step).
    let subject = params.subject ? String(params.subject) : "";
    if (!subject) {
      const m = body.match(/^\s*subject:\s*(.+?)\r?\n/i);
      if (m) {
        subject = m[1].trim();
        body = body.slice(m[0].length).replace(/^\s+/, "");
      }
    }
    if (!subject) subject = "Notification from Metafore";

    return sendEmail({ to: params.to, subject, text: body });
  },
};

/** Execute a workflow against the browser-supplied context. Returns a run log. */
export async function runWorkflow({ workflow, context }) {
  const clean = normalizeWorkflow(workflow);
  const ordered = orderSteps(clean.steps);
  const ctx = {
    context: context && typeof context === "object" ? context : {},
    steps: {},
  };
  const log = [];

  for (const step of ordered) {
    const started = Date.now();
    try {
      const scope = { steps: mapOutputs(ctx.steps), context: ctx.context };
      const resolvedParams = resolveValue(step.params, scope);
      const tool = TOOLS[step.type];
      const output = await tool(resolvedParams, ctx);
      ctx.steps[step.id] = { output };
      log.push({
        id: step.id,
        type: step.type,
        label: step.label,
        status: "ok",
        ms: Date.now() - started,
        preview: preview(output),
        output,
      });
    } catch (err) {
      log.push({
        id: step.id,
        type: step.type,
        label: step.label,
        status: "error",
        ms: Date.now() - started,
        error: err.message,
      });
      return { ok: false, workflow: clean, log };
    }
  }

  return { ok: true, workflow: clean, log };
}

function mapOutputs(steps) {
  const out = {};
  for (const [id, v] of Object.entries(steps)) out[id] = { output: v.output };
  return out;
}

/** A small, display-friendly preview of a step's output. */
function preview(output) {
  if (Array.isArray(output)) {
    return { kind: "list", count: output.length, sample: output.slice(0, 5) };
  }
  if (output && typeof output === "object") {
    return { kind: "object", value: output };
  }
  return { kind: "scalar", value: output };
}
