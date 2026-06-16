# Phoenix V2 — Project Brief

*Compact reference for the team **plus** a no-guess context pack any AI (Claude/GPT) can turn into a slide deck or doc without inventing anything. Companions: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) · [PHOENIX_GAP_ANALYSIS.md](PHOENIX_GAP_ANALYSIS.md). Visuals: `plan_visual.png`, `delta_visual.png`.*

---

## 1. What it is (30 seconds)

A web app that ingests a **Salesforce org**, maps it onto a shared **`ec:` concept model**, builds a **knowledge graph with provenance**, verifies it, and ends in a cryptographically **signed Migration Completeness Certificate** — proof the migration was **complete, faithful, and compliant**. Positioning: **"sell the proof, not the pipe."** Built on top of the existing app — **no rewrite**.

---

## 2. Implemented — phases (all ✅)

| # | Phase | What it does | Output |
|---|---|---|---|
| 0 | Foundations | Load `ec:` vocab; rename tabs (Verification, Business Spec); plain-English glossary | — |
| 1 | Concept Mapping (St.4) | SF object → `ec:` concept, confidence, "Needs review" | concept map |
| 2 | Provenance (St.5) | Every node carries origin + confidence; solid/dashed borders | — |
| 3 | Verification (St.6) | 6 blocking + advisory checks → **Verified / Held** | `verification_report.json` |
| 4 | **Certificate** ⭐ | Reconciliation + **HMAC-signed** completeness cert; verify/tamper-check | signed certificate |
| 5 | UI polish | Accent cards + pipeline phase strip | — |
| 6 | Canonical JSON (St.2) | Normalized vendor-neutral model | `canonical_metadata.json` |
| 7 | Relationships (St.3) | Direct + inferred links with confidence | `relationships.json` |
| 8 | Business Spec (St.7) | Readable spec + cutover manifest | `.md` + `cutover_manifest.json` |
| 9 | Lineage + KPIs | Origin trail + coverage census; Overview status | `lineage.json` |
| — | Infra | `sf` CLI in api image; auth-URL connect; Claude Sonnet env; Docker | — |

**All 7 pipeline stages + Proof (Certificate, Lineage) are built — no locked tabs.** Verified: typecheck · prod build · 15/15 routes · 16 engine tests · live cert issue/verify/tamper.

---

## 3. The demo

**Path:** `Connect & Retrieve → Concept Mapping → Knowledge Graph → Verification → Certificate`

**One line:** *"We pull your real Salesforce org, map it to a shared concept model with full provenance, verify it's sound, and hand you a signed certificate that nothing was lost."*

---

## 4. Next — action items (what · why · how)

Priorities: **P1** = do next · **P2** = soon · **P3** = later wave.

### A. User interactivity & CRUD — *turn the viewer into a tool*
- **P1 · Confirm / override concept mappings.**
  *What:* on Concept Mapping, choose the `ec:` concept from a dropdown; confirming clears "Needs review."
  *Why:* human-in-the-loop → higher confidence → a stronger certificate; this is the planned human-confirm gate.
  *How:* store overrides in pipeline state (persisted); mark mapping provenance **human-confirmed**; reflect in KG borders, Lineage, and clear the matching Verification advisory.
- **P2 · Acknowledge advisories** (mark a Verification advisory "reviewed," with a note). *Why:* audit-style sign-off. *How:* per-finding state, persisted.
- **P2 · Notes on entities/nodes.** *Why:* capture migration decisions. *How:* keyed by node id, persisted.

### B. Memory / state / storage / cache — *demo resilience + real-tool feel*
- **P1 · Persist the session.**
  *What:* the loaded org + decisions survive a **page refresh**; a "Recent sessions" list.
  *Why:* today a refresh wipes everything (in-memory only) — bad for demos and real use.
  *How:* serialize `ParsedMetadata` + overrides to **IndexedDB** (large) / `localStorage` (small); hydrate `PipelineContext` on boot.
- **P1 · Cache derived artifacts.**
  *What:* compute graph / mapping / verification **once** and reuse across tabs (each page rebuilds them today).
  *Why:* faster tab switches; one source of truth.
  *How:* memoize in `PipelineContext`; invalidate on new upload or mapping override.
- **P2 · Certificate history** — store issued certs locally; re-open and re-verify past ones. *Why:* audit trail.

### C. Page-by-page UI / feature polish
- **Knowledge Graph:** node search-highlight · filter by provenance/confidence · export PNG/SVG · pin layout.
- **Verification:** click a finding → jump to the node · "re-check" button · acknowledge advisories.
- **Certificate:** real **PDF** export (not just print) · copy a verify snippet · history.
- **Relationships:** group-by-object · sort by confidence · mini graph preview.
- **Lineage:** click a row → open that node in the graph · filter by derivation.
- **Canonical / Parser:** JSON syntax highlight · per-entity copy · search across types.
- **Overview:** clickable KPIs (deep links) · one-click "load sample org."

