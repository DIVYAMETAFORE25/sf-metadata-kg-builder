import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { enrichWithLlm } from "./llm.js";
import { enrichWithClaude } from "./claude.js";
import { listOrgs, retrieveOrg, loginOrg, loginWithAuthUrl } from "./retrieve.js";
import { issueCertificate, verifyCertificate } from "./certificate.js";
import { validateKnowledgeGraphWithShacl } from "./shacl.js";
import {
  TOOL_CATALOG,
  planWorkflow,
  runWorkflow,
  llmConfigured,
} from "./workflow.js";
import { emailConfigured } from "./email.js";
import {
  getGraphStore,
  resolveBackend,
  defaultBackend,
  allBackendStatuses,
} from "./graph/store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load env from the project root (.env) first, then any local server/.env.
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, ".env") });

const PORT = process.env.PORT || 8787;
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o";
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-4-8";

function cleanKey(value) {
  return value && value.trim() ? value.trim() : null;
}

function getOpenAiKey() {
  return cleanKey(process.env.OPENAI_API_KEY);
}

function getAnthropicKey() {
  return cleanKey(process.env.ANTHROPIC_API_KEY);
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "8mb" }));

// Health check.
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Tells the frontend whether an API key is configured (without exposing it).
app.get("/api/config", (_req, res) => {
  const openaiKey = getOpenAiKey();
  const anthropicKey = getAnthropicKey();
  res.json({
    llmConfigured: Boolean(openaiKey || anthropicKey),
    model: openaiKey ? OPENAI_MODEL : ANTHROPIC_MODEL,
    providers: {
      openai: Boolean(openaiKey),
      anthropic: Boolean(anthropicKey),
    },
  });
});

// Hybrid enrichment endpoint. Tries OpenAI first; on any failure (and when no
// OpenAI key is set), falls back to Claude. The request succeeds as long as one
// provider returns a result.
app.post("/api/enrich", async (req, res) => {
  const openaiKey = getOpenAiKey();
  const anthropicKey = getAnthropicKey();

  if (!openaiKey && !anthropicKey) {
    return res.status(503).json({
      error: "LLM_NOT_CONFIGURED",
      message:
        "No OPENAI_API_KEY or ANTHROPIC_API_KEY configured on the server. Add one to .env and restart.",
    });
  }

  const body = req.body ?? {};
  const attempts = [];

  if (openaiKey) {
    try {
      const result = await enrichWithLlm(body, {
        apiKey: openaiKey,
        model: OPENAI_MODEL,
      });
      return res.json({ ...result, provider: "openai" });
    } catch (err) {
      console.warn(`[metafore-api] OpenAI enrichment failed: ${err.message}`);
      attempts.push(`OpenAI: ${err.message}`);
      // Fall through to Claude if a key is available.
    }
  }

  if (anthropicKey) {
    try {
      const result = await enrichWithClaude(body, {
        apiKey: anthropicKey,
        model: ANTHROPIC_MODEL,
      });
      return res.json({ ...result, provider: "anthropic" });
    } catch (err) {
      console.warn(`[metafore-api] Claude enrichment failed: ${err.message}`);
      attempts.push(`Claude: ${err.message}`);
    }
  }

  return res.status(502).json({
    error: "ENRICHMENT_FAILED",
    message:
      attempts.length > 0
        ? `All configured providers failed. ${attempts.join(" | ")}`
        : "No enrichment provider succeeded.",
  });
});

// --- Live org retrieval (real `sf` CLI, no simulation) -----------------------

// Authenticate a NEW org from the app (opens the browser via `sf org login web`).
app.post("/api/login", async (req, res) => {
  const { alias, instanceUrl, browser } = req.body ?? {};
  try {
    const org = await loginOrg({ alias, instanceUrl, browser });
    res.json(org);
  } catch (err) {
    console.warn(`[metafore-api] login failed: ${err.message}`);
    res.status(502).json({ error: "LOGIN_FAILED", message: err.message });
  }
});

// Authenticate an org from an SFDX auth URL (headless / Docker-friendly — no
// browser needed). The URL is generated once on a machine that has a browser.
app.post("/api/login-url", async (req, res) => {
  const { alias, authUrl } = req.body ?? {};
  try {
    const org = await loginWithAuthUrl({ alias, authUrl });
    res.json(org);
  } catch (err) {
    console.warn(`[metafore-api] auth-url login failed: ${err.message}`);
    res.status(502).json({ error: "LOGIN_URL_FAILED", message: err.message });
  }
});

