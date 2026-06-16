# Phoenix V2 — Demo & Deck Playbook

*The single source of truth for presenting this app. It explains **what we built, why it matters, and how to show it** — detailed enough to build a slide deck or run a live demo without guessing. Hand §11 to any AI (Claude/GPT) to generate slides from facts only. Companions: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) · [PHOENIX_GAP_ANALYSIS.md](PHOENIX_GAP_ANALYSIS.md). Visuals: `plan_visual.png`, `delta_visual.png`.*

---

## 1. Executive summary

Enterprises run on systems like Salesforce that accumulate years of structure and logic — objects, fields, relationships, automation, permissions. When a company wants to **migrate or modernize** that system, the hard question isn't "can we copy the data?" — it's **"can we prove nothing was lost, and that the meaning was preserved?"** Today, no migration tool answers that with evidence; teams migrate and then *hope*.

**Metafore Phoenix V2** turns that hope into proof. It ingests a real Salesforce org, maps it onto a **shared, vendor-neutral concept model (`ec:`)**, builds a **knowledge graph where every element remembers exactly where it came from**, runs an honest **verification gate**, and issues a **cryptographically signed Migration Completeness Certificate** — a tamper-evident, offline-verifiable statement that the migration was **Complete, Faithful, and Compliant**.

The product principle, borrowed from Metafore's larger "Phoenix" platform: **"sell the proof, not the pipe."** Everything else — parsing, mapping, the graph — exists to make that final certificate trustworthy. This build delivers the whole proof story on the Salesforce path, layered on the team's existing app with **no rewrite**.

---

## 2. The problem (and the analogy)

Think about **moving house**:

- A normal migration tool is a **moving truck** — it carries your furniture to the new house. Useful, but at the end you simply *trust* nothing was lost or broken.
- Phoenix V2 is a **mover that hands you a signed inventory certificate**: *"All 142 of your items arrived, undamaged — here's a tamper-proof receipt you can verify yourself, anytime."*

That certificate is the entire point. Every migration tool can move records; **almost none can prove the move preserved the semantics** — the fields, relationships, and rules that make the system actually work. That proof is exactly what a customer (e.g. Ola) worries about, and it's what's hard to fake or copy.

**Where the app starts vs. where it ends:** it begins as an *inspector* (it reads and maps the org) and ends as a *notary* (it certifies the result).

---

## 3. What we built (the solution)

A web app with a clear, guided pipeline. The user connects a Salesforce org and walks it through to a signed certificate:

```
Connect & Retrieve → Concept Mapping → Knowledge Graph → Verification → Certificate
   (real org)          (SF → ec:)        (with origin)      (Verified ✓)    (signed proof)
```

Three ideas hold it together:

1. **A shared concept model (`ec:`)** — one "business dictionary" every system maps onto (a Salesforce `Account` becomes `ec:Account`). This is the common language the proof is expressed against, and the reason adding *other* systems later is cheap.
2. **Provenance everywhere** — every node in the graph records its origin and how confident we are, so the graph is *evidence*, not decoration.
3. **A deterministic proof layer** — verification + reconciliation + a signed certificate, computed by rules and cryptography (never by AI), so the proof is trustworthy.

---

## 4. How it works — the pipeline, stage by stage

*Each stage below = what it does · why it matters · what the audience sees. Use these as slide content and demo narration.*

**Stage 1 — Parser.** Reads a Salesforce metadata bundle (`force-app.zip`) or a live org and extracts structured records: objects, fields, record types, flows, Apex, permission sets, profiles. *Why:* this is the raw truth we'll prove against. *See:* tabbed counts (Objects, Fields, …), a filterable table, Export JSON. *All parsing runs locally in the browser — no metadata leaves the machine.*

**Stage 2 — Canonical JSON.** Normalizes the Salesforce-specific shapes into a stable, vendor-neutral model: field types map to a clean whitelist (Picklist→`enum`, Lookup→`reference`), relationships are classified, and each entity is tagged with its `ec:` concept. *Why:* a clean contract everything downstream builds on, and the thing a non-Salesforce reader can understand. *See:* per-entity field tables + raw `canonical_metadata.json`.

