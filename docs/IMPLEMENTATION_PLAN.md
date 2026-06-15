# Implementation Plan — Proof-First Salesforce, on top of our app

**Date:** 2026-06-15 · **Companion:** [PHOENIX_GAP_ANALYSIS.md](PHOENIX_GAP_ANALYSIS.md)
**Guardrails (top priority):** **client/end-user understandability** · **professionalism**
**North star:** the bar Ori set — *"something we can show to Ola."*

---

## A. Locked decisions

### Strategy
| Decision | Choice |
|---|---|
| Identity / moat | **Proof-first on Salesforce** (the signed certificate is the headline) |
| Vocabulary | **Adopt `ec:`** as the target vocabulary + the **"migration proof"** framing |
| Multi-vendor / "fabric" | **Salesforce first; the fabric expands later** (ec: is the shared backbone that makes expansion cheap) |
| Pipeline | **Keep our 7 stages now**; add the "runs + approval gates" concept in a later wave |
| Borrow from Ori | **ec: ontology files** (`ec-core.ttl`, `ec-ext.ttl`) · a **subset of his SHACL shapes** · the **certificate scheme**. (Console UI / Fabric look = later.) |

### Terminology & language (the client-facing words)
| Decision | Choice |
|---|---|
| Headline deliverable | **"Migration Completeness Certificate"** |
| App tagline (under logo) | **Keep "Knowledge Graph"** |
| Tab renames | **Validation → "Verification"**, **BRD Output → "Business Spec"** (Canonical JSON & Classification keep their names) |
| Language style | **Plain-English first; technical detail one click away** (a "show technical detail ▾" toggle reveals ec: URIs, raw confidence, shape names) |

### Per-feature UX
| Feature | Decisions |
|---|---|
| **Concept Mapping** (Classification tab) | Table **+ visual diagram** · unmapped → **"Needs review" + suggestion** · confidence as **High/Med/Low + % on hover** · mapping engine is **type-agnostic / extensible** (objects, fields, relationships, and any other artifact types — no fixed list) |
| **Provenance** (Knowledge Graph) | **Detail panel on node click** ("Where this came from") · derivation as **plain-English labels + color** (Directly from Salesforce / Inferred / AI-suggested / Human-confirmed) · graph encoding **solid vs dashed borders + legend** |
| **Verification** tab | **Check cards + verdict banner** · failures show **plain reason + where + fix** · verdict is **Verified ✓ / Held — with reason** · **hybrid check model** (below) |
| **Certificate** tab | **Verdict summary + formal downloadable certificate** · asserts **Complete / Faithful / Compliant** (each expandable to its parity detail) · trust = **"Signed & verifiable" badge + certificate ID + tooltip** · export = **PDF download + copyable ID** |

### Hybrid Verification model (decided)
Two layers, mirroring Phoenix's 9-blocking / 21-advisory split, powered by SHACL **and** our hybrid confidence:
- **Blocking checks (~6 to start):** structural must-pass rules — entity named · field typed · relationship endpoints valid · every object concept-mapped · provenance present · no duplicate IDs. A fail = **Held** (blocks the certificate). A curated subset of Phoenix's 17 SHACL shapes; **grows toward all 17** as ec: structures land.
- **Advisory checks:** non-blocking quality flags from our confidence model — "N mappings below High confidence", "N relationships inferred not confirmed", "object auto-mapped to Custom". Shown in amber.
- **Verdict rule** = Phoenix's exactly: `Verified` iff all blocking pass (may note "N advisories"); else `Held`.

---

## B. Tab map (what changes, where)