### D. AI mapping copilot — *ties to A*
- **P2 · Claude suggests `ec:` concepts** for review/custom objects; user **accepts/rejects**.
  *Why:* the gap-analysis headline future feature; the Claude key is already configured.
  *How:* server endpoint → Claude → ranked suggestions + rationale; accept → `human-confirmed`; gate via a verification diff. **Proof stays deterministic — never AI.**

### E. Platform waves (later, P3)
Runs + approval gates · auth/RBAC + segregation-of-duties · durable Postgres store + SSE resume · **Knowledge Fabric** (multi-vendor convergence view) · second adapter (e.g. ServiceNow) · full cutover / MCP to the Metafore platform.

---

## 5. Context pack for AI / slide decks — **facts only, do not invent**

> Hand this section to Claude/GPT to generate a deck, brochure, or summary. Use **only** these facts. **Do not invent** customers, dollar figures, performance numbers, timelines, headcount, or any feature not listed here.

- **Product:** Metafore **Phoenix V2** — a build of the `sf-metadata-kg-builder` app.
- **Positioning / tagline:** *"sell the proof, not the pipe."* It doesn't just migrate data; it **proves** the migration is complete, faithful, and compliant.
- **Problem it solves:** migration tools move records but **can't prove** nothing was lost or that semantics were preserved.
- **Solution:** ingest a Salesforce org → map to a fixed shared **`ec:` (Enterprise Concept)** vocabulary → build a knowledge graph with provenance → verify → issue a **signed Migration Completeness Certificate**.
- **`ec:` model:** one shared concept vocabulary every source system maps onto (e.g. Salesforce `Account` → `ec:Account`); organized into five layers — Definitional, Behavioral, Runtime, Identity/Policy, Integration — plus audit. Adopted from Metafore Phoenix.
- **Pipeline (7 stages):** 1 Parser · 2 Canonical JSON · 3 Relationships · 4 Concept Mapping · 5 Knowledge Graph (+ provenance) · 6 Verification · 7 Business Spec. Plus **Proof:** Certificate + Lineage.
- **How the proof works (factual):** an **independent census** taken straight from the parsed source is **reconciled** against the built graph across **Entities / Fields / Relationships**; per-entity field-set **SHA-256** checksums; the verdict is **HMAC-SHA256-signed server-side** under an evidence key; it is **deterministic and re-verifiable offline**, and **tampering is detected**.
- **Three claims on the certificate:** **Complete** (nothing dropped) · **Faithful** (fields preserved) · **Compliant** (passed verification + has provenance).
- **Verification:** binary — **Verified** only if **all blocking checks pass**, else **Held**. Hybrid model = ~6 blocking structural checks (SHACL-style) + advisory confidence checks (advisory never blocks).
- **Provenance (per node):** sourceArtifact, nativeKind, mappedBy, confidence, status — where status is *Directly from Salesforce / Inferred / AI-suggested / Human-confirmed*.
- **What's distinctly ours:** live Salesforce **connect + retrieve** (via `sf` CLI; auth-URL for headless/Docker) · **hybrid rule + LLM confidence** scoring · plain-English UX (detail one click away).
- **Borrowed from Phoenix:** the `ec:` ontology files · a subset of SHACL-style checks · the certificate scheme · terminology.
- **Tech stack:** React 18 + TypeScript + Vite + Tailwind (frontend); Node/Express API (LLM enrichment via **Claude Sonnet `claude-sonnet-4-6`**, org retrieval via `sf` CLI, certificate signing); Docker (web `:8090`, api `:8787`).
- **Status:** all 7 pipeline stages + Proof implemented and tested; LLM enrichment is optional; **the proof is always deterministic (never AI)**.
- **Deferred — NOT built, do not claim as done:** AI mapping copilot · approval gates / runs · auth/RBAC · multi-vendor "Knowledge Fabric" · second adapter · full cutover/MCP · durable database.

---

## 6. Glossary (one line each)

- **`ec:` concept model** — shared business dictionary every system maps onto.
- **Provenance** — where each node came from + how sure we are.
- **Reconciliation** — counting source vs result to prove nothing dropped.
- **Verified / Held** — "ready to certify" vs "not yet — here's what to fix."
- **Migration Completeness Certificate** — signed, tamper-evident proof of a complete/faithful/compliant migration.
- **Lineage** — the trail from a graph node back to its Salesforce artifact.
- **Cutover manifest** — the JSON contract of `ec:` components to stand up on the target platform.

---

*This is a plan, not a decree — challenge any priority and we'll adjust.*