**Stage 3 — Relationships.** Surfaces the links between objects, each with a **confidence score** and a **source**: *direct* (lookups, record types, access — straight from metadata) and *inferred* (derived from names/keywords). *Why:* relationships are where meaning lives; separating "stated" from "inferred" is honest. *See:* a From → Relationship → To table with High/Med/Low confidence, filterable by direct vs inferred.

**Stage 4 — Concept Mapping.** Maps each Salesforce object to a shared `ec:` concept (Account → `ec:Account`). Strong, standard matches are mapped automatically; anything uncertain — and every custom object — is flagged **"Needs review"** with a suggestion. *Why:* this is the "your org becomes shared concepts" moment, and where a human can confirm. *See:* a table **and** a simple arrows diagram (green = mapped, amber dashed = needs review); confidence badges.

**Stage 5 — Knowledge Graph (+ provenance).** Builds the whole org as a connected, interactive graph. **Every node carries provenance** — click any node to see *"Where this came from"* (which Salesforce artifact, how it was derived, how confident). Direct facts have solid borders; inferred/AI ones are dashed. Optional **"Enhance with AI"** (Claude) proposes extra business relationships. *Why:* makes the graph traceable and credible. *See:* the graph + a node inspector with the provenance panel + a "Node source" legend.

**Stage 6 — Verification.** An honest quality gate before certifying. A **hybrid** check set runs: **~6 blocking structural checks** (every object named, every field typed, relationships valid, every object concept-mapped, provenance present, no duplicate ids) plus **advisory checks** from the confidence model. The verdict is **binary**: **Verified** (all blocking pass) or **Held** (with the exact reason + fix). *Why:* we only certify a graph that's sound. *See:* a verdict banner + pass/fail check cards; each failure shows the item + plain reason + fix.

**Stage 7 — Business Spec.** Generates a business-readable specification (Markdown) and a **cutover manifest** (JSON) — the language-agnostic contract of `ec:` components to stand up on the target platform. *Why:* a deliverable stakeholders read, and the bridge to actually landing the migration. *See:* a structured spec + downloads (`.md`, `cutover_manifest.json`).

**Proof › Certificate** (the headline) and **Proof › Lineage** are covered in §5.

---

## 5. The proof layer (the moat) — explained

This is what makes Phoenix V2 different from a viewer. Two screens:

### Lineage — the origin trail
Every node traces back to the exact Salesforce artifact it came from. A **coverage census** reports what fraction of the graph is *attributable* (has a known origin) and how it was derived (Directly from Salesforce / Inferred / AI-suggested / Human-confirmed). *Audience message:* "we can show provenance for the whole graph, not just claim it."

### The Migration Completeness Certificate — the headline
When the graph is **Verified**, the app issues a signed certificate. How it earns trust (say this plainly, then show the mechanics):

