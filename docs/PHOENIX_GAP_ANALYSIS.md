# Phoenix vs. Our App — Gap Analysis & Build Plan

**Date:** 2026-06-15
**Compared:** Ori's **Metafore Phoenix** (spec `METAFORE-PHOENIX.pdf`, 88 pp + app `metafore-phoenix.zip`) vs. our **sf-metadata-kg-builder**.
**Goal:** fulfil every requirement Ori's version sets, improving step-by-step **on top of our app** (not a rewrite).

---

## 0. One-paragraph read

Phoenix is a **finished, production-grade, multi-vendor migration *platform*** whose central product claim is **"sell the proof, not the pipe"** — it doesn't just move a legacy system into a knowledge graph, it closes every migration with a **cryptographically signed certificate that the move was complete, faithful, and compliant**. Our app is an **early-stage, single-vendor (Salesforce) metadata → knowledge-graph visualiser** with **2 of its own 7 pipeline stages implemented** (Parser + KG) and a hybrid LLM-confidence scorer. The gap is large but the *direction is the same* — and we have two real assets Phoenix's spec treats as later waves: a working **live-org connect/retrieve** and a **hybrid rule+LLM confidence model**. The plan below keeps those and climbs toward Phoenix's proof layer.

---

## 1. Side-by-side at a glance

| Dimension | Phoenix (Ori) | Our app | Status |
|---|---|---|---|
| **Positioning** | Ontology-first migration engine + proof ("sell the proof, not the pipe") | SF metadata → KG visualiser + draft BRD | ◐ same lane, narrower |
| **Vendors** | Salesforce + ServiceNow + Workday wired; NetSuite/SuccessFactors adapters built; 8 cataloged | Salesforce only | ❌ single-vendor |
| **Pipeline** | 7 phases, **6 human approval gates**, all green/tested | 7 stages defined; **only 2 implemented** (Parser, KG) | ◐ 2/7 |
| **Target vocabulary** | Fixed **`ec:` ontology** (5 layers + audit), `ecx:` extensions | Built-in SF schema + optional TTL ABox import | ◐ have importer, no fixed target |
| **Provenance** | Reified `ecx:` per node (sourceArtifact, nativeKind, mappedBy, confidence, provenanceStatus) | Hybrid confidence on edges only | ◐ partial |
| **Validation** | **17 SHACL shapes** + **30-query audit pack** → binary eligibility | "Validator" stage = stub | ❌ missing |
| **The proof (moat)** | **Reconciliation across 10 dimensions** + **HMAC-signed completeness certificate**, re-verifiable offline | none | ❌ missing |
| **AI mapping** | Copilot: scores unmapped objects, **SHACL-gates** each suggestion, human-confirm | Hybrid LLM enriches edge confidence | ◐ different purpose |
| **Adapter design** | `LegacyAdapter` 6-method contract over pluggable Transport (Fixture/Mock/Live/Recording) | Parser hard-wired to SF files | ❌ no adapter seam |
| **Control plane** | Durable HTTP + **SSE** runs, `Last-Event-ID` resume | REST endpoints, no run lifecycle/streaming | ❌ missing |
| **Persistence** | **Postgres** (runs, events, approvals, users, connections, decisions) | none (in-memory/stateless) | ❌ missing |
| **Auth / RBAC** | JWT, 4 roles (admin/operator/approver/viewer), **SoD**, AES-256-GCM vault | none | ❌ missing |
| **Console** | 9+ routes incl. **Knowledge Fabric** (signature view), RunDetail cockpit, Evaluation, Configuration | Overview, Upload, Parser, KnowledgeGraph, Ontology, Info | ◐ basic |
| **Cutover** | Replace (generate new app) / Integrate (federate); MCP to Metafore | none | ❌ missing |
| **Live org connect** | LiveTransport + RecordingTransport (OAuth, rate-limit, replay) | **sf CLI connect + retrieve** (working) | ✅ we have a real path |

Legend: ✅ have · ◐ partial · ❌ missing

---

## 2. Phoenix requirements checklist → our status

### A. Ontology & semantic model
- **A1** Fixed public `ec:` ontology, 5 layers + AuditEvent — ❌ (we have no fixed target vocab; we import arbitrary TTL)
- **A2** `ecx:` extensions for richness (field length/formula/rollup, sharing, polymorphic) — ❌
- **A3** Reified provenance on every structural node (5 properties) — ◐ (confidence only, on edges)
- **A4** Discriminator pattern (`ec:class` individual per business object) — ❌
- **A5** Crosswalk YAML (vendor name → `ec:class`, per-class fidelity) as source of truth — ❌
- **A6** Generated `ec:↔saas/1.0` bridge TTL — ❌

