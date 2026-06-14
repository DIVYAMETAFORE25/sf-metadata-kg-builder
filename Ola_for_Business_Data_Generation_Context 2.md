# Ola for Business — Dummy Data Generation Context (for Claude)

> **Purpose.** Paste this whole file to Claude, then ask it to generate mock/dummy data for the
> Ola for Business CRM. It contains the complete schema, every rule the data must satisfy, the exact
> output format, and the save/download steps. **If Claude follows this file exactly, the data will load
> without a single referential or enum error.**
>
> **How to use (one line after pasting this file):**
> *"Generate the Ola for Business mock data per this context — Profile A (loadable seed), default volumes. Save the 4 CSVs and run the validation checklist before finishing."*
>
> Reference date for all dates = **2026-06-12** (treat as "today").

---

## 0. The 4 entities & how they relate

```
account ─1:N─> contact          (contact.account_id  = account.id)
account ─1:N─> opportunity       (opportunity.account_id = account.id)
account ─1:N─> case              (case.account_id     = account.id)
contact ─1:N─> case              (case.contact_id     = contact.id)
account ─1:N─> account (self)    (account.parent_id   = account.id)   ← holding company → subsidiary
```

**Generate in this exact order (parents before children) so every foreign key resolves:**
**1) account → 2) contact → 3) opportunity → 4) case.**

---

## 1. ID & format conventions (DO NOT DEVIATE)

| Rule | Value |
|------|-------|
| account id | `ACC001`, `ACC002`, … (3-digit zero-pad) |
| contact id | `CON001`, `CON002`, … |
| opportunity id | `OPP001`, `OPP002`, … |
| case id | `CASE001`, `CASE002`, … |
| case_number | `CASE-00001`, `CASE-00002`, … (5-digit zero-pad, **unique, sequential**) |
| Foreign keys | use the **exact** parent id string (e.g. `CON005.account_id = ACC003`). Never invent an id that doesn't exist. |
| Booleans | lowercase `true` / `false` |
| Dates | `YYYY-MM-DD` (e.g. `2026-09-30`) |
| Timestamps (full profile) | ISO 8601 `YYYY-MM-DDTHH:MM:SSZ` |
| Money (`amount`, `annual_revenue`) | plain **integer in ₹**, no commas, no `₹`, no decimals (e.g. `14000000`) |
| Empty / null cell | leave the CSV cell **blank** (nothing between the commas) |
| Encoding | **UTF-8, no BOM**, comma-delimited, one header row, `\n` or `\r\n` line endings |
| Quoting | wrap a value in `"…"` only if it contains a comma, quote, or newline; escape an internal `"` by doubling it (`""`) |

> Keep the readable ids (`ACC001`…). They are the seed's natural keys. **Do NOT generate random UUIDs**
> unless explicitly asked — the app/Supabase maps these to UUIDs at load time.

---

## 2. Full schema (source of truth)