- **Reconciliation (non-circular check).** An **independent census** is taken straight from the parsed source — a *separate code path* from the graph builder — and reconciled against the built graph across **Entities, Fields, Relationships**. If the graph dropped anything, a dimension shows it. *(This is why it's proof and not just internal consistency: the source is counted independently.)*
- **Checksums.** Each entity's set of field names is hashed (SHA-256). A dropped or renamed field changes the hash — so a match proves the fields were preserved.
- **Signature.** The verdict + fingerprints are **HMAC-SHA256 signed server-side** under an evidence key (`PHOENIX_CERT_KEY`). The key never leaves the server.
- **Deterministic & offline-verifiable.** The same inputs always produce the same signature, so **anyone with the key can re-verify the certificate offline, months later** — and **tampering is detected** (alter any claim and verification fails).

**The three claims on the certificate:** **Complete** (nothing dropped) · **Faithful** (fields preserved) · **Compliant** (passed verification + has provenance).

> **Trust guardrail to state out loud:** the proof is **always deterministic — we never certify an AI guess.** AI enrichment is optional and lives only on the Knowledge Graph; Verification and the Certificate are built on the rule graph.

---

## 6. What's distinctly ours vs. borrowed

**Our edge (lead with these):**
- **Live Salesforce connect + retrieve** — pulls a *real* org now (via the `sf` CLI; auth-URL flow works headless/in Docker).
- **Hybrid rule + LLM confidence** scoring on relationships.
- **Plain-English UX** — every screen leads with plain language; technical detail is one click away.
- **Focused, guided pipeline** — simpler than a sprawling enterprise console.

**Borrowed from Metafore Phoenix (so we don't reinvent):** the `ec:` ontology files · a subset of SHACL-style structural checks · the certificate scheme · the terminology. *(See `delta_visual.png` for the full "ours / borrowed / added / not-doing" picture.)*

---

## 7. Live demo script (scene by scene)

*Setup: `docker compose up -d` → open http://localhost:8090. Sample org: `06_ola_for_business/salesforce_org/ola-force-app.zip` (Account, Contact, Opportunity, Case).*

1. **Connect & Retrieve.** Upload the sample (or retrieve a live org). **Say:** *"We just pulled a real Salesforce org — 4 objects, dozens of fields."* **Show:** the green "parsed" summary.
2. **Concept Mapping.** **Say:** *"Each Salesforce object becomes a shared business concept. Anything we're unsure about is flagged for review — we don't hide it."* **Show:** table + diagram, a green mapping and an amber "Needs review."
3. **Knowledge Graph.** Click a node. **Say:** *"The whole org as one picture — and every node remembers exactly where it came from."* **Show:** the "Where this came from" panel. *(Optional: click "Enhance with AI" → AI links appear; note this is advisory.)*
4. **Verification.** **Say:** *"An honest gate — is this sound enough to certify? Verified or Held, with reasons."* **Show:** the green **Verified** banner, 6/6 blocking passed.
5. **Certificate** (the moment). **Say:** *"Here's the proof — a signed certificate that the migration is Complete, Faithful, and Compliant. And it's re-verifiable by anyone, offline."* **Show:** the formal certificate → click **Verify this certificate** (→ "Signature valid"), then **Save as PDF**.
6. *(Optional close)* **Lineage / Business Spec.** **Show:** 100% attributable coverage census; download the spec + cutover manifest.

**The 60-second version:** Upload → Concept Mapping → Knowledge Graph (click a node) → Verification (Verified ✓) → Certificate (Verify → valid, Save as PDF).

---

## 8. Suggested slide outline (build the deck directly from this)

1. **Title** — *Metafore Phoenix V2: migration you can prove.*
2. **The problem** — migrations move data; they can't prove fidelity. (moving-truck line)
3. **The idea** — "sell the proof, not the pipe" + the signed-certificate analogy.
4. **What it is** — one-liner + `plan_visual.png`.
5. **Shared `ec:` concept model** — one language many systems map onto; why it matters.
6. **The pipeline** — the 7 stages (use the §4 one-liners).
7. **Provenance** — every node knows its origin (screenshot of the node panel).
8. **Verification** — the Verified/Held gate.
9. **The Certificate** — screenshot; the three claims.
10. **How the proof works** — reconciliation + checksums + HMAC + offline verify (the §5 bullets).
11. **Ours vs. borrowed** — `delta_visual.png`.
12. **Live demo** — the §7 path.
13. **Status** — all 7 stages + proof built & tested (§10).
14. **Roadmap** — what's next (§9).
15. **Close** — the one-line pitch + "every node traceable, every migration provable."

---

## 9. Talking points & value props (soundbites)

- *"Every migration tool moves records. Almost none can prove the move kept the meaning. We sell the proof."*
- *"We pull your real Salesforce org, map it to a shared model with full provenance, verify it, and hand you a signed certificate that nothing was lost."*
- *"The certificate is tamper-evident and re-verifiable offline — months later, by anyone with the key."*
- *"The proof is deterministic. We never certify an AI guess."*
- *"Everything here came directly from your Salesforce org — solid borders mean nothing was inferred or invented."*

---

## 10. Status — implemented & verified

| Phase | Delivered | Stage / area |
|---|---|---|
| 0 | `ec:` vocabulary, tab renames, plain-English glossary | foundations |
| 1 | Concept Mapping (SF → `ec:`, confidence, review) | Stage 4 |
| 2 | Node provenance + solid/dashed encoding | Stage 5 |
| 3 | Verification gate (blocking + advisory → Verified/Held) | Stage 6 |
| 4 | **Signed Migration Completeness Certificate** | Proof |
| 5 | UI polish (accent cards + phase strip) | app-wide |
| 6 | Canonical JSON model | Stage 2 |
| 7 | Relationship inference | Stage 3 |
| 8 | Business Spec + cutover manifest | Stage 7 |
| 9 | Lineage + Overview migration-status KPIs | Proof / Overview |
| — | `sf` CLI in api image · auth-URL connect · Claude Sonnet env · Docker | infra |

**All 7 pipeline stages + Proof (Certificate, Lineage) are built — no locked tabs.**
**Verified:** TypeScript typecheck · production build · 15/15 routes 200 · 16 engine tests · live certificate issue / verify / tamper-detection.

---

## 11. Context pack for AI / slide decks — **facts only, do NOT invent**

> Hand this section to Claude/GPT to generate a deck, brochure, or summary. Use **only** these facts. **Do not invent** customers, dollar figures, performance numbers, timelines, headcount, or any feature not listed here.

- **Product:** Metafore **Phoenix V2** — a build of the `sf-metadata-kg-builder` app.
- **Positioning:** *"sell the proof, not the pipe"* — it proves a migration is complete, faithful, compliant.
- **Problem:** migration tools move records but can't prove nothing was lost or that semantics were preserved.
- **Solution flow:** ingest Salesforce org → map to `ec:` concept model → knowledge graph with provenance → verify → signed certificate.
- **`ec:` model:** one shared vocabulary every system maps onto (e.g. `Account`→`ec:Account`); five layers — Definitional, Behavioral, Runtime, Identity/Policy, Integration — plus audit. Adopted from Metafore Phoenix.
- **Pipeline (7 stages):** 1 Parser · 2 Canonical JSON · 3 Relationships · 4 Concept Mapping · 5 Knowledge Graph (+provenance) · 6 Verification · 7 Business Spec. Plus **Proof:** Certificate + Lineage.
- **Proof mechanics (factual):** independent source census reconciled vs the built graph across Entities/Fields/Relationships; per-entity field-set SHA-256 checksums; verdict HMAC-SHA256-signed server-side under an evidence key; deterministic, re-verifiable offline, tamper-detecting.
- **Certificate claims:** Complete (nothing dropped) · Faithful (fields preserved) · Compliant (passed verification + provenance).
- **Verification:** binary — Verified iff all blocking checks pass, else Held; hybrid = ~6 blocking structural checks (SHACL-style) + advisory confidence checks (advisory never blocks).
- **Provenance (per node):** sourceArtifact, nativeKind, mappedBy, confidence, status (Directly from Salesforce / Inferred / AI-suggested / Human-confirmed).
- **Distinctly ours:** live Salesforce connect+retrieve (`sf` CLI; auth-URL headless/Docker) · hybrid rule+LLM confidence · plain-English UX.
- **Borrowed from Phoenix:** `ec:` ontology files · subset of SHACL-style checks · certificate scheme · terminology.
- **Tech stack:** React 18 + TypeScript + Vite + Tailwind (frontend); Node/Express API (LLM enrichment via **Claude Sonnet `claude-sonnet-4-6`**, org retrieval via `sf` CLI, certificate signing); Docker (web `:8090`, api `:8787`).
- **Privacy facts:** parsing runs locally in the browser; optional AI enrichment sends object/field/flow/Apex **names** to the model; certificate signing sends only **hashes**, not data; the proof is always deterministic (never AI).
- **Status:** all 7 stages + proof implemented and tested.
- **Deferred — NOT built, do not claim as done:** AI mapping copilot · approval gates / runs · auth/RBAC · multi-vendor "Knowledge Fabric" · second adapter · full cutover/MCP · durable database.

---

## 12. Next — action items (what · why · how)

Priorities: **P1** = next · **P2** = soon · **P3** = later wave.

### A. User interactivity & CRUD — *turn the viewer into a tool*
- **P1 · Confirm / override concept mappings.** *What:* pick the `ec:` concept from a dropdown on Concept Mapping; confirming clears "Needs review." *Why:* human-in-the-loop → higher confidence → stronger certificate (the planned human-confirm gate). *How:* overrides in persisted pipeline state; mark provenance **human-confirmed**; reflect in graph borders, Lineage, and clear the matching advisory.
- **P2 · Acknowledge advisories** (mark "reviewed" + note) · **notes on nodes**.

### B. Memory / state / storage / cache — *demo resilience + real-tool feel*
- **P1 · Persist the session.** *What:* loaded org + decisions survive a **refresh**; a "Recent sessions" list. *Why:* today a refresh wipes everything (in-memory only). *How:* serialize to **IndexedDB**/localStorage; hydrate on boot.
- **P1 · Cache derived artifacts** (graph/mapping/verification computed once, reused across tabs). *Why:* faster, single source of truth.
- **P2 · Certificate history** — store + re-verify past certs.

### C. Page-by-page UI / feature polish
Knowledge Graph: node search-highlight · filter by provenance/confidence · export PNG/SVG. Verification: click a finding → jump to node · re-check. Certificate: real PDF (not just print) · history. Relationships: group/sort · mini graph. Lineage: row → open node. Overview: clickable KPIs · one-click "load sample org."

### D. AI mapping copilot (P2)
Claude suggests `ec:` concepts for review/custom objects; user accepts/rejects (accept → human-confirmed). **Proof stays deterministic.** Key already configured.

### E. Platform waves (P3)
Runs + approval gates · auth/RBAC + segregation-of-duties · durable Postgres + SSE · Knowledge Fabric (multi-vendor) · second adapter (e.g. ServiceNow) · full cutover / MCP.

---

## 13. FAQ / objection handling

- **"Is the AI making this up?"** — No. The proof (verification + certificate) is **deterministic**; AI enrichment is optional and only annotates the graph. We never certify an AI guess.
- **"Could the certificate be faked?"** — It's HMAC-signed and **tamper-evident** — alter any claim and re-verification fails. It's re-verifiable offline by anyone with the evidence key.
- **"Only Salesforce?"** — Yes today. Because everything converges on the `ec:` model, adding another system later is a *leaf change* — the proof layer carries over unchanged.
- **"Does our data leave the machine?"** — Parsing is fully local. Optional AI enrichment sends only *names*; certificate signing sends only *hashes*. Keep AI off for confidential metadata.
- **"What's not done yet?"** — See §11 "Deferred." We're honest about scope.

---

## 14. Glossary

- **`ec:` concept model** — shared business dictionary every system maps onto.
- **Provenance** — where each node came from + how sure we are.
- **Reconciliation** — counting source vs result to prove nothing dropped.
- **Verified / Held** — "ready to certify" vs "not yet — here's what to fix."
- **Migration Completeness Certificate** — signed, tamper-evident proof of a complete/faithful/compliant migration.
- **Lineage** — the trail from a graph node back to its Salesforce artifact.
- **Cutover manifest** — the JSON contract of `ec:` components to stand up on the target platform.

---

*This is a plan/playbook, not a decree — challenge any priority and we'll adjust.*
