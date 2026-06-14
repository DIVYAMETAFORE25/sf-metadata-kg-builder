/**
 * Minimal Anthropic proxy for the Knowledge Graph agent.
 *
 * Keeps the Anthropic API key on the server so it never ships to the browser.
 * The frontend calls POST /api/kg-agent with the parsed metadata payload; this
 * server forwards a single Messages request to Claude and streams back the
 * JSON text the model produced. Run with `npm run server` (or `npm run dev:all`
 * to start it alongside Vite).
 */

import http from "node:http";
import { Anthropic } from "@anthropic-ai/sdk";

const PORT = Number(process.env.KG_AGENT_PORT ?? 8787);
const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5";
const API_KEY = process.env.ANTHROPIC_API_KEY;

if (!API_KEY) {
  console.warn(
    "[kg-agent] ANTHROPIC_API_KEY is not set. Set it before calling /api/kg-agent."
  );
}

const anthropic = new Anthropic({ apiKey: API_KEY });

const SYSTEM_PROMPT = `You are a Salesforce metadata knowledge-graph builder.
You receive parsed Salesforce metadata (objects, fields, record types, flows, apex classes, permission sets, profiles).
Build a typed knowledge graph of nodes and edges that captures both explicit structure and well-reasoned inferred relationships.

Allowed node types (use the "type" field exactly): Object, Field, RecordType, Flow, ApexClass, PermissionSet, Profile.
Allowed edge types (use the "type" field exactly): HAS_FIELD, REFERENCES, RECORD_TYPE_OF, AUTOMATES, OPERATES_ON, GRANTS_ACCESS.

Rules:
- Node id conventions: object:<ApiName>, field:<Object>.<ApiName>, recordType:<Object>.<ApiName>, flow:<ApiName>, class:<ApiName>, permissionset:<ApiName>, profile:<ApiName>.
- Every edge.source and edge.target MUST reference a node id you also emit.
- derivation is one of: "explicit" (directly stated in metadata), "structural" (object/field containment), "inferred" (reasoned from names/keywords/business context).
- confidence is a number 0..1. Use 1 for explicit/structural; lower values for inferred edges.
- For inferred edges, set "evidence" to a short human-readable justification.
- Prefer precision: only infer an edge when there is a defensible reason.

Respond with ONLY a single JSON object, no markdown fences, of the shape:
{"nodes":[{"id","type","label","properties":{},"sourcePath?"}],"edges":[{"type","source","target","caption?","derivation","confidence","evidence?","properties?":{}}]}`;

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(json);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    send(res, 204, {});
    return;
  }
  if (req.method !== "POST" || !req.url?.startsWith("/api/kg-agent")) {
    send(res, 404, { error: "Not found" });
    return;
  }
  if (!API_KEY) {
    send(res, 500, { error: "ANTHROPIC_API_KEY is not configured on the server." });
    return;
  }

  try {
    const raw = await readBody(req);
    const { metadata, model, maxTokens } = JSON.parse(raw || "{}");
    if (!metadata) {
      send(res, 400, { error: "Request body must include a `metadata` object." });
      return;
    }

    const message = await anthropic.messages.create({
      model: model ?? MODEL,
      max_tokens: maxTokens ?? 8192,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Build the knowledge graph for this parsed metadata. Return JSON only.\n\n${JSON.stringify(
            metadata
          )}`,
        },
      ],
    });

    const text = message.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("");

    send(res, 200, { text, model: message.model, usage: message.usage });
  } catch (err) {
    console.error("[kg-agent] error:", err);
    send(res, 500, { error: err?.message ?? "Unknown error" });
  }
});

server.listen(PORT, () => {
  console.log(`[kg-agent] proxy listening on http://localhost:${PORT} (model: ${MODEL})`);
});