// List the orgs the user has authenticated via the sf CLI.
app.get("/api/orgs", async (_req, res) => {
  try {
    res.json({ orgs: await listOrgs() });
  } catch (err) {
    console.warn(`[metafore-api] org list failed: ${err.message}`);
    res.status(500).json({ error: "ORG_LIST_FAILED", message: err.message });
  }
});

// Retrieve a target org's metadata and return raw files for the Stage-1 parser.
app.post("/api/retrieve", async (req, res) => {
  const { org, metadata } = req.body ?? {};
  if (!org) {
    return res.status(400).json({
      error: "MISSING_ORG",
      message: "Provide an org alias or username to retrieve from.",
    });
  }
  try {
    const result = await retrieveOrg({ org, metadata });
    res.json(result);
  } catch (err) {
    console.warn(`[metafore-api] retrieve failed: ${err.message}`);
    res.status(502).json({ error: "RETRIEVE_FAILED", message: err.message });
  }
});

// --- SHACL Certification (deterministic structural validation) --------------

// Validate a serialized Phoenix knowledge graph against the SHACL shape suite.
// Returns a binary verdict plus blocking failures and advisories.
app.post("/api/verify/shacl", async (req, res) => {
  try {
    const kg = (req.body ?? {}).knowledgeGraph ?? req.body ?? {};
    const result = await validateKnowledgeGraphWithShacl(kg);
    res.json({
      conforms: result.summary.conforms,
      verdict: result.summary.conforms ? "Verified" : "Held",
      summary: result.summary,
      blockingFailures: result.blockingFailures,
      advisories: result.advisories,
      info: result.info,
    });
  } catch (err) {
    console.warn(`[metafore-api] SHACL validation failed: ${err.message}`);
    res.status(400).json({ error: "SHACL_VALIDATION_FAILED", message: err.message });
  }
});

// --- Agent-driven workflows (planner + deterministic runner) ----------------

// The tool catalog the planner and UI build workflows from (no secrets).
app.get("/api/workflow/tools", (_req, res) => {
  res.json({
    tools: TOOL_CATALOG,
    llmConfigured: llmConfigured(),
    emailConfigured: emailConfigured(),
  });
});

// Plan: natural-language goal + UI config -> validated workflow JSON (DAG).
app.post("/api/workflow/plan", async (req, res) => {
  const { goal, config } = req.body ?? {};
  try {
    const result = await planWorkflow({ goal, config });
    res.json(result);
  } catch (err) {
    console.warn(`[metafore-api] workflow plan failed: ${err.message}`);
    res.status(400).json({ error: "WORKFLOW_PLAN_FAILED", message: err.message });
  }
});

// Run: execute a workflow against the browser-supplied context; returns a log.
app.post("/api/workflow/run", async (req, res) => {
  const { workflow, context } = req.body ?? {};
  try {
    const result = await runWorkflow({ workflow, context });
    res.json(result);
  } catch (err) {
    console.warn(`[metafore-api] workflow run failed: ${err.message}`);
    res.status(400).json({ error: "WORKFLOW_RUN_FAILED", message: err.message });
  }
});

// --- Migration Completeness Certificate (server-side HMAC signing) ----------

// Hash + sign a reconciliation ledger into a signed certificate. When a Phoenix
// graph is provided, SHACL is RE-RUN here at issuance time (no stale results),
// and its fresh evidence is bound into the signature. The graph must conform or
// issuance is blocked.
app.post("/api/certificate/issue", async (req, res) => {
  try {
    const ledger = { ...(req.body ?? {}) };
    if (ledger.phoenixGraph) {
      const result = await validateKnowledgeGraphWithShacl(ledger.phoenixGraph);
      ledger.shacl = result.summary;
      delete ledger.phoenixGraph;
    }
    res.json(issueCertificate(ledger));
  } catch (err) {
    console.warn(`[metafore-api] certificate issue failed: ${err.message}`);
    if (err.code === "CERTIFICATE_BLOCKED") {
      return res
        .status(409)
        .json({ error: "CERTIFICATE_BLOCKED", message: err.message });
    }
    res.status(400).json({ error: "CERT_ISSUE_FAILED", message: err.message });
  }
});