```
Sidebar after this plan:
  Overview                +KPI row (entities, fields, verdict, cert status)
  Connect & Retrieve      (Upload) + "what was pulled" summary card
  PIPELINE STAGES
    1. Parser             ✅ (today)
    2. Canonical JSON     ★ fill stub
    3. Relationships      ★ fill stub
    4. Classification     ★ fill stub  = Concept Mapping (table + diagram)
    5. Knowledge Graph    ✅ + provenance (click panel, borders, legend)
    6. Verification       ★ fill stub  (renamed; hybrid checks + verdict)
    7. Business Spec      ★ fill stub  (renamed from BRD; + manifest export)
  PROOF                   ◆ NEW group
    ✓ Certificate         NEW  ← the headline (signed completeness cert)
    🔎 Lineage            NEW  (per-node origin + coverage census)
  REFERENCE
    ⌗ Graph Ontology      load ec-core.ttl + ec-ext.ttl as the target vocab
    🕸 Knowledge Fabric   NEW (later wave — multi-vendor convergence)
  Documentation · Settings (+auth later)
```

---

## C. Phase-wise build plan

> Each phase ends in something demoable. Order is chosen so the **Ola demo path** lights up phase by phase.

### Phase 0 — Foundations (fast)
- Rename tabs: **Validation → Verification**, **BRD Output → Business Spec**.
- Load **`ec-core.ttl` + `ec-ext.ttl`** into the Ontology tab as the target vocabulary.
- Stand up the **plain-English glossary layer** (term → plain label + tooltip; the "show technical detail ▾" toggle).
- *Demo:* the app now speaks `ec:`, with client-friendly labels.

### Phase 1 — Concept Mapping (Classification tab, #4)
- Build the **type-agnostic SF → `ec:` mapping engine** (objects, fields, relationships, extensible to more).
- **Table + visual diagram** views; **confidence badges**; **unmapped → "Needs review" + suggestion**.
- *Demo:* "your Salesforce org becomes shared business concepts."

### Phase 2 — Provenance on the Knowledge Graph (#5)
- Add the 5 provenance facts to every node (sourceArtifact, nativeKind, mappedBy, confidence, status).
- **Node-click detail panel**; **plain-English derivation labels + color**; **solid/dashed borders + legend**.
- *Demo:* the graph is traceable — every node knows where it came from.

### Phase 3 — Verification tab (#6, the gate)
- Implement the **hybrid check model**: 6 blocking structural checks (SHACL subset) + advisory confidence checks.
- **Check cards + verdict banner**; failures show **plain reason + where + fix**; **Verified / Held** verdict.
- *Demo:* a binary, honest "is this sound enough to certify?" gate.

### Phase 4 — Certificate tab (THE headline)
- **Reconciliation:** independent source census (separate code path from the mapper) vs the graph, across entities/fields/relationships, with SHA-256 set-checksums.
- **HMAC-signed Migration Completeness Certificate** (certificate ID + signature, deterministic, offline-verifiable).
- **Verdict summary + formal certificate** (Complete/Faithful/Compliant + expandable parity) · **trust badge + ID + tooltip** · **PDF + copy ID**.
- *Demo:* the moment — *"we pulled your real org, mapped it, verified it, and here's a signed certificate that nothing was lost."*

### Phase 5 — Round out the story
- **Lineage** tab (per-node origin hop + coverage census: % attributable, confidence mix).
- **Business Spec** (renamed BRD) generation + JSON **cutover manifest** export.
- **Connect & Retrieve** "what was pulled" summary card; **Overview** KPI row.

### Later waves (post-Ola)
- **Runs + approval gates** (the migration-run concept + human gate between phases).
- **Auth / RBAC / SoD + encrypted connection vault**; durable store (SQLite→Postgres) + SSE resume.
- **Knowledge Fabric** multi-vendor convergence view; **second adapter** (e.g. ServiceNow) behind an adapter seam.
- **Cutover** Replace/Integrate + MCP to the Metafore platform.

---

## D. The "show Ola" demo path

```
Connect & Retrieve  →  Concept Mapping  →  Knowledge Graph  →  Verification  →  Certificate
 (real SF org)         (SF → ec:)          (provenance)        (Verified ✓)     (signed proof)
```

One sentence: **"We pull your real Salesforce org, map it to the shared `ec:` concept model with full provenance, verify it's sound, and hand you a cryptographically signed certificate that the migration was complete, faithful, and compliant."**