Legend: **PK** primary key · **FK** foreign key · **REQ** required (must not be blank) · **PII** sensitive · **fx** computed (derive it, don't randomize) · *enum* = use ONE of the listed values **verbatim** (exact case & spelling).

### 2.1 account
| field | type | req | notes / allowed values |
|-------|------|-----|------------------------|
| id | text | **REQ/PK** | `ACCnnn` |
| name | text(120) | **REQ** | real-sounding Indian enterprise (e.g. *Infosys Ltd*, *Tata Consultancy Services*) — **unique** |
| type | enum | | `Prospect` · `Customer` · `Partner` |
| industry | text(40) | | e.g. IT Services, Banking, Manufacturing, Pharma, Retail |
| account_tier | enum | | `Enterprise` · `MidMarket` · `SMB` |
| region | enum | | `North` · `South` · `East` · `West` |
| billing_city | text(80) | | Indian city consistent with region |
| phone | text(20) | | `+91-XXXXXXXXXX` (full profile) |
| website | text(255) | | `https://…` (full profile) |
| annual_revenue | integer | | ₹, realistic for the company size |
| number_of_employees | integer | | realistic headcount |
| active_contracts | integer | **fx** | = count of this account's `opportunity` rows with `stage = Closed Won` |
| health_status | enum | | `Healthy` · `At-Risk` · `Critical` |
| gst_number | text(15) | | GSTIN-like 15 chars, e.g. `29AABCI1234A1Z5` (full profile) |
| parent_id | text/FK | | an existing **different** `account.id`; **no cycles**; leave blank for top-level |

### 2.2 contact
| field | type | req | notes / allowed values |
|-------|------|-----|------------------------|
| id | text | **REQ/PK** | `CONnnn` |
| account_id | text/FK | **REQ** | existing `account.id` |
| first_name | text(80) | | Indian given name |
| last_name | text(80) | **REQ** | Indian surname |
| title | text(80) | | job title consistent with `role` |
| email | text(255) | **PII** | `first.last@<company-domain>` — fake but plausible |
| phone | text(20) | **PII** | `+91-XXXXXXXXXX` |
| mobile_phone | text(20) | **PII** | `+91-XXXXXXXXXX` (full profile) |
| role | enum | | `Decision Maker` · `Influencer` · `Finance` · `User` |
| is_primary | boolean | | **exactly one** `true` per account; all others `false` |

### 2.3 opportunity
| field | type | req | notes / allowed values |
|-------|------|-----|------------------------|
| id | text | **REQ/PK** | `OPPnnn` |
| account_id | text/FK | **REQ** | existing `account.id` |
| name | text(160) | **REQ** | e.g. *Infosys — Bangalore campus rides* |
| amount | integer | | ₹ contract value |
| stage | enum | | `Prospecting` · `Qualification` · `Proposal` · `Negotiation` · `Closed Won` · `Closed Lost` |
| close_date | date | | see date rules below |
| probability | integer | | 0–100, consistent with stage (see below) |
| type | enum | | `New Business` · `Renewal` · `Upsell` |
| lead_source | enum | | `Referral` · `Inbound` · `Event` · `Outbound` |
| forecast_category | enum | | `Pipeline` · `Best Case` · `Commit` · `Closed` · `Omitted` (full profile) |
| number_of_seats | integer | | corporate seats (full profile) |
| contract_term_months | integer | | e.g. 12 / 24 / 36 (full profile) |
| needs_vp_approval | boolean | **fx** | = `true` **iff** `amount > 10000000` (₹1 Cr) |
| approval_status | enum | | `Not Required` · `Pending` · `Approved` · `Rejected` (see governance rule) |

### 2.4 case
| field | type | req | notes / allowed values |
|-------|------|-----|------------------------|
| id | text | **REQ/PK** | `CASEnnn` |
| case_number | text(20) | **REQ** | `CASE-nnnnn`, unique, sequential |
| account_id | text/FK | **REQ** | existing `account.id` |
| contact_id | text/FK | | existing `contact.id` that **belongs to the same account**; may be blank |
| subject | text(160) | **REQ** | short issue summary |
| description | text | | longer detail (full profile) |
| status | enum | | `New` · `Working` · `Escalated` · `Closed` |
| priority | enum | | `Low` · `Medium` · `High` · `Critical` |
| origin | enum | | `Email` · `Phone` · `Web` · `Portal` |
| type | enum | | `Billing` · `Service` · `Technical` · `Onboarding` |
| reason | enum | | `Service Outage` · `Billing Dispute` · `Onboarding` · `How-To` · `Other` (full profile) |
| sla_deadline | timestamp | | set **only** when `status = Escalated` or `priority = Critical`; else blank (full profile) |
| resolved_at | timestamp | | set **only** when `status = Closed`; else blank (full profile) |

---

## 3. Business rules the data MUST satisfy (the "no mistakes" rules)

1. **Referential integrity.** Every FK references an id that exists in the parent file. `case.contact_id`, if present, must be a contact **of the same `account_id`**. `account.parent_id`, if present, references a different existing account with **no cycle** (A→B→A is invalid).
2. **VP-approval (BR-01, computed).** `needs_vp_approval = true` **iff** `amount > 10000000`. Never set it any other way.
3. **Approval status logic.**
   - `needs_vp_approval = false` → `approval_status = Not Required`.
   - `needs_vp_approval = true` → `approval_status ∈ {Pending, Approved, Rejected}` (never `Not Required`).
   - **Governance gate:** an opportunity with `stage = Closed Won` may **never** have `approval_status = Pending`. If it needs approval and is Closed Won, it must be `Approved`.
4. **Probability ↔ stage (keep sensible).** `Prospecting` 5–20 · `Qualification` 20–40 · `Proposal` 40–60 · `Negotiation` 60–85 · `Closed Won` = 100 · `Closed Lost` = 0.
5. **Close date ↔ stage.** Closed Won / Closed Lost → `close_date ≤ 2026-06-12` (past). Open stages → `close_date` in the future (2026-06-12 … 2027). 
6. **active_contracts (computed).** For each account, `active_contracts` = number of its opportunities with `stage = Closed Won`.
7. **One primary contact per account.** Exactly one contact per account has `is_primary = true`.
8. **case_number** is unique and sequential across all cases (`CASE-00001`, `CASE-00002`, …).
9. **Enum discipline.** Every enum value must be **exactly** one of the listed strings — correct spelling, spacing and case (`Closed Won`, not `closed_won` or `Won`).
10. **case timestamps.** `sla_deadline` only when Escalated/Critical; `resolved_at` only when Closed. A `Closed` case should have `resolved_at` after its (implied) creation.

---

## 4. Volume & realism

**Default volumes (Profile A — adjust if the requester states numbers):**

| entity | default rows | shape |
|--------|--------------|-------|
| account | 15 | mix of tiers/regions/types; 1–2 with a `parent_id` (subsidiary) |
| contact | ~30 | 1–4 per account; exactly one `is_primary` each |
| opportunity | ~20 | 0–3 per account; spread across all stages |
| case | ~12 | 0–2 per account; spread across statuses/priorities |

**Must-include edge cases (so the data exercises every rule):**
- ≥ 2 opportunities with `amount > ₹1 Cr` → one `Pending` (open stage) **and** one `Approved` + `Closed Won`.
- ≥ 1 account that is a subsidiary (`parent_id` set to another account).
- ≥ 1 `Critical` + `Escalated` case (with `sla_deadline` in the full profile).
- ≥ 1 `Closed` case (with `resolved_at` in the full profile).
- At least one account of **each** tier and **each** region.
- Realism: Indian enterprises (Infosys, TCS, Wipro, HCL, Reliance, Mahindra, etc.), Indian cities matching the region, ₹ amounts in the tens-of-lakhs to few-crore range for corporate ride contracts.

---

## 5. Output format — exact CSV headers

Produce **4 files**. Use **one** of these profiles (Profile A is the default, drop-in compatible with the existing seed).

### Profile A — Loadable Seed (DEFAULT) — these exact headers, in this exact order
```
account.csv      → id,name,type,industry,account_tier,region,billing_city,annual_revenue,number_of_employees,health_status
contact.csv      → id,account_id,first_name,last_name,title,email,phone,role
opportunity.csv  → id,account_id,name,amount,stage,close_date,probability,type,lead_source,needs_vp_approval,approval_status
case.csv         → id,case_number,account_id,contact_id,subject,status,priority,origin,type
```

### Profile B — Full Records (every column; use only if the requester asks for "full")
```
account.csv      → id,name,type,industry,account_tier,region,billing_city,phone,website,annual_revenue,number_of_employees,active_contracts,health_status,gst_number,parent_id,created_at,updated_at
contact.csv      → id,account_id,first_name,last_name,title,email,phone,mobile_phone,role,is_primary,created_at,updated_at
opportunity.csv  → id,account_id,name,amount,stage,close_date,probability,type,lead_source,forecast_category,number_of_seats,contract_term_months,needs_vp_approval,approval_status,created_at,updated_at
case.csv         → id,case_number,account_id,contact_id,subject,description,status,priority,origin,type,reason,sla_deadline,resolved_at,created_at,updated_at
```
*(In Profile B, `created_at`/`updated_at` are ISO timestamps; leave `created_by`/`last_changed_by` out of the CSV — they are audit-only and the platform fills them.)*

---

## 6. Saving & downloading (do this — no manual cleanup after)

**A) If you are Claude Code (CLI / IDE — you have a Write tool):**
- Write each file with the **Write tool** to:
  `06_ola_for_business/salesforce_org/mock_data/account.csv` (and `contact.csv`, `opportunity.csv`, `case.csv`).