### B. Pipeline & adapters
- **B1** 7-phase linear pipeline (oauth→discovery→definitional→behavioral→runtime→materialization→validation) — ◐ (different 7 stages; 2 done)
- **B2** `LegacyAdapter` 6-method contract — ❌
- **B3** Pluggable Transport (Fixture default / Mock / Live / Recording) — ◐ (live retrieve via CLI; no fixture/record seam)
- **B4** Mapper: declarative IR → `ec:` rules; unknown class = hard error — ❌
- **B5** Materializer: triples → store, atomic replace, content-addressed URIs — ❌

### C. The proof layer (Phoenix's headline)
- **C1** 17 SHACL node shapes (pyshacl, advanced) — ❌
- **C2** 30-query SPARQL audit pack (9 blocking / 21 advisory) — ❌
- **C3** Binary eligibility: `SHACL conforms AND no blocking finding` — ❌
- **C4** Reconciliation across 10 dimensions, independent census — ❌
- **C5** Per-entity SHA-256 set-checksums (field sets, record sourceId sets) — ❌
- **C6** HMAC-SHA256 **completeness certificate**, deterministic, offline-verifiable — ❌
- **C7** Lineage coverage census (attributable %, confidence distribution) — ◐ (we have confidence, no census)

### D. AI mapping copilot
- **D1** Score candidate `ec:` classes (name + field-signature + domain), explainable — ◐ (we score edges, not class mapping)
- **D2** **SHACL-gate** each candidate via diff (block if retype adds violation) — ❌
- **D3** Recommendable only if score≥0.6 + field evidence + gate-covered + conforms — ❌
- **D4** Human-confirm gate; server-side re-check; durable decision — ❌
- **D5** Provider seam (rule scorer today, LLM provider drop-in) — ◐ (we have LLM provider seam already)

### E. Control plane, auth, persistence
- **E1** Run lifecycle API (`POST /runs`, `GET /runs/:id`, decision endpoints) — ❌
- **E2** SSE event stream with `Last-Event-ID` resume — ❌
- **E3** Postgres durable store (runs/events/approvals/users/connections/decisions) — ❌
- **E4** JWT auth (HS256), `env > settings > open` resolution — ❌
- **E5** 4 RBAC roles enforced server-side + mirrored in console — ❌
- **E6** Segregation of Duties (operator≠approver), advisory flag — ❌
- **E7** AES-256-GCM connection vault; 3 separated keys (JWT/CERT/VAULT) — ❌

### F. Console
- **F1** 9-route SPA (Login/Dashboard/Runs/NewMigration/RunDetail/Fabric/Evaluation/Configuration/Settings) — ◐ (6 simpler pages)
- **F2** RunDetail cockpit: live phase strip + backend-gated approve/stop + extract stream — ❌
- **F3** Verification board (17 shape cards + audit table + verdict) — ❌
- **F4** Proof tab (certificate + parity table + checksum cards + lineage browser) — ❌
- **F5** **Knowledge Fabric** — unified `ec:` graph, expands as systems onboard, convergence glow — ◐ (we have a force-layout KG, single system)
- **F6** Audit trail with SoD badges — ❌

### G. Cutover
- **G1** Replace: graph → new app (entities/fields/processes→workflows/roles→agents/rules→goals) — ❌
- **G2** Integrate: source stays SoR, objects federate into fabric — ❌
- **G3** Manifest bridge (`ec:` graph → platform components JSON) — ◐ (we emit a draft BRD — adjacent)
- **G4** Cutover to Metafore platform via MCP — ❌

### What WE have that Phoenix lists as *deferred / not central*
- ✅ **Live-org connect + retrieve** working today via `sf` CLI (Phoenix's LiveTransport is built but the spec's acceptance bar is fixtures-first; ours pulls real metadata now).
- ✅ **Hybrid rule+LLM confidence** (noisy-OR) — Phoenix's LLM suggestion provider is explicitly **deferred to a next wave**; our scorer already runs.
- ✅ **TTL ontology import** — we can already ingest an external ABox; pointing it at `ec-core.ttl` is a short step (see Step 1).
- ✅ **Draft BRD output** — adjacent to Phoenix's cutover manifest; a real artifact Ola can read.

---

## 3. Gap matrix → what's needed