// Re-verify a certificate's signature with the server's evidence key.
app.post("/api/certificate/verify", (req, res) => {
  try {
    res.json(verifyCertificate(req.body ?? {}));
  } catch (err) {
    res.status(400).json({ error: "CERT_VERIFY_FAILED", message: err.message });
  }
});

// --- Graph store (pluggable backend: FalkorDB or Memgraph) ------------------

/** Resolve the GraphStore adapter for this request's backend. */
function storeFor(req) {
  return getGraphStore(resolveBackend(req));
}

/** Middleware: attaches req.graphStore, or 503s if that backend isn't set up. */
function requireGraphStore(req, res, next) {
  const store = storeFor(req);
  if (!store.isConfigured()) {
    const help =
      store.backend === "memgraph"
        ? "Memgraph is not configured. Set MEMGRAPH_HOST in .env (e.g. MEMGRAPH_HOST=localhost) and restart. " +
          "Start Memgraph with: docker run -p 7687:7687 memgraph/memgraph-mage  (Lab UI: docker run -p 3001:3000 memgraph/lab)"
        : "FalkorDB is not configured. Set FALKORDB_HOST in .env (e.g. FALKORDB_HOST=localhost) and restart. " +
          "Start FalkorDB with: docker run -p 6379:6379 -p 3000:3000 falkordb/falkordb";
    return res.status(503).json({
      error: "GRAPH_STORE_NOT_CONFIGURED",
      backend: store.backend,
      message: help,
    });
  }
  req.graphStore = store;
  next();
}

// Graph-store status. Reports the resolved backend (back-compat fields kept) and
// every known backend so the UI can render a backend picker.
app.get("/api/graph/status", (req, res) => {
  const s = storeFor(req).status();
  res.json({
    ...s,
    configured: s.configured,
    host: s.host,
    port: s.port,
    defaultBackend: defaultBackend(),
    backends: allBackendStatuses(),
  });
});

// List all stored graphs in the selected backend.
app.get("/api/graph/list", requireGraphStore, async (req, res) => {
  try {
    res.json({ graphs: await req.graphStore.listGraphs(), backend: req.graphStore.backend });
  } catch (err) {
    console.warn(`[${req.graphStore.backend}] list failed: ${err.message}`);
    res.status(500).json({ error: "GRAPH_LIST_FAILED", message: err.message });
  }
});

// Push (upsert) a KnowledgeGraph JSON payload into the selected backend.
// Body: { graphName, nodes, edges, stats, backend? }
app.post("/api/graph/push", requireGraphStore, async (req, res) => {
  const { graphName, nodes, edges, stats } = req.body ?? {};
  if (!graphName || !nodes || !edges) {
    return res.status(400).json({
      error: "MISSING_FIELDS",
      message: "Provide graphName, nodes, and edges in the request body.",
    });
  }
  try {
    const result = await req.graphStore.pushGraph(graphName, { nodes, edges, stats });
    console.log(
      `[${req.graphStore.backend}] pushed graph "${graphName}" — ${nodes.length} nodes, ${edges.length} edges`
    );
    res.json({ ...result, backend: req.graphStore.backend });
  } catch (err) {
    console.warn(`[${req.graphStore.backend}] push failed: ${err.message}`);
    res.status(500).json({ error: "GRAPH_PUSH_FAILED", message: err.message });
  }
});

// Run an OpenCypher query against a named graph in the selected backend.
// Body: { graphName, cypher, backend? }
app.post("/api/graph/query", requireGraphStore, async (req, res) => {
  const { graphName, cypher } = req.body ?? {};
  if (!graphName || !cypher) {
    return res.status(400).json({
      error: "MISSING_FIELDS",
      message: "Provide graphName and cypher in the request body.",
    });
  }
  try {
    const result = await req.graphStore.queryGraph(graphName, cypher);
    res.json(result);
  } catch (err) {
    console.warn(`[${req.graphStore.backend}] query failed: ${err.message}`);
    res.status(500).json({ error: "GRAPH_QUERY_FAILED", message: err.message });
  }
});