- This **overwrites** the existing seed. If the requester wants to keep the old seed, write to a new folder
  `06_ola_for_business/salesforce_org/mock_data_v2/` instead.
- After writing, print the row count of each file.

**B) If you are on claude.ai (web — no file system):**
- Output each CSV in its **own fenced code block** labelled with the filename, e.g. a block titled `account.csv`.
- Tell the user to click **Download** on each block (or copy-paste into a file of that exact name), saved into
  `06_ola_for_business/salesforce_org/mock_data/`.

**Loading the data afterwards (FYI for the team — not Claude's job unless asked):**
- **App / Supabase:** import each CSV **in order account → contact → opportunity → case** (Supabase Table editor → *Import data from CSV*, or `\copy <table> from 'file.csv' csv header`). Parent-first order keeps FKs valid.
- The readable ids (`ACC001`…) load as the seed's keys; if a target column is UUID, load via a script that maps each readable id → a generated UUID consistently across all four files.

---

## 7. ✅ Validation checklist — RUN THIS BEFORE SAYING "DONE"

Claude must verify every item and report pass/fail:

- [ ] **Order:** files generated account → contact → opportunity → case.
- [ ] **Headers** match Section 5 for the chosen profile exactly (names, order, no extra/missing columns).
- [ ] **Unique ids:** no duplicate id in any file; `case_number` unique & sequential.
- [ ] **FK integrity:** every `account_id`, `contact_id`, `parent_id` references an id that exists in the parent file.
- [ ] **case.contact_id** (where set) belongs to the **same** `account_id`.
- [ ] **No parent_id cycles.**
- [ ] **Enums:** every enum cell is an exact allowed value (Section 2) — no typos, no wrong case.
- [ ] **needs_vp_approval** = `true` iff `amount > 10000000`, for every opportunity.
- [ ] **approval_status** obeys Section 3.3 (incl. no `Pending` on a `Closed Won`).
- [ ] **active_contracts** (Profile A & B) = each account's Closed-Won opportunity count.
- [ ] **One `is_primary = true`** per account.
- [ ] **Dates** valid `YYYY-MM-DD`; closed-stage dates in the past, open in the future.
- [ ] **Money** = bare integers (no `₹`, no commas).
- [ ] **Edge cases** from Section 4 all present.
- [ ] **Encoding** UTF-8, blanks for nulls, proper quoting where needed.
- [ ] **Row counts** printed for each file.

If any check fails, **fix and re-validate** before delivering. Do not hand over partially-valid data.

---

## 8. Ready-to-use prompt (team copies this)

> *You are generating mock data for the Ola for Business CRM. Use the context document above as the
> single source of truth. Generate **Profile A (loadable seed)** at default volumes, including all the
> must-include edge cases. Save the four CSVs to `06_ola_for_business/salesforce_org/mock_data/`
> (or output them as downloadable code blocks if you have no file access). Then run the Section 7
> validation checklist and report each item pass/fail with the row counts. Fix anything that fails
> before finishing.*

*Swap "Profile A" → "Profile B (full records)" and/or state explicit volumes (e.g. "40 accounts") to scale up.*

---
*Schema mirrors `Ola_for_Business_Maker_BRD.md` §2 and the live ER diagram (https://adityaanand0707.github.io/ola-er-diagram/). Existing seed lives in `06_ola_for_business/salesforce_org/mock_data/`.*
