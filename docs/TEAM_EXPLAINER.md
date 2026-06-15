# Team Explainer — What we're building, why, and how

*A plain-language brief for the whole team. It's written to be read top to bottom: a non-technical reader gets the full story, and short **🛠 For engineers** notes add the technical detail where it matters. This document is **self-contained** — you don't need any slides or images to follow it. Companion files: [PHOENIX_GAP_ANALYSIS.md](PHOENIX_GAP_ANALYSIS.md) (the deep comparison) and [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) (the build plan with every decision logged).*

---

## Table of contents

1. [TL;DR (30 seconds)](#1-tldr-30-seconds)
2. [The situation, in plain words](#2-the-situation-in-plain-words)
3. [Background: our app today, and Ori's "Phoenix"](#3-background-our-app-today-and-oris-phoenix)
4. [The core decision: be "proof-first"](#4-the-core-decision-be-proof-first)
5. [Every decision we locked](#5-every-decision-we-locked)
6. [Our app's menu: today vs after](#6-our-apps-menu-today-vs-after)
7. [What's ours, what's borrowed, what changes](#7-whats-ours-whats-borrowed-what-changes)
8. [How it works — the story we tell Ola](#8-how-it-works--the-story-we-tell-ola)
9. [The plan — what we build, in order](#9-the-plan--what-we-build-in-order)
10. [Mini-glossary](#10-mini-glossary)
11. [FAQ](#11-faq)
12. [Why this is the right call](#12-why-this-is-the-right-call)

---

## 1. TL;DR (30 seconds)

We have an app that reads a Salesforce org and turns it into a **knowledge graph** — a clear, connected picture of every object, field, and relationship. The CEO (Ori) showed a much larger system called **Phoenix** whose killer idea is summed up as **"sell the proof, not the pipe."** It doesn't just move a system from A to B; it ends every migration with a **cryptographically signed certificate that nothing was lost.**

Our plan: **don't rebuild Phoenix.** Keep our genuine strengths, **borrow** his best already-proven pieces, and add **one headline capability — a signed "Migration Completeness Certificate."** That turns our app from a *viewer* into a *proof tool*. Everything layers on the app we already have. **No rewrite.**

---

## 2. The situation, in plain words

Think about moving house.

- **A normal migration tool is a moving truck.** It carries your furniture from the old house to the new one. Useful — but at the end you just have to *trust* that nothing was lost or broken on the way.
- **Phoenix is a moving company that hands you a signed inventory certificate** at the end: *"All 142 of your items arrived, undamaged — and here's a tamper-proof receipt you can verify yourself, anytime."*

That certificate is the entire point. **Every** migration tool can move data; almost **none** can *prove* the move was complete and faithful. That proof is exactly what a client like Ola actually worries about ("did we lose anything? can we trust it?"), and it's what Ori is selling.

**Where we stand today:** our app is a very good *inspector* of the old house — it walks through and draws an accurate, detailed map. What it can't yet do is hand over the signed certificate. **That gap is our opportunity**, and closing it is what this plan is about.

---

## 3. Background: our app today, and Ori's "Phoenix"

### 3a. What our app (`sf-metadata-kg-builder`) does today

- Reads a Salesforce org — either an uploaded export **or pulled live** from a connected org.
- Parses the metadata (objects, fields, relationships, some automation) and builds a **knowledge graph** you can explore visually.
- For every relationship, shows a **confidence score** (how sure we are it's real), combining rule-based logic and an AI assist.
- Can produce a draft business document (a "BRD").

It's organised as a **7-stage pipeline**, but only **2 stages are actually built** today: the **Parser** (stage 1) and the **Knowledge Graph** (stage 5). The other five are placeholder screens.

> **🛠 For engineers:** React 18 + TypeScript + Vite + Tailwind front end; a small Node/Express server that shells out to the Salesforce CLI for live connect/retrieve. The graph builder is ontology-driven; confidence is a hybrid rule + LLM "noisy-OR" merge. Stages 2 (canonical), 3 (relationships), 4 (classification), 6 (validation), 7 (BRD) are scaffolded but not implemented.

### 3b. What Phoenix (Ori's system) is

A **finished, production-grade, multi-system migration *platform*.** The 88-page spec describes a system that is far broader than ours:

- Works across **multiple systems** — Salesforce, ServiceNow, Workday (more cataloged).
- Maps every system onto **one fixed shared vocabulary** (his `ec:` "Enterprise Concept" model).
- Runs a **7-step pipeline with human approval gates** between every step.
- **The proof layer (his moat):** structural rule-checks + an independent **reconciliation** of source vs result + a **signed completeness certificate** anyone can re-verify offline.
- Enterprise plumbing: logins, roles, a database, an encrypted vault for credentials.
- A polished operator console, including a signature **"Knowledge Fabric"** view where systems light up as they're onboarded.

**The honest summary:** Phoenix is months ahead of us and much broader. We are not going to out-feature it, and we shouldn't try. But it has a clear *center of gravity* — the **proof** — and that center is reachable for us.

---

## 4. The core decision: be "proof-first"

We made **one** core decision, and everything else follows from it:

> **We will go deep on Salesforce and build the signed proof — rather than chase breadth (many systems) or plumbing (logins, databases).**

Why this is the right focus:

- **It's Phoenix's actual moat.** The proof is the thing competitors can't easily copy and the thing a client pays for.
- **It's reachable on our stack.** We already pull a real org and already compute confidence — the two hardest ingredients of a credible proof.
- **It's the strongest possible demo.** "Here is a signed certificate that your migration lost nothing" beats any feature list.
- **It changes what our app *is*** — from a nice viewer to a trust instrument.

> **🛠 For engineers:** concretely, "proof-first" sets our priority order as **reconciliation + signed certificate first**, then the supporting structural verification and provenance, and only *later* multi-vendor, approval gates, and auth/persistence. See §9 for the sequence.

---

## 5. Every decision we locked

We worked through these as a team, choice by choice. Two guardrails sat over every one of them:

> 🎯 **Client/end-user understandability is the top priority.** · **Professionalism is the top priority.**

### 5a. Strategy

| Decision | What we chose | Why |
|---|---|---|
| **Identity / focus** | Proof-first on Salesforce | The moat, reachable, best demo |
| **Shared vocabulary** | Adopt Ori's **`ec:` concept model** | A common language lets us *prove* nothing's lost, reuse his rules, and add systems later cheaply |
| **Multiple systems** | Salesforce **first**; others expand **later** | `ec:` is the backbone that makes later expansion easy and cheap |
| **Pipeline shape** | **Keep our 7 stages now**; add approval gates later | Our screens already exist — filling them beats a refactor |
| **Borrow from Ori** | His `ec:` files · a subset of his rule-checks · his certificate design | Months of proven work we don't need to redo |

### 5b. Terminology (the words the client sees)

| Thing | We call it | Note |
|---|---|---|
| The headline deliverable | **"Migration Completeness Certificate"** | Formal, instantly understood, matches Ori's language |
| App tagline (under the logo) | **"Knowledge Graph"** (kept) | No change |
| Rename | **Validation → "Verification"** | Pairs with "verified," sounds like a trust check |
| Rename | **BRD Output → "Business Spec"** | "BRD" is internal jargon |
| Language style everywhere | **Plain-English first, technical detail one click away** | A quiet "show technical detail ▾" reveals the jargon |

### 5c. How each new screen behaves (the UX choices)

| Screen | Decisions we made |
|---|---|
| **Concept Mapping** (Salesforce → `ec:`) | Show a **table *and* a simple arrows diagram** · anything unsure is flagged **"Needs review" with a suggestion** · confidence shown as **High / Medium / Low** (exact % on hover) · the mapping engine is **type-agnostic** — it handles objects, fields, relationships, and any other artifact types without a fixed list |
| **Knowledge Graph provenance** | Click a node to open a **"Where this came from" panel** · how it was derived is shown in **plain English + colour** (Directly from Salesforce / Inferred / AI-suggested / Human-confirmed) · the graph shows **solid borders for direct facts, dashed for inferred/AI**, with a legend |
| **Verification** | **Check cards + a big verdict banner** · a failed check shows **plain reason + which item + how to fix** · the verdict is binary: **"Verified ✓"** or **"Held — with the reason"** |
| **Certificate** | A **verdict summary in-app + a formal, downloadable certificate** · it asserts **Complete / Faithful / Compliant** (each expandable to the evidence) · trust shown as a **"Signed & verifiable" badge + a certificate ID** (with a "what does this mean?" tooltip) · exportable as **PDF + a copyable ID** |

### 5d. The "hybrid" verification model (a small but important design)

Rather than copy *all* of Ori's rule-checks or invent our own from scratch, Verification uses **two layers** — which both mirrors his proven design *and* uses our unique strength (confidence):

- **Blocking checks (~6 to start):** structural must-pass rules — every object has a name, every field has a type, relationships connect real objects, every object is concept-mapped, provenance is present, no duplicates. **A failure here = "Held"** and blocks the certificate. (These are a curated subset of Ori's rules; we grow toward his full set over time.)
- **Advisory checks:** quality flags powered by *our* confidence model — e.g. "3 mappings are below High confidence," "2 relationships are inferred, not confirmed." These **don't block**; they're shown as amber advice.
- **The verdict rule** is exactly Ori's: **Verified** only if every blocking check passes; otherwise **Held**.

---

## 6. Our app's menu: today vs after

Most of the plan is *unlocking screens we already have* and renaming two for clarity, plus one new **"Proof"** section. Here is the left-hand menu before and after (no image needed):

```
        TODAY (what exists)                      AFTER (what we add)
  Overview                              Overview                 + summary numbers
  Upload Metadata                       Connect & Retrieve       (renamed, + "what was pulled")
  ── Pipeline Stages ──                 ── Pipeline Stages ──
  1. Parser              ✅ built        1. Parser                ✅ built
  2. Canonical JSON      🔒 locked       2. Canonical JSON        ★ fill in
  3. Relationships       🔒 locked       3. Relationships         ★ fill in
  4. Classification      🔒 locked       4. Concept Mapping       ★ fill in (renamed)
  5. Knowledge Graph     ✅ built        5. Knowledge Graph       ✅ + provenance
  6. Validation          🔒 locked       6. Verification          ★ fill in (renamed)
  7. BRD Output          🔒 locked       7. Business Spec         ★ fill in (renamed)
                                         ── ◆ Proof (new) ──
                                         • Certificate            ★ NEW — the headline
                                         • Lineage                ★ NEW — origin trail
  ── Reference ──                        ── Reference ──
  Graph Ontology                         Graph Ontology          loads the ec: model
                                         Knowledge Fabric         ★ NEW (later)

  ✅ already built   🔒 locked placeholder   ★ work to do   ◆ new section
```

**The takeaway for non-technical readers:** we are mostly *finishing screens that already exist in the menu*, renaming two so they're clearer, and adding **one new "Proof" section** that contains the certificate — the headline.

---

## 7. What's ours, what's borrowed, what changes

Four buckets. This is the heart of "we don't rebuild Phoenix — we layer on top."

### ⭐ What WE already have that's *better* (we lead with these)

| Strength | Why it matters | Note on Ori's side |
|---|---|---|
| **Live Salesforce connect + retrieve** | We pull a *real* org today — not faked | His live mode exists, but his demos run on canned data |
| **Hybrid confidence scoring** | Every link shows how sure we are (rules + AI) | He lists his AI layer as *not built yet* |
| **Clear, professional error messages** | A client trusts software that fails gracefully | — |
| **Focused, simple interface** | Easier for a client than a 9-screen console | His is a full enterprise console |
| **Draft business document** | A real artifact a client can read | — |

### 📦 What we *borrow* from Ori (so we don't reinvent it)

| Borrowed | When | What it is |
|---|---|---|
| **`ec:` concept model** (his ontology files) | Now | The shared "business dictionary" everything maps onto |
| **A subset of his rule-checks** | Now | The basis of our Verification screen |
| **His certificate design** | Now | The signed proof — *our headline* |
| **His terminology** | Now | Completeness Certificate; Complete/Faithful/Compliant; Verified/Held |
| **"Knowledge Fabric" look** | Later | The multi-system convergence view |
| **Approval-gate idea** | Later | A human signs off between steps |

### ➕ What we *add or update* in our app

- **New screens:** **Certificate** and **Lineage** (origin trail), grouped under a new **"Proof"** menu; plus a **provenance panel** on the graph.
- **Renamed for clarity:** Validation → **Verification**, BRD Output → **Business Spec**, Classification → **Concept Mapping**, Upload → **Connect & Retrieve**.
- **Filled-in placeholder screens:** Canonical JSON, Relationships; and the **Graph Ontology** screen now loads the `ec:` model in one click.

### ➖ What we're consciously *not* doing now (to stay focused)

| Not doing now | Why |
|---|---|
| Reshaping the pipeline to match his 7 phases | Keep ours — no refactor |
| A full console reskin | Our UI is fine; borrow his look later |
| Multiple systems | Salesforce first; expand later |
| Logins / roles / database | Invisible in a demo; a later wave |
| *All* of his rule-checks | Ship ~6, grow over time |
| "Cutover" (the actual switch-over) | A later stepping stone |

**Most of these are *later*, not *never*.**

---

## 8. How it works — the story we tell Ola

Five steps, each one a screen in the app:

```
 ┌──────────────────┐   ┌─────────────────┐   ┌─────────────────┐   ┌──────────────┐   ┌─────────────────┐
 │ Connect &        │ → │ Concept Mapping │ → │ Knowledge Graph │ → │ Verification │ → │ Certificate     │
 │ Retrieve         │   │ SF → shared     │   │ with origin     │   │ Verified ✓   │   │ signed proof    │
 │ (your real org)  │   │ concepts        │   │ trail           │   │              │   │ (the moment)    │
 └──────────────────┘   └─────────────────┘   └─────────────────┘   └──────────────┘   └─────────────────┘
```

1. **Connect & Retrieve** — we securely pull your *real* Salesforce org. Nothing faked. We show a quick summary of what came back.
2. **Concept Mapping** — each Salesforce object becomes a **shared business concept** (e.g. `Account → Customer`), shown as a **table and a simple diagram**. Anything we're unsure about is flagged **"Needs review"** with a suggested match and a confidence level.
3. **Knowledge Graph** — the whole org as one connected picture, where **every item remembers where it came from** and how confident we are. Click any item to see its origin; direct facts have solid borders, inferred/AI ones are dashed.
4. **Verification** — an honest quality gate. It shows pass/fail check cards and one clear verdict: **"Verified ✓"** (ready to certify) or **"Held"** with the exact reason and how to fix it.
5. **Certificate** — the moment: a **signed Migration Completeness Certificate** stating the migration was **Complete, Faithful, and Compliant**, with a verifiable certificate ID, downloadable as a PDF.

**The one-sentence pitch:**
> *"We pull your real Salesforce org, map it to a shared concept model with full traceability, verify it's sound, and hand you a signed certificate that nothing was lost."*

> **🛠 For engineers:** the certificate is not a UI badge. We build an **independent census** of the retrieved source (a separate code path from the mapper), reconcile it against the materialized graph across dimensions (entities, fields, relationships) using order-independent set-checksums, bind the verdict to a graph fingerprint, and **HMAC-SHA256 sign** the whole thing under an evidence key — so it re-verifies **offline**, months later, by anyone with the key. "Eligibility" is strict and binary: *all blocking checks pass → eligible*. Provenance (origin artifact + how-derived + confidence) is carried on every node, which is what makes both Lineage and the certificate *evidence* rather than decoration.

---

## 9. The plan — what we build, in order

Each phase ends in something you can actually demo. (Phase 0 is already done.)

### Phase 0 — Foundations ✅ *done*
- Renamed the two tabs (Verification, Business Spec).
- Made the `ec:` concept model loadable in **one click** on the Graph Ontology screen.
- Built the plain-English glossary layer (the "show technical detail" toggle + tooltips).
- **You can see it now:** the menu reads *Verification* and *Business Spec*, and the Ontology screen has a "Load concept model" button.

### Phase 1 — Concept Mapping
- Build the Salesforce → `ec:` mapping (table + diagram, confidence, "Needs review").
- **Demo:** *"Your Salesforce org becomes shared business concepts."*

### Phase 2 — Provenance
- Every graph item carries its origin + confidence; click to inspect; solid/dashed borders.
- **Demo:** *"The graph is traceable — every item knows where it came from."*

### Phase 3 — Verification
- The hybrid checks (blocking + advisory), the **Verified / Held** verdict, plain reasons + fixes.
- **Demo:** *"An honest gate: is this sound enough to certify?"*

### Phase 4 — Certificate ⭐ (the headline)
- Source-vs-result reconciliation + the **signed certificate** (formal doc, PDF, copyable ID).
- **Demo:** *"Here is a signed certificate that your migration lost nothing."* **This is the moment.**

### Phase 5 — Round out the story
- Lineage view, Business Spec + export, dashboard numbers on the Overview.

### Later waves (after Ola)
- Approval gates and a "runs" concept · logins/roles · the "Knowledge Fabric" multi-system view · a second system · the actual cutover.

**Fastest path to a strong Ola demo:** Phases **1 → 2 → 3 → 4**. That alone converts the viewer into a proof tool.

---

## 10. Mini-glossary

| Term | Plain meaning |
|---|---|
| **Knowledge graph** | A connected picture of the org — objects, fields, and how they relate. |
| **`ec:` concept model** | A shared "business dictionary" every system maps onto, so different systems line up on the same concepts. |
| **Concept mapping** | Matching each Salesforce object to a shared concept (e.g. Account → Customer). |
| **Provenance** | Where each item came from + how sure we are. (Like a chain-of-custody label.) |
| **Confidence (High/Med/Low)** | How sure we are a link or mapping is correct. |
| **Verification** | A checklist confirming the graph is well-formed before we certify it. |
| **Blocking vs advisory check** | Blocking must pass to certify; advisory is a warning that doesn't stop us. |
| **Reconciliation** | Counting the source and the result and proving they match — nothing dropped. |
| **Migration Completeness Certificate** | A signed, tamper-evident proof that the migration was complete, faithful, and compliant. |
| **Verified / Held** | "Ready to certify" vs "not yet — here's what to fix." |
| **Lineage** | The trail from a graph item back to the exact Salesforce artifact it came from. |
| **Cutover** *(later)* | Actually switching over to the new system once it's proven. |

---

## 11. FAQ

**Q: Are we copying Phoenix?**
No. We borrow three *proven assets* (his shared vocabulary, a subset of his rule-checks, his certificate design) so we don't reinvent them — and we build everything else on **our own** app, around **our own** strengths (live retrieval + confidence). We're not reusing his codebase or his pipeline.

**Q: Why only Salesforce? Phoenix does three systems.**
Focus. Depth on one system + a real signed proof beats a shallow demo across three. The shared `ec:` model means adding a second system *later* is comparatively cheap — the proof layer carries over unchanged.

**Q: Is this a rewrite of our app?**
No. We are filling in screens that already exist in our menu, renaming two, and adding one new "Proof" section. Phase 0 is already merged-ready and changed only a handful of files.

**Q: What's the single most important thing we add?**
The **signed Migration Completeness Certificate** (Phase 4). It's Ori's central claim, it's reachable on our stack, and it changes what our app *is*.

**Q: What about logins, roles, multi-user, databases?**
Deliberately *later*. They don't show up in a demo and Phoenix already has them; chasing them now would spread us thin before we have the headline.

**Q: How do we keep it understandable for a non-technical client?**
That's a locked guardrail. Every screen leads with plain English; the jargon (`ec:` names, raw confidence numbers, rule names) lives behind a quiet "show technical detail" toggle. We chose terminology a client immediately understands.

---

## 12. Why this is the right call

- Phoenix is **bigger and further along** — multiple systems, enterprise plumbing, a full console. We will **not** out-feature it, and trying would spread us thin.
- Our **credible, winnable** play is **depth on Salesforce + the proof**, reusing the two strengths Ori himself hasn't shipped (live retrieval, confidence scoring) and borrowing his ontology/rules/certificate so we move fast.
- The single highest-value thing we can add is the **signed certificate**. It's his central claim, it's reachable on our stack, and it changes what our app *is*.
- **Nothing here is a rewrite.** It all layers on what we already have.

*Questions or disagreements are welcome — this is a plan, not a decree. If a phase ordering or a borrowed piece doesn't sit right, raise it and we'll adjust.*