// GraphRAG: translate a natural-language question into Cypher via LLM, run it,
// and return both the generated query and the results. Backend-agnostic — it
// runs the generated Cypher through whichever store the request selected.
// Body: { graphName, question, backend? }
app.post("/api/graph/graphrag", requireGraphStore, async (req, res) => {
  const { graphName, question } = req.body ?? {};
  if (!graphName || !question) {
    return res.status(400).json({
      error: "MISSING_FIELDS",
      message: "Provide graphName and question in the request body.",
    });
  }

  const openaiKey = cleanKey(process.env.OPENAI_API_KEY);
  const anthropicKey = cleanKey(process.env.ANTHROPIC_API_KEY);
  if (!openaiKey && !anthropicKey) {
    return res.status(503).json({
      error: "LLM_NOT_CONFIGURED",
      message: "GraphRAG requires an LLM key (OPENAI_API_KEY or ANTHROPIC_API_KEY). Add one to .env.",
    });
  }

  const systemPrompt = `You are an expert in OpenCypher and Salesforce metadata knowledge graphs.
The graph has these node labels and properties:
- Object  {id, label, apiName, custom, sharingModel, confidence}
- Field   {id, label, apiName, type, required, unique, confidence}
- RecordType {id, label, apiName, active, confidence}
- Flow    {id, label, apiName, status, processType, confidence}
- ApexClass {id, label, apiName, logicCategory, confidence}
- PermissionSet {id, label, apiName, confidence}
- Profile {id, label, apiName, confidence}

Relationship types (all carry confidence and derivation):
- HAS_FIELD       (Object)->(Field)
- REFERENCES      (Field)->(Object)
- RECORD_TYPE_OF  (RecordType)->(Object)
- AUTOMATES       (Flow)->(Object)
- OPERATES_ON     (ApexClass)->(Object)
- GRANTS_ACCESS   (PermissionSet|Profile)->(Object)
- BUSINESS_RELATED (Object)->(Object)

Write a single valid OpenCypher query that answers the user's question.
Return ONLY the Cypher query with no markdown fences, no explanation, no comments.`;

  let generatedCypher = null;

  // Try OpenAI first (using fetch, same as llm.js).
  if (openaiKey) {
    try {
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: OPENAI_MODEL,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: question },
          ],
          max_tokens: 512,
          temperature: 0,
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        generatedCypher = json.choices?.[0]?.message?.content?.trim();
      }
    } catch (err) {
      console.warn(`[falkordb] GraphRAG OpenAI failed: ${err.message}`);
    }
  }

  // Fall back to Claude (using fetch, same as claude.js).
  if (!generatedCypher && anthropicKey) {
    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: ANTHROPIC_MODEL,
          max_tokens: 512,
          system: systemPrompt,
          messages: [{ role: "user", content: question }],
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        generatedCypher = json.content?.[0]?.text?.trim();
      }
    } catch (err) {
      console.warn(`[falkordb] GraphRAG Claude failed: ${err.message}`);
    }
  }

  if (!generatedCypher) {
    return res.status(502).json({
      error: "GRAPHRAG_CYPHER_FAILED",
      message: "Could not generate a Cypher query from the question.",
    });
  }

  try {
    const queryResult = await req.graphStore.queryGraph(graphName, generatedCypher);
    res.json({ cypher: generatedCypher, ...queryResult, question });
  } catch (err) {
    console.warn(`[${req.graphStore.backend}] GraphRAG query execution failed: ${err.message}`);
    res.status(500).json({
      error: "GRAPHRAG_QUERY_FAILED",
      message: err.message,
      cypher: generatedCypher,
    });
  }
});

// Delete a named graph from the selected backend. Backend via ?backend=.
app.delete("/api/graph/:name", requireGraphStore, async (req, res) => {
  try {
    res.json(await req.graphStore.deleteGraph(req.params.name));
  } catch (err) {
    console.warn(`[${req.graphStore.backend}] delete failed: ${err.message}`);
    res.status(500).json({ error: "GRAPH_DELETE_FAILED", message: err.message });
  }
});

app.listen(PORT, () => {
  const providers = [
    getOpenAiKey() ? `openai(${OPENAI_MODEL})` : null,
    getAnthropicKey() ? `anthropic(${ANTHROPIC_MODEL})` : null,
  ].filter(Boolean);
  console.log(
    `[metafore-api] listening on :${PORT} · providers=${
      providers.length ? providers.join(", ") : "none configured"
    }`
  );
});