| Gap | Phoenix has | We need to build | Effort | Leverages |
|---|---|---|---|---|
| **Target vocab** | `ec:` fixed ontology | Adopt `ec-core.ttl` as our target; map SF → `ec:class` | S | our TTL importer |
| **Provenance** | `ecx:` 5-prop reified | Extend KG nodes with sourceArtifact/nativeKind/mappedBy/confidence/status | S | our confidence model |
| **Pipeline stages** | all 7 green | Implement our Stages 2,3,4,6,7 (canonical, relationships, classifier, validator, BRD) | M | stage stubs exist |
| **SHACL validation** | 17 shapes | Lightweight shape checks on our KG (start with 5–8 core) | M | — |
| **Reconciliation + cert** | 10-dim + HMAC cert | Source-census vs graph diff + signed completeness certificate | M | retrieve gives raw source |
| **Adapter seam** | 6-method contract | Refactor SF parser behind an adapter interface (SF-only ok) | M | parser exists |
| **Approval gates + audit** | 6 gates + audit graph | Phase gating + audit event log (in-app, lightweight) | M | — |
| **Run lifecycle + SSE** | durable + resume | Run model + event stream (can skip Postgres initially) | L | server exists |
| **Auth / RBAC / vault** | JWT + 4 roles + SoD | JWT + role gate + encrypted connection store | L | — |
| **Fabric view** | convergence, multi-system | Upgrade KG to "fabric" styling + multi-source convergence | M | GraphCanvas exists |
| **Cutover** | Replace/Integrate + MCP | Manifest export from graph (start: BRD→manifest) | L | BRD draft |
| **Multi-vendor** | 3+ adapters | Second adapter (only after seam exists) | L | — |

Effort: S ≤ ~1 day · M ~ a few days · L ~ 1–2 weeks+

---

## 4. Prioritised step-by-step build plan (on top of our app)

> Strategy: **don't rebuild Phoenix.** Climb toward its *moat* (the proof) on the assets we already have, in an order where each step is demoable on its own and visibly closes a named gap. Targets the bar Ori set: *"something we can show to Ola."*

### Wave 1 — Align to Phoenix's spine (fast wins, high credibility)
1. **Adopt `ec:` as the target ontology.** Import `ec-core.ttl` + `ec-ext.ttl` via our existing TTL importer; ship a SF→`ec:class` mapping table (Account→`ec:Account`, etc.). *Closes A1, A4; partially A5.*
2. **Add reified provenance to KG nodes.** Carry `sourceArtifact`, `nativeKind`, `mappedBy`, `confidence`, `provenanceStatus` on every node — we already compute confidence. *Closes A3; sets up C7.*
3. **Implement Stage 2 (Canonical JSON) + Stage 3 (Relationship inference).** These are already stubbed and feed everything downstream. *Closes B1 partially.*

### Wave 2 — Build the proof (the differentiator Ori cares about)
4. **Stage 6 Validator = lightweight SHACL.** Start with 5–8 core shapes (entity has name+class, field has type, relationship endpoints exist) → conformance report. *Closes C1–C3 (scaled down).*
5. **Reconciliation + signed certificate.** Build an independent census from the retrieved source (separate code path from the mapper), diff vs graph across a few dimensions (entities, fields, relationships), emit an **HMAC-SHA256 completeness certificate**. *This is the headline — closes C4–C6.*
6. **Proof tab in console.** Verification board (shape cards + verdict) + certificate card + parity table. *Closes F3, F4.*

### Wave 3 — Make it a platform
7. **Adapter seam.** Refactor the SF parser behind a `LegacyAdapter`-style interface so a second vendor is a leaf change. *Closes B2; unblocks multi-vendor.*
8. **Run lifecycle + approval gates + audit log.** Phase gating with an audit event per approval (in-memory/SQLite first; Postgres later). *Closes B1 fully, E1, F2, F6.*
9. **AI mapping copilot, gated.** Reuse our LLM seam to *score unmapped objects → `ec:` class*, then gate the suggestion with our Stage-6 validator diff. *Closes D1–D5.*

### Wave 4 — Enterprise hardening (later)
10. Auth/RBAC/SoD + encrypted vault (E4–E7) · SSE resume + Postgres (E2, E3) · Fabric convergence view (F5) · Cutover manifest + Integrate/Replace (G1–G4) · second adapter (multi-vendor).

### Suggested order to *show Ola*
Steps **1 → 2 → 4 → 5 → 6** give the shortest path to a story that matches Phoenix's pitch: *"we pull your real Salesforce org, map it to the `ec:` ontology with provenance, validate it, and hand you a signed certificate that nothing was lost."* That's the demo. Everything else is depth behind it.

---

## 5. Honest framing for the team

- Phoenix is **months ahead** and **broader** (multi-vendor platform). We will not catch it feature-for-feature, and we shouldn't try.
- Our credible play is **depth on the Salesforce path + the proof layer**, reusing our two real assets (live retrieve, hybrid confidence) that Phoenix's spec itself marks as *deferred*.
- The single most valuable thing we can add next is the **signed completeness certificate** (Steps 4–5). It *is* Phoenix's central claim, it's achievable on our stack, and it converts our viewer into a *proof* tool.
- Everything here layers on the existing app — no rewrite.
