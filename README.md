# Metafore — Salesforce Metadata → Knowledge Graph

A web app that ingests a Salesforce org and turns it into a Metafore-ready
**knowledge graph** — ending in a cryptographically **signed Migration
Completeness Certificate**.

---

# 🔶 Phoenix V2 — proof-first build (this branch)

This branch aligns the app to Metafore Phoenix's shared **`ec:`** concept model and
adds the proof layer. **Every pipeline stage is now built — no locked tabs.**
Layered on the existing app; no rewrite.

**Demo path:** `Connect & Retrieve → Concept Mapping → Knowledge Graph → Verification → Certificate`

![Plan — sidebar before/after, decisions, phases, demo path](docs/plan_visual.png)

![What's ours / borrowed / changed](docs/delta_visual.png)

### Current state — implemented

> Verified: TypeScript typecheck · production build · 15/15 routes 200 · 16 engine tests · live certificate issue / verify / tamper.

- [x] **Phase 0** — Adopt `ec:` vocabulary, tab renames (Verification, Business Spec), plain-English glossary
- [x] **Phase 1** — Concept Mapping (Stage 4): SF object → `ec:` concept, confidence, "Needs review"
- [x] **Phase 2** — Node provenance on the Knowledge Graph (origin trail, solid/dashed)
- [x] **Phase 3** — Verification gate (6 blocking + advisory checks → Verified / Held)
- [x] **Phase 4** — Signed **Migration Completeness Certificate** (reconciliation + HMAC, tamper-evident)
- [x] **Phase 5** — UI polish (accent cards + pipeline phase strip)
- [x] **Phase 6** — Canonical JSON model (Stage 2)
- [x] **Phase 7** — Relationship Inference (Stage 3)
- [x] **Phase 8** — Business Spec + cutover manifest (Stage 7)
- [x] **Phase 9** — Lineage view + Overview migration-status KPIs
- [x] **Infra** — `sf` CLI in the api image · auth-URL connect (headless/Docker) · Claude Sonnet env

**Deferred (next waves):** AI mapping copilot · approval gates + runs · auth/RBAC · Knowledge Fabric (multi-vendor) · second adapter · full cutover/MCP.

**Background docs:** [PROJECT BRIEF](docs/PHOENIX_V2_BRIEF.md) (context + next actions + AI/PPT context pack) · [IMPLEMENTATION_PLAN](docs/IMPLEMENTATION_PLAN.md) · [PHOENIX_GAP_ANALYSIS](docs/PHOENIX_GAP_ANALYSIS.md)

---

## Pipeline

```
Raw Salesforce metadata
  -> Stage 1  Metadata Parser              (built)
  -> Stage 2  Canonical JSON Builder       (built)
  -> Stage 3  Relationship Inference       (built)
  -> Stage 4  Concept Mapping  (SF -> ec:) (built)
  -> Stage 5  Knowledge Graph + provenance (built)
  -> Stage 6  Verification gate            (built)
  -> Stage 7  Business Spec + manifest     (built)
  Proof:  Migration Completeness Certificate  +  Lineage   (built)
```

## Stage 1 — Metadata Parser

Upload a Salesforce source-format bundle (`force-app.zip`) or a folder of
metadata files. The parser is metadata-type aware and extracts structured
records for:

- **Objects** — API name, label, sharing model, deployment status
- **Fields** — type, required, picklist values, formulas, reference targets
- **Record Types** — name, label, active flag, owning object
- **Flows** — status, process type, trigger object, decisions, assignments
- **Apex classes** — referenced objects, business/integration keywords, logic category
- **Permission sets & profiles** — object, field, and user permissions

All parsing runs locally in the browser — no metadata leaves the machine.
Results can be exported as `parsed_metadata.json` for the next stage.

## Hybrid knowledge graph (rules + LLM)

The knowledge graph (Stage 5) is built in two layers:

1. **Ontology rule engine** (`src/lib/graph/builder.ts`) — deterministic. Creates
   typed nodes and explicit/structural edges (`HAS_FIELD`, `REFERENCES`,
   `RECORD_TYPE_OF`, `GRANTS_ACCESS`) at full confidence, plus rule-inferred
   business edges (`AUTOMATES`, `OPERATES_ON`) from names/keywords/triggers.
2. **LLM enrichment** (optional) — on demand, the graph is sent to a backend
   proxy that calls OpenAI to score the candidate business edges and propose new
   ones (`BUSINESS_RELATED`). Results are merged back:
   - edges both the rules and the LLM agree on become **hybrid** and their
     confidence is boosted via a noisy-OR combination;
   - LLM-only edges are added at the model's (capped) confidence;
   - rule edges the LLM didn't mention are kept (graceful fallback).

Every edge carries a **confidence score** and a **source** (explicit, structural,
rule-inferred, LLM, or hybrid), both visualised on the graph (line colour/weight)
and in the node inspector (confidence bar + rationale).

### Configuring the OpenAI key

The key is held **server-side** and is never exposed to the browser.

```bash
cp .env.example .env        # then edit .env
# .env
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o
```

When no key is configured the app still works — it just shows the rules-only
graph and the "Enhance with AI" button is disabled. Check Settings in the app to
confirm the key was detected.

## Tech stack

- React 18 + TypeScript + Vite 6
- Tailwind CSS v4 (using the supplied design `theme.css`)
- `jszip` for in-browser bundle extraction
- `fast-xml-parser` for Salesforce XML
- `react-router-dom` for navigation
- `lucide-react` icons

## Local development

```bash
npm install
npm run dev        # http://localhost:5173
```

Other scripts:

```bash
npm run build      # production build into dist/
npm run preview    # preview the production build
npm run typecheck  # TypeScript type checking
```

## Local development (with LLM)

The frontend and the enrichment API run as two processes. Vite proxies `/api`
to the API on port 8787.

```bash
# Terminal 1 — API (reads ../.env)
cd server && npm install && npm start

# Terminal 2 — frontend
npm install && npm run dev          # http://localhost:5173
```

## Docker

`docker compose` runs both the nginx-served frontend and the API. nginx proxies
`/api/*` to the `api` service, which reads the LLM key (Claude by default) and
`PHOENIX_CERT_KEY` from the root `.env`. The api image bundles the Salesforce CLI
so live org connect/retrieve works in the container.

```bash
cp .env.example .env                # add your ANTHROPIC_API_KEY (Claude Sonnet)
docker compose up -d --build        # http://localhost:8090
```

Run the hot-reload dev server in a container instead:

```bash
docker compose --profile dev up dev   # http://localhost:5173
```

Services:

| Service | URL | Purpose |
|---|---|---|
| `web` | http://localhost:8090 | Static frontend (nginx) + `/api` proxy |
| `api` | http://localhost:8787 | LLM enrichment · org retrieval (sf CLI) · certificate signing |
